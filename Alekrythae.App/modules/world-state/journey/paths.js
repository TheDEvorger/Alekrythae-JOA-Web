(function (root) {
    "use strict";
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const JOA_DEFAULT_SPEED_MPS = 1.4;
    function distance(path) {
        let distance = 0;
        for (let i = 1; i < path.length; i++)
            distance += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
        return distance;
    }
    function prepare(path) {
        const clean = (Array.isArray(path) ? path : []).map((point) => ({
            x: Number(point?.x) || 0,
            z: Number(point?.z) || 0,
            ...point,
        }));
        const cumulative = new Float64Array(Math.max(1, clean.length));
        let total = 0;
        for (let i = 1; i < clean.length; i++) {
            total += Math.hypot(clean[i].x - clean[i - 1].x, clean[i].z - clean[i - 1].z);
            cumulative[i] = total;
        }
        return { path: clean, cumulative, total };
    }
    function at(prepared, fraction) {
        const path = prepared?.path || [],
            cumulative = prepared?.cumulative,
            total = Math.max(0, Number(prepared?.total) || 0);
        if (!path.length) return { point: { x: 0, z: 0 }, index: 0, distance: 0 };
        if (!total || fraction >= 1) {
            const end = path[path.length - 1];
            return { point: end, index: path.length - 1, distance: total };
        }
        const target = total * clamp(fraction, 0, 1);
        let lo = 1,
            hi = path.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (cumulative[mid] < target) lo = mid + 1;
            else hi = mid;
        }
        const i = Math.max(1, lo),
            a = path[i - 1],
            b = path[i],
            start = cumulative[i - 1] || 0,
            segment = Math.max(0, cumulative[i] - start),
            t = segment ? clamp((target - start) / segment, 0, 1) : 1;
        return { point: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, index: i, distance: target };
    }
    function along(path, fraction) {
        const prepared = prepare(path),
            along = at(prepared, fraction);
        return {
            point: along.point,
            traveledPath: [along.point],
            remainingPath: [along.point],
            distance: along.distance,
        };
    }
    function display(path, maxPoints = 700) {
        if (!Array.isArray(path) || path.length <= maxPoints) return path || [];
        const out = [path[0]],
            step = (path.length - 1) / (maxPoints - 1);
        for (let i = 1; i < maxPoints - 1; i++) out.push(path[Math.min(path.length - 2, Math.round(i * step))]);
        out.push(path[path.length - 1]);
        return out;
    }
    const seconds = (distanceMeters, speedMps) =>
        Math.max(0, Number(distanceMeters) || 0) / Math.max(0.01, Number(speedMps) || JOA_DEFAULT_SPEED_MPS);
    root.AlekrythaeJourneyPaths = Object.freeze({ distance, prepare, at, along, display, seconds });
})(window);
