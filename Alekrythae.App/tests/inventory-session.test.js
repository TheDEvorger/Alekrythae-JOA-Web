"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { fixture } = require("./helpers/sheet-session");

function inventory() {
    const h = fixture(),
        char = { id: "same", name: "Source", envanter: [{ id: "item", title: "Item", qty: 6 }] };
    const target = { id: "target", name: "Target", envanter: [] },
        container = h.document.querySelector("main");
    Object.assign(h.ctx, {
        allJourneyEntityRecords: () => [{ type: "character", entity: target }],
        entitySpatialKey: () => "character:same",
        joaRecordFromKey: () => ({ type: "character", entity: target }),
        __alekOpenJoAInventoryPage: () => true,
    });
    h.init("renderInventoryUI");
    h.ctx.renderInventoryUI(char, container);
    h.flushFrames();
    const select = (mode) => {
        h.click(container.querySelector(`[data-${mode}-mode]`));
        h.flushFrames();
        h.click(container.querySelector(".alek-item-slot"));
        h.fire("keydown");
    };
    return { ...h, char, target, container, select };
}

test("real inventory discard and split confirmations close and cannot mutate after A-B-A", () => {
    for (const mode of ["discard", "split"]) {
        const h = inventory();
        if (mode === "split") h.select("split");
        else {
            h.click(h.container.querySelector(".alek-item-slot"));
            h.click(h.container.querySelector("[data-discard]"));
        }
        const shade = h.document.querySelector("dialog"),
            confirm = shade.querySelector("[data-confirm]").onclick;
        h.switchTo("B");
        h.switchTo("A");
        confirm();
        h.flushFrames();
        assert.equal(shade.isConnected, false);
        assert.equal(h.char.envanter.length, 1);
        assert.equal(h.char.envanter[0].qty, 6);
        assert.equal(h.saved.length, 0);
        assert.equal(h.notices.length, 0);
        assert.equal(h.listeners.get("keydown").size, 0);
    }
});

test("retained give/trade target callbacks cannot move an old item into a same-ID new adventure", () => {
    for (const mode of ["give", "trade"]) {
        const h = inventory();
        h.select(mode);
        h.click(h.document.querySelector("[data-confirm]"));
        const old = h.ctx.__ALEK_ITEM_TRANSFER_TARGET__;
        h.switchTo("B");
        h.switchTo("A");
        const fresh = { sourceEntity: { id: "same" } };
        h.ctx.__ALEK_ITEM_TRANSFER_TARGET__ = fresh;
        assert.equal(old.accept("character:target"), false);
        old.cancel();
        assert.equal(h.ctx.__ALEK_ITEM_TRANSFER_TARGET__, fresh);
        assert.equal(h.char.envanter.length, 1);
        assert.equal(h.target.envanter.length, 0);
        assert.equal(h.saved.length, 0);
    }
});

test("current give and split still commit once and ignore a repeated confirmation", () => {
    const h = inventory();
    h.select("split");
    const confirm = h.document.querySelector("[data-confirm]").onclick;
    confirm();
    confirm();
    h.flushFrames();
    assert.deepEqual(
        h.char.envanter.map((item) => item.qty),
        [3, 3],
    );
    assert.equal(h.saved.length, 1);
    h.select("give");
    h.click(h.document.querySelector("[data-confirm]"));
    assert.equal(h.ctx.__ALEK_ITEM_TRANSFER_TARGET__.accept("character:target"), true);
    assert.equal(h.target.envanter.length, 1);
    assert.equal(h.saved.length, 2);
});

test("in-flight inventory file reader is aborted and late load cannot open a cropper in B", async () => {
    const h = inventory();
    h.click(h.container.querySelector(".alek-item-slot"));
    const pending = h.container.querySelector("[data-image]").onchange({ target: { files: [{}], value: "" } });
    const reader = h.readers[0],
        late = reader.onload;
    h.switchTo("B");
    h.switchTo("A");
    late();
    await pending;
    assert.equal(reader.aborted, true);
    assert.equal(h.document.querySelector("dialog"), null);
    assert.equal(h.char.envanter[0].imageData, "");
    assert.equal(h.saved.length, 0);
});

test("an open cropper settles on invalidation without accepting a retained confirmation", async () => {
    const h = inventory();
    h.click(h.container.querySelector(".alek-item-slot"));
    const pending = h.container.querySelector("[data-image]").onchange({ target: { files: [{}], value: "" } });
    h.readers[0].finish();
    const shade = h.document.querySelector("dialog"),
        confirm = shade.querySelector("[data-ok]").onclick;
    h.switchTo("B");
    confirm();
    await pending;
    assert.equal(shade.isConnected, false);
    assert.equal(h.char.envanter[0].imageData, "");
    assert.equal(h.notices.length, 0);
});

test("current cropper produces a square image, updates the item, and leaves no key listener", async () => {
    const h = inventory();
    h.click(h.container.querySelector(".alek-item-slot"));
    const draw = [],
        createElement = h.document.createElement.bind(h.document);
    h.document.createElement = (tag) =>
        tag === "canvas"
            ? {
                  getContext: () => ({ drawImage: (...args) => draw.push(args) }),
                  toDataURL: () => "data:image/png;base64,cropped",
              }
            : createElement(tag);
    const pending = h.container.querySelector("[data-image]").onchange({ target: { files: [{}], value: "" } });
    h.readers[0].finish();
    const shade = h.document.querySelector("dialog"),
        img = shade.querySelector("img");
    Object.assign(img, { complete: true, naturalWidth: 1000, naturalHeight: 500 });
    img.getBoundingClientRect = () => ({ left: -50, top: 0, width: 200, height: 100 });
    shade.querySelector(".alek-crop-viewport").getBoundingClientRect = () => ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
    });
    shade.querySelector("[data-ok]").onclick();
    await pending;
    assert.equal(shade.isConnected, false);
    assert.equal(h.char.envanter[0].imageData, "data:image/png;base64,cropped");
    assert.deepEqual(draw[0].slice(1), [250, 0, 500, 500, 0, 0, 512, 512]);
    assert.equal(h.listeners.get("keydown").size, 0);
});

test("replacing the inventory in the same visit cancels its reader and detached editor", async () => {
    const h = inventory();
    h.click(h.container.querySelector(".alek-item-slot"));
    const save = h.container.querySelector("[data-save]").onclick;
    const pending = h.container.querySelector("[data-image]").onchange({ target: { files: [{}], value: "" } });
    const reader = h.readers[0],
        late = reader.onload;
    h.ctx.renderInventoryUI({ id: "new", envanter: [] }, h.container);
    late();
    await pending;
    assert.equal(reader.aborted, true);
    assert.equal(save(), false);
    assert.equal(h.document.querySelector("dialog"), null);
    assert.equal(h.saved.length, 0);
});
