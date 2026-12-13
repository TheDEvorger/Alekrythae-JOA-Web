(function (root) {
    "use strict";
    root.Alekrythae.registerModule({
        id: "mevcudat.workspace", order: 60,
        async start({ bridge, eventBus }) {
            this.controller = new root.AlekrythaeMevcudatController(bridge, eventBus);
            root.__alekOpenJoAWorld = root.__alekOpenJoAInventoryPage = () => this.controller.open();
            root.__alekCloseJoAWorld = () => { this.controller.close(); return true; };
            root.__alekJoAHasTransientState = () => false;
            // Shared tables: redraw from the freshly applied documents, keeping pan, zoom and selection.
            root.__alekRefreshJoAWorld = () => (this.controller.overlay ? (this.controller.renderInventory(), true) : false);
            if (root.__ALEK_COSMIC_OPENING_LOCKED__ !== true && root.__alekCurrentPrimarySurface === "inventory") this.controller.open();
        },
        async stop() {
            this.controller.dispose();
            for (const key of ["__alekOpenJoAWorld", "__alekOpenJoAInventoryPage", "__alekCloseJoAWorld", "__alekJoAHasTransientState", "__alekRefreshJoAWorld"]) delete root[key];
        },
    });
})(window);
