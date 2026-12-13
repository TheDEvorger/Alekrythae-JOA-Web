"use strict";
const { FakeNode } = require("./fake-dom");

// Linked children model real node identity/moves; layout dimensions are supplied
// by tests. This is an operation counter, not a browser layout implementation.
class InventoryNode extends FakeNode {
    constructor(tag, ownerDocument, metrics = {}) {
        super(tag);
        this.ownerDocument = ownerDocument;
        this.metrics = metrics;
        this.parts = new Map();
        this.clientWidth = 420;
        this.clientHeight = 300;
        this.scrollWidth = 500;
        this.scrollHeight = 700;
        this.scrollTop = 12;
        this.scrollLeft = 8;
        this.captures = new Set();
        const styles = new Map();
        this.style = {
            setProperty: (key, value) => {
                this.count("styles");
                styles.set(key, String(value));
            },
            removeProperty: (key) => {
                this.count("styles");
                styles.delete(key);
            },
            getPropertyValue: (key) => styles.get(key) || "",
        };
        this.dataset = new Proxy(
            {},
            {
                set: (target, key, value) => {
                    this.count("data");
                    target[key] = String(value);
                    return true;
                },
            },
        );
        this.classList = {
            contains: (key) => this.classes().has(key),
            add: (...keys) => {
                const values = this.classes();
                keys.forEach((key) => values.add(key));
                this.setClasses(values);
            },
            remove: (...keys) => {
                const values = this.classes();
                keys.forEach((key) => values.delete(key));
                this.setClasses(values);
            },
            toggle: (key, force) => {
                const values = this.classes(),
                    present = force ?? !values.has(key);
                present ? values.add(key) : values.delete(key);
                this.setClasses(values);
                return present;
            },
        };
    }
    count(key) {
        this.metrics[key] = (this.metrics[key] || 0) + 1;
    }
    classes() {
        return new Set((this.className || "").split(/\s+/).filter(Boolean));
    }
    setClasses(values) {
        const text = [...values].join(" ");
        if (text !== this.className) {
            this.count("classes");
            this.className = text;
        }
    }
    get className() {
        return this.classText || "";
    }
    set className(value) {
        if (value === "joa-tree-row" && !this.classText) this.count("createdRows");
        this.classText = value;
    }
    get title() {
        return this.titleText;
    }
    set title(value) {
        this.count("titles");
        this.titleText = value;
    }
    get childNodes() {
        const children = [];
        for (let node = this.firstChild; node; node = node.nextSibling) children.push(node);
        return children;
    }
    set childNodes(nodes) {
        this.firstChild = this.lastChild = null;
        for (const node of nodes) this.appendChild(node);
    }
    get innerHTML() {
        return this.markup || "";
    }
    set innerHTML(value) {
        this.count("htmlWrites");
        for (const part of this.parts.values()) part.detachState();
        this.parts.clear();
        this.markup = value;
    }
    appendChild(node) {
        return this.insertBefore(node, null);
    }
    insertBefore(node, anchor) {
        if (anchor && anchor.parentNode !== this) throw new Error("Anchor belongs to another parent");
        if (node === anchor) return node;
        node.remove();
        this.count("insertions");
        node.parentNode = this;
        node.previousSibling = anchor ? anchor.previousSibling : this.lastChild;
        node.nextSibling = anchor;
        if (node.previousSibling) node.previousSibling.nextSibling = node;
        else this.firstChild = node;
        if (anchor) anchor.previousSibling = node;
        else this.lastChild = node;
        return node;
    }
    replaceChildren(...nodes) {
        this.count("replacements");
        for (const node of this.childNodes) node.remove();
        for (const node of nodes) this.appendChild(node);
    }
    detachState() {
        if (this.contains(this.ownerDocument?.activeElement)) this.ownerDocument.activeElement = null;
        this.captures.clear();
        this.parentNode = null;
    }
    remove() {
        const parent = this.parentNode;
        if (!parent) return;
        this.count("removals");
        if (this.previousSibling) this.previousSibling.nextSibling = this.nextSibling;
        else parent.firstChild = this.nextSibling;
        if (this.nextSibling) this.nextSibling.previousSibling = this.previousSibling;
        else parent.lastChild = this.previousSibling;
        this.detachState();
        this.nextSibling = this.previousSibling = null;
    }
    contains(node) {
        for (let current = node; current; current = current.parentNode) if (current === this) return true;
        return false;
    }
    querySelector(selector) {
        for (const child of this.childNodes) {
            if (selector === `.${child.className}`) return child;
            const found = child.querySelector(selector);
            if (found) return found;
        }
        const token = selector.startsWith(".") ? selector.slice(1).split(" ")[0] : `<${selector}`;
        if (!this.innerHTML.includes(token)) return null;
        if (!this.parts.has(selector)) {
            const part = new InventoryNode(selector === "button" ? "button" : "span", this.ownerDocument, this.metrics);
            part.parentNode = this;
            part.textContent = this.innerHTML.match(/<strong>(.*?)<\/strong>/)?.[1] || "";
            this.parts.set(selector, part);
        }
        return this.parts.get(selector);
    }
    focus() {
        this.ownerDocument.activeElement = this;
    }
    setPointerCapture(id) {
        this.captures.add(id);
    }
    releasePointerCapture(id) {
        this.captures.delete(id);
    }
    hasPointerCapture(id) {
        return this.captures.has(id);
    }
}

module.exports = { InventoryNode };
