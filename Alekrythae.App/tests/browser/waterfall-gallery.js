window.__auditWaterfall = async function (host, assert, capture) {
    "use strict";
    const NS = window.AlekrythaeWorldMap, canvas = host.querySelector("canvas"), svg = host.querySelector("svg");
    const finish = it => { let r; do { r = it.next(); } while (!r.done); return r.value; };
    const camera = { pitchDeg: 35, headingDeg: 90, elevationM: 40 };
    host.querySelector(".joa-title small").textContent = "Sentetik eşik · Şelale perdesi";
    const surface = new NS.Terrain3DSurface(canvas, svg, () => camera, () => {});
    try {
        const width = 97, height = 65, elevation = new Float32Array(width * height);
        for (let z = 0; z < height; z++) for (let x = 0; x < width; x++) elevation[z * width + x] = x < width / 2 ? 80 : 0;
        const line = (a, b, levelA, levelB, kind = "river") => ({ a: { x: a, z: 0 }, b: { x: b, z: 0 },
            widthA: 65, widthB: 65, levelA, levelB, depthA: 6, depthB: 6, kind,
            sourceId: "synthetic:" + kind, maxCarveM: 84, navigable: kind === "river" });
        const grid = { minWorldX: -1500, minWorldZ: -1000, columns: width - 1, rows: height - 1,
            worldStep: 3000 / (width - 1), cellWidth: 3000 / (width - 1), cellHeight: 2000 / (height - 1),
            layerKey: "surface", renderMode: "physical-3d", samples: [],
            reliefField: { width, height, stepX: 3000 / (width - 1), stepZ: 2000 / (height - 1),
                elevation, baseElevation: elevation.slice(), signal: new Float32Array(width * height).fill(1) },
            waterLines: [line(-1300, -2, 80, 80), line(-2, 2, 80, 0, "waterfall"), line(2, 1300, 0, 0)] };
        const model = finish(new NS.HeightMesh(grid).build());
        assert(surface.ensure(), "waterfall GPU is available");
        const material = { width: 2, height: 2, pixels: new Uint8Array([76, 116, 67, 255, 76, 116, 67, 255,
            76, 116, 67, 255, 76, 116, 67, 255]) };
        surface.gpu.upload(model, material); surface.model = model;
        const rect = host.querySelector(".joa-stage").getBoundingClientRect();
        const view = { width: rect.width, height: rect.height, centerX: 0, centerZ: 0, scale: 1.1, pitchDeg: 35,
            headingDeg: 90, elevationM: 40, minX: -1500, maxX: 1500, minZ: -1000, maxZ: 1000 };
        surface.draw(view);
        assert(model.waterPositions.length > 120, "waterfall includes actual additional cascade geometry");
        assert(model.waterCascadeCount > 0, "waterfall contains a vertical water curtain");
        const gl = surface.gpu.gl, pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        assert(gl.getError() === gl.NO_ERROR, "waterfall sheets draw through the shared water GPU pass");
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let visibleWater = 0;
        for (let i = 0; i < pixels.length; i += 4)
            if (pixels[i] > 30 && pixels[i + 1] > pixels[i] * 1.03 && pixels[i + 2] > pixels[i] * 1.05) visibleWater++;
        await capture("waterways-cascade-synthetic.png");
        assert(visibleWater > 100, "waterfall has visible blue/white water pixels rather than hidden geometry");
        return { name: "synthetic-waterfall", vertices: model.waterPositions.length / 10,
            cascades: model.waterCascadeCount, visibleWaterPixels: visibleWater };
    } finally { surface.dispose(); }
};
