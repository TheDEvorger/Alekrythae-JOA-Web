# Üçüncü Taraf Bildirimleri · Third-Party Notices

Bu depo, aşağıda adı geçen üçüncü taraf yazılımların **hiçbirini içermez ve dağıtmaz.** Uygulama koduna
gömülü üçüncü taraf kütüphane, yazı tipi ya da CDN bağlantısı yoktur. Aşağıdakiler, uygulamayı çalıştırmak
ya da geliştirmek için **kullanıcının kendisinin edindiği** araçlardır; her biri kendi lisansına tabidir
([LICENSE.md](LICENSE.md) Bölüm 21).

This repository **does not include or redistribute** any of the third-party software listed below. The
application code embeds no third-party libraries, fonts or CDN links. The items below are tools **you
obtain yourself** to run or develop the application; each is governed by its own license.

## Çalıştırmak için · Runtime (not bundled)

| Yazılım · Software | Kullanım · Use | Lisans · License | Kaynak · Source |
| --- | --- | --- | --- |
| Node.js 24+ | Masa sunucusu (yalnız yerleşik modüller: `node:http`, `node:sqlite`, …) · Table server (built-in modules only) | MIT and others | https://nodejs.org |
| cloudflared | İsteğe bağlı internet tüneli · Optional internet tunnel | Apache-2.0 | https://github.com/cloudflare/cloudflared |
| Cloudflare Tunnel (hizmet · service) | Hızlı tünel bağlantısı · Quick tunnel connectivity | Cloudflare'in hizmet koşulları · Cloudflare's terms | https://www.cloudflare.com/terms/ |
| Microsoft Edge / Google Chrome (isteğe bağlı · optional) | Yalnız otomatik kabul testleri · Automated acceptance tests only | Vendor licenses | — |

## Geliştirmek için · Development only (`devDependencies`, not bundled)

`npm install` ile kullanıcının kendisi kurar; `node_modules/` depoya alınmaz.
<br>
Installed by you with `npm install`; `node_modules/` is never committed.

| Paket · Package | Sürüm · Version | Lisans · License |
| --- | --- | --- |
| acorn | 8.18.0 | MIT |
| linkedom | 0.18.13 | ISC |
| prettier | 3.9.8 | MIT |

## Görseller ve sesler · Images and audio

`Assets/` içindeki görseller ve Meggy sesleri bu proje için üretilmiştir ve [LICENSE.md](LICENSE.md) ile
korunur. Ałek’ryŧhæ adı, logosu ve evreni lisans sahibine aittir (Bölüm 17, 19). Bazı dosyalar, üretildikleri
araçların içerik kaynağı (C2PA) bilgilerini taşır; bu bilgiler kaldırılmamıştır. Depoda müzik dosyası bulunmaz.
<br>
Images and Meggy voice clips in `Assets/` were produced for this project and are protected by
[LICENSE.md](LICENSE.md); the Ałek’ryŧhæ name, logo and universe belong to the licensor. Some files carry
content-provenance (C2PA) metadata from the tools used to create them; it has been left intact. The
repository contains no music files.

README rozetleri [shields.io](https://shields.io) tarafından görüntülenir. · README badges are rendered by shields.io.
