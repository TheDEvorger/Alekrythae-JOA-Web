(function (root) {
    "use strict";
    const snapshots = new WeakMap();

    function update(row, model) {
        const previous = snapshots.get(row) || {};
        for (const [key, value] of Object.entries(model.data)) {
            if (previous.data?.[key] !== value) row.dataset[key] = value;
        }
        for (const [key, value] of Object.entries(model.styles)) {
            if (previous.styles?.[key] !== value) row.style.setProperty(key, value);
        }
        for (const [key, value] of Object.entries(model.classes)) {
            if (previous.classes?.[key] !== value) row.classList.toggle(key, value);
        }
        if (previous.title !== model.title) row.title = model.title;
        if (previous.html !== model.html) row.innerHTML = model.html;
        snapshots.set(row, model);
    }

    root.AlekrythaeInventoryRow = Object.freeze({ update });
})(window);
