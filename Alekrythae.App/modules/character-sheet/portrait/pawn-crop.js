(function (root) {
    "use strict";
    const bounded = (value, low, high, fallback) =>
        Number.isFinite(Number(value)) ? Math.max(low, Math.min(high, Number(value))) : fallback;
    function normalize(value) {
        const source = value && typeof value === "object" ? value : {};
        return { x: bounded(source.x, 0, 100, 50), y: bounded(source.y, 0, 100, 50),
            scale: bounded(source.scale, 1, 4, 1) };
    }
    function style(value) {
        const { x, y, scale } = normalize(value);
        return `--crop-x:${x}%;--crop-y:${y}%;--crop-scale:${scale};` +
            `--crop-left:${(1 - scale) * x}%;--crop-top:${(1 - scale) * y}%`;
    }
    function drag(start, dx, dy, box, image) {
        const crop = normalize(start), aspect = image.width / image.height || 1;
        const overflowX = box.width * (crop.scale * Math.max(1, aspect) - 1);
        const overflowY = box.height * (crop.scale * Math.max(1, 1 / aspect) - 1);
        return normalize({ ...crop,
            x: overflowX > .01 ? crop.x - dx / overflowX * 100 : crop.x,
            y: overflowY > .01 ? crop.y - dy / overflowY * 100 : crop.y });
    }
    root.AlekrythaePawnCrop = Object.freeze({ normalize, style, drag });
})(window);
