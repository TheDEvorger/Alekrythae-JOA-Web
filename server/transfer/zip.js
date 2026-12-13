"use strict";
// Minimal ZIP (PKWARE APPNOTE) writer/reader for .alekdata packages: stored or deflated
// entries, UTF-8 names, no encryption, no ZIP64. Inflation is bounded by declared sizes.
const fs = require("node:fs");
const zlib = require("node:zlib");
const { promisify } = require("node:util");

const deflateRaw = promisify(zlib.deflateRaw);
const LIMIT32 = 0xffffffff;
const STORED_TYPES = /\.(png|jpe?g|webp|gif|avif|mp3|m4a|m3a|aac|ogg|opus|mp4|webm|mov|zip|alekdata)$/i;

function dosTime(date) {
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const year = Math.max(1980, d.getFullYear());
    return {
        time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
        date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    };
}

class ZipWriter {
    constructor(file) {
        this.fd = fs.openSync(file, "wx");
        this.offset = 0;
        this.entries = [];
    }

    write(buffer) {
        fs.writeSync(this.fd, buffer, 0, buffer.length, this.offset);
        this.offset += buffer.length;
    }

    async add(name, data, mtime) {
        const nameBytes = Buffer.from(name, "utf8");
        if (data.length >= LIMIT32 || this.offset >= LIMIT32 || this.entries.length >= 65535) throw new Error("Paket ZIP64 gerektiriyor.");
        const deflated = STORED_TYPES.test(name) ? null : await deflateRaw(data, { level: 6 });
        const useDeflate = !!deflated && deflated.length < data.length;
        const payload = useDeflate ? deflated : data;
        const entry = { nameBytes, crc: zlib.crc32(data), size: data.length, csize: payload.length, method: useDeflate ? 8 : 0, offset: this.offset, ...dosTime(mtime) };
        const header = Buffer.alloc(30);
        header.writeUInt32LE(0x04034b50, 0);
        header.writeUInt16LE(20, 4);
        header.writeUInt16LE(0x0800, 6);
        header.writeUInt16LE(entry.method, 8);
        header.writeUInt16LE(entry.time, 10);
        header.writeUInt16LE(entry.date, 12);
        header.writeUInt32LE(entry.crc, 14);
        header.writeUInt32LE(entry.csize, 18);
        header.writeUInt32LE(entry.size, 22);
        header.writeUInt16LE(nameBytes.length, 26);
        this.write(Buffer.concat([header, nameBytes]));
        this.write(payload);
        this.entries.push(entry);
    }

    finish() {
        const start = this.offset;
        for (const entry of this.entries) {
            const header = Buffer.alloc(46);
            header.writeUInt32LE(0x02014b50, 0);
            header.writeUInt16LE(20, 4);
            header.writeUInt16LE(20, 6);
            header.writeUInt16LE(0x0800, 8);
            header.writeUInt16LE(entry.method, 10);
            header.writeUInt16LE(entry.time, 12);
            header.writeUInt16LE(entry.date, 14);
            header.writeUInt32LE(entry.crc, 16);
            header.writeUInt32LE(entry.csize, 20);
            header.writeUInt32LE(entry.size, 24);
            header.writeUInt16LE(entry.nameBytes.length, 28);
            header.writeUInt32LE(entry.offset, 42);
            this.write(Buffer.concat([header, entry.nameBytes]));
        }
        const end = Buffer.alloc(22);
        end.writeUInt32LE(0x06054b50, 0);
        end.writeUInt16LE(this.entries.length, 8);
        end.writeUInt16LE(this.entries.length, 10);
        end.writeUInt32LE(this.offset - start, 12);
        end.writeUInt32LE(start, 16);
        this.write(end);
        fs.closeSync(this.fd);
    }

    abort() {
        try {
            fs.closeSync(this.fd);
        } catch (_) {
            /* already closed */
        }
    }
}

function readAt(fd, position, length) {
    const buffer = Buffer.alloc(length);
    const read = fs.readSync(fd, buffer, 0, length, position);
    if (read !== length) throw new Error("ZIP dosyası eksik.");
    return buffer;
}

function readEntries(fd, size) {
    const tailLength = Math.min(size, 65557);
    const tail = readAt(fd, size - tailLength, tailLength);
    const at = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (at < 0) throw new Error("Geçerli bir ZIP/.alekdata paketi değil.");
    const count = tail.readUInt16LE(at + 10),
        cdSize = tail.readUInt32LE(at + 12),
        cdOffset = tail.readUInt32LE(at + 16);
    if (count === 0xffff || cdSize === LIMIT32 || cdOffset === LIMIT32) throw new Error("ZIP64 paketleri desteklenmiyor.");
    const directory = readAt(fd, cdOffset, cdSize);
    const entries = [];
    for (let pos = 0, index = 0; index < count; index++) {
        if (directory.readUInt32LE(pos) !== 0x02014b50) throw new Error("ZIP dizini bozuk.");
        const nameLength = directory.readUInt16LE(pos + 28),
            extra = directory.readUInt16LE(pos + 30),
            comment = directory.readUInt16LE(pos + 32);
        entries.push({
            flags: directory.readUInt16LE(pos + 8),
            method: directory.readUInt16LE(pos + 10),
            crc: directory.readUInt32LE(pos + 16),
            csize: directory.readUInt32LE(pos + 20),
            size: directory.readUInt32LE(pos + 24),
            offset: directory.readUInt32LE(pos + 42),
            name: directory.toString("utf8", pos + 46, pos + 46 + nameLength),
        });
        pos += 46 + nameLength + extra + comment;
    }
    return entries;
}

function extract(fd, entry) {
    if (entry.flags & 1) throw new Error(`Şifreli ZIP girdisi desteklenmiyor: ${entry.name}`);
    if (entry.csize === LIMIT32 || entry.size === LIMIT32) throw new Error("ZIP64 paketleri desteklenmiyor.");
    const local = readAt(fd, entry.offset, 30);
    if (local.readUInt32LE(0) !== 0x04034b50) throw new Error(`ZIP girdisi bozuk: ${entry.name}`);
    const start = entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
    const raw = readAt(fd, start, entry.csize);
    let data;
    if (entry.method === 0) data = raw;
    else if (entry.method === 8) data = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, entry.size) });
    else throw new Error(`Desteklenmeyen sıkıştırma: ${entry.name}`);
    if (data.length !== entry.size || zlib.crc32(data) !== entry.crc) throw new Error(`ZIP girdisi doğrulanamadı: ${entry.name}`);
    return data;
}

function openZip(file) {
    const fd = fs.openSync(file, "r");
    try {
        return { fd, entries: readEntries(fd, fs.fstatSync(fd).size), read: (entry) => extract(fd, entry), close: () => fs.closeSync(fd) };
    } catch (error) {
        fs.closeSync(fd);
        throw error;
    }
}

module.exports = { ZipWriter, openZip };
