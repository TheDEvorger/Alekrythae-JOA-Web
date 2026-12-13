"use strict";
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { build } = require('./build-entry.js');
const root = path.resolve(__dirname, '..'), releaseRoot = path.join(root, 'release');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function createPackage() {
    build({ check: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'Alekrythae.App/manifest.json'), 'utf8'));
    if (manifest.edition !== 'basic' || manifest.runtime.engine !== 'webview2') throw Error('This packager requires JOA BASIC.');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '');
    const folder = path.join(releaseRoot, `JOA-BASIC-R${manifest.architectureRevision}-${stamp}-${crypto.randomBytes(2).toString('hex')}`);
    if (!folder.startsWith(releaseRoot + path.sep) || fs.existsSync(folder)) throw Error('Unsafe/existing package target.');
    const files = new Set(['Alekrythae.alek', 'manifest.json', 'README.md', 'VERSION']);
    for (const entry of [...manifest.preloads, ...manifest.modules, ...manifest.styles, ...manifest.postStyles]) {
        if (!/^[A-Za-z0-9_./-]+$/.test(entry) || entry.split('/').some(part => !part || part === '.' || part === '..')) throw Error('Unsafe module path');
        files.add('Alekrythae.App/' + entry);
    }
    files.add('Alekrythae.App/manifest.json');
    function walk(relative) {
        for (const name of fs.readdirSync(path.join(root, relative)).sort()) {
            const next = relative + '/' + name, stat = fs.lstatSync(path.join(root, next));
            if (stat.isSymbolicLink()) throw Error('Package refuses symbolic links: ' + next);
            if (stat.isDirectory()) walk(next);
            else if (stat.isFile()) files.add(next);
        }
    }
    walk('Assets');
    const records = [];
    for (const relative of [...files].sort()) {
        const source = path.join(root, relative), target = path.join(folder, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
        const sha256 = hash(source);
        if (hash(target) !== sha256) throw Error('Package copy hash mismatch: ' + relative);
        records.push({ path: relative, bytes: fs.statSync(target).size, sha256 });
    }
    fs.writeFileSync(path.join(folder, 'package-files.json'), JSON.stringify({
        kind: 'joa-basic-app', createdAt: new Date().toISOString(), version: manifest.version,
        architectureRevision: manifest.architectureRevision, runtime: manifest.runtime,
        requiresCore: true, includesCore: false, includesUserSaves: false, includesTestFixtures: false,
        includesRetiredFiles: false, includesMusicPack: false, files: records,
    }, null, 2) + '\n');
    fs.writeFileSync(path.join(folder, 'PAKETI_AC.txt'), [
        'Ałek’ryŧhæ · JOA BASIC', '',
        'Alekrythae.alek dosyasını mevcut Alekrythae Core ile açın.',
        'Alekrythae.App ve Assets klasörlerini .alek dosyasının yanında tutun.',
        'F1: Mavi Ay kapanışı. Esc: iptal. K: karakter, M: Mekân, C: Taşıt, G: Seyahat Grubu (Ctrl + tık ile seçilenleri toplar).',
        'Bu sürüm Mevcudat, karakter kağıtları ve Tavern konuşmalarını içerir; harita ve GPT içermez.',
        'Can, Mana, Takat ve Metanet elle yönetilir; T yalnız oyun vaktini ilerletir.',
        'MD: tarih aralıklı macera akışı. Tavern Ayı: konuşmalar. Yardım: Esc ile kapanır.',
        'Mevcut Games, Data ve Musics klasörlerinizi koruyun; bu paket onları içermez.',
        'Core ve isteğe bağlı müzik paketi ayrıca kullanılır.', '',
    ].join('\n'), 'utf8');
    const result = { folder, files: records.length, bytes: records.reduce((sum, file) => sum + file.bytes, 0) };
    fs.writeFileSync(path.join(root, '.quality/latest-js-package.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
}
if (require.main === module) console.log(JSON.stringify(createPackage()));
module.exports = { createPackage };
