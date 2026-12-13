"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const { fixture } = require("./helpers/sheet-session");
test("all 240 production Meggy subtitles match their numbered voice catalogue and audio files", () => {
    const h = fixture(), lines = h.init("ALEK_MEGGY_MV_LINES");
    const folder = path.resolve(__dirname, "../../Assets/mv-voice"), catalogue = JSON.parse(fs.readFileSync(path.join(folder, "mv-lines.json"), "utf8"));
    assert.equal(lines.length, 240); assert.equal(Object.keys(catalogue).length, 240);
    lines.forEach((line, index) => {
        const item = catalogue[index + 1]; assert.equal(line, item.text, `MV${index + 1} subtitle mismatch`);
        assert.equal(item.audio, `Assets/mv-voice/MV${index + 1}.mp3`);
        assert(fs.statSync(path.join(folder, `MV${index + 1}.mp3`)).size > 1000);
        assert(!/\uFFFD|Ã|Ä±|ÅŸ/.test(line), `MV${index + 1} encoding`);
    });
});
