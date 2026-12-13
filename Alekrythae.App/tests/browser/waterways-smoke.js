(async function () {
    "use strict";
    const checks = [], errors = [], scenes = [];
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const assert = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
    const wait = async (condition, name) => {
        const end = performance.now() + 120000;
        while (!condition()) { if (performance.now() > end) throw Error(name); await delay(30); }
    };
    const capture = async name => {
        window.__nativePreviewResult = null;
        window.__nativePreviewRequest = { name, width: 1280, height: 800 };
        await wait(() => window.__nativePreviewResult?.name === name && window.__nativePreviewResult.ok, name);
    };
    window.addEventListener("error", e => errors.push(String(e.error?.stack || e.message)));
    window.addEventListener("unhandledrejection", e => errors.push(String(e.reason?.stack || e.reason)));
    let host, renderer;
    try {
        await wait(() => window.__ALEK_ORCHESTRATOR__?.status.phase === "running", "JOA boot");
        document.querySelector(".alek-opening-moon")?.click(); await delay(2200);
        const NS = window.AlekrythaeWorldMap, seed = 2;
        const settings = NS.GenerationSettings.normalize({ topographyVersion: 1 }, seed);
        const geography = NS.PlanetaryGeography.create(settings), spawn = geography.spawn(seed);
        const originalLand = geography.field(seed, spawn.x, spawn.z).score;
        host = document.createElement("section"); host.className = "joa-world-shell";
        host.style.zIndex = 2147483647;
        host.innerHTML = '<header class="joa-topbar"><div class="joa-brand"><strong>ALEK’RYTHAE</strong></div>' +
            '<div class="joa-title"><strong>Journey of Adventurer</strong><small>Akarsu ve havza ağı · Gerçek dünya</small></div></header>' +
            '<div class="joa-stage"><svg class="joa-vector-terrain"></svg><canvas class="joa-map-canvas"></canvas></div>';
        document.body.append(host);
        renderer = new NS.VectorDiscoveryRenderer(host.querySelector("canvas"), {
            seed, generatorVersion: 220, appearanceVersion: 220, loreVersion: 19, generationSettings: settings,
            layerKey: "surface", displaySettings: { sharpness: 100 }, getDiscoveryRegions: () => null,
            getEnvironmentClock: () => ({ seconds: 0, hourSeconds: 5760, daySeconds: 207360, yearSeconds: 119439360 }),
            camera: { targetX: spawn.x, targetZ: spawn.z, distance: 500000, pitchDeg: 80, headingDeg: 25 },
        });
        renderer.setLayer("surface"); renderer.draw();
        const settled = () => renderer.surface3d.active && renderer.streaming.settled &&
            !renderer.terrainScheduler.pendingView && !renderer.needsFrame && !renderer.frame;
        const daylight = async name => {
            const states = [renderer.surface3d.gpu, renderer.surface3d.backdrop.gpu].map(gpu => ({
                environment: gpu.environment, bind: gpu.environment.bind,
                lightAt: gpu.environment.lightAt, enabled: gpu.environment.enabled }));
            for (const state of states) {
                state.environment.bind = function (...args) { this.enabled = false; return state.bind.apply(this, args); };
                state.environment.lightAt = () => 1;
            }
            try { renderer.surface3d.draw(renderer.viewport()); await capture(name); }
            finally {
                for (const state of states) Object.assign(state.environment, {
                    bind: state.bind, lightAt: state.lightAt, enabled: state.enabled });
            }
        };
        const snapshot = name => {
            const surface = renderer.surface3d, model = surface.model, coarse = surface.backdrop.model;
            const lines = renderer.streaming.detailGrid?.waterLines || [];
            const broad = renderer.streaming.coarseGrid?.waterLines || [];
            const widths = lines.map(line => Math.max(line.widthA, line.widthB));
            const metric = { name, camera: { ...renderer.camera }, lines: lines.length,
                sources: new Set(lines.map(line => line.sourceId)).size,
                kinds: [...new Set(lines.map(line => line.kind))],
                minWidthM: widths.length ? Math.min(...widths) : 0, maxWidthM: widths.length ? Math.max(...widths) : 0,
                navigable: lines.filter(line => line.navigable).length, backdropLines: broad.length,
                detailWaterVertices: model.waterPositions?.length / 10 || 0,
                backdropWaterVertices: coarse.waterPositions?.length / 10 || 0,
                physicalIndices: model.waterPhysicalIndexCount, traces: model.waterCartographicCount,
                cascades: model.waterCascadeCount, vertices: model.elevations.length,
                step: Math.max(model.stepX, model.stepZ), lakeCells: renderer.streaming.detailGrid?.waterLakeCells };
            scenes.push(metric);
            assert(surface.gpu.gl.getError() === surface.gpu.gl.NO_ERROR, name + " GPU draw succeeds");
            assert(lines.every(line => line.levelA >= line.levelB - .001), name + " water never climbs downstream");
            return { metric, lines };
        };
        await wait(settled, "continental stream and water enrichment");
        const continental = snapshot("continental");
        assert(continental.metric.sources > 8, "previously dry spawn has branching regional waterways");
        assert(continental.metric.backdropWaterVertices > 0, "surrounding terrain retains the water network");
        renderer.surface3d.draw(renderer.viewport()); await capture("waterways-real-continental.png");
        renderer.adoptCamera({ ...renderer.camera, distance: 120000, pitchDeg: 90, headingDeg: 0, elevationM: undefined });
        renderer.invalidate(); await wait(settled, "regional water network");
        const regional = snapshot("regional");
        assert(regional.metric.sources > 12, "land interiors contain tributaries away from old mainstems");
        assert(regional.metric.maxWidthM > regional.metric.minWidthM * 3, "river and stream widths vary substantially");
        renderer.surface3d.draw(renderer.viewport()); await capture("waterways-real-regional.png");
        const reach = [...regional.lines].filter(line => line.kind !== "wetland" && line.widthA >= 5)
            .sort((a, b) => Math.hypot(a.a.x - spawn.x, a.a.z - spawn.z) - Math.hypot(b.a.x - spawn.x, b.a.z - spawn.z))[0];
        assert(reach, "a nearby real waterway is available for close inspection");
        const target = { x: (reach.a.x + reach.b.x) / 2, z: (reach.a.z + reach.b.z) / 2 };
        renderer.focusLocalPoint(target.x, target.z, 2600); renderer.setOrbit({ pitchDeg: 55, headingDeg: 20 });
        await wait(settled, "nearby physical stream");
        snapshot("close"); renderer.surface3d.draw(renderer.viewport()); await capture("waterways-real-close.png");
        assert(geography.field(seed, spawn.x, spawn.z).score === originalLand, "coast and canonical land identity are preserved");
        await daylight("waterways-real-close-daylight-diagnostic.png");
        renderer.adoptCamera({ ...renderer.camera, targetX: -4191205371.673953, targetZ: -895816864.2618744,
            distance: 100000, pitchDeg: 78, headingDeg: 20, elevationM: undefined });
        renderer.invalidate(); await wait(settled, "coastal lakes and navigation channels");
        const coastal = snapshot("coastal-lowland");
        assert(coastal.lines.some(line => line.kind === "canal"), "actual lowland terrain contains suitable connection canals");
        assert(coastal.metric.navigable > 0, "actual lowland channels include navigable width, depth and grade");
        renderer.surface3d.draw(renderer.viewport()); await capture("waterways-real-coastal-lakes-canals.png");
        await daylight("waterways-real-coastal-lakes-canals-daylight-diagnostic.png");
        renderer.dispose(); renderer = null;
        scenes.push(await window.__auditWaterConnections(host, assert, capture));
        scenes.push(await window.__auditWaterfall(host, assert, capture));
        assert(errors.length === 0, "no runtime errors");
        await window.__alekWriteJson("waterways-result.json", { ok: true, checks, errors, scenes });
    } catch (error) {
        await window.__alekWriteJson("waterways-result.json", { ok: false, checks, errors, scenes,
            error: String(error.stack || error), camera: renderer?.camera, settled: renderer?.streaming.settled });
    } finally {
        renderer?.dispose(); host?.remove(); window.__alekAPI("app.exit", {});
    }
})();
