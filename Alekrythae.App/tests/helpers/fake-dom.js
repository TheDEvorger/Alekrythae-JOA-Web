"use strict";

class FakeNode {
    constructor(tag = "div") {
        this.tagName = String(tag).toUpperCase();
        this.dataset = {};
        this.attributes = {};
        this.childNodes = [];
        this.listeners = new Map();
        this.style = { setProperty() {}, removeProperty() {} };
        this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
        this.isConnected = true;
    }
    getContext() { return {}; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, listener) { const list = this.listeners.get(type) || []; list.push(listener); this.listeners.set(type, list); }
    removeEventListener(type, listener) { const list = this.listeners.get(type) || []; this.listeners.set(type, list.filter(item => item !== listener)); }
    append(...children) { for (const child of children) this.appendChild(child); }
    appendChild(child) { this.childNodes.push(child); return child; }
    contains(target) { return target === this || this.childNodes.some(child => child?.contains?.(target)); }
    focus() { this.focused = true; }
    click() { return this.onclick?.({ target: this }); }
    remove() { this.isConnected = false; }
}

function makeKeyEvent({ key = "", code = key, target = null, ...extra } = {}) {
    const event = {
        key,
        code,
        keyCode: 0,
        altKey: false,
        ctrlKey: false,
        metaKey: false,
        shiftKey: false,
        repeat: false,
        target: target || { matches: () => false, isContentEditable: false },
        prevented: false,
        stopped: false,
        immediateStopped: false,
        preventDefault() { this.prevented = true; },
        stopPropagation() { this.stopped = true; },
        stopImmediatePropagation() { this.immediateStopped = true; },
        ...extra
    };
    return event;
}

module.exports = {FakeNode, makeKeyEvent};
