// Visual review gallery: the same real seed at POV, 24 km, 240 km and explicit
// overview scales. It only captures frames and plain counts; screenshots need review.
window.__runVistaGallery = async function (c, bridge, key, assert, delay, wait, capture, metrics, checks, errors) {
    const r = c.renderer, ready = () => window.__povTerrainReady(r);
    const evidence = metrics.vista = { seed: Number(window.__povWorldSeed) || 41, shots: [] };
    const water = () => {
        const model = r.surface3d.model, backdrop = r.surface3d.backdrop.model, grid = r.streaming.detailGrid;
        return { fineWaterTriangles: (model?.waterIndices?.length || 0) / 3,
            coarseWaterTriangles: (backdrop?.waterIndices?.length || 0) / 3,
            physicalLines: model?.physicalWaterLines?.length || 0,
            segments: grid?.windowBasin?.segments?.length ?? null, inflows: grid?.windowBasin?.stats?.inflows ?? null,
            canals: (grid?.waterBasins || []).flatMap(b => b?.segments || []).filter(s => s.canalNetworkVersion).length,
            coarseCanals: (r.streaming.coarseGrid?.waterBasins || []).flatMap(b => b?.segments || []).filter(s => s.canalNetworkVersion).length,
            canalLines: r.surface3d.groundModels().reduce((n, m) => n + (m.logicalWaterLines || []).filter(l => l.canalVersion).length, 0),
            troughCells: r.surface3d.groundModels().reduce((n, m) => n + (m.troughCells || 0), 0),
            islands: r.surface3d.islands?.count ?? null,
            forestHeld: !!r.surface3d.forestHold, trees: model?.forest?.count || 0 };
    };
    const shot = async (name, settle) => {
        await wait(ready, settle);
        await delay(600);
        await wait(ready, settle + " (stable)");
        evidence.shots.push({ name, camera: { ...r.camera }, water: water() });
        await capture(name);
    };
    await capture("vista-pov-start.png");
    const povEntity = c.pov.running ? c.pov.entity : null;
    if (c.pov.running) await window.__vistaPovFeatures(c, r, key, delay, wait, ready, capture, evidence);
    if (c.pov.running) { await key("keydown", "KeyP"); await key("keyup", "KeyP"); }
    await wait(ready, "map after POV");
    const focus = { targetX: r.camera.targetX, targetZ: r.camera.targetZ };
    const mode = async size => {
        const node = c.overlay.querySelector('[data-window-mode="' + size + '"]');
        assert(node, "window mode " + size + " exists");
        node.click();
    };
    await mode(24000);
    for (const [distance, pitch] of [[30000, 90], [14000, 45], [5000, 30]]) {
        Object.assign(r.camera, focus, { distance, pitchDeg: pitch, headingDeg: 0, worldOverview: false }); r.invalidate();
        await shot("vista-24km-" + distance + "m-p" + pitch + ".png", "24 km view " + distance);
    }
    await window.__vistaRiver(r, focus, shot, "24km", 2500);
    // Canal diagnosis: what the network yields for the grids actually published here.
    try {
        const NSW = window.AlekrythaeWorldMap, grids = { coarse: r.streaming.coarseGrid, context: r.streaming.contextGrid, detail: r.streaming.detailGrid };
        evidence.canalProbe = { geography: !!r.generator?.model?.geography, layer: r.generator?.layerKey };
        for (const [name, grid] of Object.entries(grids)) {
            const f = grid?.reliefField;
            evidence.canalProbe[name] = f ? { span: (f.width - 1) * f.stepX, basins: (grid.waterBasins || []).length,
                ids: (grid.waterBasins || []).map(b => String(b?.id || "").slice(0, 40)),
                direct: NSW.CanalNetwork.basins(r.generator, grid).flatMap(b => b.segments).length } : null;
        }
    } catch (error) { evidence.canalProbe = { error: String(error) }; }
    // A trade canal close up (map, then oblique), if the 24 km window holds one.
    const canal = (r.streaming.detailGrid?.waterBasins || []).flatMap(b => b?.segments || []).find(s => s.canalNetworkVersion);
    evidence.canal = canal ? { id: canal.id, lengthM: canal.length, widthM: canal.widthM, depthM: canal.depthM } : null;
    if (canal) {
        const mid = canal.worldPath[Math.floor(canal.worldPath.length / 2)];
        for (const [distance, pitch] of [[4000, 90], [2500, 35]]) {
            Object.assign(r.camera, { targetX: mid.x, targetZ: mid.z, distance, pitchDeg: pitch, headingDeg: 20, worldOverview: false }); r.invalidate();
            await shot("vista-canal-" + distance + "m-p" + pitch + ".png", "canal view " + distance);
        }
    }
    await mode(240000);
    for (const [distance, pitch] of [[300000, 90], [90000, 50]]) {
        Object.assign(r.camera, focus, { distance, pitchDeg: pitch, headingDeg: 0, worldOverview: false }); r.invalidate();
        await shot("vista-240km-" + distance + "m-p" + pitch + ".png", "240 km view " + distance);
    }
    await window.__vistaRiver(r, focus, shot, "240km", 9000);
    // Ship canals are ~36 km apart: in 240 km mode show the one nearest the focus, close up.
    const ships = (r.streaming.coarseGrid?.waterBasins || []).flatMap(b => b?.segments || []).filter(s => s.canalNetworkVersion && s.worldPath?.length > 1);
    const nearest = ships.map(s => ({ s, p: s.worldPath[Math.floor(s.worldPath.length / 2)] }))
        .sort((a, b) => Math.hypot(a.p.x - focus.targetX, a.p.z - focus.targetZ) - Math.hypot(b.p.x - focus.targetX, b.p.z - focus.targetZ))[0];
    evidence.canal240 = nearest ? { count: ships.length, distanceKm: Math.hypot(nearest.p.x - focus.targetX, nearest.p.z - focus.targetZ) / 1000,
        levels: [...new Set(nearest.s.waterProfileM.map(v => Math.round(v)))].slice(0, 8) } : { count: 0 };
    if (nearest) {
        Object.assign(r.camera, { targetX: nearest.p.x, targetZ: nearest.p.z, distance: 7000, pitchDeg: 35, headingDeg: 20, worldOverview: false });
        r.invalidate();
        await shot("vista-canal-240km.png", "canal 240 km");
        Object.assign(r.camera, focus);
    }
    for (const distance of [700000, 3000000, 9000000]) {
        Object.assign(r.camera, focus, { distance, pitchDeg: 90, headingDeg: 0, worldOverview: true }); r.invalidate();
        await shot("vista-overview-" + distance / 1000 + "km.png", "overview " + distance);
    }
    Object.assign(r.camera, focus, { distance: 30000, pitchDeg: 90, worldOverview: false }); r.invalidate();
    await mode(24000);
    await wait(ready, "back to 24 km");
    if (povEntity) await window.__vistaCave(c, r, povEntity, key, delay, wait, ready, capture, evidence);
    assert(errors.length === 0, "vista gallery has no runtime errors");
    await window.__alekWriteJson("pov-result.json", { ok: true, checks, errors, metrics });
    return evidence;
};

