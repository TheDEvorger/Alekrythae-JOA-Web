"use strict";
function meshFixture(NS, elevations = [0, 0.4, 0.2, 0.2, 1, 0.6, 0.45, 0.15, 0.25], origin = 0) {
    const model = new NS.HeightMesh({
        columns: 2,
        rows: 2,
        minWorldX: origin,
        minWorldZ: -origin,
        worldStep: 100,
        samples: Array.from({ length: 9 }, () => ({})),
        reliefField: { width: 3, height: 3, stepX: 100, stepZ: 100, elevation: elevations, signal: Array(9).fill(1) },
    });
    for (const _ of model.build()) {
    }
    return model;
}
module.exports = { meshFixture };
