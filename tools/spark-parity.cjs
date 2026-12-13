"use strict";
// Sprite sparks (spark-sprites.js) against the original per-spark gradient strokes and arcs, in the real private host.
// The same seeded particles are mounted twice (original path / sprite path) and drawn on the same frame.
// Usage: node tools/spark-parity.cjs [--out artifacts/basic-gpu-survey/spark-parity]
const fs = require("node:fs"), path = require("node:path");
const { launch } = require("./native-host.cjs"), { toSurface } = require("./basic-surfaces.cjs");
const argument = name => process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const out = path.resolve(__dirname, "..", argument("--out") || "artifacts/basic-gpu-survey/spark-parity");
const COMPARE = `async (direction, seed, times) => {
    const prng = s => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909), s ^= s >>> 16) >>> 0) / 4294967296;
    const random = Math.random, sprites = window.AlekrythaeSparkSprites, results = [];
    document.querySelector('.alek-opening-spark-field')?.style.setProperty('visibility', 'hidden');
    const mount = withSprites => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:transparent';
        document.body.append(host);
        Math.random = prng(seed); window.AlekrythaeSparkSprites = withSprites ? sprites : undefined;
        const controller = window.__ALEK_RENDERER__.mountOpeningSparks(host, { count: 240, direction });
        Math.random = random; window.AlekrythaeSparkSprites = sprites;
        return { host, controller, canvas: host.querySelector('canvas') };
    };
    const original = mount(false), sprite = mount(true);
    for (const t of times) {
        // Both tasks share one renderer frame (same rAF time), so both canvases always hold the same moment.
        await new Promise(r => setTimeout(r, t));
        const read = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        const a = read(original.canvas), b = read(sprite.canvas);
        let differ = 0, over8 = 0, over32 = 0, max = 0, sumA = 0, sumB = 0, blurDiff = 0;
        const w = original.canvas.width, h = original.canvas.height, k = 4, bw = Math.floor(w / k), bh = Math.floor(h / k);
        const blockA = new Float64Array(bw * bh), blockB = new Float64Array(bw * bh);
        for (let i = 0; i < a.length; i += 4) {
            const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3]));
            if (d) differ++; if (d > 8) over8++; if (d > 32) over32++; if (d > max) max = d;
            // getImageData is unpremultiplied: weight colour by alpha to measure emitted light.
            const la = (a[i] + a[i + 1] + a[i + 2]) * a[i + 3] / 255, lb = (b[i] + b[i + 1] + b[i + 2]) * b[i + 3] / 255; sumA += la; sumB += lb;
            const p = i / 4, x = p % w, y = (p - x) / w, cell = Math.min(bh - 1, Math.floor(y / k)) * bw + Math.min(bw - 1, Math.floor(x / k));
            blockA[cell] += la; blockB[cell] += lb;
        }
        for (let i = 0; i < blockA.length; i++) blurDiff = Math.max(blurDiff, Math.abs(blockA[i] - blockB[i]) / (3 * k * k));
        results.push({ t, pixels: a.length / 4, differ, over8, over32, max, energyRatio: sumB / Math.max(1, sumA), blockMaxDiff: blurDiff,
            originalPng: original.canvas.toDataURL('image/png'), spritePng: sprite.canvas.toDataURL('image/png') });
    }
    original.controller.dispose(); sprite.controller.dispose(); original.host.remove(); sprite.host.remove();
    return results;
}`;
async function run() {
    fs.mkdirSync(out, { recursive: true });
    const host = await launch({ timeoutSeconds: 300 }), report = { date: new Date().toISOString(), method: "Seeded particles mounted twice; " +
        "both drawn in the same renderer frame; differences per pixel (max unpremultiplied channel incl. alpha) and in 4x4 blocks " +
        "(mean premultiplied light, 0-255).", cases: [] };
    try {
        await toSurface(host, "opening");
        for (const [direction, seed] of [["outward", 7], ["outward", 1234], ["inward", 99]]) {
            const results = await host.evaluate(`(${COMPARE})(${JSON.stringify(direction)}, ${seed}, [400, 777, 1311])`);
            results.forEach((result, index) => {
                const { originalPng, spritePng, ...summary } = result;
                if (index === 0) {
                    fs.writeFileSync(path.join(out, `${direction}-${seed}-original.png`), Buffer.from(originalPng.split(",")[1], "base64"));
                    fs.writeFileSync(path.join(out, `${direction}-${seed}-sprite.png`), Buffer.from(spritePng.split(",")[1], "base64"));
                }
                report.cases.push({ direction, seed, ...summary });
                console.log(direction, seed, JSON.stringify(summary));
            });
        }
        report.errors = await host.evaluate("window.__basicErrors");
    } catch (error) { report.error = String(error.stack || error); console.error(report.error); process.exitCode = 1; }
    finally { await host.close({ exitThroughFarewell: false }).catch(() => false); }
    fs.writeFileSync(path.join(out, "spark-parity.json"), JSON.stringify(report, null, 2));
}
run();
