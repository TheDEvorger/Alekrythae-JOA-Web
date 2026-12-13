(function () {
    "use strict";
    window.__qualityWaterProbe = async function (c, assert, capture) {
        const surface = c.renderer.surface3d,
            view = c.renderer.lastView,
            regions = surface.vision();
        const pairs = [
            [surface.gpu, surface.model],
            [surface.backdrop.gpu, surface.backdrop.model],
        ];
        const gl = surface.gpu.gl,
            enabled = pairs.map(([gpu]) => gpu.environment.enabled);
        const read = () => {
            const bytes = new Uint8Array(64 * 64 * 4);
            gl.readPixels(
                Math.floor(gl.drawingBufferWidth / 2) - 32,
                Math.floor(gl.drawingBufferHeight / 2) - 32,
                64,
                64,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                bytes,
            );
            return bytes;
        };
        pairs.forEach(([gpu]) => {
            gpu.environment.enabled = false;
        });
        // Freeze time for the geometry comparison so waves cannot change between the two draws.
        const time = performance.now() / 1000;
        const frozen = (gpu, draw) => {
            const original = gpu.gl.uniform1f;
            gpu.gl.uniform1f = (location, value) =>
                original.call(gpu.gl, location, location === gpu.uniforms.u_time ? time : value);
            try {
                draw();
            } finally {
                gpu.gl.uniform1f = original;
            }
        };
        // Reading a single common world location must not depend on the mesh's local unit.
        frozen(surface.gpu, () => surface.draw(view));
        const fine = read();
        frozen(surface.backdrop.gpu, () => surface.backdrop.gpu.draw(view, regions));
        const coarse = read();
        let seam = 0;
        for (let i = 0; i < fine.length; i++) if (i % 4 !== 3) seam = Math.max(seam, Math.abs(fine[i] - coarse[i]));
        await window.__alekWriteJson("water-lod-debug.json", {
            seam,
            fine: [...fine.slice(0, 16)],
            coarse: [...coarse.slice(0, 16)],
            units: pairs.map(([, m]) => m.unit),
            physical: pairs.map(([, m]) => m.physicalLighting),
            error: gl.getError(),
        });
        assert(seam <= 3, "flat ocean shading agrees across coarse and fine local coordinate systems: " + seam);
        const originals = pairs.map(([, model]) => model.positions);
        try {
            pairs.forEach(([gpu, model]) => {
                model.positions = new Float32Array(model.positions);
                for (let i = 0; i < model.positions.length / 10; i++)
                    if (model.positions[i * 10 + 9] > 0.5) model.positions[i * 10 + 8] = 30 / 2000;
                gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vertices);
                gl.bufferData(gl.ARRAY_BUFFER, model.positions, gl.STATIC_DRAW);
            });
            surface.draw(view);
            await capture("quality-shallow-water-synthetic.png");
            assert(gl.getError() === gl.NO_ERROR, "30 metre synthetic sea compiles and draws without GL errors");
        } finally {
            pairs.forEach(([gpu, model], i) => {
                model.positions = originals[i];
                gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vertices);
                gl.bufferData(gl.ARRAY_BUFFER, model.positions, gl.STATIC_DRAW);
                gpu.environment.enabled = enabled[i];
            });
            surface.draw(view);
        }
        return { maximumLodDifference: seam, syntheticDepthM: 30 };
    };
})();
