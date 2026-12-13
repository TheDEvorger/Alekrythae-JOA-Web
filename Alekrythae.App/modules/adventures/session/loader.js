(function (root) {
    "use strict";
    const keys = ["journey", "characters", "locations", "groups", "mounts", "forgotten", "special"];

    async function load(port, adventure, { persistCurrent = true, notice = true } = {}) {
        if (!adventure) return false;
        await port.quiesce(persistCurrent);
        const previous = port.capture();
        port.begin();
        const target = { ...adventure };
        let registry;
        try {
            // Seeding may update the cover; neither it nor a partial read may change the live record.
            await port.seed(target);
            const paths = port.paths(target),
                documents = [];
            for (let index = 0; index < keys.length; index++) {
                documents.push(await port.read(paths[keys[index]], port.defaults[index]));
            }
            port.install(target, documents);
            await port.prepare(target);
            registry = await port.persistIdentity(target);
        } catch (error) {
            port.restore(previous);
            port.ready();
            try {
                await port.recover();
            } catch (recoveryError) {
                port.report(recoveryError);
            }
            throw error;
        }
        // Registry persistence is the activation boundary. Later presentation errors must
        // not roll memory back to an identity different from the successfully stored one.
        try {
            port.commit(adventure, target, registry);
        } finally {
            port.ready();
        }
        await port.show();
        if (notice) port.notice(adventure);
        return true;
    }

    root.AlekrythaeAdventureLoader = Object.freeze({ load });
})(typeof window === "undefined" ? globalThis : window);
