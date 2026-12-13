(function (root) {
    "use strict";
    function render(c, { escapeHtml, notice }) {
        if (!c.overlay) return;
        const host = c.overlay.querySelector(".joa-inventory-tree");
        if (!host) return;
        const tree = c.inventoryProjection(),
            records = tree.records,
            targetContext = window.__ALEK_ITEM_TRANSFER_TARGET__,
            targetMode = !!(c.inventoryPage && targetContext?.active && typeof targetContext.accept === "function");
        const scope = String(c.state?.adventureId || ""),
            overlay = c.overlay;
        if (!c.inventoryView || c.inventoryView.host !== host || c.inventoryView.scope !== scope) {
            c.cancelInventoryPointerDrag();
            c.inventoryView?.dispose();
            c.inventoryView = window.AlekrythaeInventoryView.create(host, {
                createElement: (tag) => document.createElement(tag),
                requestFrame: callback => requestAnimationFrame(callback),
                cancelFrame: handle => cancelAnimationFrame(handle),
            });
            c.inventoryView.scope = scope;
        }
        const view = c.inventoryView,
            track = view.track;
        if (targetMode) c.cancelInventoryPointerDrag();
        view.setEmpty(records.length === 0, (empty) => {
            empty.className = "joa-inventory-empty";
            empty.innerHTML =
                '<strong>Henüz kart yok</strong><span>K: Karakter · M: Mekân · C: Taşıt · G: Seyahat Grubu</span><button type="button">K · Yeni Karakter</button>';
            empty.querySelector("button").onclick = () => c.createVarlik();
        });
        host.ondragover = (event) => {
            if (event.target.closest?.(".joa-tree-row")) return;
            if (!c.inventoryDragKey) return;
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
            host.classList.add("drop-root");
        };
        host.ondragleave = (event) => {
            if (!host.contains(event.relatedTarget)) host.classList.remove("drop-root");
        };
        host.ondrop = async (event) => {
            if (event.target.closest?.(".joa-tree-row")) return;
            event.preventDefault();
            event.stopPropagation();
            host.classList.remove("drop-root");
            const sourceKey =
                event.dataTransfer?.getData("text/joa-key") ||
                event.dataTransfer?.getData("text/plain") ||
                c.inventoryDragKey;
            if (!sourceKey) return;
            const ok = await c.moveInventoryNode(sourceKey, "root", Date.now());
            if (ok) c.renderInventory();
            else notice("Bu mevcudat kök düzeye taşınamadı.");
        };
        let maxVisibleDepth = 0;
        view.render(
            tree.visible(c.openNodes),
            ({ item, depth }, row) => {
                maxVisibleDepth = Math.max(maxVisibleDepth, depth);
                const targetCandidate =
                    targetMode &&
                    !item.isTravelGroup &&
                    ["character", "location", "vehicle"].includes(item.entityType) &&
                    String(item.key) !== String(targetContext.sourceKey || "");
                const childCount = item.childrenCount,
                    hasChildren = childCount > 0,
                    open = c.openNodes.has(item.key);
                const context = {
                    item,
                    depth,
                    tree,
                    targetMode,
                    targetContext,
                    targetCandidate,
                    childCount,
                    hasChildren,
                    open,
                };
                window.AlekrythaeInventoryRow.update(
                    row,
                    window.AlekrythaeInventoryRowModel.create(c, context, escapeHtml),
                );
                window.AlekrythaeInventoryRowEvents.bind(c, row, context, notice);
            },
            c.inventoryPointerDrag?.row,
        );
        if (c.inventoryPointerDrag && c.inventoryPointerDrag.row.parentNode !== track) c.cancelInventoryPointerDrag();
        if (track.style.getPropertyValue("--visible-depth") !== String(maxVisibleDepth))
            track.style.setProperty("--visible-depth", String(maxVisibleDepth));
        view.schedule(() => {
            if (c.overlay !== overlay || c.inventoryView !== view || String(c.state?.adventureId || "") !== scope)
                return;
            // Intrinsic CSS sizing avoids forced layout and width writes on every data refresh.
            if (c.inventoryPage) {
                c.applyInventoryPan();
            }
        });
    }

    root.AlekrythaeInventoryRenderer = Object.freeze({ render });
})(window);
