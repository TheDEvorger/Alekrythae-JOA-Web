(function (root) {
    "use strict";
    function create(port) {
        return async function persist(reason = "") {
            const owner = port.capture();
            if (!port.isCurrent(owner)) return [];
            port.prepare();
            if (!port.baselineReady(owner.adventureId)) {
                port.captureBaseline();
                return [];
            }
            port.recordViews();
            // Every path, value and fingerprint belongs to the initiating session.
            // Native writes may finish after a switch; their destination is frozen.
            const jobs = [], metadata = { ...port.metadata?.(), reason: reason || "" };
            for (const [key, domain] of Object.entries(port.domains())) {
                const path = String(domain.path || ""),
                    snapshot = port.clone(domain.value);
                const fingerprint = port.fingerprint(key, snapshot, path);
                if (port.baselineGet(key) !== fingerprint) jobs.push({ key, path, snapshot, fingerprint });
            }
            if (!jobs.length) return [];
            const run = async () => {
                // A save queued behind a slow write (a table over the internet) skips what that
                // write already stored; otherwise the same document would be sent twice.
                const same = port.isCurrent(owner) && port.baselineReady(owner.adventureId);
                const due = same ? jobs.filter((job) => port.baselineGet(job.key) !== job.fingerprint) : jobs;
                if (!due.length) return [];
                await port.write(
                    owner.folder,
                    due.map((job) => ({ key: port.documentKey(job.path), data: job.snapshot })), metadata,
                );
                if (port.isCurrent(owner) && port.baselineReady(owner.adventureId)) {
                    for (const job of due) port.baselineSet(job.key, job.fingerprint);
                }
                return due.map((job) => job.key);
            };
            const queued = port.queue().then(run, run);
            port.setQueue(
                queued.then(
                    () => undefined,
                    () => undefined,
                ),
            );
            return await queued;
        };
    }
    root.AlekrythaeSnapshotWriter = Object.freeze({ create });
})(typeof window === "undefined" ? globalThis : window);
