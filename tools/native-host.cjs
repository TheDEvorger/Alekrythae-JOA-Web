"use strict";
// Private Core/WebView2 host on its own desktop with synthetic data, plus a small CDP client.
// Shared by measurement tools; run-basic-smoke.cjs keeps its own historical copy of this launch path.
const fs = require("node:fs"), path = require("node:path"), os = require("node:os"), net = require("node:net");
const { spawn, execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, ".."), delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    await new Promise(resolve => server.close(resolve));
    return port;
}
async function launch({ snapshot, timeoutSeconds } = {}) {
    const args = [path.join(__dirname, "prepare-webview-3d-smoke.cjs"), "--wheel", ...(snapshot ? ["--snapshot", snapshot] : [])];
    const fixture = execFileSync(process.execPath, args, { cwd: root, encoding: "utf8" }).trim();
    if (timeoutSeconds) fs.writeFileSync(path.join(fixture, "test-host-options.json"), JSON.stringify({ timeoutSeconds }));
    const source = path.resolve(root, "../Alekrythae-Core/tests/Core.DesktopTests/bin/Debug/net10.0-windows10.0.19041.0/win-x64");
    const privateHost = fs.mkdtempSync(path.join(os.tmpdir(), "joa-basic-host-"));
    fs.cpSync(source, privateHost, { recursive: true, filter: from => !/[\\/](KozmikData|Logs)([\\/]|$)|\.log$/i.test(from) });
    const port = await freePort();
    const child = spawn(path.join(privateHost, "Core.DesktopTests.exe"), ["--run", path.join(fixture, "native-smoke.alek")], {
        windowsHide: true, stdio: "ignore", cwd: privateHost,
        env: { ...process.env, WEBVIEW2_USER_DATA_FOLDER: path.join(privateHost, "profile"),
            WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-address=127.0.0.1 --remote-debugging-port=${port}` },
    });
    const state = { exited: false, error: null };
    child.once("exit", () => { state.exited = true; });
    child.once("error", error => { state.error = error; state.exited = true; });
    let url;
    for (let until = Date.now() + 45000; !url && Date.now() < until && !state.exited;) {
        try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === "page")?.webSocketDebuggerUrl; }
        catch (_) {}
        if (!url) await delay(100);
    }
    if (!url) { child.kill(); throw state.error || Error("Private WebView did not become available"); }
    const socket = new WebSocket(url), pending = new Map(), listeners = new Map();
    let sequence = 0;
    socket.addEventListener("message", event => {
        const message = JSON.parse(event.data), entry = pending.get(message.id);
        if (entry) {
            pending.delete(message.id); clearTimeout(entry.timer);
            message.error ? entry.reject(Error(JSON.stringify(message.error))) : entry.resolve(message.result);
        } else if (message.method) for (const listener of listeners.get(message.method) || []) listener(message.params);
    });
    await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
    const call = (method, params = {}) => new Promise((resolve, reject) => {
        const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error("CDP timeout: " + method)); }, 15000);
        pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params }));
    });
    const on = (method, listener) => {
        listeners.set(method, [...(listeners.get(method) || []), listener]);
        return () => listeners.set(method, (listeners.get(method) || []).filter(item => item !== listener));
    };
    const evaluate = async expression => {
        const result = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
        if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails));
        return result.result?.value;
    };
    const wait = async (expression, label, timeout = 60000) => {
        for (let until = Date.now() + timeout; Date.now() < until;) { if (await evaluate(expression)) return; await delay(50); }
        throw Error("Timed out: " + label);
    };
    const key = async (value, code = value, virtual = value.charCodeAt(0)) => {
        for (const type of ["keyDown", "keyUp"])
            await call("Input.dispatchKeyEvent", { type, key: value, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual });
    };
    const click = async selector => {
        const s = JSON.stringify(selector);
        await wait(`(()=>{const n=document.querySelector(${s});if(!n)return false;const r=n.getBoundingClientRect(),
            hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&n.contains(hit);})()`, selector + " reachable");
        const point = await evaluate(`(()=>{const r=document.querySelector(${s}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
        for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    };
    const screenshot = async file => {
        const shot = await call("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
    };
    const close = async ({ exitThroughFarewell = true } = {}) => {
        try {
            if (exitThroughFarewell && !state.exited) {
                await key("Escape", "Escape", 27); await key("F1", "F1", 112);
                await click(".alek-cosmic-farewell .alek-opening-moon");
                for (let n = 0; n < 100 && !state.exited; n++) await delay(100);
            }
        } finally {
            socket.close(); if (!state.exited) child.kill();
            await delay(700);
            const rel = path.relative(os.tmpdir(), privateHost);
            if (!rel.startsWith("joa-basic-host-") || rel.includes(path.sep)) throw Error("Unexpected private host path");
            fs.rmSync(privateHost, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
        }
        return state.exited;
    };
    return { fixture, hostPid: child.pid, state, call, on, evaluate, wait, key, click, screenshot, close, delay };
}
module.exports = { launch, delay };
