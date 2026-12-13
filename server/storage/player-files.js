"use strict";
// File writes a player (not the master) may make: anything in their own Data/Settings, and new
// media files in an adventure's Media folder (portraits and pictures for their own character).
// Media names are unique per upload, so a player never needs to replace or delete a file.
// Only the picture/sound/video types the application itself offers may be added there: a
// page, script or style sheet in a shared folder would run under the table's address.
const fs = require("node:fs");
const path = require("node:path");
const { resolve } = require("./files");
const { splitRelative } = require("./paths");

const WRITES = new Set(["fs.writeText", "fs.writeJson", "fs.writeBinary", "fs.mkdir", "fs.delete", "upload"]);
// legacy-app.js IMAGE_EXTENSIONS, AUDIO_EXTENSIONS and VIDEO_EXTENSIONS.
const MEDIA_EXTENSIONS = new Set([
    "png", "jpg", "jpeg", "webp", "gif", "bmp", "svg", "avif",
    "mp3", "m4a", "m3a", "mp4", "aac", "wav", "ogg", "opus", "flac", "wma", "webm", "mov",
]);
const PLAYER_FILE_BYTES = 32 * 1024 ** 2;
const SETTINGS_BYTES = 64 * 1024 ** 2;
const MEDIA_BYTES_PER_HOUR = 384 * 1024 ** 2;
const HOUR_MS = 60 * 60 * 1000;

const denied = { ok: false, error: "master_only", message: "Bu dosyayı yalnız masanın Anlatıcısı değiştirebilir." };
const notMedia = { ok: false, error: "media_type", message: "Oyuncular buraya yalnız resim, ses veya video dosyası ekleyebilir." };
const tooLarge = { ok: false, error: "file_too_large", message: "Dosya çok büyük (oyuncu dosyası en çok 32 MB)." };
const settingsFull = { ok: false, error: "settings_full", message: "Kişisel ayar klasörün dolu (en çok 64 MB)." };
const mediaBusy = { ok: false, error: "media_quota", message: "Bu saat için dosya ekleme sınırına ulaştın; biraz sonra yeniden dene." };

const isMedia = (name) => MEDIA_EXTENSIONS.has(path.extname(String(name)).slice(1).toLowerCase());

function playerFileError(roots, op, raw) {
    if (!WRITES.has(op)) return null;
    const parts = splitRelative(String(raw || ""));
    if (!parts?.length) return denied;
    if (parts[0] === "Data" && parts[1] === "Settings") return null;
    const media = parts[0] === "Games" && parts.length >= 3 && parts[2] === "Media";
    if (!media || op === "fs.delete") return denied;
    if (op === "fs.mkdir") return null;
    if (!isMedia(parts[parts.length - 1])) return notMedia;
    const target = resolve(roots, parts.join("/"), { write: true });
    if (target.error) return null;
    return fs.existsSync(target.full) ? denied : null;
}

function folderBytes(dir) {
    let total = 0;
    let entries = [];
    try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (_) {
        return 0;
    }
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) total += folderBytes(full);
        else if (entry.isFile()) total += fs.statSync(full).size;
    }
    return total;
}

// Size limits for one player write of `bytes`: a file cap, a settings folder cap and an
// hourly media budget, so an invited player cannot fill the host's disk.
class PlayerQuota {
    constructor() {
        this.media = new Map();
    }

    check(roots, playerId, raw, bytes) {
        if (bytes > PLAYER_FILE_BYTES) return tooLarge;
        const parts = splitRelative(String(raw || "")) || [];
        if (parts[0] === "Data" && parts[1] === "Settings") {
            const target = resolve(roots, parts.join("/"), { write: true });
            let previous = 0;
            try {
                previous = target.full ? fs.statSync(target.full).size : 0;
            } catch (_) {
                previous = 0;
            }
            return folderBytes(roots.playerRoot) - previous + bytes > SETTINGS_BYTES ? settingsFull : null;
        }
        const since = Date.now() - HOUR_MS;
        const recent = (this.media.get(playerId) || []).filter((entry) => entry.at > since);
        if (recent.reduce((sum, entry) => sum + entry.bytes, 0) + bytes > MEDIA_BYTES_PER_HOUR) return mediaBusy;
        recent.push({ at: Date.now(), bytes });
        this.media.set(playerId, recent);
        return null;
    }
}

module.exports = { playerFileError, PlayerQuota, isMedia, PLAYER_FILE_BYTES, MEDIA_EXTENSIONS };
