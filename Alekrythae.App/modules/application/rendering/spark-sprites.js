(function (root) {
    "use strict";
    // Opening/farewell sparks. Each of the 240 sparks drew a gradient stroke and two arcs: 720 separately shaded GPU
    // draws per frame (~10 % of an HD 530 on its own). The same shapes now come from one sprite atlas, which the canvas
    // batches into a few draws:
    // - the trail: one gradient strip per colour. These strokes are 0.55-0.9 px wide; the canvas draws such thin lines
    //   as 1 px anti-aliased lines with alpha × width, which a bilinear 1 px strip with that alpha reproduces;
    // - the glow, core and impact discs: anti-aliased discs drawn by the same arc fill in radius steps of 8 %.
    const STRIP = 128, STEP = 1.08, MIN_RADIUS = 0.3, MAX_RADIUS = 24, PAD = 2;
    const RADII = [];
    for (let r = MIN_RADIUS; r <= MAX_RADIUS * STEP; r *= STEP) RADII.push(r);
    const nearest = radius => {
        const index = Math.round(Math.log(Math.max(MIN_RADIUS, radius) / MIN_RADIUS) / Math.log(STEP));
        return Math.max(0, Math.min(RADII.length - 1, index));
    };
    // Even cells put each disc centre on a pixel corner: tiny anti-aliased arcs centred on a pixel centre come out ~20 %
    // brighter than the average over the random sub-pixel positions of the sparks.
    const cellSize = r => Math.ceil(r) * 2 + PAD * 2;
    const rowWidth = RADII.reduce((sum, r) => sum + cellSize(r), 0);
    const rowHeight = cellSize(RADII.at(-1));
    function create(colors, { document: doc = root.document } = {}) {
        const keys = colors.map(color => color.join(","));
        const discColors = [...new Set([...keys, "245,253,255", "220,250,255"])];
        const atlas = doc.createElement("canvas");
        atlas.width = Math.max(STRIP, rowWidth);
        atlas.height = keys.length * 4 + discColors.length * rowHeight;
        const ctx = atlas.getContext("2d");
        if (!ctx) return null;
        const strips = new Map(), discs = new Map();
        keys.forEach((key, index) => {
            const y = index * 4 + 1;
            const gradient = ctx.createLinearGradient(0, 0, STRIP, 0);
            gradient.addColorStop(0, `rgba(${key},0)`); gradient.addColorStop(0.68, `rgba(${key},0.42)`); gradient.addColorStop(1, "rgba(245,253,255,1)");
            ctx.fillStyle = gradient; ctx.fillRect(0, y, STRIP, 1);
            strips.set(key, y - 1);
        });
        discColors.forEach((key, row) => {
            const top = keys.length * 4 + row * rowHeight, cells = [];
            let left = 0;
            for (const radius of RADII) {
                const size = cellSize(radius), cx = left + size / 2, cy = top + size / 2;
                ctx.fillStyle = `rgb(${key})`; ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.fill();
                cells.push({ cx, cy, half: size / 2, radius });
                left += size;
            }
            discs.set(key, cells);
        });
        const disc = (target, key, x, y, radius, alpha) => {
            if (alpha <= 0) return;
            const cell = discs.get(key)[nearest(radius)], scale = radius / cell.radius, half = cell.half * scale;
            target.globalAlpha = Math.min(1, alpha);
            target.drawImage(atlas, cell.cx - cell.half, cell.cy - cell.half, cell.half * 2, cell.half * 2, x - half, y - half, half * 2, half * 2);
        };
        // Coordinates are CSS pixels; dpr maps them to canvas pixels. The target's composite mode ("lighter") is kept.
        function paint(target, dpr, spark) {
            const key = spark.color.join(","), opacity = spark.opacity, x = spark.x * dpr, y = spark.y * dpr;
            const dx = x - spark.tx * dpr, dy = y - spark.ty * dpr, length = Math.hypot(dx, dy), width = spark.lineWidth * dpr;
            if (!strips.has(key)) return false;
            if (length > 0.01) {
                const across = Math.max(1, width), cos = dx / length, sin = dy / length;
                target.setTransform(cos * length / STRIP, sin * length / STRIP, -sin * across, cos * across, spark.tx * dpr, spark.ty * dpr);
                target.globalAlpha = opacity * Math.min(1, width);
                target.drawImage(atlas, 0, strips.get(key), STRIP, 3, 0, -1.5, STRIP, 3);
            }
            target.setTransform(1, 0, 0, 1, 0, 0);
            disc(target, key, x, y, spark.glowRadius * dpr, opacity * 0.18);
            disc(target, "245,253,255", x, y, spark.coreRadius * dpr, opacity * 0.96);
            if (spark.impact) disc(target, "220,250,255", x, y, spark.impactRadius * dpr, Math.min(0.58, opacity));
            return true;
        }
        return { atlas, paint, dispose() { atlas.width = atlas.height = 0; } };
    }
    root.AlekrythaeSparkSprites = Object.freeze({ create, nearest, radii: RADII, strip: STRIP });
})(typeof window === "undefined" ? globalThis : window);
