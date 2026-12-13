"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { InventoryNode } = require("./inventory-dom");
const { createMevcudatController } = require("./mevcudat-controller");
const plain = (value) => JSON.parse(JSON.stringify(value));

function loadInventoryTree() {
    const context = vm.createContext({ window: {} });
    const file = path.resolve(__dirname, "../../modules/mevcudat/tree/projection.js");
    vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
    return context.window.AlekrythaeInventoryTree;
}

async function inventoryHarness(cards) {
    let reads = 0;
    const h = await createMevcudatController({
        listJoAInventoryEntities: () => {
            reads++;
            return cards;
        },
    });
    const metrics = {},
        doc = h.sandbox.document;
    doc.createElement = (tag) => new InventoryNode(tag, doc, metrics);
    doc.documentElement = doc.createElement("html");
    doc.body = doc.createElement("body");
    const host = doc.createElement("section");
    h.controller.overlay.querySelector = (selector) => (selector === ".joa-inventory-tree" ? host : null);
    h.controller.renderInventory = Object.getPrototypeOf(h.controller).renderInventory.bind(h.controller);
    const resetMetrics = () => {
        for (const key of Object.keys(metrics)) delete metrics[key];
    };
    return { ...h, host, metrics, resetMetrics, reads: () => reads, rows: () => host.childNodes[0].childNodes };
}

module.exports = { loadInventoryTree, inventoryHarness, plain };
