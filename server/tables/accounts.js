"use strict";
// Password hashing and a small failed-sign-in limiter for table accounts.
const crypto = require("node:crypto");

const PASSWORD_MIN = 4;
const WINDOW_MS = 10 * 60 * 1000;
const FAILURES_ALLOWED = 8;

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    return { salt, hash: crypto.scryptSync(String(password), salt, 32).toString("hex") };
}

// No stored hash means no password is required (an open table password).
function checkPassword(stored, password) {
    if (!stored) return true;
    const actual = crypto.scryptSync(String(password ?? ""), stored.salt, 32);
    return crypto.timingSafeEqual(actual, Buffer.from(stored.hash, "hex"));
}

// Failures are counted per table and name in memory; a restart clears them.
class LoginLimiter {
    constructor({ windowMs = WINDOW_MS, allowed = FAILURES_ALLOWED } = {}) {
        this.windowMs = windowMs;
        this.allowed = allowed;
        this.failures = new Map();
    }

    recent(key) {
        const since = Date.now() - this.windowMs;
        const list = (this.failures.get(key) || []).filter((at) => at > since);
        if (list.length) this.failures.set(key, list);
        else this.failures.delete(key);
        return list;
    }

    blocked(key) {
        return this.recent(key).length >= this.allowed;
    }

    fail(key) {
        this.failures.set(key, [...this.recent(key), Date.now()]);
    }

    clear(key) {
        this.failures.delete(key);
    }
}

module.exports = { hashPassword, checkPassword, LoginLimiter, PASSWORD_MIN };
