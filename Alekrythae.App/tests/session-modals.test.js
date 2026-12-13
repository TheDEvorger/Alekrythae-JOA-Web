"use strict";
const assert = require("node:assert/strict"),
    test = require("node:test");
const { parseHTML } = require("linkedom");
const { legacyHarness, deferred } = require("./helpers/adventure-session");

function fixture() {
    const h = legacyHarness(),
        { document } = parseHTML("<html><body><main></main></body></html>"),
        frames = [];
    Object.assign(h.ctx, {
        document,
        mainPanel: document.querySelector("main"),
        requestAnimationFrame: (run) => frames.push(run),
    });
    h.init("basicModalHost");
    h.init("showV2Modal");
    h.init("showSealWordModal");
    return { ...h, document, frames };
}

test("actual shared editor closes on transition, rejects stale save and does not run a custom cancel action", async () => {
    const h = fixture();
    let saves = 0,
        cancelled = 0,
        invalidated = 0;
    const modal = h.ctx.showV2Modal({
        title: "Edit",
        body: "Draft",
        onSave: () => saves++,
        onInvalidate: () => invalidated++,
    });
    modal.box.querySelector("button").onclick = () => cancelled++;
    h.switchTo("B");
    h.switchTo("A");
    assert.equal(modal.shade.isConnected, false);
    assert.equal(await modal.save.onclick(), false);
    assert.equal(saves, 0);
    assert.equal(cancelled, 0);
    assert.equal(invalidated, 1);
    h.frames.forEach((run) => run()); // No focus moves to the detached editor.
});

test("shared editor permits setup without an adventure but invalidates it when an adventure starts", async () => {
    const h = fixture();
    h.ctx.activeAdventure = null;
    let saves = 0;
    const modal = h.ctx.showV2Modal({
        body: "Setup",
        onSave: () => {
            saves++;
            return false;
        },
    });
    await modal.save.onclick();
    assert.equal(saves, 1);
    assert.equal(modal.shade.isConnected, true);
    h.switchTo("A");
    await modal.save.onclick();
    assert.equal(saves, 1);
    assert.equal(modal.shade.isConnected, false);
});

test("shared editor runs only one pending save and leaves a replacement editor alone", async () => {
    const h = fixture(),
        gate = deferred();
    let saves = 0;
    const old = h.ctx.showV2Modal({
        body: "A",
        onSave: () => {
            saves++;
            return gate.promise;
        },
    });
    const pending = old.save.onclick();
    assert.equal(old.save.disabled, true);
    assert.equal(await old.save.onclick(), false);
    h.switchTo("B");
    const fresh = h.ctx.showV2Modal({ body: "B" });
    gate.resolve(true);
    assert.equal(await pending, false);
    assert.equal(saves, 1);
    assert.equal(fresh.shade.isConnected, true);
});

test("password confirmation rejects an old visit, validates the word and suppresses duplicate commits", async () => {
    const h = fixture(),
        gate = deferred();
    let commits = 0;
    const open = () =>
        h.ctx.showSealWordModal({
            keyword: "seal",
            onSuccess: () => {
                commits++;
                return gate.promise;
            },
        });
    const old = open();
    old.input.value = "seal";
    const staleConfirm = old.overlay.querySelector(".confirm").onclick;
    h.switchTo("B");
    h.switchTo("A");
    assert.equal(await staleConfirm(), false);
    assert.equal(commits, 0);
    const live = open(),
        button = live.overlay.querySelector(".confirm");
    live.input.focus = () => {};
    live.input.value = "wrong";
    assert.equal(await button.onclick(), false);
    assert.equal(commits, 0);
    live.input.value = "seal";
    const pending = button.onclick();
    assert.equal(await button.onclick(), false);
    assert.equal(commits, 1);
    gate.resolve();
    await pending;
    assert.equal(live.overlay.isConnected, false);
});

test("lore prompt settles as cancelled when its adventure ends", async () => {
    const h = fixture();
    h.ctx.escapeHtmlValue = (value) => value;
    h.init("r23LoreInputModal");
    const pending = h.ctx.r23LoreInputModal({ title: "Name" });
    h.switchTo("B");
    assert.equal(await pending, "");
});

test("word confirmation stays open when persistence returns false and permits retry", async () => {
    const h = fixture();
    let saved = false;
    const modal = h.ctx.showSealWordModal({ keyword: "sil", onSuccess: () => saved });
    const confirm = modal.overlay.querySelector(".confirm");
    modal.input.value = "sil";
    assert.equal(await confirm.onclick(), false);
    assert.equal(modal.overlay.isConnected, true);
    assert.equal(confirm.disabled, false);
    saved = true;
    assert.equal(await confirm.onclick(), true);
    assert.equal(modal.overlay.isConnected, false);
});
