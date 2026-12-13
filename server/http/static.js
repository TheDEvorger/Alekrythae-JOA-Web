"use strict";
// Static files with ETag revalidation and byte ranges (audio/video seeking).
const fs = require("node:fs");
const path = require("node:path");
const { send, SECURITY_HEADERS } = require("./respond");

const TYPES = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".alek": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
    ".bmp": "image/bmp", ".avif": "image/avif", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
    ".m3a": "audio/mp4", ".aac": "audio/aac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".opus": "audio/ogg",
    ".flac": "audio/flac", ".wma": "audio/x-ms-wma", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
    ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".md": "text/markdown; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
};

const typeOf = (file) => TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";

// Files in the table's shared folders and a player's own folder were written by table members.
// They may be shown as pictures, sound or video, but opened on their own (a link, a new tab)
// they never run as a page or script under the table's address: the response is sandboxed
// and anything the browser would execute or style with is handed over as a download.
const MEMBER_FILE_POLICY = "default-src 'none'; img-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'unsafe-inline'; sandbox";
const ACTIVE_TYPE = /^(text\/(html|javascript|css|xml)|application\/(xhtml\+xml|xml|octet-stream))/;
function memberFileHeaders(file) {
    const headers = { "Content-Security-Policy": MEMBER_FILE_POLICY };
    if (ACTIVE_TYPE.test(typeOf(file))) Object.assign(headers, { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": "attachment" });
    return headers;
}

function parseRange(header, size) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim());
    if (!match || (!match[1] && !match[2])) return null;
    let start = match[1] ? Number(match[1]) : size - Number(match[2]);
    let end = match[1] && match[2] ? Number(match[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    return start <= end ? { start, end } : "invalid";
}

function serveFile(req, res, file, { cache = "no-cache", headers: extra = {} } = {}) {
    let stat;
    try {
        stat = fs.statSync(file);
    } catch (_) {
        return send(res, 404, "Bulunamadı", { "Content-Type": "text/plain; charset=utf-8" });
    }
    if (!stat.isFile()) return send(res, 404, "Bulunamadı", { "Content-Type": "text/plain; charset=utf-8" });
    const etag = `W/"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`;
    const headers = {
        ...SECURITY_HEADERS,
        "Content-Type": typeOf(file),
        "Cache-Control": cache,
        ETag: etag,
        "Last-Modified": stat.mtime.toUTCString(),
        "Accept-Ranges": "bytes",
        ...extra,
    };
    if (req.headers["if-none-match"] === etag) {
        res.writeHead(304, headers);
        return res.end();
    }
    const range = req.headers.range ? parseRange(req.headers.range, stat.size) : null;
    if (range === "invalid") {
        res.writeHead(416, { ...headers, "Content-Range": `bytes */${stat.size}` });
        return res.end();
    }
    const start = range ? range.start : 0,
        end = range ? range.end : stat.size - 1;
    res.writeHead(range ? 206 : 200, {
        ...headers,
        "Content-Length": stat.size ? end - start + 1 : 0,
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${stat.size}` } : {}),
    });
    if (req.method === "HEAD" || !stat.size) return res.end();
    const stream = fs.createReadStream(file, { start, end });
    stream.on("error", () => res.destroy());
    stream.pipe(res);
}

module.exports = { serveFile, typeOf, memberFileHeaders };
