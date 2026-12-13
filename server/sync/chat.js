"use strict";
// Out-of-character table chat with fair server-side dice: "/zar 2d6+1" or "/roll d20".
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const MAX_TEXT = 500;
const KEEP_LINES = 300;
const DICE = /^\/(?:zar|roll|r)\s+(\d{0,2})d(\d{1,4})\s*([+-]\s*\d{1,4})?\s*$/i;

function rollDice(text) {
    const match = DICE.exec(text);
    if (!match) return null;
    const count = Math.max(1, Number(match[1] || 1)),
        sides = Number(match[2]),
        bonus = Number(String(match[3] || "0").replace(/\s/g, ""));
    if (count > 50 || sides < 2 || sides > 1000) return null;
    const rolls = Array.from({ length: count }, () => crypto.randomInt(1, sides + 1));
    const label = `${count}d${sides}${bonus ? (bonus > 0 ? `+${bonus}` : bonus) : ""}`;
    return { label, rolls, bonus, total: rolls.reduce((sum, value) => sum + value, 0) + bonus };
}

class Chat {
    constructor() {
        this.rates = new Map();
    }

    file(tableDir) {
        return path.join(tableDir, "chat.jsonl");
    }

    history(tableDir, limit = 100) {
        const file = this.file(tableDir);
        if (!fs.existsSync(file)) return [];
        return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).slice(-limit).flatMap((line) => {
            try {
                return [JSON.parse(line)];
            } catch (_) {
                return [];
            }
        });
    }

    limited(playerId) {
        const now = Date.now();
        const recent = (this.rates.get(playerId) || []).filter((at) => now - at < 10000);
        recent.push(now);
        this.rates.set(playerId, recent);
        return recent.length > 8;
    }

    post(tableDir, player, rawText) {
        const text = String(rawText ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, MAX_TEXT);
        if (!text) return { ok: false, error: "empty_message" };
        if (this.limited(player.id)) return { ok: false, error: "rate_limited" };
        const dice = text.startsWith("/") ? rollDice(text) : null;
        if (text.startsWith("/") && !dice) return { ok: false, error: "invalid_dice" };
        const message = {
            id: crypto.randomUUID(),
            at: new Date().toISOString(),
            playerId: player.id,
            name: player.name,
            color: player.color,
            kind: dice ? "dice" : "text",
            text: dice ? dice.label : text,
            ...(dice ? { dice } : {}),
        };
        const file = this.file(tableDir);
        fs.appendFileSync(file, JSON.stringify(message) + "\n");
        if (fs.statSync(file).size > 512 * 1024) {
            const lines = fs.readFileSync(file, "utf8").split("\n").filter(Boolean).slice(-KEEP_LINES);
            fs.writeFileSync(file, lines.join("\n") + "\n");
        }
        return { ok: true, message };
    }
}

module.exports = { Chat, rollDice };
