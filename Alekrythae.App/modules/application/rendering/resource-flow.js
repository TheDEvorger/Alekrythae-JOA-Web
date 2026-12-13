(function (root) {
    "use strict";
    function create(port) {
        return function mountResourceFlow(
            canvas,
            { layers = [], orientation = "horizontal", onDispose = () => {} } = {},
        ) {
            if (!(canvas instanceof HTMLCanvasElement)) return null;
            const frameBuffer = document.createElement("canvas");
            const normalized = Array.from(layers, (layer) => ({
                url: String(layer.url || ""),
                opacity: port.clamp(Number(layer.opacity) || 0, 0, 1),
                duration: Math.max(0.1, Number(layer.duration) || 12),
                entry: null,
            })).filter((layer) => layer.url);
            const vertical = orientation === "vertical";
            let active = false,
                visible = port.isDrawable(canvas),
                disposed = false,
                releaseTimer = 0;
            let flowClockMs = 0;
            let lastWidth = 0, lastHeight = 0, lastReady = 0;
            let compositor = null, compositorTried = false;
            const load = () => {
                clearTimeout(releaseTimer);
                releaseTimer = 0;
                for (const layer of normalized) {
                    if (layer.entry) continue;
                    layer.entry = port.acquireImage(layer.url);
                    // Keep a failed entry until release; retrying it every frame leaks references.
                    layer.entry.promise.catch(() => {});
                }
            };
            const release = () => {
                for (const layer of normalized) {
                    if (layer.entry) port.releaseImage(layer.url, 3000);
                    layer.entry = null;
                    layer.tile = null;
                    layer.drawnShift = null;
                }
                lastWidth = lastHeight = lastReady = 0;
                compositor?.dispose(); compositor = null; compositorTried = false;
                if (canvas.style) canvas.style.opacity = "";
                canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
            };
            // Each layer is rotated and scaled once into a device-pixel tile; a frame then
            // only copies tiles 1:1 (no per-frame rotation or high-quality resampling).
            const tileFor = (layer, w, h, pixelWidth, pixelHeight) => {
                const image = layer.entry.image, cached = layer.tile;
                if (cached && cached.image === image && cached.width === pixelWidth && cached.height === pixelHeight) return cached.canvas;
                const tile = document.createElement("canvas");
                tile.width = pixelWidth;
                tile.height = pixelHeight;
                const t = tile.getContext("2d", { alpha: true });
                t.imageSmoothingEnabled = true;
                t.imageSmoothingQuality = "high";
                if (vertical) {
                    t.translate(pixelWidth, 0);
                    t.rotate(Math.PI / 2);
                    t.drawImage(image, 0, 0, pixelHeight, pixelWidth);
                } else t.drawImage(image, 0, 0, pixelWidth, pixelHeight);
                layer.tile = { canvas: tile, image, width: pixelWidth, height: pixelHeight };
                return tile;
            };
            const drawFrame = (force = false) => {
                if ((!active && !force) || !visible || disposed) return;
                const ready = normalized.filter((layer) => layer.entry?.state === "ready");
                if (!ready.length) return;
                const fitted = port.frameSize ? port.frameSize(canvas, 2, false) :
                    port.fitFrameBuffer(canvas, frameBuffer, 2, { profileAware: false });
                if (!fitted) return;
                const { width: w, height: h, pixelWidth, pixelHeight } = fitted;
                let changed = force || lastWidth !== pixelWidth || lastHeight !== pixelHeight || lastReady !== ready.length;
                for (const layer of ready) {
                    const phase = ((((flowClockMs * .001) / layer.duration) % 1) + 1) % 1;
                    layer.shift = Math.round(phase * (vertical ? pixelHeight : pixelWidth));
                    if (layer.drawnShift !== layer.shift) changed = true;
                }
                // Whole-pixel movement can produce identical frames at 60 Hz. Keep the clock,
                // but do not upload and composite the same pixels again until something changes.
                if (!changed) return;
                if (!compositorTried) {
                    compositorTried = true;
                    compositor = root.AlekrythaeResourceSurface?.create(canvas) || null;
                }
                const tiles = compositor ? ready.map(layer => tileFor(layer, w, h, pixelWidth, pixelHeight)) : null;
                if (compositor?.draw(tiles, pixelWidth, pixelHeight, ready.map(layer => layer.shift), ready.map(layer => layer.opacity), vertical)) {
                    for (const layer of ready) layer.drawnShift = layer.shift;
                    lastWidth = pixelWidth; lastHeight = pixelHeight; lastReady = ready.length;
                    // The shared rail presents directly; the original canvas remains the visibility anchor and fallback.
                    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) { canvas.width = pixelWidth; canvas.height = pixelHeight; }
                    canvas.style.opacity = "0";
                    canvas.dataset.resourceRenderer = "webgl2-shared";
                    return;
                }
                if (canvas.style) canvas.style.opacity = "";
                const ctx = (port.frameSize ? port.fitFrameBuffer(canvas, frameBuffer, 2, { profileAware: false }) : fitted)?.context;
                if (!ctx) return;
                lastWidth = pixelWidth; lastHeight = pixelHeight; lastReady = ready.length;
                ctx.imageSmoothingEnabled = false;
                for (const layer of ready) {
                    layer.drawnShift = layer.shift;
                    const tile = tileFor(layer, w, h, pixelWidth, pixelHeight);
                    ctx.globalAlpha = layer.opacity;
                    // Whole device pixels keep the 1:1 copy path and avoid shimmering.
                    if (vertical) {
                        const shift = layer.shift * h / pixelHeight;
                        ctx.drawImage(tile, 0, shift - h, w, h);
                        ctx.drawImage(tile, 0, shift, w, h);
                    } else {
                        const shift = layer.shift * w / pixelWidth;
                        ctx.drawImage(tile, shift - w, 0, w, h);
                        ctx.drawImage(tile, shift, 0, w, h);
                    }
                }
                port.presentFrame(canvas, frameBuffer, pixelWidth, pixelHeight);
                if (canvas.dataset) canvas.dataset.resourceRenderer = "canvas2d";
            };
            const task = port.addTask(
                canvas,
                (_now, delta) => {
                    if (active && visible) flowClockMs += Math.min(100, Math.max(0, Number(delta) || 0));
                    drawFrame();
                },
                { fps: 60, enabled: false, profileAware: false, dispose: () => controller.dispose() },
            );
            const stopVisibility = port.observeVisibility(canvas, (value) => {
                visible = value;
                compositor?.setActive?.(active && visible);
                task.setEnabled(active && visible);
            });
            const prime = () => {
                if (disposed || !port.isViewportDrawable(canvas)) return false;
                visible = true;
                load();
                // Drop the cached canvas size first: a layout change may not have reached the size observer yet.
                task.invalidate();
                drawFrame(true);
                task.setEnabled(active);
                return true;
            };
            const controller = {
                setActive(value) {
                    if (disposed) return;
                    const changed = active !== Boolean(value);
                    active = Boolean(value);
                    visible = port.isViewportDrawable(canvas);
                    compositor?.setActive?.(active && visible);
                    task.setEnabled(active && visible);
                    if (active && changed) {
                        load();
                        prime();
                        requestAnimationFrame(() => {
                            if (active && !disposed) prime();
                        });
                    } else if (!active && !releaseTimer) {
                        releaseTimer = setTimeout(() => {
                            releaseTimer = 0;
                            if (!active) release();
                        }, 8000);
                    }
                },
                invalidate() {
                    if (disposed) return;
                    visible = port.isViewportDrawable(canvas);
                    if (visible) prime();
                    else task.setEnabled(false);
                },
                prime,
                dispose() {
                    if (disposed) return;
                    disposed = true;
                    clearTimeout(releaseTimer);
                    stopVisibility();
                    task.dispose();
                    release();
                    onDispose();
                },
            };
            canvas.__alekDisposeRenderer = controller.dispose;
            load();
            return controller;
        };
    }
    root.AlekrythaeResourceFlow = Object.freeze({ create });
})(window);
