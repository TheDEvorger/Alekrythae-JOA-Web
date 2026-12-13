(function (root) {
    "use strict";
    const categories = ["fiziksel", "arcana", "dogustan", "meslek"];
    const record = (value) => value && typeof value === "object" && !Array.isArray(value);
    function points(value) {
        const number = Number(value);
        return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
    }
    const add = (left, right) => Math.min(Number.MAX_VALUE, points(left) + points(right));
    function normalize(tree, defaults) {
        if (!record(tree)) tree = JSON.parse(JSON.stringify(defaults));
        for (const category of categories) {
            tree[category] = (Array.isArray(tree[category]) ? tree[category] : []).filter(record);
            for (const skill of tree[category]) {
                skill.exp = points(skill.exp);
                if (!skill.isFamily) continue;
                skill.spells = (Array.isArray(skill.spells) ? skill.spells : []).filter(record);
                for (const spell of skill.spells) spell.exp = points(spell.exp);
            }
        }
        return tree;
    }
    function total(tree) {
        let result = 0;
        for (const entries of Object.values(tree)) {
            if (!Array.isArray(entries)) continue;
            for (const skill of entries) {
                if (record(skill)) result = add(result, skill.exp);
            }
        }
        return result;
    }
    root.AlekrythaeSkillExperience = Object.freeze({ points, add, normalize, total });
})(typeof window === "undefined" ? globalThis : window);
