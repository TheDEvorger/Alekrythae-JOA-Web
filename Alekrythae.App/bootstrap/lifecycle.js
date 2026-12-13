"use strict";
function createAppLifecycle(manifest) {
    const modules = new Map();
    const listeners = new Map();
    const status = {
        phase: "booting",
        startedAt: Date.now(),
        startedModules: [],
        failedModules: [],
        loadedResources: [],
    };
    const eventBus = {
        on(name, handler) {
            if (typeof handler !== "function") return () => {};
            const set = listeners.get(name) || new Set();
            set.add(handler);
            listeners.set(name, set);
            return () => set.delete(handler);
        },
        emit(name, payload) {
            (listeners.get(name) || []).forEach((handler) => {
                try {
                    handler(payload);
                } catch (error) {
                    console.error(`[Alek Event:${name}]`, error);
                }
            });
        },
    };

    const api = {
        manifest,
        status,
        eventBus,
        registerModule(module) {
            if (!module || typeof module.id !== "string" || typeof module.start !== "function")
                throw new Error("Geçersiz Ałek modülü");
            if (modules.has(module.id)) throw new Error(`Modül zaten kayıtlı: ${module.id}`);
            modules.set(module.id, { order: 100, ...module, state: "registered" });
        },
        getModule(id) {
            return modules.get(id) || null;
        },
        listModules() {
            return [...modules.values()].map((module) => ({ id: module.id, order: module.order, state: module.state }));
        },
        async startModule(id) {
            const module = modules.get(id);
            if (!module || module.state === "started") return;
            module.state = "starting";
            try {
                await module.start({ app: api, bridge: window.__ALEK_LEGACY_BRIDGE__ || null, eventBus, manifest });
                module.state = "started";
                status.startedModules.push(id);
                eventBus.emit("module:started", { id });
            } catch (error) {
                module.state = "failed";
                status.failedModules.push({ id, error: String(error?.message || error) });
                console.error(`[Alek Module:${id}]`, error);
                eventBus.emit("module:failed", { id, error });
                try {
                    window.Notice && window.Notice(`Modül başlatılamadı: ${id}`, 7000);
                } catch (_) {}
            }
        },
        async stopModule(id) {
            const module = modules.get(id);
            if (!module || module.state !== "started") return;
            try {
                if (typeof module.stop === "function")
                    await module.stop({ app: api, bridge: window.__ALEK_LEGACY_BRIDGE__ || null, eventBus, manifest });
            } finally {
                module.state = "stopped";
                eventBus.emit("module:stopped", { id });
            }
        },
        async stopAll() {
            const started = [...modules.values()]
                .filter((module) => module.state === "started")
                .sort((a, b) => b.order - a.order);
            for (const module of started) await api.stopModule(module.id);
        },
    };
    window.Alekrythae = api;
    window.__ALEK_ORCHESTRATOR__ = api;

    return { modules, status, eventBus, api };
}
