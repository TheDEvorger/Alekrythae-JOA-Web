"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {artifacts, build} = require("../../tools/build-entry");

test("entry and root manifest reproduce exactly from maintained bootstrap sources and the app manifest", () => {
    build({check: true});
    assert.deepEqual([...artifacts()], [...artifacts()]);
});
