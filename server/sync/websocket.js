"use strict";
// Minimal RFC 6455 server side for the table's live channel. Cloudflare quick tunnels do
// not carry server-sent events, but they do carry WebSockets. The channel is server→client:
// incoming frames are only read for close/ping/pong; text is capped and otherwise ignored.
const crypto = require("node:crypto");

const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_INCOMING = 64 * 1024;

function frame(opcode, payload = Buffer.alloc(0)) {
    const length = payload.length;
    const header = length < 126 ? Buffer.alloc(2) : length < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    if (length < 126) header[1] = length;
    else if (length < 65536) {
        header[1] = 126;
        header.writeUInt16BE(length, 2);
    } else {
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(length), 2);
    }
    return Buffer.concat([header, payload]);
}

function reject(socket, status, text) {
    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

// Completes the handshake and returns a sink { send(text), end() } for the hub.
function accept(req, socket, { onClose }) {
    const key = String(req.headers["sec-websocket-key"] || "");
    if (String(req.headers.upgrade || "").toLowerCase() !== "websocket" || !/^[A-Za-z0-9+/]{22}==$/.test(key)) {
        reject(socket, 400, "Bad Request");
        return null;
    }
    const digest = crypto.createHash("sha1").update(key + GUID).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${digest}\r\n\r\n`);
    socket.setNoDelay(true);
    let buffer = Buffer.alloc(0),
        closed = false,
        alive = true;

    const finish = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        socket.destroy();
        onClose();
    };
    const write = (data) => {
        if (closed) return;
        try {
            socket.write(data);
        } catch (_) {
            finish();
        }
    };

    // Proxies drop idle connections (Cloudflare after ~100 s); unanswered pings mean a dead peer.
    const heartbeat = setInterval(() => {
        if (!alive) return finish();
        alive = false;
        write(frame(0x9));
    }, 20000);

    socket.on("data", (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        while (buffer.length >= 2) {
            const opcode = buffer[0] & 0x0f,
                masked = (buffer[1] & 0x80) !== 0;
            let length = buffer[1] & 0x7f,
                offset = 2;
            if (length === 126) {
                if (buffer.length < 4) return;
                length = buffer.readUInt16BE(2);
                offset = 4;
            } else if (length === 127) {
                if (buffer.length < 10) return;
                length = Number(buffer.readBigUInt64BE(2));
                offset = 10;
            }
            if (!masked || length > MAX_INCOMING) {
                write(frame(0x8, Buffer.from([0x03, masked ? 0xf1 : 0xea])));
                return finish();
            }
            if (buffer.length < offset + 4 + length) return;
            const mask = buffer.subarray(offset, offset + 4);
            const payload = Buffer.from(buffer.subarray(offset + 4, offset + 4 + length));
            for (let index = 0; index < payload.length; index++) payload[index] ^= mask[index % 4];
            buffer = buffer.subarray(offset + 4 + length);
            alive = true;
            if (opcode === 0x8) {
                write(frame(0x8, payload.subarray(0, 2)));
                return finish();
            }
            if (opcode === 0x9) write(frame(0xa, payload));
        }
    });
    socket.on("close", finish);
    socket.on("error", finish);
    return {
        send: (text) => write(frame(0x1, Buffer.from(text, "utf8"))),
        end: () => {
            write(frame(0x8, Buffer.from([0x03, 0xe9])));
            finish();
        },
    };
}

// Same-origin only: a foreign page must not open a member's channel with their cookie.
function sameOrigin(req, publicUrl) {
    const origin = String(req.headers.origin || "");
    if (!origin) return false;
    let host;
    try {
        host = new URL(origin).host.toLowerCase();
    } catch (_) {
        return false;
    }
    const allowed = [req.headers.host, req.headers["x-forwarded-host"], publicUrl ? new URL(publicUrl).host : ""];
    return allowed.some((value) => value && String(value).toLowerCase() === host);
}

module.exports = { accept, reject, sameOrigin };
