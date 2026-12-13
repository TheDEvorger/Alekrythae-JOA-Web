(function (root) {
    "use strict";

    function create(host, port) {
        const track = port.createElement("div"),
            rows = new Map();
        track.className = "joa-inventory-tree-track";
        host.replaceChildren(track);
        let frame = null,
            revision = 0,
            disposed = false,
            emptyNode = null;

        function setEmpty(visible, build) {
            if (disposed) return;
            if (!visible) {
                emptyNode?.remove();
                emptyNode = null;
            } else if (!emptyNode) {
                emptyNode = port.createElement("div");
                build(emptyNode);
                track.appendChild(emptyNode);
            }
        }

        function render(entries, update, pinnedRow) {
            if (disposed) return;
            const wanted = new Set(),
                ordered = [];
            for (const entry of entries) {
                const key = String(entry.item.key);
                if (wanted.has(key)) continue;
                wanted.add(key);
                let row = rows.get(key);
                if (!row) {
                    row = port.createElement("div");
                    row.className = "joa-tree-row";
                    row.dataset.key = key;
                    row.dataset.card = "true";
                    row.draggable = false;
                    rows.set(key, row);
                }
                update(entry, row);
                ordered.push(row);
            }
            for (const [key, row] of rows) {
                if (wanted.has(key)) continue;
                row.remove();
                rows.delete(key);
            }
            // Work backwards so unchanged siblings stay connected. Keep the
            // captured pointer's row in place, moving its neighbours around it.
            const focused = host.ownerDocument?.activeElement;
            let anchor = null;
            for (let index = ordered.length - 1; index >= 0; index--) {
                const row = ordered[index];
                if (row !== pinnedRow && (row.parentNode !== track || row.nextSibling !== anchor)) {
                    if (row.parentNode === track && typeof track.moveBefore === "function")
                        track.moveBefore(row, anchor);
                    else track.insertBefore(row, anchor);
                }
                anchor = row;
            }
            if (focused && track.contains(focused) && host.ownerDocument.activeElement !== focused) {
                focused.focus({ preventScroll: true });
            }
        }

        function schedule(callback) {
            if (disposed) return;
            if (frame !== null) port.cancelFrame(frame);
            const current = ++revision;
            frame = port.requestFrame(() => {
                if (disposed || current !== revision) return;
                frame = null;
                callback();
            });
        }

        function dispose() {
            disposed = true;
            revision++;
            if (frame !== null) port.cancelFrame(frame);
            frame = null;
            rows.clear();
        }

        return { host, track, render, setEmpty, schedule, dispose };
    }

    root.AlekrythaeInventoryView = Object.freeze({ create });
})(window);
