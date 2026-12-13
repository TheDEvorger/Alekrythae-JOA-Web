"use strict";
// Real key presses and mouse gestures for the shortcut acceptance (web-shortcut-smoke.cjs), and
// the page states they lead to.
const { delay } = require("./web-browser.cjs");
const S = require("./web-smoke-steps.cjs");

const json = JSON.stringify;
const ALT = 1, CTRL = 2;
const KEYS = {
    f1: ["F1", "F1", 112], f3: ["F3", "F3", 114], f11: ["F11", "F11", 122], esc: ["Escape", "Escape", 27], del: ["Delete", "Delete", 46],
    t: ["t", "KeyT", 84], k: ["k", "KeyK", 75], m: ["m", "KeyM", 77], c: ["c", "KeyC", 67], g: ["g", "KeyG", 71],
};
const row = (key) => `.joa-tree-row[data-key=${json(key)}]`;
const has = (selector) => `!!document.querySelector(${json(selector)})`;
const blocked = "window.__alekHasHardBlockingWindow()===true";
const sheet = "!!window.__alekLiveSyncPort?.sheet?.()?.key";
const guide = has(".shortcut-atlas-shade"), farewell = has(".alek-cosmic-farewell"), confirmBox = has(".joa-rune-confirm");
const panelOpen = "document.querySelector('.joa-table-panel').dataset.open==='true'";
// Palette shown and really on top (what a click in its middle would hit).
const palette = `(()=>{const n=document.querySelector('.alek-emoji-keyboard');if(!n)return false;const r=n.getBoundingClientRect();
    return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`;
const notices = "(window.__joaNotices||[]).map(x=>x[2])";
const refusals = "(window.__joaNotices||[]).filter(x=>x[1]==='joa:changes-refused').length";

// Installed before the page's own scripts, so it also sees keys the application consumes.
const watchKeys = (browser) =>
    browser.cdp.call("Page.addScriptToEvaluateOnNewDocument", {
        source: "window.__keys=[];addEventListener('keydown',e=>setTimeout(()=>window.__keys.push(e.key+':'+e.defaultPrevented)),true);",
    });

// Actions of one browser, plus waiting checks: "until" polls, so slow machines do not fail.
function hands(browser) {
    const { cdp, evaluate } = browser;
    const until = async (expression, timeout = 6000) => {
        for (let end = Date.now() + timeout; Date.now() < end; await delay(80)) if (await evaluate(expression)) return true;
        return false;
    };
    const press = async (name, modifiers = 0) => {
        const [key, code, vk] = KEYS[name];
        const event = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers };
        const text = key.length === 1 && !modifiers ? { text: key } : {};
        await cdp.call("Input.dispatchKeyEvent", { type: text.text ? "keyDown" : "rawKeyDown", ...event, ...text });
        await cdp.call("Input.dispatchKeyEvent", { type: "keyUp", ...event });
        await delay(150);
    };
    // A point of an element; fails when something else covers it.
    const at = async (selector, fy = 0.5) => {
        const point = await evaluate(`(()=>{const n=document.querySelector(${json(selector)});if(!n)return null;const r=n.getBoundingClientRect(),
            x=r.x+r.width/2,y=r.y+r.height*${fy};return {x,y,hit:n.contains(document.elementFromPoint(x,y))};})()`);
        if (!point?.hit) throw Error(`görünür değil: ${selector}`);
        return { x: point.x, y: point.y };
    };
    const click = async (point, button = "left", modifiers = 0) => {
        for (const type of ["mousePressed", "mouseReleased"])
            await cdp.call("Input.dispatchMouseEvent", { type, ...point, button, clickCount: 1, modifiers });
        await delay(250);
    };
    const drag = async (from, to, button = "left") => {
        const held = { button, buttons: button === "middle" ? 4 : 1 };
        await cdp.call("Input.dispatchMouseEvent", { type: "mousePressed", ...from, ...held, clickCount: 1 });
        for (let i = 1; i <= 8; i++) {
            const point = { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 };
            await cdp.call("Input.dispatchMouseEvent", { type: "mouseMoved", ...point, ...held });
            await delay(25);
        }
        await cdp.call("Input.dispatchMouseEvent", { type: "mouseReleased", ...to, button, buttons: 0, clickCount: 1 });
        await delay(400);
    };
    const cards = () => evaluate(`${S.bridge}.listJoAInventoryEntities().map(x=>({key:x.key,type:x.entityType,parent:x.parentKey}))`);
    const parentOf = (key) => `${S.bridge}.listJoAInventoryEntities().find(x=>x.key===${json(key)})?.parentKey`;
    // Presses a key that should add one card and returns it (undefined when none came).
    const added = async (name) => {
        const known = (await cards()).map((card) => card.key);
        await press(name);
        await until(`${S.bridge}.listJoAInventoryEntities().length>${known.length}`);
        return (await cards()).find((card) => !known.includes(card.key));
    };
    // Back to a bare Mevcudat.
    const home = async () => {
        const bare = `${has(".joa-inventory-page-shell")}&&!(${blocked})&&!(${guide})&&!(${farewell})&&!document.querySelector('.alek-emoji-keyboard')`;
        for (let i = 0; i < 5 && !(await until(bare, 1200)); i++) await press("esc");
    };
    return { browser, evaluate, until, press, at, click, drag, cards, parentOf, added, home };
}

module.exports = { ALT, CTRL, row, has, blocked, sheet, guide, farewell, confirmBox, panelOpen, palette, notices, refusals, watchKeys, hands };
