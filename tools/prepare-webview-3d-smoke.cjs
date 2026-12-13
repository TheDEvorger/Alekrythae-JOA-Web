"use strict";
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
if (process.argv.includes('--baseline')) throw Error('Historical baseline fixtures were retired; run the current BASIC test without --baseline.');
const snapshot = process.argv[process.argv.indexOf('--snapshot') + 1];
if (process.argv.includes('--snapshot') && !/^native-[a-f0-9]{8}$/.test(snapshot || '')) throw Error('A synthetic source snapshot ID is required');
const original = process.argv.includes('--snapshot') ? path.join(root, 'test-output', snapshot) : root;
if (original !== root && !fs.existsSync(path.join(original, 'source-provenance.json'))) throw Error('Snapshot provenance missing');
const manifest = JSON.parse(fs.readFileSync(path.join(original, 'Alekrythae.App/manifest.json'), 'utf8'));
const fixture = path.join(root, 'test-output', 'native-' + crypto.randomBytes(4).toString('hex'));
fs.mkdirSync(fixture, { recursive: true });
const provenance = [];
for (const name of new Set(['manifest.json', ...manifest.preloads, ...manifest.modules, ...manifest.styles, ...manifest.postStyles])) {
    const target = path.join(fixture, 'Alekrythae.App', name), source = path.join(original, 'Alekrythae.App', name);
    fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(source, target);
    provenance.push({ name, sha256: crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex') });
}
for (const name of fs.readdirSync(path.join(root, 'Assets'))) {
    const from = path.join(root, 'Assets', name), to = path.join(fixture, 'Assets', name);
    if (fs.statSync(from).isFile() || ['taxonomy', 'resource-bars', 'item-types', 'map-pins', 'mv-voice', 'cursors'].includes(name)) {
        fs.mkdirSync(path.dirname(to), { recursive: true }); fs.cpSync(from, to, { recursive: true });
    }
}
let entry = fs.readFileSync(path.join(root, 'Alekrythae.alek'), 'utf8');
const start = entry.indexOf('const embeddedManifest='), end = entry.indexOf('// END EMBEDDED MANIFEST', start);
entry = entry.slice(0, start) + 'const embeddedManifest=' + JSON.stringify(manifest) + ';\n    ' + entry.slice(end);
entry = entry.replace('(function bootAlekrythae()', `window.__basicErrors=[];
window.addEventListener('error',e=>{if(e.message)window.__basicErrors.push(e.message)});
window.addEventListener('unhandledrejection',e=>window.__basicErrors.push(String(e.reason?.stack||e.reason)));
(function bootAlekrythae()`);
fs.writeFileSync(path.join(fixture, 'manifest.json'), JSON.stringify(manifest, null, 2));
fs.writeFileSync(path.join(fixture, 'native-smoke.alek'), entry);
fs.writeFileSync(path.join(fixture, 'source-provenance.json'), JSON.stringify(provenance, null, 2));
fs.writeFileSync(path.join(fixture, 'test-host-options.json'), JSON.stringify({ timeoutSeconds: 180 }));
console.log(fixture);
