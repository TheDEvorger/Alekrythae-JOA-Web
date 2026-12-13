(function (root) {
    "use strict";
    // Core served the package at https://alek-assets.local/. Saves store that canonical
    // form, so every player sees the same pictures whatever address they connect from:
    // reads and loaded sources are mapped to this table's /fs/ base, writes mapped back.
    const CANONICAL = "https://alek-assets.local/";
    const config = root.__JOA_WEB__;
    const base = new URL(`${config.base}fs/`, root.location.origin).href;

    const swap = (text, from, to) => (typeof text === "string" && text.includes(from) ? text.split(from).join(to) : text);
    const toWeb = (text) => swap(text, CANONICAL, base);
    const toCanonical = (text) => swap(text, base, CANONICAL);

    // Neither base contains a character JSON escapes, so the text form can be swapped safely.
    function mapData(value, from, to) {
        if (value === undefined || value === null || typeof value !== "object") return swap(value, from, to);
        const json = JSON.stringify(value);
        return json.includes(from) ? JSON.parse(json.split(from).join(to)) : value;
    }

    root.JoaAssetHost = Object.freeze({
        CANONICAL,
        base,
        toWeb,
        toCanonical,
        dataToWeb: (value) => mapData(value, CANONICAL, base),
        dataToCanonical: (value) => mapData(value, base, CANONICAL),
    });
})(window);
