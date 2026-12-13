// Isolated Core fixture only: real media, synthetic files and trusted CDP activation.
(async () => {
    "use strict";
    const checks = [], errors = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const assert = (condition, message) => { checks.push({ message, ok: !!condition }); if (!condition) throw Error(message); };
    const wait = async (condition, label) => {
        const deadline = performance.now() + 8000;
        while (!condition()) { if (performance.now() > deadline) throw Error(label); await pause(20); }
    };
    window.addEventListener("error", event => errors.push(event.message));
    window.addEventListener("unhandledrejection", event => errors.push(String(event.reason)));
    let voice;
    try {
        await window.__musicSmokeModule.start({ eventBus: { emit() {} } });
        let player = window.__ALEK_MUSIC__, music = document.querySelector("audio[aria-hidden]");
        assert(JSON.stringify(player.files()) === JSON.stringify(["1 Song.wav", "2 Song.wav"]), "real bridge excludes copied and spaced MV speech filenames");
        const button = document.createElement("button");
        button.textContent = "Start isolated music test"; button.style.cssText = "position:fixed;left:20px;top:20px;width:260px;height:50px";
        document.body.appendChild(button);
        const activated = new Promise(resolve => button.addEventListener("click", event => resolve(event.isTrusted), { once: true }));
        window.__musicSmokeReady = true;
        assert(await activated, "activation comes from a trusted CDP mouse click");
        await wait(() => !music.paused, "music did not start after activation");
        await wait(() => music.currentTime > .05, "real music timeline did not advance");
        const audio = document.createElement("audio"); audio.volume = .01; document.body.appendChild(audio);
        voice = window.AlekrythaeVoicePlayback.create({ audio });
        const source = "https://alek-assets.local/voice.wav";
        assert(await voice.play(source), "real voice media starts");
        await wait(() => music.paused, "voice failed to take audio focus");
        assert(await player.next() === false && music.paused && !audio.paused, "playlist next cannot overlap active voice");
        voice.stop();
        await wait(() => !music.paused, "music failed to resume after voice");
        assert(player.current() === "2 Song.wav", "requested next track resumes after voice stops");
        await voice.play(source);
        await wait(() => music.paused, "second voice failed to take focus");
        player.pause(); voice.stop(); await pause(150);
        assert(music.paused, "manual pause is retained after voice stops");
        await player.play();
        await wait(() => music.readyState >= 1, "music metadata unavailable");
        player.setVolume(.35); music.currentTime = .75; player.pause();
        await window.__musicSmokeModule.stop();
        await window.__musicSmokeModule.start({ eventBus: { emit() {} } });
        player = window.__ALEK_MUSIC__; music = document.querySelector("audio[aria-hidden]");
        await wait(() => music.readyState >= 1, "reopened music metadata unavailable");
        assert(player.current() === "2 Song.wav" && Math.abs(music.currentTime - .75) < .03 && player.volume() === .35,
            "track, playback time and volume survive module stop/reopen through the real settings bridge");
        assert(errors.length === 0, "no runtime errors");
        await window.__alekWriteJson("music-result.json", { ok: true, checks, errors });
    } catch (error) {
        await window.__alekWriteJson("music-result.json", { ok: false, checks, errors, error: String(error.stack || error) });
    } finally {
        voice?.dispose(); await window.__musicSmokeModule.stop();
        await window.__alekAPI("app.exit", {});
    }
})();
