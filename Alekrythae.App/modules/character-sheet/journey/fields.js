(function (root) {
    "use strict";
    const inputs = Object.freeze({
        i_jump_strength: "jumpStrength",
        i_travel_speed: "travelSpeed",
        i_health_recovery: "healthRecoveryPerHour",
        i_mana_recovery: "manaRecoveryPerHour",
        i_stamina_recovery: "staminaRecoveryPerHour",
        i_metanet_recovery: "metanetRecoveryPerHour",
    });
    const fields = new Set(Object.values(inputs));
    const speedFields = new Set(["travelSpeed", "jumpStrength"]);
    function apply(entity, field, value) {
        if (!fields.has(field)) return null;
        const number = Number(value);
        if (String(value ?? "").trim() === "" || !Number.isFinite(number)) return { field, changed: false };
        const next = Math.max(field === "travelSpeed" ? 0.01 : 0, number);
        const changed = entity[field] !== next;
        entity[field] = next;
        if (field === "visionRange") entity.visionUnit = "meter-v1";
        if (field === "travelSpeed") entity.travelSpeedUnit = "mps-v1";
        return { field, changed };
    }
    function readTarget(entity, target) {
        const field = inputs[target?.id] || target?.dataset?.field;
        if (!fields.has(field)) return null;
        if (entity.sheetModules?.journey === false) return { field, changed: false };
        const raw = target.value;
        const value = target?.dataset?.speedUnit === "kmh" && speedFields.has(field) && String(raw ?? "").trim() !== ""
            ? Number(String(raw).replace(",", ".")) / 3.6 : raw;
        return apply(entity, field, value);
    }
    root.AlekrythaeJourneyFields = Object.freeze({ apply, readTarget });
})(typeof window === "undefined" ? globalThis : window);
