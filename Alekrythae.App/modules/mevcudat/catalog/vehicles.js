(function (root) {
    "use strict";
    // Vehicles share the complete location card/container storage contract.
    // Their role and 3 m footprint remain explicit across saves and projections.
    function isVehicle(entity) {
        return entity?.isVehicle === true || entity?.cardKind === "vehicle";
    }
    function diameter(entity, type) {
        return isVehicle(entity) ? 3 : type === "location" ? 5 : 1;
    }
    function project(entity, payload) {
        if (!isVehicle(entity)) return payload;
        return {
            ...payload,
            isVehicle: true,
            cardKind: "vehicle",
            entityType: "vehicle",
            subtitle: "Taşıt",
            worldDiameterM: 3,
        };
    }
    root.AlekrythaeVehicleCards = Object.freeze({ isVehicle, diameter, project });
})(window);
