(function (root) {
    "use strict";
    const legacy = Object.freeze({
        generatorVersion: 111,
        loreVersion: 16,
        paletteVersion: "vector-lore-four-realms-v17-r111",
    });
    const canonical = Object.freeze({
        generatorVersion: 216,
        loreVersion: 17,
        paletteVersion: "canonical-materials-v17-r216",
    });
    const varied = Object.freeze({
        generatorVersion: 217,
        loreVersion: 17,
        paletteVersion: "varied-materials-v17-r217",
    });
    const living = Object.freeze({
        generatorVersion: 218,
        loreVersion: 18,
        paletteVersion: "living-atlas-v18-r218",
    });
    const natural = Object.freeze({
        generatorVersion: 219,
        loreVersion: 18,
        paletteVersion: "natural-atlas-v18-r219",
    });
    const current = Object.freeze({
        generatorVersion: 220,
        loreVersion: 19,
        paletteVersion: "planetary-atlas-v19-r220",
    });
    function forRecord(source = {}) {
        if (source.generatorVersion === undefined) return { ...legacy };
        const generatorVersion = Number(source.generatorVersion);
        if (!Number.isInteger(generatorVersion) || generatorVersion <= 0)
            throw new Error("Geçersiz dünya üretici sürümü.");
        const defaults = generatorVersion === current.generatorVersion ? current :
            generatorVersion === natural.generatorVersion ? natural :
            generatorVersion === living.generatorVersion ? living :
            generatorVersion === varied.generatorVersion ? varied :
            generatorVersion === canonical.generatorVersion ? canonical : legacy;
        return {
            generatorVersion,
            loreVersion: source.loreVersion ?? defaults.loreVersion,
            paletteVersion: source.paletteVersion ?? defaults.paletteVersion,
        };
    }
    root.AlekrythaeWorldGeneration = Object.freeze({ legacy, canonical, varied, living, natural, current, forRecord });
})(window);
