(function (root) {
    "use strict";
    const KEY = "alekrythae.music.playback.v1";
    const PATH = "Data/Settings/music-playback.json";
    function decode(value) {
        try {
            const data = typeof value === "string" ? JSON.parse(value) : value;
            return data?.version === 1 && Number.isFinite(data.updatedAt) ? data : null;
        } catch (_) { return null; }
    }
    function create(port = root) {
        let pending = null, writing = null;
        const localRead = () => {
            try { return decode(port.localStorage?.getItem(KEY)); } catch (_) { return null; }
        };
        async function read() {
            const local = localRead();
            let disk = null;
            try {
                const result = await port.__alekReadText?.(PATH);
                if (result?.ok) disk = decode(result.content);
            } catch (_) {}
            return !disk || (local && local.updatedAt >= disk.updatedAt) ? local : disk;
        }
        async function drain() {
            while (pending) {
                const data = pending;
                pending = null;
                try {
                    await port.__alekMkdir?.("Data/Settings");
                    const result = await port.__alekWriteText?.(PATH, JSON.stringify(data));
                    if (result?.ok === false) console.warn("Müzik konumu dosyaya kaydedilemedi", result.error);
                } catch (error) { console.warn("Müzik konumu dosyaya kaydedilemedi", error); }
            }
        }
        function write(snapshot) {
            const data = { ...snapshot, version: 1, updatedAt: Date.now() };
            // Synchronous fallback survives a close while the Core write is in flight.
            try { port.localStorage?.setItem(KEY, JSON.stringify(data)); } catch (_) {}
            pending = data;
            if (!writing) writing = drain().finally(() => { writing = null; });
            return writing;
        }
        return Object.freeze({ read, write });
    }
    root.AlekrythaeMusicCheckpoint = Object.freeze({ create });
})(window);