// A low oblique look along the widest drawn river of the finest level: is it in a valley?
window.__vistaRiver = async function (r, focus, shot, label, distance) {
    const model = r.surface3d.model, lines = (model?.logicalWaterLines || []).filter(l => !l.canalVersion);
    const line = lines.sort((a, b) => Math.max(b.widthA, b.widthB) - Math.max(a.widthA, a.widthB))[0];
    if (!line) return;
    const x = (line.a.x + line.b.x) / 2, z = (line.a.z + line.b.z) / 2;
    const heading = Math.atan2(-(line.b.x - line.a.x), -(line.b.z - line.a.z)) * 180 / Math.PI + 35;
    Object.assign(r.camera, { targetX: x, targetZ: z, distance, pitchDeg: 22, headingDeg: (heading + 360) % 360, worldOverview: false });
    r.invalidate();
    await shot("vista-river-" + label + ".png", "river view " + label);
    Object.assign(r.camera, focus, { headingDeg: 0 });
};
// 2026-11-07 POV features in the real window: human-scale ground at the feet, a banked
// Süpermen turn, and a closed Kanat falling ballistically.
window.__vistaPovFeatures = async function (c, r, key, delay, wait, ready, capture, evidence) {
    r.camera.lookPitchDeg = -38; await delay(1200); await capture("vista-pov-ground.png");
    r.camera.lookPitchDeg = 2;
    c.pov.walkEffort = 4;
    c.pov.setSuperman(true);
    await key("keydown", "KeyW"); await delay(1800);
    await key("keydown", "KeyD"); await delay(1000);
    evidence.superman = { bankDeg: c.pov.body.bankDeg, rollDeg: r.camera.rollDeg, flying: !!c.pov.body.flying,
        speed: Math.hypot(c.pov.body.vx || 0, c.pov.body.vy || 0, c.pov.body.vz || 0), y: c.pov.body.y };
    await capture("vista-pov-superman-bank.png");
    await key("keyup", "KeyD"); await key("keyup", "KeyW");
    // Racing ahead of streaming: 18 km forward in one frame. The unloaded part must be fog.
    const heading = (r.camera.headingDeg || 0) * Math.PI / 180;
    Object.assign(c.pov.body, { x: c.pov.body.x - Math.sin(heading) * 18000, z: c.pov.body.z - Math.cos(heading) * 18000,
        y: c.pov.body.y + 400, vx: 0, vy: 0, vz: 0 });
    await delay(250); await capture("vista-pov-unloaded.png");
    await wait(ready, "streaming caught up"); await delay(800); await capture("vista-pov-caught-up.png");
    // Yerküre's floating islands: hover under the nearest one, then stand on its top.
    const F = window.AlekrythaeWorldMap.FloatingIslands, b = c.pov.body;
    const isle = F?.near(r.generator, b.x - 150000, b.z - 150000, b.x + 150000, b.z + 150000)
        .sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
    if (isle) {
        const under = F.at(r.generator, isle.x, isle.z);
        Object.assign(c.pov.body, { x: isle.x + isle.radius * 2.2, z: isle.z, y: under.bottom - isle.radius * .6, vx: 0, vy: 0, vz: 0 });
        r.camera.headingDeg = 90; r.camera.lookPitchDeg = 24;
        await delay(1500); await capture("vista-pov-island-below.png");
        Object.assign(c.pov.body, { x: isle.x, z: isle.z, y: under.top + 3, vx: 0, vy: 0, vz: 0 });
        c.pov.toggleWings(); await delay(1500);
        r.camera.lookPitchDeg = -6;
        evidence.island = { radiusM: isle.radius, altitudeM: isle.altitude, topM: under.top, bodyY: c.pov.body.y,
            grounded: !!c.pov.body.grounded, onIsland: !!c.pov.support?.model?.island };
        await delay(800); await capture("vista-pov-island-top.png");
        c.pov.toggleWings();
    }
    c.pov.toggleWings(); await delay(700);
    evidence.fall = { flying: !!c.pov.body.flying, grounded: !!c.pov.body.grounded, vy: c.pov.body.vy };
    c.pov.walkEffort = 1;
};
// Yeraltı POV: a rock roof and cave darkness instead of sky.
window.__vistaCave = async function (c, r, entity, key, delay, wait, ready, capture, evidence) {
    await c.switchLayer("underground");
    await wait(ready, "underground map");
    if (!c.pov.start(entity, { headingDeg: 30, lookPitchDeg: 14 })) { evidence.cave = { started: false }; await c.switchLayer("surface"); return; }
    await wait(ready, "underground POV"); await delay(1500);
    const roof = window.AlekrythaeWorldMap.CaveRoof?.at(r, c.pov.body.x, c.pov.body.z);
    evidence.cave = { started: true, cave: !!r.camera.cave, floorY: c.pov.body.y, roofY: roof, clearanceM: roof - c.pov.body.y };
    await capture("vista-pov-underground.png");
    r.camera.lookPitchDeg = 45; await delay(900); await capture("vista-pov-underground-up.png");
    await key("keydown", "KeyP"); await key("keyup", "KeyP");
    await c.switchLayer("surface");
    await wait(ready, "surface again");
};
