"use strict";
// Path policy shared by every server storage service. The browser only ever sends
// package-relative paths; nothing here accepts an absolute or parent-relative path.
const path = require("node:path");

const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)$/i;
const INVALID_NAME = /[<>:"/\\|?*\u0000-\u001f]/;
const INVALID_SEGMENT = /[<>:"|?*\u0000-\u001f]/;

function unsafeName(name) {
    return !name || name === "." || name === ".." || /[. ]$/.test(name) || RESERVED.test(name.split(".")[0]);
}

// Mirrors Core's adventure folder rule: one plain file-system name, NFC, ≤ 120 characters.
function normalizeFolder(candidate) {
    const folder = String(candidate ?? "").normalize("NFC").trim();
    if (folder.length > 120 || INVALID_NAME.test(folder) || unsafeName(folder)) return "";
    return folder;
}

function splitRelative(raw, { allowRoot = false } = {}) {
    if (typeof raw !== "string") return null;
    const text = raw.replace(/\\/g, "/");
    if (!text) return allowRoot ? [] : null;
    if (text.length > 1024 || text.startsWith("/") || /^[a-z]:/i.test(text)) return null;
    const parts = text.replace(/\/+$/, "").split("/");
    if (parts.some((part) => INVALID_SEGMENT.test(part) || unsafeName(part))) return null;
    return parts.map((part) => part.normalize("NFC"));
}

function within(root, parts) {
    const base = path.resolve(root);
    const full = path.resolve(base, ...parts);
    if (full !== base && !full.startsWith(base + path.sep)) return null;
    return full;
}

const DOCUMENT_KEY = /^[a-zA-Z0-9_.-]{1,80}$/;
const validDocumentKey = (key) => typeof key === "string" && DOCUMENT_KEY.test(key);

module.exports = { normalizeFolder, splitRelative, within, validDocumentKey };
