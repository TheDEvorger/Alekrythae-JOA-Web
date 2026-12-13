"use strict";
const { parseHTML } = require("linkedom");
const { legacyHarness } = require("./adventure-session");
function fixture() {
    const h = legacyHarness(),
        { document, window } = parseHTML("<html><body><main></main></body></html>");
    const frames = [],
        listeners = new Map(),
        readers = [],
        rendered = [],
        saved = [];
    let now = Date.now();
    for (const [key, value] of Object.entries({
        clientWidth: 500,
        clientHeight: 300,
        scrollTop: 0,
        scrollHeight: 300,
    })) {
        Object.defineProperty(window.HTMLElement.prototype, key, { configurable: true, get: () => value, set() {} });
    }
    class Reader {
        constructor() {
            readers.push(this);
            this.readyState = 0;
        }
        readAsDataURL() {
            this.readyState = 1;
        }
        abort() {
            this.readyState = 2;
            this.aborted = true;
        }
        finish() {
            this.readyState = 2;
            this.result = "data:image/png;base64,AA==";
            this.onload?.();
        }
    }
    Object.assign(h.ctx, {
        document,
        FileReader: Reader,
        mainPanel: document.querySelector("main"),
        v2Content: document.querySelector("main"),
        requestAnimationFrame: (run) => frames.push(run),
        cancelAnimationFrame() {},
        innerWidth: 1200,
        innerHeight: 900,
        addEventListener: (type, run) => {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(run);
        },
        removeEventListener: (type, run) => listeners.get(type)?.delete(run),
        Date: class extends Date {
            static now() {
                return (now += 500);
            }
        },
        ensureAlekInventoryV20Style() {},
        getCharacterUiState: () => ({ inventory: {} }),
        escapeHtmlValue: (value) => String(value || ""),
        fullNameOf: (entity) => entity.name,
        alekItemCommandSigil: () => "",
        alekItemIconMarkup: () => "",
        alekItemIconUrl: () => "",
        makeId: (prefix) => `${prefix}-${++now}`,
        ALEK_ITEM_TYPES: [],
        saveToDB: async (message) => {
            saved.push(message);
            return true;
        },
        renderLore: () => rendered.push("lore"),
        renderReverie: () => rendered.push("reverie"),
        makeLabeledField: (_label, input) => input,
        storyData: { lore: { folders: [], entries: [] }, calendar: {} },
    });
    const fire = (type, key = " ") => {
        const event = { key, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
        for (const run of [...(listeners.get(type) || [])]) run(event);
    };
    const click = (element) => element.onclick({ preventDefault() {}, stopPropagation() {} });
    const flushFrames = () => {
        const pending = frames.splice(0);
        pending.forEach((run) => run());
    };
    return { ...h, document, frames, readers, rendered, saved, listeners, fire, click, flushFrames };
}
module.exports = { fixture };
