(function installJourneyRollback(root) {
    "use strict";

    function restore(target, snapshot) {
        for (const key of Object.keys(target)) if (!(key in snapshot)) delete target[key];
        Object.assign(target, structuredClone(snapshot));
    }

    function capture(game, calendar, records) {
        const time = structuredClone(game.time);
        const ledger = structuredClone(game.timeLedger);
        const dates = structuredClone(calendar);
        const people = records.map(({ entity }) => ({ entity, data: structuredClone(entity) }));
        return () => {
            game.time = structuredClone(time);
            game.timeLedger = structuredClone(ledger);
            if (calendar && dates) restore(calendar, dates);
            for (const { entity, data } of people) restore(entity, data);
        };
    }

    root.AlekrythaeJourneyRollback = Object.freeze({ capture });
})(typeof window === "object" ? window : globalThis);
