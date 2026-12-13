(function (root) {
    "use strict";
    function field(label, input) {
        const node = document.createElement("label");
        const title = document.createElement("span"); title.textContent = label;
        node.append(title, input); return node;
    }
    function dateFields(clock, { end = false } = {}) {
        const grid = document.createElement("div"); grid.className = "basic-date-fields";
        const controls = {};
        for (const [key, label, min, max] of [["year", "Yıl", 0, 2147483647], ["month", "Ay", 1, 6],
            ["day", "Gün", 1, 24], ["hour", "Saat", 0, 35], ["minute", "Dakika", 0, 239], ["second", "Saniye", 0, 23]]) {
            const input = document.createElement("input");
            input.type = "number"; input.min = String(min); input.max = String(max); input.step = "1";
            input.value = String(end && ["hour", "minute", "second"].includes(key) ? max : Number(clock?.[key]) || min);
            input.dataset.dateField = key; controls[key] = input; grid.append(field(label, input));
        }
        return { node: grid, read() {
            const date = {};
            for (const [key, input] of Object.entries(controls)) {
                const number = Number(input.value);
                if (!input.value.trim() || !Number.isInteger(number) || number < Number(input.min) || number > Number(input.max))
                    throw new Error(`${input.parentElement.textContent}: geçerli bir tam sayı gir.`);
                date[key] = number;
            }
            return date;
        } };
    }
    function openRange(port) {
        const owner = port.capture(), info = port.info(), wrap = document.createElement("div");
        wrap.className = "basic-chronicle-panel";
        const intro = document.createElement("p");
        intro.textContent = `${info.name} macerası; konuşmalar, karakterler, eşyalar, günlükler ve görevlerle birlikte bir hikâye olarak yazılır.`;
        const ranges = [];
        wrap.append(intro);
        for (const [label, anyLabel, end] of [["Başlangıç", "En başından", false], ["Bitiş", "En son", true]]) {
            const section = document.createElement("section"), select = document.createElement("select");
            for (const [value, text] of [["any", anyLabel], ["date", "Belirli bir tarih"]]) {
                const option = document.createElement("option"); option.value = value; option.textContent = text;
                option.selected = value === "any"; select.append(option);
            }
            const fields = dateFields(port.clock(), { end }); fields.node.hidden = true;
            select.onchange = () => { fields.node.hidden = select.value !== "date"; };
            section.append(field(label, select), fields.node); wrap.append(section); ranges.push({ select, fields });
        }
        const status = document.createElement("p"); status.className = "basic-dialog-status"; status.setAttribute("role", "status"); wrap.append(status);
        port.modal({ title: "Maceranın Akışı · MD", body: wrap, wide: true, saveText: "MD dosyasını indir", onSave: async () => {
            if (!port.current(owner)) return false;
            try {
                const [start, end] = ranges.map(range => range.select.value === "any" ? null : range.fields.read());
                if (start && end && root.AlekrythaeChronicleMarkdown.compare(start, end) > 0)
                    throw new Error("Başlangıç tarihi bitiş tarihinden sonra olamaz.");
                status.textContent = "Kayıtlar hazırlanıyor…";
                await port.export({ owner, start, end, progress: count => { status.textContent = `${count} olay hikâyeye dönüştürüldü…`; } });
                return port.current(owner);
            } catch (error) { status.textContent = error.message || String(error); return false; }
        } });
    }
    function openClock(port) {
        const owner = port.capture(), wrap = document.createElement("div"); wrap.className = "basic-clock-panel";
        const now = document.createElement("p"); now.textContent = `Şimdi: ${root.AlekrythaeChronicleMarkdown.date(port.clock())}`;
        const intro = document.createElement("p"); intro.textContent = "Yalnız oyun vakti ilerler. Can, Mana, Takat ve Metanet elle yönetilir.";
        const amounts = {};
        const grid = document.createElement("div"); grid.className = "basic-date-fields";
        for (const [key, label] of [["minutes", "Dakika"], ["hours", "Saat"], ["days", "Gün"], ["months", "Ay"], ["years", "Yıl"]]) {
            const input = document.createElement("input"); input.type = "number"; input.min = "0"; input.max = "999999";
            input.step = "1"; input.value = "0"; input.dataset.timeUnit = key; amounts[key] = input; grid.append(field(label, input));
        }
        const preview = document.createElement("p"), status = document.createElement("p"); status.setAttribute("role", "status");
        const read = () => {
            const values = {};
            for (const [key, input] of Object.entries(amounts)) {
                const number = Number(input.value);
                if (!input.value.trim() || !Number.isInteger(number) || number < 0 || number > 999999)
                    throw new Error("Süreleri 0–999999 arasında tam sayı olarak gir.");
                values[key] = number;
            }
            return values;
        };
        const refresh = () => {
            try { preview.textContent = `Sonra: ${root.AlekrythaeChronicleMarkdown.date(port.preview(read()))}`; status.textContent = ""; }
            catch (error) { status.textContent = error.message; }
        };
        grid.addEventListener("input", refresh); refresh(); wrap.append(now, intro, grid, preview, status);
        port.modal({ title: "Vakti İlerlet · T", body: wrap, wide: true, saveText: "Vakti ilerlet", onSave: async () => {
            if (!port.current(owner)) return false;
            try { return await port.advance(read(), owner); }
            catch (error) { status.textContent = error.message; return false; }
        } });
    }
    root.AlekrythaeChronicleDialogs = Object.freeze({ openRange, openClock, dateFields });
})(typeof window === "undefined" ? globalThis : window);
