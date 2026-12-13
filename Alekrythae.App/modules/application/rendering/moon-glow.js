(function (root) {
    "use strict";
    // Opening/farewell moon. Its drop-shadows are static, but the aura inside the moon and the floating flight move on
    // every frame, so the compositor blurred ~1 M pixels per frame again (≈40 % of an HD 530). In the idle loop the
    // moon's filter is applied once per state to two bitmaps: the aura at both ends of its own animation. One canvas
    // mixes them additively by the aura's live animated opacity on the shared frame clock. The moon keeps its live
    // transform/opacity animation. Clicks, the closing sequence, unknown CSS or any failure use the original live CSS.
    const ATTR = "data-alek-moon-baked";
    const scaleLengths = (filter, factor) => String(filter).replace(/(-?\d*\.?\d+)px/g, (_, value) => `${Number(value) * factor}px`);
    const shadowReach = filter => [...String(filter).matchAll(/drop-shadow\((?:[^()]|\([^()]*\))*\)/g)]
        .map(match => (match[0].match(/(-?\d*\.?\d+)px/g) || []).map(parseFloat))
        .reduce((sum, [x = 0, y = 0, blur = 0]) => sum + Math.max(Math.abs(x), Math.abs(y)) + blur * 1.5, 0);
    const blurSigma = filter => Number(String(filter).match(/blur\((\d*\.?\d+)px\)/)?.[1] || 0);
    const scaleOf = transform => {
        if (!transform || transform === "none") return 1;
        const match = String(transform).match(/^(?:scale\((\d*\.?\d+)\)|matrix\((-?[\d.]+), 0, 0, (-?[\d.]+), 0, 0\))$/);
        if (!match) return NaN;
        return match[1] ? Number(match[1]) : (Number(match[2]) === Number(match[3]) ? Number(match[2]) : NaN);
    };
    // The aura animation must move between exactly two (scale, opacity) states with different opacities; its animated
    // opacity then gives the mixing weight of the two bitmaps.
    function auraStates(keyframes) {
        const states = [];
        for (const frame of keyframes) {
            const state = { scale: scaleOf(frame.transform), opacity: Number(frame.opacity ?? 1) };
            if (!Number.isFinite(state.scale) || !Number.isFinite(state.opacity)) return null;
            if (!states.some(item => item.scale === state.scale && item.opacity === state.opacity)) states.push(state);
        }
        if (states.length !== 2 || states[0].opacity === states[1].opacity) return null;
        return states.sort((a, b) => a.opacity - b.opacity);
    }
    const weightFor = (states, opacity) => Math.max(0, Math.min(1, (opacity - states[0].opacity) / (states[1].opacity - states[0].opacity)));
    function parseRadialLayers(backgroundImage) {
        const layers = [];
        for (const match of String(backgroundImage).matchAll(/radial-gradient\(circle, (.*?)\)(?=, radial-gradient|$)/g)) {
            const stops = [...match[1].matchAll(/(rgba?\([^)]*\)) (\d*\.?\d+)%/g)].map(stop => ({ color: stop[1], at: Number(stop[2]) / 100 }));
            if (stops.length < 2) return null;
            layers.push(stops);
        }
        return layers.length ? layers : null;
    }
    // Canvas gradients interpolate unpremultiplied colours; CSS interpolates premultiplied. A fully transparent stop
    // takes its neighbour's colour so that both give the same pixels.
    const premultipliedStops = stops => stops.map((stop, index) => {
        const rgba = stop.color.match(/[\d.]+/g).map(Number);
        if ((rgba[3] ?? 1) > 0) return stop;
        const near = stops[index - 1] || stops[index + 1], rgb = near.color.match(/[\d.]+/g).slice(0, 3).join(",");
        return { ...stop, color: `rgba(${rgb},0)` };
    });
    function measure(moon) {
        const aura = moon.querySelector(".alek-opening-moon-aura"), image = moon.querySelector("img");
        const moonStyle = getComputedStyle(moon), auraStyle = aura && getComputedStyle(aura);
        const animation = aura?.getAnimations().find(item => item.effect?.getKeyframes);
        if (!aura || !image?.complete || !image.naturalWidth || !animation || !/^drop-shadow/.test(moonStyle.filter)) return null;
        if (moonStyle.borderRadius !== "50%" || moonStyle.clipPath !== "none" || getComputedStyle(image).mixBlendMode !== "screen") return null;
        const states = auraStates(animation.effect.getKeyframes()), layers = parseRadialLayers(auraStyle.backgroundImage);
        if (!states || !layers || !/^blur\([\d.]+px\)( saturate\([\d.]+\))?$/.test(auraStyle.filter)) return null;
        const width = parseFloat(moonStyle.width), size = parseFloat(auraStyle.width), offset = parseFloat(auraStyle.left);
        const outline = moonStyle.outlineStyle !== "none" && parseFloat(moonStyle.outlineWidth) > 0
            ? { width: parseFloat(moonStyle.outlineWidth), offset: parseFloat(moonStyle.outlineOffset) || 0, color: moonStyle.outlineColor } : null;
        const auraReach = Math.max(0, -offset) + size * (Math.max(...states.map(s => s.scale)) - 1) / 2 + blurSigma(auraStyle.filter) * 3;
        const margin = Math.ceil(Math.max(auraReach, outline ? outline.offset + outline.width : 0) + shadowReach(moonStyle.filter) + 4);
        // Raster at the largest scale the moon reaches (closest to the live raster in the parity check).
        const moonScales = moon.getAnimations().flatMap(item => item.effect?.getKeyframes?.() || []).map(frame => scaleOf(frame.transform));
        const rasterScale = Math.max(1, scaleOf(moonStyle.transform) || 1, ...moonScales.filter(Number.isFinite));
        const dpr = Math.min(3, root.devicePixelRatio || 1);
        return { aura, image, states, layers, width, size, offset, outline, margin, dpr, rasterScale, filter: moonStyle.filter,
            auraFilter: auraStyle.filter, key: [moonStyle.filter, outline && JSON.stringify(outline), width, dpr, rasterScale].join("|") };
    }
    const canvas = (width, height = width) => Object.assign(document.createElement("canvas"), { width, height });
    const release = (...items) => items.forEach(item => { item.width = item.height = 0; });
    function bakeFrame(m, state) {
        const k = m.dpr * m.rasterScale, pixels = Math.ceil((m.width + m.margin * 2) * k);
        const pad = Math.ceil(blurSigma(m.auraFilter) * 3), auraPixels = Math.ceil((m.size + pad * 2) * k);
        const disc = canvas(auraPixels), dc = disc.getContext("2d");
        dc.setTransform(k, 0, 0, k, pad * k, pad * k);
        dc.beginPath(); dc.arc(m.size / 2, m.size / 2, m.size / 2, 0, Math.PI * 2); dc.clip();
        // CSS paints the first background layer on top; `circle` gradients reach the farthest corner.
        for (const stops of [...m.layers].reverse()) {
            const gradient = dc.createRadialGradient(m.size / 2, m.size / 2, 0, m.size / 2, m.size / 2, Math.SQRT1_2 * m.size);
            for (const stop of premultipliedStops(stops)) gradient.addColorStop(Math.min(1, stop.at), stop.color);
            dc.fillStyle = gradient; dc.fillRect(0, 0, m.size, m.size);
        }
        // Filter lengths of a canvas are canvas pixels; the CSS lengths are scaled to the raster.
        const blurred = canvas(auraPixels), bc = blurred.getContext("2d");
        bc.filter = scaleLengths(m.auraFilter, k); bc.drawImage(disc, 0, 0);
        const group = canvas(pixels), gc = group.getContext("2d");
        gc.setTransform(k, 0, 0, k, m.margin * k, m.margin * k);
        gc.save(); gc.globalAlpha = state.opacity;
        const center = m.offset + m.size / 2;
        gc.translate(center, center); gc.scale(state.scale, state.scale); gc.translate(-m.size / 2 - pad, -m.size / 2 - pad);
        gc.drawImage(blurred, 0, 0, m.size + pad * 2, m.size + pad * 2); gc.restore();
        gc.save(); gc.beginPath(); gc.arc(m.width / 2, m.width / 2, m.width / 2, 0, Math.PI * 2); gc.clip();
        const ratio = Math.min(m.width / m.image.naturalWidth, m.width / m.image.naturalHeight);
        const iw = m.image.naturalWidth * ratio, ih = m.image.naturalHeight * ratio;
        gc.globalCompositeOperation = "screen"; gc.imageSmoothingQuality = "high";
        gc.drawImage(m.image, (m.width - iw) / 2, (m.width - ih) / 2, iw, ih); gc.restore();
        if (m.outline) {
            gc.strokeStyle = m.outline.color; gc.lineWidth = m.outline.width; gc.beginPath();
            gc.arc(m.width / 2, m.width / 2, m.width / 2 + m.outline.offset + m.outline.width / 2, 0, Math.PI * 2); gc.stroke();
        }
        const frame = canvas(pixels), fc = frame.getContext("2d", { willReadFrequently: false });
        fc.filter = scaleLengths(m.filter, k); fc.drawImage(group, 0, 0);
        release(disc, blurred, group);
        return frame;
    }
    // The glow is radially symmetric: the centre row tells which outer square is fully transparent in both bitmaps.
    function trim(frames) {
        const size = frames[0].width, row = Math.floor(size / 2);
        let first = size;
        for (const frame of frames) {
            const alpha = frame.getContext("2d").getImageData(0, row, size, 1).data;
            for (let x = 0; x < first; x++) if (alpha[x * 4 + 3]) { first = x; break; }
        }
        const inset = Math.max(0, Math.min(first - 1, Math.floor(size / 2) - 1)), kept = size - inset * 2;
        if (inset < 1) return { frames, inset: 0 };
        return { inset, frames: frames.map(frame => {
            const copy = canvas(kept); copy.getContext("2d").drawImage(frame, inset, inset, kept, kept, 0, 0, kept, kept);
            release(frame); return copy;
        }) };
    }
    function bake(m) {
        const cropped = trim(m.states.map(state => bakeFrame(m, state))), k = m.dpr * m.rasterScale;
        const pixels = cropped.frames[0].width, cssSize = pixels / k, cssOffset = -m.margin + cropped.inset / k;
        return { key: m.key, frames: cropped.frames, pixels, cssSize, cssOffset, states: m.states };
    }
    function attach(splash) {
        const moon = splash.querySelector(".alek-opening-moon"), renderer = root.__ALEK_RENDERER__;
        if (!moon || splash.__alekMoonGlow || !renderer?.addTask) return;
        const surface = canvas(2), context = surface.getContext("2d");
        surface.className = "alek-moon-bake"; surface.setAttribute("aria-hidden", "true");
        // Connected from the start: the shared renderer drops tasks whose owner is detached.
        moon.prepend(surface);
        const cache = new Map();
        let current = null, lastWeight = -1, queued = 0, disposed = false, held = false;
        const excluded = () => splash.matches(".alek-opening-draining,.alek-opening-locked,.alek-farewell-final") || !splash.isConnected;
        const draw = () => {
            const aura = moon.querySelector(".alek-opening-moon-aura");
            if (held || !current || !aura || !splash.hasAttribute(ATTR)) return;
            const weight = weightFor(current.states, Number(getComputedStyle(aura).opacity));
            if (Math.abs(weight - lastWeight) < 0.5 / 255) return;
            lastWeight = weight;
            context.globalCompositeOperation = "copy"; context.globalAlpha = 1 - weight; context.drawImage(current.frames[0], 0, 0);
            context.globalCompositeOperation = "lighter"; context.globalAlpha = weight; context.drawImage(current.frames[1], 0, 0);
        };
        const task = renderer.addTask(surface, draw, { fps: 60, enabled: false });
        const show = entry => {
            current = entry; lastWeight = -1;
            if (surface.width !== entry.pixels) surface.width = surface.height = entry.pixels;
            Object.assign(surface.style, { left: `${entry.cssOffset}px`, top: `${entry.cssOffset}px`, width: `${entry.cssSize}px`, height: `${entry.cssSize}px` });
            if (surface.parentNode !== moon) moon.prepend(surface);
            splash.setAttribute(ATTR, ""); draw(); task.setEnabled(true);
        };
        const sync = () => {
            queued = 0;
            splash.removeAttribute(ATTR); task.setEnabled(false);
            if (disposed || excluded()) return;
            let m = null;
            try { m = measure(moon); } catch (_) { m = null; }
            if (!m) return;
            let entry = cache.get(m.key);
            try {
                if (!entry) {
                    entry = bake(m); cache.set(m.key, entry);
                    for (const [key, old] of cache) if (cache.size > 2 && old !== entry) { release(...old.frames); cache.delete(key); }
                }
                if (!disposed && !excluded()) show(entry);
            } catch (error) { console.warn("Ay parıltısı önceden işlenemedi; canlı CSS kullanılıyor.", error); }
        };
        const schedule = () => { if (!queued && !disposed) queued = requestAnimationFrame(sync); };
        const events = ["pointerenter", "pointerleave", "focus", "blur"], image = moon.querySelector("img");
        events.forEach(name => moon.addEventListener(name, schedule));
        image?.addEventListener("load", schedule);
        const classes = new MutationObserver(() => {
            if (excluded()) { splash.removeAttribute(ATTR); task.setEnabled(false); } else schedule();
        });
        classes.observe(splash, { attributes: true, attributeFilter: ["class"] });
        const resize = new ResizeObserver(schedule);
        resize.observe(moon);
        root.addEventListener("resize", schedule);
        splash.__alekMoonGlow = {
            sync, hold: value => { held = Boolean(value); },
            state: () => ({ baked: splash.hasAttribute(ATTR), key: current?.key || null, pixels: current?.pixels || 0 }),
            dispose() {
                disposed = true; cancelAnimationFrame(queued); classes.disconnect(); resize.disconnect(); task.dispose();
                root.removeEventListener("resize", schedule);
                events.forEach(name => moon.removeEventListener(name, schedule)); image?.removeEventListener("load", schedule);
                surface.remove(); release(surface); splash.removeAttribute(ATTR);
                for (const entry of cache.values()) release(...entry.frames);
                cache.clear(); delete splash.__alekMoonGlow;
            },
        };
        Promise.resolve(image?.decode?.()).catch(() => {}).finally(schedule);
    }
    const STYLE = `
.alek-moon-bake{display:none;position:absolute;pointer-events:none;z-index:0}
.alek-cosmic-opening[${ATTR}]:not(.alek-opening-draining,.alek-opening-locked,.alek-farewell-final) .alek-opening-moon{
 filter:none!important;outline-color:transparent!important}
.alek-cosmic-opening[${ATTR}]:not(.alek-opening-draining,.alek-opening-locked,.alek-farewell-final) .alek-moon-bake{display:block}
.alek-cosmic-opening[${ATTR}]:not(.alek-opening-draining,.alek-opening-locked,.alek-farewell-final)
 :is(.alek-opening-moon-aura,.alek-opening-moon img){visibility:hidden!important}`;
    function start() {
        if (!root.document?.body || document.getElementById("alek-moon-glow-style")) return null;
        const style = Object.assign(document.createElement("style"), { id: "alek-moon-glow-style", textContent: STYLE });
        document.head.append(style);
        const observer = new MutationObserver(records => {
            for (const record of records) {
                record.addedNodes.forEach(node => { if (node.nodeType === 1 && node.matches(".alek-cosmic-opening")) attach(node); });
                record.removedNodes.forEach(node => node.__alekMoonGlow?.dispose());
            }
        });
        observer.observe(document.body, { childList: true });
        document.querySelectorAll(".alek-cosmic-opening").forEach(attach);
        return () => { observer.disconnect(); document.querySelectorAll(".alek-cosmic-opening").forEach(n => n.__alekMoonGlow?.dispose()); style.remove(); };
    }
    root.AlekrythaeMoonGlow = Object.freeze({ start, attach, measure, auraStates, weightFor, parseRadialLayers, premultipliedStops,
        scaleLengths, shadowReach, scaleOf });
    const app = root.Alekrythae;
    if (app?.registerModule) app.registerModule({
        id: "application.moon-glow", order: 17,
        async start() { this.stopGlow = start(); },
        async stop() { this.stopGlow?.(); this.stopGlow = null; },
    });
})(typeof window === "undefined" ? globalThis : window);
