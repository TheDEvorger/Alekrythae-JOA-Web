(function (root) {
    "use strict";
    const roots = new WeakMap(), engines = new Set();
    function engineFor(host) {
        const compositor = root.AlekrythaeResourceCompositor.create();
        if (!compositor) return null;
        const { canvas } = compositor, handles = new Set(), effects = new Set();
        let pending = 0, dirty = true, layoutDirty = true, disposed = false, failed = false, size = null, layoutId = 0;
        canvas.className = "energy-flow-shared";
        // Every frame the compositor repaints whatever lies inside the moving surface. So it covers only the bars, not
        // the whole rail, and sits above the column outlines (z-index 20, never over a bar) so that no layer must be
        // repainted on top of it. Those outlines stay visible through its transparent pixels exactly as before.
        canvas.style.cssText = "position:absolute;left:0;top:0;width:1px;height:1px;pointer-events:none;z-index:30";
        host.appendChild(canvas);
        function queue(layout = false) {
            dirty = true; layoutDirty ||= layout;
            if (!pending && !disposed) pending = requestAnimationFrame(flush);
        }
        const rect = node => node.getBoundingClientRect();
        // Layout size of the rail, to undo an ancestor's transform (the sheet opens with scale(.9→1)).
        const layoutSize = (style, axis, fallback) => {
            const [a, b] = axis === "width" ? ["Left", "Right"] : ["Top", "Bottom"];
            let value = parseFloat(style[axis]);
            if (style.boxSizing !== "border-box") for (const part of ["padding" + a, "padding" + b, "border" + a + "Width", "border" + b + "Width"])
                value += parseFloat(style[part]) || 0;
            return value > 0 ? value : fallback;
        };
        function measure() {
            const bounds = rect(host), dpr = Math.min(devicePixelRatio || 1, 2), list = [...handles];
            const filters = list.map(handle => getComputedStyle(handle.anchor).filter || "none");
            const parsed = filters.map(value => root.AlekrythaeResourceCompositor.colorOps?.(value) ?? null);
            const baked = parsed.every(Boolean);
            if (!baked && new Set(filters).size > 1) { disable(); return; }
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const handle of list) {
                const box = rect(handle.anchor);
                handle.box = [Math.round((box.left - bounds.left) * dpr), Math.round((box.top - bounds.top) * dpr),
                    Math.round(box.width * dpr), Math.round(box.height * dpr)];
                const [x, y, w, h] = handle.box;
                minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
            }
            if (!list.length) minX = minY = 0, maxX = maxY = 1;
            size = { width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY), dpr };
            list.forEach((handle, index) => {
                const box = rect(handle.anchor), fill = rect(handle.fill), meter = rect(handle.meter);
                const style = getComputedStyle(handle.meter), border = parseFloat(style.borderTopWidth) || 0;
                const left = (meter.left + border - box.left) * dpr, top = (meter.top + border - box.top) * dpr;
                const right = (meter.right - border - box.left) * dpr, bottom = (meter.bottom - border - box.top) * dpr;
                const [x, y, w, h] = handle.box;
                handle.expected = [w, h];
                handle.target = { slot: handle, x: x - minX, y: size.height - (y - minY) - h,
                    top: Math.max(0, (fill.top - box.top) * dpr), bottom: Math.min(box.height, fill.bottom - box.top) * dpr,
                    rounded: [left, top, right, bottom], radius: Math.max(0, (right - left) / 2), ops: baked ? parsed[index] : [] };
            });
            // The bars' CSS colour filter is evaluated in the shader; only an unsupported chain stays a CSS filter.
            // Pixels are measured on screen; the canvas is placed in layout units so an animating ancestor scales it once.
            const hostStyle = getComputedStyle(host), sx = bounds.width / layoutSize(hostStyle, "width", bounds.width) || 1;
            const sy = bounds.height / layoutSize(hostStyle, "height", bounds.height) || 1;
            Object.assign(canvas.style, { filter: baked ? "none" : filters[0] || "none",
                left: minX / dpr / sx - (host.clientLeft || 0) + "px", top: minY / dpr / sy - (host.clientTop || 0) + "px",
                width: size.width / dpr / sx + "px", height: size.height / dpr / sy + "px" });
            layoutDirty = false; layoutId++;
        }
        // A frame is pixel-aligned only to the anchor size it was drawn for. After a resize that the
        // flow did not redraw (paused bar, inactive renderer), ask it once for a current-size frame.
        const fits = handle => !!handle.frame && !!handle.expected &&
            Math.abs(handle.frame[1] - handle.expected[0]) <= 1 && Math.abs(handle.frame[2] - handle.expected[1]) <= 1;
        function current(handle) {
            if (!handle.frame || fits(handle)) return fits(handle);
            if (handle.retried !== layoutId) {
                handle.retried = layoutId;
                handle.anchor.__alekResourceController?.invalidate?.();
            }
            return fits(handle);
        }
        function flush() {
            if (pending) cancelAnimationFrame(pending); pending = 0;
            if (disposed || failed || !dirty) return;
            dirty = false;
            if (!host.isConnected) return;
            if (size && size.dpr !== Math.min(devicePixelRatio || 1, 2)) layoutDirty = true;
            if (layoutDirty) measure();
            if (failed) return;
            if (!size) return;
            // Paused bars keep their last frame, as the original Canvas did, instead of exposing the flat fill.
            const ready = effects.size ? [] : [...handles].filter(current);
            if (failed || disposed) return;
            if (!compositor.begin(size.width, size.height)) { disable(); return; }
            for (const handle of ready) {
                const frame = handle.frame;
                if (!compositor.draw(...frame, handle.target)) {
                    disable(); break;
                }
            }
        }
        function disable() {
            if (failed) return;
            failed = true; canvas.style.display = "none";
            for (const handle of handles) {
                handle.anchor.style.opacity = "";
                queueMicrotask(() => handle.anchor.__alekResourceController?.invalidate());
            }
        }
        const observer = new ResizeObserver(() => queue(true)); observer.observe(host);
        const refresh = () => {
            queue(true);
            for (const handle of handles) handle.anchor.__alekResourceController?.invalidate();
        };
        const onStart = event => { effects.add(event.target); refresh(); };
        const onEnd = event => { effects.delete(event.target); refresh(); };
        host.addEventListener("animationstart", onStart, true);
        host.addEventListener("animationend", onEnd, true);
        host.addEventListener("animationcancel", onEnd, true);
        const onRestored = () => { failed = false; canvas.style.display = "block"; refresh(); };
        // When an ancestor's opening animation or transition ends, measure again at full size.
        const onAncestor = event => { if (event.target !== host && event.target?.contains?.(host)) refresh(); };
        document.addEventListener("animationend", onAncestor, true); document.addEventListener("transitionend", onAncestor, true);
        canvas.addEventListener("webglcontextlost", refresh); canvas.addEventListener("webglcontextrestored", onRestored);
        window.addEventListener("alek:performance-profile-changed", refresh);
        const engine = { flush, handles, queue, add(anchor) {
            const meter = anchor.closest(".vertical-resource-meter");
            if (!meter) return null;
            const handle = { anchor, meter, fill: anchor.parentElement.parentElement, active: true, frame: null, target: null };
            handles.add(handle); observer.observe(anchor); observer.observe(handle.fill); observer.observe(meter); queue(true);
            return Object.freeze({ shared: true, canvas,
                draw(...frame) {
                    if (disposed || failed || effects.size || canvas.getContext("webgl2").isContextLost()) return false;
                    handle.frame = frame; handle.active = true; queue(); return true;
                },
                setActive(active) { if (handle.active !== active) { handle.active = active; queue(); } },
                dispose() {
                    if (!handles.delete(handle)) return;
                    observer.unobserve(anchor); observer.unobserve(handle.fill); observer.unobserve(meter);
                    compositor.removeSlot(handle); queue();
                    if (!handles.size) {
                        disposed = true; if (pending) cancelAnimationFrame(pending);
                        observer.disconnect(); compositor.dispose(); roots.delete(host); engines.delete(engine);
                        host.removeEventListener("animationstart", onStart, true); host.removeEventListener("animationend", onEnd, true);
                        host.removeEventListener("animationcancel", onEnd, true);
                        canvas.removeEventListener("webglcontextlost", refresh); canvas.removeEventListener("webglcontextrestored", onRestored);
                        window.removeEventListener("alek:performance-profile-changed", refresh);
                        document.removeEventListener("animationend", onAncestor, true); document.removeEventListener("transitionend", onAncestor, true);
                    }
                },
            });
        } };
        engines.add(engine); roots.set(host, engine); return engine;
    }
    function create(anchor) {
        const host = anchor.closest(".aeryth-rail");
        if (!host || !anchor.closest(".vertical-resource-meter")) return null;
        const engine = roots.get(host) || engineFor(host);
        return engine?.add(anchor) || null;
    }
    function flush() { for (const engine of engines) engine.flush(); }
    root.AlekrythaeResourceSurface = Object.freeze({ create, flush });
})(window);
