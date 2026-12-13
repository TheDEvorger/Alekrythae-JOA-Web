#!/usr/bin/env node
"use strict";
// "Masayı Aç": this computer hosts the table, like a listen server in Don't Starve
// Together. Friends join from anywhere through a free Cloudflare quick tunnel; on the
// same Wi-Fi they can also use the local address. Saves stay on this computer.
//   node server/host.js [--port 8080] [--data <folder>] [--no-tunnel] [--no-browser]
process.removeAllListeners("warning");
process.on("warning", (warning) => {
    if (warning.name !== "ExperimentalWarning") console.warn(warning.stack || String(warning));
});

const readline = require("node:readline");
const { spawn } = require("node:child_process");
const { loadConfig, readArgs } = require("./config");
const { createServer } = require("./http/app");
const { lanUrls } = require("./http/addresses");
const tunnel = require("./host/tunnel");

const args = readArgs(process.argv.slice(2));
const flag = (name) => args[name] === "true";
const say = (text = "") => console.log(text);

async function listen(server, first) {
    for (let port = first, tries = 0; tries < 20; port++, tries++) {
        const ok = await new Promise((resolve) => {
            server.once("error", () => resolve(false));
            server.listen(port, "0.0.0.0", () => resolve(true));
        });
        if (ok) return server.address().port;
        if (first === 0) break;
    }
    throw new Error(`Boş port bulunamadı (${first} ve sonrası).`);
}

function ask(question) {
    if (!process.stdin.isTTY) return Promise.resolve(false);
    const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) =>
        prompt.question(question, (answer) => {
            prompt.close();
            resolve(!/^(h|hayır|hayir|n|no)$/i.test(answer.trim()));
        }),
    );
}

async function cloudflared(productRoot) {
    let exe = tunnel.find(productRoot);
    if (exe || flag("no-install")) return exe;
    say("İnternetten katılım için Cloudflare'in ücretsiz tünel aracı (cloudflared) gerekiyor; bu bilgisayarda yok.");
    if (!tunnel.hasWinget()) {
        say("Kurulum: https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/");
        return "";
    }
    if (!(await ask("Resmî paket winget ile şimdi kurulsun mu? [E/h] "))) return "";
    if (!tunnel.install()) say("Kurulum tamamlanamadı; masa yalnız yerel ağda açılıyor.");
    exe = tunnel.find(productRoot);
    if (!exe) say("cloudflared kuruldu ama bulunamadı; bu pencereyi kapatıp Masayı Aç'ı yeniden çalıştırın.");
    return exe;
}

function openBrowser(url) {
    const [command, list] =
        process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
    try {
        spawn(command, list, { stdio: "ignore", detached: true, windowsHide: true }).unref();
    } catch (_) {
        /* the address is printed anyway */
    }
}

async function main() {
    const config = loadConfig();
    const server = createServer(config);
    const port = await listen(server, config.port);
    const local = `http://localhost:${port}/`;
    say("Ałek’ryŧhæ JOA · masa bu bilgisayarda açıldı");
    say(`  Sen (Anlatıcı):        ${local}`);
    for (const url of lanUrls(port)) say(`  Aynı ağdaki oyuncular: ${url}`);
    say(`  Kayıtlar:              ${config.dataRoot}`);

    let stopTunnel = () => {};
    if (!flag("no-tunnel")) {
        const exe = await cloudflared(config.productRoot);
        if (exe) {
            say("Cloudflare tüneli açılıyor…");
            stopTunnel = tunnel.open({
                exe,
                port,
                onUrl: (url) => {
                    server.joa.setPublicUrl(url);
                    say(`\n  İnternet adresi: ${url}`);
                    say("  Davet bağlantıları artık bu adresle üretilir (masa panelinden kopyalayın).");
                    say("  Adres her açılışta değişir; eski davet bağlantıları için paneldeki bağlantıyı yeniden paylaşın.\n");
                },
                onLost: () => server.joa.setPublicUrl(""),
            });
        }
    }
    if (!flag("no-browser")) openBrowser(local);
    say("Masayı kapatmak için bu pencereyi kapatın veya Ctrl+C'ye basın. Kapanınca kimse bağlanamaz.");

    let stopping = false;
    const stop = () => {
        if (stopping) return;
        stopping = true;
        say("Masa kapatılıyor…");
        stopTunnel();
        server.joa.hub.close();
        server.close(() => process.exit(0));
        server.closeAllConnections?.();
        setTimeout(() => process.exit(0), 3000).unref();
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    process.on("SIGHUP", stop);
}

const USAGE = `Masayı Aç · node server/host.js [seçenekler]
  --port <n>          İlk denenecek port (varsayılan 8080; doluysa sonraki)
  --data <klasör>     Masa kayıtlarının klasörü (varsayılan server-data/)
  --no-tunnel         Cloudflare tüneli açma; yalnız bu bilgisayar ve aynı ağ
  --no-install        cloudflared yoksa kurmayı önerme
  --no-browser        Tarayıcıyı açma`;

if (flag("help") || flag("h")) {
    say(USAGE);
    process.exit(0);
}

main().catch((error) => {
    console.error(`Masa açılamadı: ${error.message}`);
    process.exitCode = 1;
});
