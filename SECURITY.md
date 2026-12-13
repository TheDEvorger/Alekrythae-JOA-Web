# Güvenlik Politikası · Security Policy

## Desteklenen sürümler · Supported versions

Güvenlik düzeltmeleri yalnız en son yayımlanan sürüm hattına uygulanır.
<br>
Security fixes are applied to the latest released version line only.

| Sürüm · Version | Destek · Supported |
| --- | :---: |
| 1.0.x | ✅ |
| < 1.0 | ❌ |

## Açık bildirmek · Reporting a vulnerability

**Herkese açık issue, tartışma ya da çekme isteği açma.** Düzeltilmemiş bir açığı, istismar kodunu,
parolayı, anahtarı, token'ı, kişisel veritabanını ya da başka hassas bilgiyi herkese açık yerde paylaşma.

**Do not open a public issue, discussion or pull request.** Never publish an unpatched vulnerability,
exploit, credential, key, token, personal database or other sensitive material in public.

Özelden bildir · Report privately to:

- **thedevorger.alekrythae.dev@gmail.com**

Lütfen şunları ekle · Please include:

- etkilenen sürüm · the affected version;
- yeniden üretme adımları · reproduction steps;
- beklenen etki · the expected impact;
- yeniden üretmek için gereken en küçük, güvenli kanıt · the smallest safe proof of concept.

Gerçek kullanıcı sırlarını ya da ilgisiz kişisel verileri ekleme. Yalnız kendine ait, sentetik verili bir
masada dene; başkalarının masalarına, verilerine ya da altyapısına erişmeye çalışma
([LICENSE.md](LICENSE.md) Bölüm 14, 16).
<br>
Do not include real user secrets or unrelated personal data. Test only on your own table with synthetic
data; do not access other people's tables, data or infrastructure.

Bildirimler en iyi çaba esasıyla değerlendirilir; yanıt süresi ya da ödül taahhüt edilmez.
<br>
Reports are handled on a best-effort basis; no response time or bounty is promised.

## Host için güvenlik önerileri · Hardening tips for hosts

- Windows'u, tarayıcını ve Node.js'i güncel tut. · Keep Windows, your browser and Node.js up to date.
- Sunucu anahtarını (konsolda yazar), davet bağlantısını ve parolaları yalnız güvendiğin kişilerle paylaş.
  · Share the server key, invite link and passwords only with people you trust.
- Davet bağlantısı yanlış yere giderse masa panelinden **Yeni davet** oluştur; eski bağlantı geçersiz olur.
  · If an invite link leaks, create a **new invite** from the table panel; the old one stops working.
- Masayı kullanmadığında pencereyi kapat; kapalı masaya kimse bağlanamaz.
  · Close the window when you are not playing; a closed table cannot be reached.
- `server-data/` klasörünü kimseyle paylaşma ve hiçbir depoya yükleme; hesaplar ve kayıtlar oradadır.
  · Never share or upload the `server-data/` folder; it holds accounts and saves.
- Ortak Wi-Fi gibi güvenmediğin ağlarda masa açma; sunucu yerel ağdan da erişilebilir.
  · Do not host on untrusted networks such as public Wi-Fi; the server is also reachable on the local network.
- `--open-tables true` seçeneğini kullanma; uzaktan herkesin masa kurmasına izin verir.
  · Avoid `--open-tables true`; it lets anyone create tables remotely.

## Depo hijyeni · Repository hygiene

Çalışma zamanı veritabanları (`server-data/`, `Games/`, `Data/`), yedekler, günlükler, yerel ortam
dosyaları, kimlik bilgileri, özel anahtarlar, imzalama malzemesi, araç ikilileri ve üretilmiş derleme
çıktıları kaynak denetimine alınmaz. Yalnız kanonik kaynak, boş macera şablonu ve uygulama varlıkları
izlenir.
<br>
Runtime databases, backups, logs, local environment files, credentials, private keys, signing material,
tool binaries and generated build output are excluded from source control. Only canonical source, the
blank adventure template and application assets are tracked.
