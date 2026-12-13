"use strict";
// A "masa" (table) is one group of people sharing adventures. Each table has its own
// data root, an invite secret, an optional table password and player accounts. A player
// account is a name with a personal password, so the same person (and their character)
// comes back after a new tunnel address or browser drops the session cookie.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { atomicWrite } = require("../storage/files");
const { hashPassword, checkPassword, LoginLimiter, PASSWORD_MIN } = require("./accounts");

const TABLE_ID = /^[a-z0-9]{10}$/;
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const COLORS = ["#7fd3ff", "#ffb86b", "#b9f18c", "#ff8fb1", "#c7a6ff", "#ffe27a", "#8ff0dc", "#ff9e7a"];
const SESSIONS_PER_PLAYER = 12;
// An invite link can travel further than meant: accounts per table are capped, and sign-in
// attempts per table are rate limited so password hashing cannot be used to stall the host.
const PLAYERS_PER_TABLE = 40;
const JOIN_ATTEMPTS_PER_MINUTE = 30;
const secret = (bytes = 24) => crypto.randomBytes(bytes).toString("base64url");
const digest = (value) => crypto.createHash("sha256").update(String(value)).digest("hex");
const folded = (name) => String(name).toLocaleLowerCase("tr");

function randomId() {
    let id = "";
    for (const byte of crypto.randomBytes(10)) id += ALPHABET[byte % ALPHABET.length];
    return id;
}

function sameSecret(expected, actual) {
    const a = Buffer.from(digest(expected)),
        b = Buffer.from(digest(actual));
    return crypto.timingSafeEqual(a, b);
}

