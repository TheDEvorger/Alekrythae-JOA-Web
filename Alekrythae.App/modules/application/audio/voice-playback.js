(function (root) {
    "use strict";
    function create({ audio, document = root.document, window = root, onInvalidate }) {
        let generation = 0, abort = null, cleanup = null, disposed = false;
        function stop() {
            generation++;
            abort?.abort();
            abort = null;
            const finished = cleanup;
            cleanup = null;
            audio.pause();
            audio.removeAttribute("src");
            audio.load();
            finished?.();
        }
        async function play(source, { current = () => true, started, finished } = {}) {
            stop();
            if (disposed || document.hidden || !current()) return false;
            const token = generation;
            const request = new AbortController();
            abort = request;
            const unsubscribe = onInvalidate?.(stop);
            cleanup = () => { unsubscribe?.(); finished?.(); };
            const live = () => !disposed && token === generation && !document.hidden && current();
            try {
                const url = typeof source === "function" ? await source(request.signal) : source;
                if (!live() || !url) {
                    if (token === generation) stop();
                    return false;
                }
                audio.src = String(url);
                audio.preload = "auto";
                await audio.play();
                if (!live()) {
                    // An old play promise must never stop its replacement's voice.
                    if (token === generation) stop();
                    return false;
                }
                started?.();
                return true;
            } catch (error) {
                if (token !== generation || request.signal.aborted) return false;
                stop();
                throw error;
            }
        }
        const onHide = () => { if (document.hidden) stop(); };
        const onBlur = event => { if (event.target === window) stop(); };
        const listeners = [[document, "visibilitychange", onHide], [window, "blur", onBlur],
            [window, "pagehide", stop], [window, "alek:view-changed", stop]];
        for (const [target, name, callback] of listeners) target.addEventListener(name, callback);
        audio.addEventListener("ended", stop);
        audio.addEventListener("error", stop);
        return Object.freeze({ play, stop, dispose() {
            if (disposed) return;
            disposed = true;
            stop();
            for (const [target, name, callback] of listeners) target.removeEventListener(name, callback);
            audio.removeEventListener("ended", stop);
            audio.removeEventListener("error", stop);
        } });
    }
    root.AlekrythaeVoicePlayback = Object.freeze({ create });
})(window);
