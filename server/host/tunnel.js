"use strict";
// Cloudflare quick tunnel ("TryCloudflare"): no account, no router setup. cloudflared
// opens an outbound connection and prints a random https://*.trycloudflare.com address
// that forwards to this computer. The address changes every time the tunnel starts.
const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const EXE = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";

function candidates(productRoot) {
    const env = process.env;
    const fromPath = String(env.PATH || "").split(path.delimiter).filter(Boolean).map((dir) => path.join(dir, EXE));
    return [
        env.JOA_CLOUDFLARED,
        path.join(productRoot, ".tools", EXE),
        ...fromPath,
        env["ProgramFiles(x86)"] && path.join(env["ProgramFiles(x86)"], "cloudflared", EXE),
        env.ProgramFiles && path.join(env.ProgramFiles, "cloudflared", EXE),
        env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links", EXE),
        "/usr/local/bin/cloudflared",
        "/usr/bin/cloudflared",
        "/opt/homebrew/bin/cloudflared",
    ].filter(Boolean);
}

const find = (productRoot) => candidates(productRoot).find((file) => fs.existsSync(file)) || "";

const hasWinget = () => process.platform === "win32" && spawnSync("winget", ["--version"], { stdio: "ignore", shell: false }).status === 0;

// Installs the official package with winget, only after the host agreed.
function install() {
    const result = spawnSync("winget", ["install", "--id", "Cloudflare.cloudflared", "-e", "--accept-source-agreements", "--accept-package-agreements"], {
        stdio: "inherit",
    });
    return result.status === 0;
}

// Starts cloudflared and keeps it running; onUrl gets every new public address.
function open({ exe, port, onUrl, onLost, log = console.log }) {
    let child = null,
        stopped = false,
        restarts = 0,
        published = false;
    const launch = () => {
        const args = ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${port}`];
        child = /\.c?js$/i.test(exe)
            ? spawn(process.execPath, [exe, ...args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true })
            : spawn(exe, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
        published = false;
        const recent = [];
        const read = (chunk) => {
            for (const line of String(chunk).split(/\r?\n/)) {
                if (!line.trim()) continue;
                recent.push(line);
                if (recent.length > 12) recent.shift();
                const match = URL_PATTERN.exec(line);
                if (match && !published) {
                    published = true;
                    restarts = 0;
                    onUrl(match[0]);
                }
            }
        };
        child.stdout.on("data", read);
        child.stderr.on("data", read);
        child.on("error", (error) => log(`Tünel başlatılamadı: ${error.message}`));
        child.on("exit", (code) => {
            if (stopped) return;
            onLost();
            if (!published) log(`Tünel açılamadı (çıkış ${code}). Son satırlar:\n  ${recent.join("\n  ")}`);
            if (restarts++ >= 5) return log("Tünel tekrar tekrar kapandı; masa yalnız yerel ağda açık kalıyor.");
            log("Tünel kapandı; yeniden açılıyor (yeni adres alınacak)…");
            setTimeout(launch, Math.min(30000, 2000 * restarts));
        });
    };
    launch();
    return () => {
        stopped = true;
        if (child && child.exitCode === null) child.kill();
    };
}

module.exports = { find, hasWinget, install, open, URL_PATTERN };
