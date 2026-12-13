(function registerJoaMusicModule() {
    "use strict";
    const app = window.Alekrythae;
    if (!app) throw new Error("Alekrythae orkestratörü bulunamadı");
    const AUDIO_RE = /\.(mp3|m4a|m3a|mp4|aac|wav|ogg|opus|flac|wma|webm)$/i;
    const isVoiceClip = name => {
        let value = String(name || "");
        try { value = decodeURIComponent(value); } catch (_) {}
        return /^mv[\s_.-]*\d/i.test(value.replace(/\\/g, "/").split("/").pop().normalize("NFKC").trim());
    };
    const virtualUrl = path => "https://alek-assets.local/" + String(path || "").replace(/\\/g, "/")
        .replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
    const numericKey = name => {
        const match = String(name || "").replace(/\.[^.]+$/, "").match(/^\s*(\d+)/);
        return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
    };
    async function scan() {
        if (typeof window.__alekList !== "function") return [];
        const result = await window.__alekList("Musics");
        return (Array.isArray(result?.items) ? result.items : [])
            .filter(item => item?.type === "file" && AUDIO_RE.test(item.name || "") && !isVoiceClip(item.name))
            .map(item => ({ name: String(item.name), path: `Musics/${item.name}` }))
            .sort((a, b) => numericKey(a.name) - numericKey(b.name) ||
                a.name.localeCompare(b.name, "tr", { numeric: true, sensitivity: "base" }));
    }
    app.registerModule({
        id: "application.music",
        order: 19,
        async start({ eventBus }) {
            const checkpoint = window.AlekrythaeMusicCheckpoint.create();
            const [saved, initialList] = await Promise.all([checkpoint.read(), scan()]);
            const audio = new Audio();
            audio.preload = "metadata";
            audio.volume = Number.isFinite(saved?.volume) ? Math.max(0, Math.min(1, saved.volume)) : .72;
            audio.loop = false;
            audio.style.display = "none";
            audio.setAttribute("aria-hidden", "true");
            document.body.appendChild(audio);
            let list = initialList, index = 0, unlocked = false, stopped = false, lastSaved = 0, failures = 0;
            const others = new Set();
            let wantsPlayback = false;
            const found = list.findIndex(item => item.path === saved?.path);
            index = found >= 0 ? found : Math.max(0, Math.min(list.length - 1, Math.floor(Number(saved?.index) || 0)));
            let resumeTime = found >= 0 ? Math.max(0, Number(saved?.time) || 0) : 0;
            const persist = () => {
                if (!list.length) return Promise.resolve();
                lastSaved = Date.now();
                return checkpoint.write({ path: list[index].path, index,
                    time: resumeTime ?? (Number.isFinite(audio.currentTime) ? audio.currentTime : 0), volume: audio.volume });
            };
            const seek = () => {
                if (resumeTime === null || audio.readyState < 1) return;
                const time = Number.isFinite(audio.duration) ? Math.min(resumeTime, Math.max(0, audio.duration - .05)) : resumeTime;
                try { audio.currentTime = time; resumeTime = null; } catch (_) {}
            };
            const loadCurrent = () => {
                if (!list.length) return false;
                if (index >= list.length) index = 0;
                audio.src = virtualUrl(list[index].path);
                audio.load();
                return true;
            };
            const play = async () => {
                wantsPlayback = true;
                if (others.size) return false;
                if (stopped || !list.length) return false;
                if (!audio.src) loadCurrent();
                seek();
                window.__ALEK_BARD__?.pause();
                try { await audio.play(); unlocked = true; return true; }
                catch (error) { console.warn("Müzik başlatılamadı", list[index]?.name, error); return false; }
            };
            const advance = async offset => {
                if (stopped || !list.length) return false;
                audio.pause();
                index = (index + offset + list.length) % list.length;
                resumeTime = 0;
                loadCurrent();
                void persist();
                return play();
            };
            const next = () => advance(1);
            const unlock = () => { if (!unlocked) void play(); };
            const onTime = () => { if (Date.now() - lastSaved >= 2000) void persist(); };
            const onPlaying = () => { failures = 0; };
            const onError = () => {
                // A folder of unsupported/broken files must not spin forever.
                failures++;
                if (failures < list.length) void next();
            };
            const refresh = async () => {
                const path = list[index]?.path;
                const updated = await scan();
                if (stopped) return [];
                const matching = updated.findIndex(item => item.path === path);
                list = updated;
                index = matching >= 0 ? matching : 0;
                if (matching < 0) {
                    audio.pause();
                    audio.removeAttribute("src");
                    resumeTime = 0;
                    if (list.length) { loadCurrent(); if (unlocked) void play(); }
                }
                void persist();
                return list.slice();
            };
            const onHide = () => { if (document.visibilityState === "hidden") void persist(); };
            const mediaEvents = [["loadedmetadata", seek], ["timeupdate", onTime], ["pause", persist],
                ["volumechange", persist], ["ended", next], ["error", onError], ["playing", onPlaying]];
            for (const [name, fn] of mediaEvents) audio.addEventListener(name, fn);
            // Audio focus: another audible medium (Ozan/bard, performance video, Meggy's voice)
            // pauses the background music, so two tracks never play over each other; the music
            // resumes where it stopped once every other medium has ended or paused.
            const audible = media => media !== audio && typeof media?.play === "function" && !media.muted && media.volume > 0;
            const onOtherPlay = event => {
                if (!audible(event.target)) return;
                others.add(event.target);
                if (!audio.paused) audio.pause();
            };
            const onOtherStop = event => {
                if (!others.delete(event.target) || others.size || !wantsPlayback) return;
                void play();
            };
            const onOtherVolume = event => {
                if (!audible(event.target) || event.target.paused || event.target.ended) onOtherStop(event);
                else onOtherPlay(event);
            };
            const focusEvents = [["play", onOtherPlay], ["pause", onOtherStop], ["ended", onOtherStop],
                ["emptied", onOtherStop], ["error", onOtherStop], ["volumechange", onOtherVolume]];
            for (const [name, fn] of focusEvents) document.addEventListener(name, fn, true);
            for (const media of document.querySelectorAll?.("audio,video") || [])
                if (!media.paused && !media.ended) onOtherPlay({ target: media });
            document.addEventListener("pointerdown", unlock, true);
            document.addEventListener("keydown", unlock, true);
            document.addEventListener("visibilitychange", onHide);
            window.addEventListener("alek:user-activated", unlock, true);
            window.addEventListener("pagehide", persist);
            window.addEventListener("beforeunload", persist);
            if (list.length) loadCurrent();
            this.dispose = async () => {
                if (stopped) return;
                stopped = true;
                const savedWrite = persist();
                document.removeEventListener("pointerdown", unlock, true);
                document.removeEventListener("keydown", unlock, true);
                document.removeEventListener("visibilitychange", onHide);
                window.removeEventListener("alek:user-activated", unlock, true);
                window.removeEventListener("pagehide", persist);
                window.removeEventListener("beforeunload", persist);
                for (const [name, fn] of mediaEvents) audio.removeEventListener(name, fn);
                for (const [name, fn] of focusEvents) document.removeEventListener(name, fn, true);
                audio.pause();
                audio.removeAttribute("src");
                audio.load();
                audio.remove();
                await savedWrite;
            };
            window.__ALEK_MUSIC__ = Object.freeze({
                files: () => list.map(item => item.name), current: () => list[index]?.name || "",
                play, pause: () => { wantsPlayback = false; audio.pause(); }, next, previous: () => advance(-1), refresh,
                setVolume: value => { audio.volume = Math.max(0, Math.min(1, Number(value) || 0)); return audio.volume; },
                volume: () => audio.volume
            });
            eventBus.emit("music:ready", { count: list.length, folder: "Musics" });
        },
        async stop() { await this.dispose?.(); this.dispose = null; delete window.__ALEK_MUSIC__; }
    });
})();
