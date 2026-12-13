"use strict";
// Minimal 8-bit RGB/RGBA PNG decoder (CDP screenshots) and a per-channel pixel difference summary.
const zlib = require("node:zlib");
function decode(buffer) {
    let offset = 8, width = 0, height = 0, type = 0;
    const parts = [];
    while (offset < buffer.length) {
        const length = buffer.readUInt32BE(offset), name = buffer.toString("ascii", offset + 4, offset + 8);
        const data = buffer.subarray(offset + 8, offset + 8 + length);
        if (name === "IHDR") {
            width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9];
            if (data[8] !== 8 || ![2, 6].includes(type) || data[12]) throw Error("Only 8-bit, non-interlaced RGB/RGBA PNG");
        } else if (name === "IDAT") parts.push(data);
        offset += length + 12;
    }
    const channels = type === 6 ? 4 : 3, stride = width * channels, raw = zlib.inflateSync(Buffer.concat(parts));
    const rows = Buffer.alloc(height * stride), rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let x = 0; x < stride; x++) {
            const left = x >= channels ? rows[y * stride + x - channels] : 0, up = y ? rows[(y - 1) * stride + x] : 0;
            const corner = y && x >= channels ? rows[(y - 1) * stride + x - channels] : 0;
            const p = left + up - corner, pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - corner);
            const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
            const add = [0, left, up, (left + up) >> 1, paeth][filter];
            rows[y * stride + x] = (line[x] + add) & 255;
        }
    }
    for (let i = 0, j = 0; i < width * height; i++, j += channels) {
        rgba[i * 4] = rows[j]; rgba[i * 4 + 1] = rows[j + 1]; rgba[i * 4 + 2] = rows[j + 2]; rgba[i * 4 + 3] = channels === 4 ? rows[j + 3] : 255;
    }
    return { width, height, data: rgba };
}
function diff(left, right, region = { x: 0, y: 0, width: left.width, height: left.height }) {
    if (left.width !== right.width || left.height !== right.height) throw Error("Image sizes differ");
    const x0 = Math.max(0, Math.floor(region.x)), y0 = Math.max(0, Math.floor(region.y));
    const x1 = Math.min(left.width, Math.ceil(region.x + region.width)), y1 = Math.min(left.height, Math.ceil(region.y + region.height));
    const result = { compared: 0, differ: 0, over2: 0, over8: 0, over16: 0, max: 0, mean: 0 };
    let sum = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * left.width + x) * 4;
        const d = Math.max(Math.abs(left.data[i] - right.data[i]), Math.abs(left.data[i + 1] - right.data[i + 1]), Math.abs(left.data[i + 2] - right.data[i + 2]));
        result.compared++; sum += d;
        if (d) result.differ++;
        if (d > 2) result.over2++;
        if (d > 8) result.over8++;
        if (d > 16) result.over16++;
        if (d > result.max) result.max = d;
    }
    result.mean = Math.round((sum / Math.max(1, result.compared)) * 1000) / 1000;
    return result;
}
module.exports = { decode, diff };
