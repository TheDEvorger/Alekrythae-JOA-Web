(function (root) {
    "use strict";
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const notice = (t) => root.Notice?.(t, 2400);
    class PointerMethods {
        beginInventoryCanvasPan(event) {
            if (event.button !== 1 || event.target.closest?.("input,button")) return;
            this.inventoryPan = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
            event.currentTarget.setPointerCapture?.(event.pointerId);
            this.overlay?.classList.add("inventory-panning");
            event.preventDefault();
            event.stopPropagation();
        }
        updateInventoryCanvasPan(event) {
            const pan = this.inventoryPan;
            if (!pan || event.pointerId !== pan.pointerId) return;
            this.inventoryPanX += event.clientX - pan.lastX;
            this.inventoryPanY += event.clientY - pan.lastY;
            pan.lastX = event.clientX;
            pan.lastY = event.clientY;
            this.applyInventoryPan();
            event.preventDefault();
            event.stopPropagation();
        }
        finishInventoryCanvasPan(event) {
            const pan = this.inventoryPan;
            if (!pan || event.pointerId !== pan.pointerId) return;
            this.inventoryPan = null;
            this.overlay?.classList.remove("inventory-panning");
            event.preventDefault();
            event.stopPropagation();
        }
        applyInventoryPan() {
            if (!this.inventoryPage) return;
            const host = this.overlay?.querySelector(".joa-inventory-tree"),
                track = host?.querySelector(".joa-inventory-tree-track");
            if (!host || !track) return;
            const zoom = this.inventoryZoom || 1;
            const transform = `translate(${this.inventoryPanX}px,${this.inventoryPanY}px) scale(${zoom})`;
            if (track.style.transform !== transform) track.style.transform = transform;
            const readout = this.overlay.querySelector(".basic-zoom-value");
            if (readout) readout.textContent = `${Math.round(zoom * 100)}%`;
        }
        zoomInventory(event) {
            event.preventDefault();
            event.stopPropagation();
            if (!event.deltaY || this.inventoryPointerDrag?.active || this.inventoryPan) return;
            const track = this.overlay?.querySelector(".joa-inventory-tree-track");
            if (!track) return;
            const previous = this.inventoryZoom || 1;
            const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
            const next = clamp(previous * Math.exp(-clamp(delta, -240, 240) * .0015), .35, 2.5);
            if (next === previous) return;
            const rect = track.getBoundingClientRect(), ratio = next / previous;
            this.inventoryPanX += (event.clientX - rect.left) * (1 - ratio);
            this.inventoryPanY += (event.clientY - rect.top) * (1 - ratio);
            this.inventoryZoom = next;
            this.applyInventoryPan();
        }
        inventoryHitTest(clientX, clientY, sourceKey = "") {
            const stack =
                document.elementsFromPoint?.(clientX, clientY) ||
                [document.elementFromPoint(clientX, clientY)].filter(Boolean);
            let host = null;
            for (const node of stack) {
                const row = node?.closest?.(".joa-tree-row");
                if (row && row.dataset.key !== String(sourceKey))
                    return { row, host: row.closest(".joa-inventory-tree") };
                host = host || node?.closest?.(".joa-inventory-tree");
            }
            return { row: null, host };
        }
        syncTravelGroupOpenState(records, groupKeys) {
            if (!(this.travelGroupMemberCounts instanceof Map)) this.travelGroupMemberCounts = new Map();
            const active = new Set(groupKeys || []),
                counts = new Map();
            for (const item of records || []) {
                const parent = String(item?.parentKey || "root");
                counts.set(parent, (counts.get(parent) || 0) + 1);
            }
            for (const key of active) {
                const count = counts.get(key) || 0,
                    previous = this.travelGroupMemberCounts.get(key);
                if (count > 0 && (previous === undefined || count > previous)) this.openNodes.add(key);
                this.travelGroupMemberCounts.set(key, count);
            }
            for (const key of [...this.travelGroupMemberCounts.keys()])
                if (!active.has(key)) {
                    this.travelGroupMemberCounts.delete(key);
                    this.openNodes.delete(key);
                }
        }
        inventoryDropMode(row, clientY) {
            // PATCH46: Seyahat Grubu, Mevcudat ağacında Karakter/Mekân kartıyla aynı
            // sürükleme geometrisini kullanır. Özel "her zaman içine at" yolu yoktur.
            const rect = row.getBoundingClientRect(),
                ratio = (clientY - rect.top) / Math.max(1, rect.height),
                container = row.dataset.container !== "false";
            if (ratio < 0.28) return "before";
            if (ratio > 0.72) return "after";
            return container ? "inside" : "after";
        }
        clearInventoryDropVisuals() {
            this.overlay
                ?.querySelectorAll?.(
                    ".joa-tree-row.drop-target,.joa-tree-row.drop-before,.joa-tree-row.drop-after,.joa-tree-row.drop-inside",
                )
                .forEach((row) => {
                    row.classList.remove("drop-target", "drop-before", "drop-after", "drop-inside");
                    delete row.dataset.dropMode;
                });
            this.overlay?.querySelector?.(".joa-inventory-tree")?.classList.remove("drop-root");
        }
        cancelInventoryPointerDrag() {
            const drag = this.inventoryPointerDrag;
            if (!drag && !this.inventoryDragGhost && !this.inventoryDragKey) return;
            this.inventoryPointerDrag = null;
            try {
                drag?.row?.releasePointerCapture?.(drag.pointerId);
            } catch (_) {}
            drag?.row?.classList.remove("dragging");
            document.documentElement.classList.remove("joa-inventory-pointer-dragging");
            this.inventoryDragGhost?.remove();
            this.inventoryDragGhost = null;
            this.inventoryDragKey = "";
            this.inventoryDidDrag = false;
            this.clearInventoryDropVisuals();
        }
        beginInventoryPointerCandidate(event, item, row) {
            if (event.button !== 0 || item.undeletable) return;
            delete row.dataset.inventoryCommand;
            this.inventoryPointerDrag = {
                pointerId: event.pointerId,
                key: item.key,
                startX: event.clientX,
                startY: event.clientY,
                lastX: event.clientX,
                lastY: event.clientY,
                row,
                active: false,
            };
        }
        updateInventoryPointerDrag(event) {
            const drag = this.inventoryPointerDrag;
            if (!drag || event.pointerId !== drag.pointerId) return;
            drag.lastX = event.clientX;
            drag.lastY = event.clientY;
            if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 7) return;
            if (!drag.active) {
                drag.active = true;
                this.inventoryDidDrag = true;
                this.inventoryDragKey = drag.key;
                drag.row?.classList.add("dragging");
                document.documentElement.classList.add("joa-inventory-pointer-dragging");
                try {
                    drag.row?.setPointerCapture?.(event.pointerId);
                } catch (_) {}
                const ghost = document.createElement("div");
                ghost.className = "joa-tree-drag-ghost";
                ghost.textContent = drag.row?.querySelector(".joa-tree-copy strong")?.textContent || "Mevcudat";
                document.body.appendChild(ghost);
                this.inventoryDragGhost = ghost;
            }
            event.preventDefault();
            if (this.inventoryDragGhost) {
                this.inventoryDragGhost.style.left = `${event.clientX + 14}px`;
                this.inventoryDragGhost.style.top = `${event.clientY + 14}px`;
            }
            this.clearInventoryDropVisuals();
            const hit = this.inventoryHitTest(event.clientX, event.clientY, drag.key),
                targetRow = hit.row,
                host = hit.host;
            if (targetRow) {
                const mode = this.inventoryDropMode(targetRow, event.clientY);
                targetRow.dataset.dropMode = mode;
                targetRow.classList.add("drop-target", `drop-${mode}`);
            } else if (host) host.classList.add("drop-root");
        }
        async finishInventoryPointerDrag(event) {
            const drag = this.inventoryPointerDrag;
            if (!drag || event.pointerId !== drag.pointerId) return;
            this.inventoryPointerDrag = null;
            if (!drag.active) return;
            event.preventDefault();
            event.stopPropagation();
            try {
                drag.row?.releasePointerCapture?.(event.pointerId);
            } catch (_) {}
            const dropX = Number.isFinite(drag.lastX) ? drag.lastX : event.clientX,
                dropY = Number.isFinite(drag.lastY) ? drag.lastY : event.clientY;
            const hit = this.inventoryHitTest(dropX, dropY, drag.key),
                targetRow = hit.row,
                host = hit.host;
            let ok = false;
            if (targetRow && targetRow.dataset.key !== drag.key) {
                const records = this.inventoryRecords(),
                    targetItem = records.find((item) => String(item.key) === String(targetRow.dataset.key)),
                    mode = targetRow.dataset.dropMode || this.inventoryDropMode(targetRow, dropY);
                if (targetItem) {
                    const target = mode === "inside" ? targetItem.key : targetItem.parentKey,
                        order =
                            mode === "before"
                                ? Number(targetItem.order) - 0.5
                                : mode === "after"
                                  ? Number(targetItem.order) + 0.5
                                  : Date.now();
                    const targetContainer = records.find((entry) => String(entry.key) === String(target));
                    if (target !== "root" && !targetContainer?.isAdventureParty) this.openNodes.add(target);
                    ok = await this.moveInventoryNode(drag.key, target, order);
                }
            } else if (host) {
                ok = await this.moveInventoryNode(drag.key, "root", Date.now());
            }
            drag.row?.classList.remove("dragging");
            document.documentElement.classList.remove("joa-inventory-pointer-dragging");
            this.inventoryDragGhost?.remove();
            this.inventoryDragGhost = null;
            this.inventoryDragKey = "";
            this.clearInventoryDropVisuals();
            setTimeout(() => {
                this.inventoryDidDrag = false;
            }, 120);
            if (ok) this.renderInventory();
            else notice("Mevcudat taşınamadı. Hedef kendi alt kümesi olamaz.");
        }
    }
    for (const name of Object.getOwnPropertyNames(PointerMethods.prototype))
        if (name !== "constructor")
            Object.defineProperty(
                root.AlekrythaeMevcudatController.prototype,
                name,
                Object.getOwnPropertyDescriptor(PointerMethods.prototype, name),
            );
})(window);
