"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const { productRoot } = require("./helpers");
const { BRIDGE_SCRIPTS } = require("../http/host-page");

const sources = () =>
    ["server", "web"]
        .flatMap((dir) => fs.readdirSync(path.join(productRoot, dir), { recursive: true }).map((file) => path.join(dir, file)))
        .concat(fs.readdirSync(path.join(productRoot, "tools")).filter((file) => file.startsWith("web-")).map((file) => path.join("tools", file)))
        .filter((file) => /\.(c?js|css|html)$/.test(file));

test("web host sources keep the 300-line / 220-column budget and parse", () => {
    const files = sources();
    assert.ok(files.length > 30);
    for (const file of files) {
        const text = fs.readFileSync(path.join(productRoot, file), "utf8");
        const lines = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
        assert.ok(lines.length <= 300, `${file}: ${lines.length} lines`);
        const columns = Math.max(...lines.map((line) => [...line].length));
        assert.ok(columns <= 220, `${file}: ${columns} columns`);
        if (file.startsWith("web") && file.endsWith(".js")) new vm.Script(text, { filename: file });
    }
});

test("every bridge script named by the table page exists and the page never uses Core hosts", () => {
    for (const script of BRIDGE_SCRIPTS) assert.ok(fs.existsSync(path.join(productRoot, "web", script)), script);
    for (const file of sources().filter((name) => name.startsWith("web"))) {
        const text = fs.readFileSync(path.join(productRoot, file), "utf8");
        assert.ok(!/chrome\.webview/.test(text), `${file} depends on the WebView2 host`);
    }
});
