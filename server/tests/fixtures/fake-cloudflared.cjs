"use strict";
// Test double for cloudflared: prints the quick-tunnel banner the way cloudflared does
// (on stderr) and exits as soon as the process that started it is gone.
process.stderr.write("2026-11-22T00:00:00Z INF Requesting new quick Tunnel on trycloudflare.com...\n");
process.stderr.write("2026-11-22T00:00:01Z INF |  https://joa-test-tunnel.trycloudflare.com                    |\n");
const parent = process.ppid;
setInterval(() => {
    try {
        process.kill(parent, 0);
    } catch (_) {
        process.exit(0);
    }
}, 300);
