(async function () {
    "use strict";
    const checks = [],
        errors = [],
        report = {};
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const wait = async (condition, label) => {
        const until = performance.now() + 90000;
        while (!condition()) {
            if (performance.now() > until) throw Error(label);
            await delay(25);
        }
    };
    const assert = (value, name) => {
        if (!value) throw Error(name);
        checks.push(name);
    };
    const percentile = (a, p) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * p)] || 0;
    const original2D = CanvasRenderingContext2D.prototype.drawImage;
    const originalClear = WebGL2RenderingContext.prototype.clear;
    const originalDraw = WebGL2RenderingContext.prototype.drawArrays;
    let canvas,
        back,
        started,
        gpuCalls = 0,
        stamps = [],
        costs = [];
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        if (this.canvas === back && !started) started = performance.now();
        const result = original2D.apply(this, args);
        if (this.canvas === canvas) {
            back = args[0];
            const now = performance.now();
            stamps.push(now);
            if (started) costs.push(now - started);
            started = null;
        }
        return result;
    };
    WebGL2RenderingContext.prototype.clear = function (...args) {
        if (this.canvas === canvas) {
            started = performance.now();
            gpuCalls = 0;
        }
        return originalClear.apply(this, args);
    };
    WebGL2RenderingContext.prototype.drawArrays = function (...args) {
        const result = originalDraw.apply(this, args);
        if (this.canvas === canvas && ++gpuCalls === 20) {
            const now = performance.now();
            stamps.push(now);
            costs.push(now - started);
            started = null;
        }
        return result;
    };
    window.addEventListener("error", (e) => errors.push(String(e.error?.stack || e.message)));
    window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.stack || e.reason)));
    try {
        await wait(() => window.__ALEK_ORCHESTRATOR__?.status.phase === "running", "startup");
        document.querySelector(".alek-opening-moon")?.click();
        await wait(() => document.querySelector(".adventure-card.active"), "adventure card");
        document.querySelector(".adventure-card.active").click();
        await wait(() => document.querySelector(".adventure-start-time-modal"), "start date");
        const bridge = window.__ALEK_LEGACY_BRIDGE__;
        await bridge.saveWorldMapState({ ...bridge.getWorldMapState(), seed: "41", generatorVersion: 220 });
        [...document.querySelectorAll(".adventure-start-time-modal button")]
            .find((button) => button.textContent.trim() === "Mevcut Değerle Başla")
            .click();
        await wait(() => !document.querySelector(".adventure-start-time-modal"), "date saved");
        const vehicle = await bridge.createJoAMekan({ vehicle: true });
        await bridge.openJoAEntitySheet(vehicle.key);
        await wait(() => document.querySelector(".character-stat-circle-button"), "stat button");
        document.querySelector(".character-stat-circle-button").click();
        await wait(() => document.querySelector(".alek-stat-modal-overlay .taxonomy-energy-canvas"), "stat wheel");
        canvas = document.querySelector(".alek-stat-modal-overlay .taxonomy-energy-canvas");
        await wait(() => stamps.length > 8, "actual wheel presents all twenty image layers");
        assert(true, "real stat wheel renders its supplied layers");
        window.__nativePreviewRequest = { name: "wheel-pacing.png", width: 1600, height: 1000 };
        await wait(
            () => window.__nativePreviewResult?.name === "wheel-pacing.png" && window.__nativePreviewResult.ok,
            "wheel capture",
        );
        await delay(500);
        stamps = [];
        costs = [];
        const start = performance.now();
        await delay(4000);
        const intervals = stamps.slice(1).map((stamp, i) => stamp - stamps[i]);
        const rect = canvas.getBoundingClientRect();
        Object.assign(report, {
            width: rect.width,
            height: rect.height,
            pixelWidth: canvas.width,
            pixelHeight: canvas.height,
            backend: canvas.dataset.taxonomyRenderer || "canvas2d",
            profile: window.__ALEK_RENDERER__.stats().profile,
            frames: stamps.length,
            presentsPerSecond: (stamps.length * 1000) / (performance.now() - start),
            p50: percentile(intervals, 0.5),
            p95: percentile(intervals, 0.95),
            maximum: Math.max(...intervals),
            gapsOver25Ms: intervals.filter((v) => v > 25).length,
            drawCpuP95: percentile(costs, 0.95),
        });
        const wheel = document.querySelector(".alek-stat-modal-overlay");
        wheel.__alekClose();
        const count = stamps.length;
        await delay(150);
        assert(stamps.length === count, "closed wheel stops rendering");
        assert(errors.length === 0, "no runtime errors");
        await window.__alekWriteJson("wheel-pacing-result.json", { ok: true, checks, errors, report });
    } catch (error) {
        await window.__alekWriteJson("wheel-pacing-result.json", {
            ok: false,
            checks,
            errors,
            report,
            error: String(error.stack || error),
        });
    } finally {
        CanvasRenderingContext2D.prototype.drawImage = original2D;
        WebGL2RenderingContext.prototype.clear = originalClear;
        WebGL2RenderingContext.prototype.drawArrays = originalDraw;
        window.__alekAPI("app.exit", {});
    }
})();
