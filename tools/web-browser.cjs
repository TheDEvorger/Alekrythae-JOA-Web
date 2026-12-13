"use strict";
// Headless Edge/Chrome with its own temporary profile, driven over CDP. Only the browser
// process started here is ever stopped; user browsers and profiles are never touched.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const CANDIDATES = [
    process.env.JOA_BROWSER,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
].filter(Boolean);

async function freePort() {
    const server = net.createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    await new Promise((resolve) => server.close(resolve));
    return port;
}

async function connect(url) {
    const socket = new WebSocket(url),
        pending = new Map(),
        listeners = new Map();
    let sequence = 0;
    socket.addEventListener("message", (event) => {
        const message = JSON.parse(event.data);
        const entry = pending.get(message.id);
        if (entry) {
            pending.delete(message.id);
            clearTimeout(entry.timer);
            if (message.error) entry.reject(Error(JSON.stringify(message.error)));
            else entry.resolve(message.result);
        } else if (message.method) for (const listener of listeners.get(message.method) || []) listener(message.params);
    });
    await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", reject, { once: true });
    });
    const call = (method, params = {}) =>
        new Promise((resolve, reject) => {
            const id = ++sequence;
            const timer = setTimeout(() => (pending.delete(id), reject(Error(`CDP timeout: ${method}`))), 20000);
            pending.set(id, { resolve, reject, timer });
            socket.send(JSON.stringify({ id, method, params }));
        });
    const on = (method, listener) => listeners.set(method, [...(listeners.get(method) || []), listener]);
    return { call, on, close: () => socket.close() };
}

async function launchBrowser({ width = 1600, height = 900 } = {}) {
    const executable = CANDIDATES.find((file) => fs.existsSync(file));
    if (!executable) throw Error("Edge/Chrome bulunamadı; JOA_BROWSER ile yol verin.");
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "joa-web-browser-"));
    const port = await freePort();
    const child = spawn(executable, [
        "--headless=new", `--remote-debugging-port=${port}`, "--remote-debugging-address=127.0.0.1", `--user-data-dir=${profile}`,
        "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--autoplay-policy=no-user-gesture-required",
        `--window-size=${width},${height}`, "about:blank",
    ], { stdio: "ignore", windowsHide: true });
    let target;
    for (let until = Date.now() + 30000; !target && Date.now() < until; ) {
        try {
            target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
        } catch (_) {
            /* not ready */
        }
        if (!target) await delay(100);
    }
    if (!target) {
        child.kill();
        throw Error("Tarayıcı CDP bağlantısı açılmadı.");
    }
    const cdp = await connect(target.webSocketDebuggerUrl);
    const problems = [];
    cdp.on("Runtime.exceptionThrown", (event) => problems.push(`exception: ${event.exceptionDetails?.exception?.description || event.exceptionDetails?.text}`));
    cdp.on("Runtime.consoleAPICalled", (event) => {
        if (event.type === "error") problems.push(`console.error: ${event.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 400)}`);
    });
    cdp.on("Log.entryAdded", ({ entry }) => {
        if (entry.level === "error" && !/favicon/.test(entry.url || "")) problems.push(`log: ${entry.text}`.slice(0, 400));
    });
    await cdp.call("Log.enable");
    await cdp.call("Runtime.enable");
    await cdp.call("Page.enable");
    await cdp.call("Network.enable");
    await cdp.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

    const evaluate = async (expression) => {
        const result = await cdp.call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
        if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails).slice(0, 600));
        return result.result?.value;
    };
    const wait = async (expression, label, timeout = 60000) => {
        for (let until = Date.now() + timeout; Date.now() < until; ) {
            if (await evaluate(expression).catch(() => false)) return;
            await delay(80);
        }
        throw Error(`Zaman aşımı: ${label}`);
    };
    const key = async (value, code = value, virtual = value.toUpperCase().charCodeAt(0)) => {
        for (const type of ["keyDown", "keyUp"])
            await cdp.call("Input.dispatchKeyEvent", { type, key: value, code, windowsVirtualKeyCode: virtual, nativeVirtualKeyCode: virtual });
    };
    const click = async (selector) => {
        const s = JSON.stringify(selector);
        await wait(`(()=>{const n=document.querySelector(${s});if(!n)return false;const r=n.getBoundingClientRect(),
            hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&n.contains(hit);})()`, `${selector} tıklanabilir`);
        const point = await evaluate(`(()=>{const r=document.querySelector(${s}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
        for (const type of ["mousePressed", "mouseReleased"]) await cdp.call("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    };
    const screenshot = async (file) => {
        const shot = await cdp.call("Page.captureScreenshot", { format: "png" });
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
    };
    const close = async () => {
        try {
            await cdp.call("Browser.close").catch(() => {});
        } finally {
            cdp.close();
            await delay(500);
            if (child.exitCode === null) child.kill();
            await delay(300);
            fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
        }
    };
    return { cdp, evaluate, wait, key, click, screenshot, close, problems, delay };
}

module.exports = { launchBrowser, delay };
