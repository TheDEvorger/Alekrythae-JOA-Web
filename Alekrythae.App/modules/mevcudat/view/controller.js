(function (root) {
    "use strict";
    const ownership = () => root.AlekrythaeMevcudatSession;
    const notice = (text) => root.Notice?.(text, 2400);
    class MevcudatController {
        constructor(bridge, eventBus) {
            this.bridge = bridge;
            this.eventBus = eventBus;
            this.overlay = null;
            this.inventoryPage = true;
            this.inventorySelected = new Set();
            this.openNodes = new Set(["root"]);
            this.travelGroupMemberCounts = new Map();
            this.inventoryPanX = 0;
            this.inventoryPanY = 0;
            this.inventoryZoom = 1;
            this.inventoryCommandVersion = 0;
            this.listeners = [];
        }
        open() {
            if (root.__alekHasHardBlockingWindow?.() && !root.__ALEK_ITEM_TRANSFER_TARGET__?.active) return false;
            const session = this.bridge.getAdventureSession?.();
            if (session?.ready === false) return false;
            const info = this.bridge.getAdventureInfo?.() || {};
            if (this.overlay && ownership().isCurrent(this, ownership().capture(this))) {
                this.renderInventory();
                this.overlay.focus({ preventScroll: true });
                return true;
            }
            this.close();
            if (
                this.state?.adventureId !== info.id ||
                !root.AlekrythaeAdventureSession.same(this.state?.adventureSession, session)
            ) {
                this.openNodes = new Set(["root"]);
                this.inventorySelected.clear();
                this.travelGroupMemberCounts.clear();
                this.inventoryPanX = this.inventoryPanY = 0;
                this.inventoryZoom = 1;
            }
            this.state = { adventureId: info.id || "", adventureSession: session };
            root.AlekrythaeMevcudatShell.mount(this, info);
            document.documentElement.classList.add("basic-inventory-active");
            const background = document.getElementById("alekV2Shell");
            if (background) root.__ALEK_RESOURCE_GOVERNOR__?.pauseScope(background);
            this.bind();
            this.renderInventory();
            root.__alekCurrentPrimarySurface = "inventory";
            this.overlay.focus({ preventScroll: true });
            this.eventBus.emit("joa:inventory-opened", {});
            return true;
        }
        listen(target, type, handler, options = true) {
            target.addEventListener(type, handler, options);
            this.listeners.push(() => target.removeEventListener(type, handler, options));
        }
        bind() {
            const host = this.overlay.querySelector(".joa-inventory-tree");
            this.listen(root, "keydown", (event) => this.onKeyDown(event));
            // Captured on window, "blur" also reports focus moving inside the page (pressing a card does that).
            this.listen(root, "blur", (event) => event.target === root && this.cancelInventoryPointerDrag());
            this.listen(
                root,
                "pointermove",
                (event) => {
                    this.updateInventoryPointerDrag(event);
                    this.updateInventoryCanvasPan(event);
                },
                { capture: true, passive: false },
            );
            for (const type of ["pointerup", "pointercancel"])
                this.listen(root, type, (event) => {
                    if (type === "pointercancel") this.cancelInventoryPointerDrag();
                    else void this.finishInventoryPointerDrag(event);
                    this.finishInventoryCanvasPan(event);
                });
            this.listen(host, "pointerdown", (event) => this.beginInventoryCanvasPan(event));
            this.listen(host, "auxclick", (event) => {
                if (event.button === 1) event.preventDefault();
            });
            this.listen(host, "wheel", (event) => this.zoomInventory(event), { passive: false });
            this.listen(host, "contextmenu", (event) => event.preventDefault());
            for (const type of ["alek:joa-entity-updated", "alek:joa-travel-groups-changed"])
                this.listen(
                    root,
                    type,
                    ownership().bind(this, () => this.renderInventory()),
                );
        }
        onKeyDown(event) {
            const modal = this.overlay?.querySelector(".alek-v2-modal-shade");
            if (event.key === "Escape" && modal) {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation?.();
                modal.__alekClose?.();
                return;
            }
            if (
                event.__joaHandled ||
                event.repeat ||
                event.target?.matches?.("input,textarea,select") ||
                event.target?.isContentEditable
            )
                return;
            if (event.key === "Escape" && this.overlay.querySelector(".joa-rune-confirm")) {
                event.preventDefault();
                this.overlay.querySelector("[data-no]")?.click();
                return;
            }
            if (root.__alekHasHardBlockingWindow?.()) return;
            const transfer = root.__ALEK_ITEM_TRANSFER_TARGET__;
            if (event.key === "Escape") {
                event.preventDefault();
                this.cancelInventoryPointerDrag();
                if (transfer?.active) {
                    delete root.__ALEK_ITEM_TRANSFER_TARGET__;
                    transfer.cancel?.();
                    this.close();
                    queueMicrotask(() => this.open());
                } else {
                    this.inventorySelected.clear();
                    this.renderInventory();
                }
            } else if (transfer?.active) return;
            else if (!event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
                if (event.key.toLowerCase() === "k") {
                    event.stopPropagation(); event.stopImmediatePropagation?.();
                    event.preventDefault();
                    event.__joaHandled = true;
                    void this.createVarlik();
                } else if (["m", "c"].includes(event.key.toLowerCase())) {
                    event.stopPropagation(); event.stopImmediatePropagation?.();
                    event.preventDefault();
                    event.__joaHandled = true;
                    void this.createMekan({ vehicle: event.key.toLowerCase() === "c" });
                } else if (event.key.toLowerCase() === "g") {
                    event.stopPropagation(); event.stopImmediatePropagation?.();
                    event.preventDefault();
                    event.__joaHandled = true;
                    void this.gatherTravelGroup();
                } else if (event.key === "Delete" && this.inventorySelected.size) {
                    event.stopPropagation(); event.stopImmediatePropagation?.();
                    event.preventDefault();
                    event.__joaHandled = true;
                    void this.deleteSelectedInventory();
                }
            }
        }
        inventoryProjection() {
            const tree = root.AlekrythaeInventoryTree.create(this.bridge.listJoAInventoryEntities?.() || []);
            this.syncTravelGroupOpenState(tree.records, tree.groupKeys);
            return tree;
        }
        inventoryRecords() {
            return this.inventoryProjection().records;
        }
        renderInventory() {
            root.AlekrythaeInventoryRenderer.render(this, {
                escapeHtml: root.AlekrythaeMevcudatShell.escapeHtml,
                notice,
            });
        }
        refreshAll() {
            this.renderInventory();
        }
        activeTravelRoutes() {
            return [];
        }
        partyStatus() {
            return this.bridge.getAdventurePartyStatus?.() || {};
        }
        async moveInventoryNode(source, target = "root", order = Date.now()) {
            const owner = ownership().capture(this),
                tree = this.inventoryProjection();
            if (
                !ownership().isCurrent(this, owner) ||
                !tree.byKey.has(String(source)) ||
                source === target ||
                tree.wouldCycle(source, target)
            )
                return false;
            if (
                target !== "root" &&
                (!tree.byKey.has(String(target)) || tree.byKey.get(String(target)).isContainer === false)
            )
                return false;
            const moved = await this.bridge.moveJoAInventoryNode(source, target, order);
            if (!ownership().isCurrent(this, owner)) return false;
            if (moved) {
                this.openNodes.add(target);
                this.renderInventory();
            }
            return moved;
        }
        async createVarlik() {
            const owner = ownership().capture(this);
            await this.bridge.createJoAVarlik?.();
            if (ownership().isCurrent(this, owner)) this.renderInventory();
        }
        // M: Mekân, C: Taşıt. A vehicle is a Mekân card marked as a vehicle; both hold other cards.
        async createMekan(options = {}) {
            const owner = ownership().capture(this);
            await this.bridge.createJoAMekan?.({ vehicle: options.vehicle === true });
            if (ownership().isCurrent(this, owner)) this.renderInventory();
        }
        openDetail(key) {
            return this.bridge.openJoAEntitySheet?.(key, { origin: "inventory" });
        }
        confirmRune(options) {
            return root.AlekrythaeMevcudatActions.confirm(this, options, root.AlekrythaeMevcudatShell.escapeHtml);
        }
        gatherTravelGroup() {
            return root.AlekrythaeMevcudatTravelGroup.gather(this, notice);
        }
        deleteSelectedInventory() {
            return root.AlekrythaeMevcudatActions.deleteSelected(this, notice);
        }
        async disbandTravelGroup(item) {
            if (root.__alekTableAccess && !root.__alekTableAccess.allow("group")) return false;
            const owner = ownership().capture(this),
                key = `group:${item.groupId}`;
            const records = this.inventoryRecords(),
                group = records.find((entry) => entry.key === key);
            if (!group) return false;
            for (const child of records.filter((entry) => entry.parentKey === key)) {
                if (!(await this.bridge.moveJoAInventoryNode(child.key, group.parentKey || "root", Date.now())))
                    return false;
                if (!ownership().isCurrent(this, owner)) return false;
            }
            return this.bridge.removeJoATravelGroup?.(item.groupId);
        }
        close() {
            root.AlekrythaeMevcudatActions.cancel(this);
            this.cancelInventoryPointerDrag();
            this.inventoryPan = null;
            this.listeners.splice(0).forEach((remove) => remove());
            this.inventoryView?.dispose();
            this.inventoryView = null;
            this.overlay?.remove();
            this.overlay = null;
            document.documentElement.classList.remove("basic-inventory-active");
            const background = document.getElementById("alekV2Shell");
            if (background) root.__ALEK_RESOURCE_GOVERNOR__?.resumeScope(background);
        }
        dispose() {
            this.close();
        }
    }
    root.AlekrythaeMevcudatController = MevcudatController;
})(window);
