(function (root) {
    "use strict";
    function bind(c, row, context, notice) {
        const { item, tree, targetMode, targetContext, targetCandidate, hasChildren, open } = context;
        const ownership = root.AlekrythaeMevcudatSession,
            owner = ownership.capture(c);
        const speakerBtn = row.querySelector(".joa-tree-tavern-speaker");
        if (speakerBtn)
            speakerBtn.onclick = async (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (!ownership.isCurrent(c, owner)) return;
                const result = await c.bridge.toggleJoAEntityTavern?.(item.key);
                if (!ownership.isCurrent(c, owner)) return;
                if (!result?.ok) {
                    notice("Tavern konuşmacısı değiştirilemedi.", 2200);
                    return;
                }
                notice(
                    result.active
                        ? `${item.name} Tavern konuşmacısı oldu.`
                        : `${item.name} Tavern sahnesinden çıkarıldı.`,
                    2200,
                );
                c.renderInventory();
            };
        row.onpointerdown = targetMode
            ? (event) => {
                  if (event.button === 0) {
                      event.stopPropagation();
                      c.inventoryPointerDrag = null;
                      c.inventoryDidDrag = false;
                  }
              }
            : (event) => c.beginInventoryPointerCandidate(event, item, row);
        row.onclick = (event) => {
            event.stopPropagation();
            if (targetMode) {
                if (!targetCandidate) {
                    notice(
                        String(item.key) === String(targetContext.sourceKey || "")
                            ? "Kaynak mevcudat hedef seçilemez."
                            : "Yalnız başka bir Karakter veya Mekân kartı hedef seçilebilir.",
                        1800,
                    );
                    return;
                }
                const accept = targetContext.accept;
                c.close({ save: false });
                try {
                    delete window.__ALEK_ITEM_TRANSFER_TARGET__;
                } catch (_) {
                    window.__ALEK_ITEM_TRANSFER_TARGET__ = null;
                }
                queueMicrotask(() => accept(item.key));
                return;
            }
            if (c.inventoryDidDrag) {
                c.inventoryDidDrag = false;
                return;
            }
            if (event.ctrlKey || event.metaKey) {
                c.inventorySelected.has(item.key)
                    ? c.inventorySelected.delete(item.key)
                    : c.inventorySelected.add(item.key);
                c.renderInventory();
                return;
            }
            if (item.isTravelGroup) return;
            c.openDetail(item.key);
        };
        row.oncontextmenu = (event) => {
            event.preventDefault();
            event.stopPropagation();

            if (!hasChildren) return;
            open ? c.openNodes.delete(item.key) : c.openNodes.add(item.key);
            c.renderInventory();
        };
        row.querySelector(".joa-tree-caret").onclick = (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!hasChildren) return;
            open ? c.openNodes.delete(item.key) : c.openNodes.add(item.key);
            c.renderInventory();
        };
        row.ondragstart = (event) => {
            c.inventoryDragKey = item.key;
            c.inventoryDidDrag = true;
            event.dataTransfer?.setData("text/joa-key", item.key);
            event.dataTransfer?.setData("text/plain", item.key);
            if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
            row.classList.add("dragging");
        };
        row.ondragend = () => {
            row.classList.remove("dragging");
            c.inventoryDragKey = "";
            setTimeout(() => {
                c.inventoryDidDrag = false;
            }, 80);
        };
        row.ondragover = (event) => {
            event.preventDefault();
            const mode = c.inventoryDropMode(row, event.clientY);
            row.dataset.dropMode = mode;
            row.classList.add("drop-target");
            row.classList.toggle("drop-before", mode === "before");
            row.classList.toggle("drop-after", mode === "after");
            row.classList.toggle("drop-inside", mode === "inside");
            event.dataTransfer.dropEffect = "move";
        };
        row.ondragleave = () => {
            row.classList.remove("drop-target", "drop-before", "drop-after", "drop-inside");
            delete row.dataset.dropMode;
        };
        row.ondrop = async (event) => {
            event.preventDefault();
            event.stopPropagation();
            const mode = row.dataset.dropMode || "after";
            row.classList.remove("drop-target", "drop-before", "drop-after", "drop-inside");
            delete row.dataset.dropMode;
            const sourceKey =
                event.dataTransfer?.getData("text/joa-key") ||
                event.dataTransfer?.getData("text/plain") ||
                c.inventoryDragKey;
            if (!sourceKey || sourceKey === item.key) return;
            const target = mode === "inside" ? item.key : item.parentKey;
            const order =
                mode === "before" ? Number(item.order) - 0.5 : mode === "after" ? Number(item.order) + 0.5 : Date.now();
            if (target !== "root" && !tree.byKey.get(String(target))?.isAdventureParty) c.openNodes.add(target);
            const ok = await c.moveInventoryNode(sourceKey, target, order);
            if (ok) c.renderInventory();
            else notice("Bu mevcudat buraya taşınamadı.");
        };
    }
    root.AlekrythaeInventoryRowEvents = Object.freeze({ bind });
})(window);
