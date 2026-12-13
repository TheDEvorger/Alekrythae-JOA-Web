"use strict";
// Addresses other people can use to reach this server. Invite links must never point at
// "localhost": that only works on the host's own computer.
const os = require("node:os");

function rank(ip) {
    if (ip.startsWith("192.168.")) return 0;
    if (ip.startsWith("10.")) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
    return 3;
}

function lanAddresses() {
    const found = [];
    for (const list of Object.values(os.networkInterfaces()))
        for (const entry of list || [])
            if (entry.family === "IPv4" && !entry.internal && !entry.address.startsWith("169.254.")) found.push(entry.address);
    return [...new Set(found)].sort((a, b) => rank(a) - rank(b));
}

const lanUrls = (port) => (port ? lanAddresses().map((ip) => `http://${ip}:${port}/`) : []);

function normalizePublicUrl(value) {
    if (!value) return "";
    const url = new URL(String(value));
    if (!/^https?:$/.test(url.protocol)) throw new Error("Genel adres http(s) olmalı.");
    return `${url.protocol}//${url.host}/`;
}

module.exports = { lanUrls, normalizePublicUrl };