function cleanName(raw, fallback, limit = 40) {
    const name = String(raw ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim();
    return name.slice(0, limit) || fallback;
}

// Sessions were stored as digest -> player id; newer ones also keep when they were opened.
const sessionPlayer = (entry) => (typeof entry === "string" ? entry : entry?.p);

class Tables {
    constructor(dataRoot) {
        this.root = path.join(dataRoot, "tables");
        this.cache = new Map();
        this.limiter = new LoginLimiter();
        this.attempts = new LoginLimiter({ windowMs: 60 * 1000, allowed: JOIN_ATTEMPTS_PER_MINUTE });
        fs.mkdirSync(this.root, { recursive: true });
    }

    dir(id) {
        return TABLE_ID.test(String(id)) ? path.join(this.root, id) : null;
    }

    load(id) {
        if (this.cache.has(id)) return this.cache.get(id);
        const dir = this.dir(id);
        if (!dir || !fs.existsSync(path.join(dir, "table.json"))) return null;
        const table = JSON.parse(fs.readFileSync(path.join(dir, "table.json"), "utf8"));
        this.cache.set(id, table);
        return table;
    }

    save(table) {
        atomicWrite(path.join(this.dir(table.id), "table.json"), JSON.stringify(table, null, 2));
    }

    roots(table, playerId) {
        const dir = this.dir(table.id);
        return {
            tableDir: dir,
            tableRoot: path.join(dir, "root"),
            playerRoot: path.join(dir, "players", String(playerId || "_"), "Settings"),
        };
    }

    create({ name, masterName, password, masterPassword }) {
        if (masterPassword !== undefined && String(masterPassword).length < PASSWORD_MIN) return { error: "weak_password" };
        let id = randomId();
        while (fs.existsSync(this.dir(id))) id = randomId();
        const table = {
            id,
            name: cleanName(name, "Ałek’ryŧhæ Masası", 60),
            createdAt: new Date().toISOString(),
            invite: secret(18),
            password: password ? hashPassword(password) : null,
            players: {},
            sessions: {},
        };
        fs.mkdirSync(path.join(this.dir(id), "root", "Games"), { recursive: true });
        fs.mkdirSync(path.join(this.dir(id), "root", "Data"), { recursive: true });
        this.cache.set(id, table);
        return { table, ...this.addPlayer(table, masterName, "master", masterPassword) };
    }

    findPlayer(table, name) {
        const key = folded(name);
        return Object.values(table.players).find((player) => folded(player.name) === key) || null;
    }

    addPlayer(table, rawName, role, password) {
        const base = cleanName(rawName, role === "master" ? "Anlatıcı" : "Gezgin");
        let name = base;
        for (let n = 2; this.findPlayer(table, name); n++) name = `${base} (${n})`;
        const id = `p_${secret(9)}`;
        const player = { id, name, role, color: COLORS[Object.keys(table.players).length % COLORS.length], joinedAt: new Date().toISOString() };
        player.password = password ? hashPassword(password) : null;
        table.players[id] = player;
        return { player, token: this.openSession(table, player) };
    }

    openSession(table, player) {
        const token = secret(32);
        const mine = Object.entries(table.sessions).filter(([, entry]) => sessionPlayer(entry) === player.id);
        mine.sort((a, b) => Number(a[1]?.at || 0) - Number(b[1]?.at || 0));
        for (const [key] of mine.slice(0, Math.max(0, mine.length - SESSIONS_PER_PLAYER + 1))) delete table.sessions[key];
        table.sessions[digest(token)] = { p: player.id, at: Date.now() };
        player.lastLoginAt = new Date().toISOString();
        this.save(table);
        return token;
    }

    // Sign-in and sign-up are one form: a known name needs its password; a new name with
    // the invite (and the table password, if any) opens an account. A name without a
    // password yet (older table, or reset by the master) takes the password typed now;
    // the master's own account can only be claimed that way from the host machine.
    join(id, { invite, name, password, tablePassword }, { local = false } = {}) {
        const table = this.load(id);
        if (!table) return { error: "table_not_found" };
        const invited = sameSecret(table.invite, String(invite || ""));
        if (!invited && !local) return { error: "invalid_invite" };
        const login = cleanName(name, "");
        if (!login) return { error: "invalid_name" };
        const limitKey = `${table.id}:${folded(login)}`;
        if (this.limiter.blocked(limitKey) || this.attempts.blocked(table.id)) return { error: "too_many_attempts" };
        this.attempts.fail(table.id);
        const existing = this.findPlayer(table, login);
        if (existing?.password) {
            if (!checkPassword(existing.password, password)) {
                this.limiter.fail(limitKey);
                return { error: "invalid_login" };
            }
            this.limiter.clear(limitKey);
            return { table, player: existing, token: this.openSession(table, existing), created: false };
        }
        if (String(password ?? "").length < PASSWORD_MIN) return { error: "weak_password" };
        if (existing?.role === "master" && !local) return { error: "invalid_login" };
        if (!invited) return { error: "invalid_invite" };
        if (!existing && table.password && !checkPassword(table.password, tablePassword)) {
            this.limiter.fail(limitKey);
            return { error: "invalid_password" };
        }
        if (existing) {
            existing.password = hashPassword(password);
            return { table, player: existing, token: this.openSession(table, existing), created: false };
        }
        if (Object.keys(table.players).length >= PLAYERS_PER_TABLE) return { error: "table_full" };
        return { table, ...this.addPlayer(table, login, "player", password), created: true };
    }

    authenticate(id, token) {
        const table = token ? this.load(id) : null;
        const playerId = table ? sessionPlayer(table.sessions[digest(token)]) : null;
        const player = playerId ? table.players[playerId] : null;
        return player ? { table, player } : null;
    }

    // The master clears a forgotten password: the player's sessions end and the next
    // sign-in with that name sets a new password.
    resetPassword(table, playerId) {
        const player = table.players[playerId];
        if (!player) return { ok: false, error: "not_found" };
        if (player.role === "master") return { ok: false, error: "master_account" };
        player.password = null;
        for (const [key, entry] of Object.entries(table.sessions)) if (sessionPlayer(entry) === playerId) delete table.sessions[key];
        this.save(table);
        return { ok: true };
    }

    validInvite(table, invite) {
        return !!table && sameSecret(table.invite, String(invite || ""));
    }

    rotateInvite(table) {
        table.invite = secret(18);
        this.save(table);
        return table.invite;
    }

    publicInfo(table) {
        return { id: table.id, name: table.name, needsPassword: !!table.password, players: Object.keys(table.players).length };
    }

    roster(table) {
        return Object.values(table.players).map((player) => ({
            playerId: player.id, name: player.name, role: player.role, color: player.color,
            needsPassword: !player.password, lastLoginAt: player.lastLoginAt || player.joinedAt || "",
        }));
    }
}

module.exports = { Tables, cleanName, PLAYERS_PER_TABLE, JOIN_ATTEMPTS_PER_MINUTE };
