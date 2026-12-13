using System.Text.Json;
using System.IO;
using AlekrythaeCore;
using AlekrythaeCore.Transfer;

internal static class Program
{
    private sealed class Picker(string? export, string? import) : ITransferFilePicker
    {
        public Task<string?> SelectExportPathAsync(string name) => Task.FromResult(export);
        public Task<string?> SelectImportPathAsync() => Task.FromResult(import);
    }
    private static JsonElement Call(PortableGameStore store, string op, object data)
    {
        if (!store.TryHandleApi(op, JsonSerializer.SerializeToElement(data), out var result)) throw new Exception(op);
        var json = JsonSerializer.SerializeToElement(result);
        Check(json.GetProperty("ok").GetBoolean(), json.ToString()); return json;
    }
    private static void Check(bool condition, string message) { if (!condition) throw new Exception(message); }
    private static async Task<int> Main(string[] args)
    {
        string workspace = Path.GetFullPath(args[0]);
        Directory.CreateDirectory(workspace);
        string source = Path.Combine(workspace, "source"), target = Path.Combine(workspace, "target");
        var original = new PortableGameStore(source); var destination = new PortableGameStore(target);
        object Registry(string name) => new { activeId = "same", adventures = new[] { new { id = "same", name, folder = "DND", mode = "alekrytha" } } };
        void Write(PortableGameStore store, string folder, string key, object data) => Call(store, "db.game.write", new { folder, key, data });
        JsonElement Read(PortableGameStore store, string folder, string key) => Call(store, "db.game.read", new { folder, key }).GetProperty("data");
        Call(original, "db.registry.write", new { data = Registry("İçe aktarılacak öykü") });
        Call(destination, "db.registry.write", new { data = Registry("Dokunulmayacak DND") });
        Call(original, "db.game.ensure", new { folder = "DND", mode = "alekrytha" });
        Call(destination, "db.game.ensure", new { folder = "DND", mode = "alekrytha" });
        Write(original, "DND", "chronicle", new { schemaVersion = 1, pages = 1, nextSequence = 3 });
        Write(original, "DND", "chronicle_00000001", new { events = new[] {
            new { sequence = 1, text = "İyileşti — 7 can", done = true }, new { sequence = 2, text = "İşaret kaldırıldı", done = false } } });
        Write(destination, "DND", "chronicle", new { untouched = "DND yalnız kalmalı" });
        Write(original, "DND", "characters", new { characters = new[] { new { id = "same-character", name = "Çağrı", health = new { current = 17 } } } });
        Write(destination, "DND", "characters", new { characters = new[] { new { id = "same-character", name = "Eski kişi" } } });
        string archive = Path.Combine(workspace, "story.alekdata");
        var export = JsonSerializer.SerializeToElement(await new DataTransferService(source, new Picker(archive, null)).ExecuteAsync("data.export"));
        Check(export.GetProperty("ok").GetBoolean(), export.ToString());
        var importedFolders = new List<string>();
        for (int attempt = 0; attempt < 2; attempt++)
        {
            var result = JsonSerializer.SerializeToElement(await new DataTransferService(target, new Picker(null, archive)).ExecuteAsync("data.import"));
            Check(result.GetProperty("ok").GetBoolean(), result.ToString());
            var registry = Call(destination, "db.registry.read", new { }).GetProperty("data");
            Check(registry.GetProperty("adventures").GetArrayLength() == attempt + 2, "Adventure collision merged games");
            string id = registry.GetProperty("activeId").GetString()!;
            var imported = registry.GetProperty("adventures").EnumerateArray().First(row => row.GetProperty("id").GetString() == id);
            string folder = imported.GetProperty("folder").GetString()!;
            Check(folder != "DND" && !importedFolders.Contains(folder), "Import overwrote an existing folder"); importedFolders.Add(folder);
            Check(Read(destination, folder, "chronicle_00000001").GetRawText() == Read(original, "DND", "chronicle_00000001").GetRawText(), "History changed in transit");
            Check(Read(destination, folder, "characters").GetRawText() == Read(original, "DND", "characters").GetRawText(), "Unicode/character data changed");
            Check(Read(destination, "DND", "chronicle").GetProperty("untouched").GetString() == "DND yalnız kalmalı", "Original history changed");
            Check(Read(destination, "DND", "characters").GetProperty("characters")[0].GetProperty("name").GetString() == "Eski kişi", "Original character changed");
        }
        Check(Directory.GetFiles(Path.Combine(target, "Backups"), "*.alekdata").Length >= 2, "Pre-import backup missing");
        var report = new { ok = true, importedFolders, archiveBytes = new FileInfo(archive).Length,
            checks = new[] { "real Core export/import", "two same-ID collisions", "Unicode", "chronicle pages", "original save unchanged", "pre-import backups" } };
        File.WriteAllText(Path.Combine(workspace, "result.json"), JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }));
        Console.WriteLine(JsonSerializer.Serialize(report)); return 0;
    }
}
