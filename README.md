<div align="center">

<img src="docs/images/banner.webp" alt="Ałek’ryŧhæ · Meggy's JOA · Journey of Adventure" width="100%">

# Ałek’ryŧhæ · Meggy's JOA — Web Masası

**Arkadaşlarınla tarayıcıda, aynı masada, canlı oynanan bir rol yapma masası.**
<br>
Mevcudat · Karakter Kağıtları · Tavern · Anlatıcı ve oyuncu yetkileri · Gerçek zamanlı eşitleme

<br>

![Sürüm](https://img.shields.io/badge/s%C3%BCr%C3%BCm-1.0.0-4f7cff?style=for-the-badge)
![Lisans](https://img.shields.io/badge/lisans-UPSL%201.4%20%C2%B7%20%C3%BCcretsiz%20kullan%C4%B1m-8a2be2?style=for-the-badge)
![Node](https://img.shields.io/badge/Node.js-24%2B-3c873a?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Platform](https://img.shields.io/badge/host-Windows%2010%2F11-0078d4?style=for-the-badge&logo=windows&logoColor=white)
![Oyuncu](https://img.shields.io/badge/oyuncu-herhangi%20bir%20taray%C4%B1c%C4%B1-f59e0b?style=for-the-badge)
![Dil](https://img.shields.io/badge/dil-T%C3%BCrk%C3%A7e-e11d48?style=for-the-badge)

[**Nedir?**](#-nedir) ·
[**Görseller**](#-görseller) ·
[**Hızlı başlangıç**](#-hızlı-başlangıç) ·
[**Roller**](#-roller-ve-yetkiler) ·
[**Veriler**](#-verileriniz-nerede) ·
[**Güvenlik**](#-güvenlik) ·
[**Sorumluluk reddi**](#-sorumluluk-reddi) ·
[**Lisans**](#-lisans) ·
[**English**](#-english-summary)

</div>

---

> [!IMPORTANT]
> **Ücretsiz kullan, oyna, masa aç.** Resmî sürümü indirip ticari olmayan amaçla kullanabilir, davet
> ettiğin oyunculara masa açabilir ve bir masaya oyuncu olarak katılabilirsin
> ([lisans Bölüm 6A](LICENSE.md)). Ama bu proje **açık kaynak değildir**:
> [TheDEvorger Universal Proprietary Software License 1.4](LICENSE.md) ile korunur. Dosyaları başka yerde
> yeniden yayımlamak, değiştirilmiş sürüm dağıtmak, ticari kullanım (ücretli oturum dahil) ve yapay zekâ
> eğitimi **yazılı izin gerektirir**. Ayrıntılar: [Lisans](#-lisans).

> [!WARNING]
> Bu bir **web uygulamasıdır** ve **hiçbir garanti olmadan, olduğu gibi** sunulur. Masayı açan kişi
> (host) kendi bilgisayarından, ağından, verilerinden ve masada paylaşılan içerikten kendisi sorumludur.
> Geliştirici; veri kaybından, kesintiden, güvenlik olaylarından ya da üçüncü taraf hizmetlerden
> (ör. Cloudflare) **sorumluluk kabul etmez**. Lütfen okuyun: [Sorumluluk reddi](#-sorumluluk-reddi) ·
> [DISCLAIMER.md](DISCLAIMER.md).

---

## 🌙 Nedir?

**Meggy's JOA (Journey of Adventure)**, Ałek’ryŧhæ evreninde geçen masaüstü rol yapma oturumları için
hazırlanmış bir **oyun masası uygulamasıdır**. Bir kişi masayı kendi bilgisayarında açar ve **Anlatıcı**
olur. Arkadaşları bir **davet bağlantısıyla**, hiçbir şey kurmadan, tarayıcıdan katılır.

Masadaki herkes aynı maceraları, karakter kağıtlarını, Mevcudat'ı ve Tavern konuşmalarını **canlı olarak**
görür. Birinin yaptığı değişiklik, sayfa yenilenmeden diğerlerinin ekranına gelir.

<table>
<tr>
<td width="50%" valign="top">

### ✨ Öne çıkanlar

- 🗂️ **Mevcudat:** Karakter, mekân, taşıt ve grup kartlarını iç içe dizdiğin sınırsız bir masa
- 📜 **Karakter kağıtları:** Can, Mana, Takat ve Metanet; çanta, yetenekler, Journal ve görevler
- 🍺 **Tavern:** Meggy'nin anlatıcı sesiyle sahne ve konuşma ekranı; konuşma geçmişi saklanır
  (Meggy'nin sesi [ElevenLabs](https://elevenlabs.io) ile üretildi)
- 🎭 **Roller:** Anlatıcı her şeyi yönetir, oyuncu yalnız kendi karakterini
- ⚡ **Canlı eşitleme:** WebSocket ile anında; aynı anda yapılan düzenlemeler birleştirilir
- 🎲 **Masa sohbeti ve zar:** `/zar 2d6+1`, `/zar d20`; zar sunucuda atılır

</td>
<td width="50%" valign="top">

### 🏠 Kendi masan, kendi bilgisayarın

- ☁️ **Sunucu kiralamak yok:** Masa, Anlatıcının bilgisayarında çalışır
- 🔗 **Davetle giriş:** Bağlantı + ad + kişisel parola
- 🌍 **İnternetten katılım:** Ücretsiz Cloudflare tüneli, modem ayarı gerekmez
- 💾 **Veriler sende:** Kayıtlar yalnız host bilgisayarında durur
- 📦 **Ek paket yok:** Sunucu yalnız Node.js'in yerleşik modüllerini kullanır
- 📤 **Yedek:** Tüm maceraları tek bir `.alekdata` dosyasına aktar

</td>
</tr>
</table>

---

## 📸 Görseller

> Görseller, geçici bir masada **tamamen sentetik örnek verilerle** gerçek tarayıcıda alınmıştır
> (`tools/readme-shots.cjs`). Gerçek kişi ya da kayıt içermez.

<table>
<tr>
<td width="50%"><img src="docs/images/01-lobi.webp" alt="Lobi: yeni masa kur"><br><sub><b>Lobi</b> · Masayı kur, Anlatıcı ol, davet bağlantısını al</sub></td>
<td width="50%"><img src="docs/images/02-mavi-ay.webp" alt="Mavi Ay açılış ekranı"><br><sub><b>Mavi Ay</b> · Başlamak için aya tıkla</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/03-maceralar.webp" alt="Macera seçimi"><br><sub><b>Macera seçimi</b> · Kozmik geçitten maceraya gir</sub></td>
<td width="50%"><img src="docs/images/04-mevcudat.webp" alt="Mevcudat"><br><sub><b>Mevcudat</b> · Kartlar ve alt kümeler</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/05-karakter-kagidi.webp" alt="Karakter kağıdı"><br><sub><b>Karakter kağıdı</b> · Kaynak çubukları, kimlik, hikâyedeki rol</sub></td>
<td width="50%"><img src="docs/images/06-tavern.webp" alt="Tavern"><br><sub><b>Tavern</b> · Meggy anlatır, karakterler konuşur</sub></td>
</tr>
<tr>
<td colspan="2"><img src="docs/images/07-masa-paneli.webp" alt="Masa paneli"><br><sub><b>Masa paneli</b> · Kim bağlı, kimin hangi karakteri var; masa sohbeti ve sunucu zarı</sub></td>
</tr>
</table>

---

## 🧭 Nasıl çalışır?

```mermaid
flowchart LR
    subgraph HOST["🖥️ Anlatıcının bilgisayarı (host)"]
        CMD["Masayı Aç.cmd"] --> SRV["Node.js sunucusu<br/>server/host.js"]
        SRV --> DB[("server-data/<br/>maceralar · hesaplar · sohbet")]
    end
    SRV <--> TUN["☁️ Cloudflare hızlı tüneli<br/>https://….trycloudflare.com"]
    TUN <--> P1["🧙 Oyuncu 1<br/>tarayıcı"]
    TUN <--> P2["🧝 Oyuncu 2<br/>tarayıcı"]
    SRV <--> M["🎭 Anlatıcı<br/>localhost"]
    SRV <-->|aynı Wi-Fi| P3["🛡 Oyuncu 3<br/>yerel ağ"]
```

1. **Anlatıcı** `Masayı Aç.cmd` dosyasını çalıştırır. Bilgisayarında küçük bir web sunucusu açılır.
2. Sunucu, Cloudflare'in **ücretsiz hızlı tüneliyle** internetten erişilebilen bir adres alır.
3. Anlatıcı masayı kurar ve **davet bağlantısını** oyunculara gönderir.
4. Oyuncular bağlantıyı tarayıcıda açar, **ad + parola** ile girer. Hiçbir şey kurmazlar.
5. Tüm değişiklikler **WebSocket** üzerinden herkese anında dağıtılır. Kayıtlar yalnız host'ta tutulur.

---

## 🚀 Hızlı başlangıç

> [!NOTE]
> Masayı **ücretsiz ve ticari olmayan amaçla, davet ettiğin oyuncular için** açabilirsin; kendi
> bilgisayarında ya da yalnız kendi masaların için kullandığın bir sunucuda (lisans Bölüm 6A). Oyunculardan
> ücret almak, masayı herkese açık kayıtlı bir hizmet olarak çalıştırmak ya da değiştirilmiş bir sürümü
> başkalarına açmak yazılı izin gerektirir. Bkz. [Lisans](#-lisans).

### Gereksinimler

| Kim | Ne gerekir |
| --- | --- |
| **Host (Anlatıcı)** | Windows 10/11 · [Node.js 24 veya üstü](https://nodejs.org) · İnternetten katılım için [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) (ilk açılışta resmî paketi winget ile kurmayı önerir) |
| **Oyuncu** | Güncel bir tarayıcı (Edge, Chrome, Firefox…) ve davet bağlantısı. Kurulum yok. |

### 1 · İndir

[**Releases**](../../releases/latest) sayfasından son sürümün zip dosyasını indirip bir klasöre çıkar.
Ya da depoyu kendi bilgisayarına klonla.

### 2 · Masayı aç

```text
Masayı Aç.cmd   ← çift tıkla
```

Açılan pencere şunları yazar:

```text
Ałek’ryŧhæ JOA · masa bu bilgisayarda açıldı
  Sen (Anlatıcı):        http://localhost:8080/
  Aynı ağdaki oyuncular: http://192.168.x.x:8080/
  Kayıtlar:              …\server-data

  İnternet adresi: https://<rastgele>.trycloudflare.com
```

Pencere açık kaldığı sürece masa açıktır. **Kapatırsan masa kapanır.**

### 3 · Masayı kur

Tarayıcı kendiliğinden açılır. **Masanın adını**, **kendi adını** ve **parolanı** (en az 4 karakter)
yaz, **Masayı kur**'a bas. Masayı kuran kişi **Anlatıcı** olur. İstersen bir **masa parolası** da
belirleyebilirsin; yeni oyuncular ilk girişte onu da yazar.

### 4 · Oyuncuları davet et

Çıkan **davet bağlantısını** oyunculara gönder. Bağlantıyı açan kişi adını ve **kendine bir parola**
yazar; ilk girişte hesabı açılır. Sonraki oturumlarda, tünel adresi değişse ya da başka bir tarayıcıdan
gelse bile, **aynı ad ve parolayla** girer; karakteri ve kaldığı yer onu bekler.

> [!TIP]
> Tünel adresi **her açılışta değişir.** Masayı yeniden açtığında, masa panelindeki
> **Davet bağlantısını kopyala** ile yeni bağlantıyı paylaş. **Yeni davet** eski bağlantıyı geçersiz
> kılar; masadakiler bundan etkilenmez.

### 5 · Oyna

1. **Mavi Ay**'a tıkla ve maceranı seç. Yeni bir macerada başlangıç vakti ilk girişte seçilir.
2. **Mevcudat** açılır. Anlatıcı **K** ile karakter (NPC), **M** ile mekân açar.
3. Oyuncu, macerada karakteri yoksa girişte **karakter kurma** davetini görür.
4. Kart satırındaki **TAVERN** mührü karakteri sahneye çıkarır. Sağ üstteki Meggy portresi Tavern'i açar.
5. Sol alttaki **masa paneli** kimin bağlı olduğunu gösterir; sohbet ve zar oradadır.

<details>
<summary><b>⚙️ Komut satırı seçenekleri</b></summary>

<br>

```text
node server/host.js [seçenekler]      (Masayı Aç.cmd bunu çalıştırır)
  --port <n>          İlk denenecek port (varsayılan 8080; doluysa sonraki)
  --data <klasör>     Masa kayıtlarının klasörü (varsayılan server-data/)
  --no-tunnel         Cloudflare tüneli açma; yalnız bu bilgisayar ve aynı ağ
  --no-install        cloudflared yoksa kurmayı önerme
  --no-browser        Tarayıcıyı açma

node server/main.js [--port 8080] [--data <klasör>]   (tünelsiz, yalnız sunucu)
  --public-url https://alan.adi   Davet bağlantılarının kullanacağı genel adres
  --open-tables true              Uzaktan masa kurmaya herkese izin ver (önerilmez)
```

- `~/.cloudflared/config.yaml` varsa hızlı tünel açılmaz.
- Hızlı tüneller Cloudflare'e göre **deneme amaçlıdır**: çalışma süresi garantisi yoktur ve aynı anda
  200 istekle sınırlıdır. Bir arkadaş masası için yeterlidir. Sürekli açık bir masa için kalıcı bir
  Cloudflare Tunnel ya da sunucu kullanıp `--public-url` verin.
- Aynı ağdan bağlanırken Windows güvenlik duvarı Node için izin isteyebilir.

</details>

---

## 🎭 Roller ve yetkiler

| | 🎭 Anlatıcı | 🧙 Oyuncu |
| --- | :---: | :---: |
| Masayı kurar, davet bağlantısı üretir | ✅ | — |
| Yeni macera açar, siler, yeniden adlandırır | ✅ | — |
| **K** ile yeni karakter (NPC) açar | ✅ | İlk girişte **tek** karakterini kurar |
| Kendi karakterinin kağıdını ve eşyalarını yönetir | ✅ | ✅ |
| Başkasının karakterini düzenler | ✅ (oyuncu karakterleri hariç) | — |
| Oyuncu karakterine kart/eşya bırakır (ganimet verir) | ✅ | — |
| Vakti ilerletir (**T**) | ✅ | — |
| Meggy'yi konuşturur | ✅ | — |
| Tavern'de kendi karakteriyle konuşur | ✅ | ✅ |
| Masa sohbeti ve zar | ✅ | ✅ |
| Dışarı aktar (`.alekdata`) / İçeri aktar | ✅ | — |
| Oyuncunun parolasını sıfırlar, karakter sahipliği verir | ✅ | — |

- Oyuncu kağıdı Anlatıcıda **🔒 yalnız görüntüleme** olarak açılır. Anlatıcı o karakterde yalnız kartı
  taşıyabilir ve içine yeni şey bırakabilir; bırakılan şey oyuncunun olur.
- **Kurallar sunucuda uygulanır.** Yetkisiz bir değişiklik masaya işlenmez ve ekran masadaki hâline döner.
- Host bağlantısı koparsa herkesin sayfası **"Masayla bağlantı koptu"** ekranıyla kilitlenir. Bağlantı
  geri gelince kilit kendiliğinden kalkar ve kopma anında kaydedilemeyen değişiklik gönderilir.

---

## 🎹 Kısayollar

| İşlem | Kısayol |
| --- | --- |
| Mavi Ay kapanış sahnesi | <kbd>F1</kbd> |
| Kapanışı / açık geçici pencereyi iptal et | <kbd>Esc</kbd> |
| Yeni karakter | <kbd>K</kbd> |
| Yeni mekân | <kbd>M</kbd> |
| Oyun vaktini ilerlet | <kbd>T</kbd> |
| Kağıdı aç | Sol tık |
| Tavern'de konuşmacının kağıdını aç | <kbd>Ctrl</kbd> + tık |
| Alt kümeyi aç/kapat | Sağ tık |
| Çoklu seçim | <kbd>Ctrl</kbd> + sol tık |
| İç içe taşı / sırala | Sürükle |
| Mevcudat üzerinde gezin | Orta tuş |
| Yakınlaş / uzaklaş | Fare tekerleği |
| Seçileni Mahzen'e kaldır | <kbd>Delete</kbd> |
| İmge Paleti | <kbd>Alt</kbd> + <kbd>G</kbd> |
| Tam ekran (tarayıcı) | <kbd>F11</kbd> |

Tüm kısayollar uygulamadaki **? Kısayollar** düğmesinde de listelenir.

---

## 💾 Verileriniz nerede?

> [!IMPORTANT]
> **Veriler yalnız host'un bilgisayarında tutulur.** Cloudflare yalnız bağlantıyı taşır; oyuncuların
> bilgisayarında oyun verisi yoktur. Geliştiriciye hiçbir veri gönderilmez ve uygulamada telemetri yoktur.

- Varsayılan konum: proje klasöründeki **`server-data/`** (her masa ayrı bir alt klasörde).
  `--data <klasör>` ile değiştirilebilir.
- İçinde maceralar, karakterler, Tavern, kronoloji, masa sohbeti, oyuncu hesapları (parolalar **scrypt**
  ile saklanır) ve sunucu anahtarı bulunur.
- Veriler **kendiliğinden silinmez**; aylarca açılmasa da yerinde kalır. Yalnız Anlatıcı bir macerayı
  bilerek silebilir.
- **`server-data/` bu depoya asla gönderilmez** (`.gitignore`). Proje klasörünü kopyalayan kişi verileri
  de almış olur; klasörü kimseyle paylaşma, paylaşacaksan `server-data/` klasörünü dışarıda bırak.

### Yedekleme

| Yol | Ne içerir | Ne zaman |
| --- | --- | --- |
| Masada **Dışarı aktar** → `.alekdata` | Tüm maceralar ve görseller (geri yüklenebilir). Oyuncu hesapları ve karakter sahiplikleri **içermez**. | Düzenli olarak, başka bir diske ya da buluta |
| Masa **kapalıyken** `server-data/` klasörünü kopyalamak | Her şey (hesaplar dahil) | Bilgisayar değiştirirken, büyük güncellemelerden önce |

> Yedek almak host'un sorumluluğundadır. Disk arızası, Windows sıfırlama ya da klasörün silinmesi
> durumunda yedeği olmayan veriler geri getirilemez.

---

## 🎵 Müzik

Bu depoda **müzik dosyası bulunmaz.** Uygulama müziksiz de sorunsuz çalışır. Kendi müziğini (hakkına
sahip olduğun dosyaları) `Musics/` klasörüne `1.mp3`, `2.mp3`, … diye koyarsan sırayla çalınır.
Ayrıntı: [Musics/README.md](Musics/README.md).

---

## 🔐 Güvenlik

Uygulama, masanın bir arkadaş grubu için güvenle açılabilmesi düşünülerek yazıldı:

- **Giriş:** Davet bağlantısı + ad + kişisel parola. Parolalar scrypt ile saklanır; art arda yanlış
  denemeler birkaç dakika engellenir, dakikada en çok 30 giriş denemesi kabul edilir.
- **Uzaktan masa kurulamaz:** Tünelden ya da ağdan gelen istekler uzak sayılır; oradan masa kurmak için
  konsolun yazdığı **sunucu anahtarı** gerekir.
- **Yetkiler sunucuda:** Oyuncunun yetkisiz yazımları birleştirmeden sonra sunucuda geri alınır.
- **İçerik güvenliği:** Sayfalar nonce tabanlı **CSP** ile sunulur. Oyuncunun paylaşılan belgelere
  yazdığı HTML etiketleri sunucuda etkisiz metne çevrilir. Oyuncu Media'ya yalnız resim, ses ve video
  ekleyebilir; üye dosyaları `sandbox` CSP ile sunulur.
- **Kaynak sınırları:** Masa başına en çok 40 hesap; oyuncu dosyası ve yükleme kotaları; oyuncu başına
  en çok 8 canlı sekme.

**Host olarak yapman gerekenler:**

- Sunucu anahtarını, davet bağlantısını ve parolaları yalnız güvendiğin kişilerle paylaş.
- Windows ve Node.js'i güncel tut; masayı kullanmadığında pencereyi kapat.
- Masayı herkese açık ortamlarda (forum, sosyal medya) paylaşma. Hızlı tünel adresini bilen herkes lobiyi görebilir.
- Sunucu varsayılan olarak aynı yerel ağdan da erişilebilir (`0.0.0.0`). Ortak Wi-Fi gibi güvenmediğin
  ağlarda masa açma.

Bir güvenlik açığı bulursan **herkese açık issue açma**; [SECURITY.md](SECURITY.md)'deki adrese özelden bildir.

---

## 🧰 Geliştirme

<details>
<summary><b>Proje yapısı ve test komutları</b></summary>

<br>

```text
Alekrythae.App/   Uygulama: Mevcudat, karakter kağıtları, Tavern, maceralar (modules/, legacy/)
Alekrythae.alek   Üretilmiş uygulama girişi (tools/build-entry.js) — silmeyin, web sunucusu bunu yükler
web/              Tarayıcı köprüsü, lobi, masa paneli, canlı eşitleme
server/           Node.js sunucusu: HTTP, WebSocket, SQLite, yetkiler, içe/dışa aktarma, tünel
Assets/           Uygulama görselleri, Meggy sesleri, imleçler
Templates/        Yeni macera şablonu (boş)
tools/            Derleme, kabul testleri ve README görselleri
Musics/           Kendi müziğin için boş klasör
```

| Komut | Ne yapar |
| --- | --- |
| `npm run host` | Masayı Aç: sunucu + Cloudflare tüneli + tarayıcı |
| `npm start` | Yalnız web sunucusu |
| `npm test` | Uygulama + sunucu testleri |
| `npm run test:web-multiplayer` | İki başsız tarayıcıyla gerçek çok oyunculu kabul (sentetik geçici veri) |
| `npm run test:web-shortcuts` | Klavye ve fare kısayolları kabulü |
| `npm run build:entry` / `npm run build:check` | `Alekrythae.alek` girişini üretir / güncel mi denetler |
| `node tools/readme-shots.cjs` | README görsellerini sentetik veriyle yeniden üretir |

- Sunucu yalnız Node'un yerleşik modüllerini kullanır (`node:sqlite`, `node:http`); çalışmak için `npm install` gerekmez.
  `devDependencies` yalnız testler ve biçimlendirme içindir.
- Testler ve görsel üretimi **yalnız sentetik geçici verilerle** çalışır; gerçek kayıtlara dokunmaz.
- Değişiklik önerileri ve katkılar [LICENSE.md](LICENSE.md) Bölüm 22'ye tabidir.

</details>

---

## 🧾 Sorumluluk reddi

Bu yazılım bir **web uygulamasıdır** ve **"OLDUĞU GİBİ", HİÇBİR GARANTİ OLMADAN** sunulur
([LICENSE.md](LICENSE.md) Bölüm 29–31). Özetle:

- **Garanti yok:** Yazılımın hatasız, kesintisiz, güvenli ya da belirli bir amaca uygun çalışacağı;
  verilerin kaybolmayacağı; uyumluluğun süreceği garanti edilmez.
- **Sorumluluk yok:** Geliştirici; veri kaybı, kesinti, güvenlik olayı, cihaz ya da ağ zararı, üçüncü
  taraf talepleri ve dolaylı zararlar dahil, kullanımdan doğan hiçbir zarardan sorumlu tutulamaz
  (yasaların izin verdiği en geniş ölçüde).
- **Host sorumludur:** Masayı açan kişi kendi bilgisayarının, ağının, güvenlik ayarlarının, yedeklerinin,
  davet ettiği kişilerin ve masada işlenen kişisel verilerin sorumluluğunu taşır. Geçerli yasalara
  (ör. KVKK, GDPR) uymak host'a aittir.
- **İçerik sorumluluğu paylaşanındadır:** Masada paylaşılan metin, görsel, ses ve videoların hukuki
  sorumluluğu (telif hakkı, kişilik hakları, yasa dışı içerik) onları paylaşan kullanıcıya aittir.
  Geliştirici masaları görmez, denetlemez, barındırmaz.
- **Üçüncü taraf hizmetler:** Cloudflare tüneli, Node.js ve tarayıcılar geliştiricinin denetiminde
  değildir; erişilebilirlikleri, koşulları ve gizlilik uygulamaları kendi sağlayıcılarına aittir.
- **Destek ve güncelleme zorunluluğu yoktur** (Bölüm 23).

Tam metin: **[DISCLAIMER.md](DISCLAIMER.md)** · Bağlayıcı metin: **[LICENSE.md](LICENSE.md)** (İngilizce).
Bu bölüm hukuki danışmanlık değildir.

---

## 📜 Lisans

**TheDEvorger Universal Proprietary Software License 1.4** · `LicenseRef-TheDEvorger-UPSL-1.4`
<br>
Copyright © 2026–present TheDEvorger. All Rights Reserved.

Aşağıdaki tablo yalnız bir **özettir**; bağlayıcı olan [LICENSE.md](LICENSE.md)'deki İngilizce metindir
(Bölüm 34, 40).

| ✅ Serbest: ücretsiz, ticari olmayan kullanım (Bölüm 6A, 6) | ⛔ Yazılı izin gerektirir |
| --- | --- |
| Resmî sürümü indirmek, kurmak, oynamak | Dosyaları başka yerde yeniden yayımlamak, aynalamak, paketlemek (Bölüm 6A.7, 10) |
| **Davet ettiğin oyunculara masa açmak**; kendi bilgisayarında ya da yalnız kendi masaların için kullandığın bir sunucuda | Değiştirilmiş sürüm, klon, port, türev ürün dağıtmak ya da başkalarına açmak (Bölüm 11) |
| Bir masaya tarayıcıdan **oyuncu olarak katılmak** | Ticari kullanım: ücretli oturum, ücretli erişim, reklam, sponsorluk (Bölüm 9, 6A.4) |
| Ałek’ryŧhæ evreninde geçen oturumları uygulamanın içinde oynamak | Herkese açık kayıtlı bir hizmet, SaaS ya da platform olarak çalıştırmak (Bölüm 6A.4) |
| Ayarları değiştirmek; kendi maceranı, görsellerini ve müziğini eklemek | Yapay zekâ eğitimi, veri seti, RAG, kod asistanına girdi (Bölüm 12) |
| Yedek almak, kendi cihazların ve sunucuların arasında taşımak | Kazıma, toplu indirme, otomatik erişim (Bölüm 13) |
| Resmî indirme bağlantısını paylaşmak | Ałek’ryŧhæ evrenini, lore'u ve karakterleri uygulama dışında kullanmak (Bölüm 19) |
| Kendi oyunundan ekran görüntüsü ve kayıt paylaşmak (ticari olmayan) | Marka, logo ve adları onay ya da bağlılık izlenimi verecek şekilde kullanmak (Bölüm 17) |
| Kodu kişisel eğitim için incelemek, özel değişiklikler yapmak (Bölüm 6, 11.1) | |

- **Oyuncular:** Davet edildiğin bir masaya katılmak için hiçbir şey indirmen ya da kurman gerekmez (Bölüm 6A.3).
- **Kendi içeriğin senindir:** Uygulamayla oluşturduğun maceralar, karakterler ve hikâyeler kullanıcı içeriğidir (Bölüm 6A.6, 20).
- **İzin ve ticari lisans:** [thedevorger.alekrythae.dev@gmail.com](mailto:thedevorger.alekrythae.dev@gmail.com)
  (Bölüm 44–45). Yanıt gelmemesi izin anlamına gelmez.

---

## 🇬🇧 English summary

**Ałek’ryŧhæ · Meggy's JOA — Web Table** is a browser-based, real-time multiplayer table for tabletop
role-playing sessions set in the Ałek’ryŧhæ universe. One person (the **narrator / host**) runs the table
on their own Windows PC with Node.js 24+; players join through an **invite link** with a name and a
personal password, with nothing to install. Inventory board (Mevcudat), character sheets, the Tavern
conversation stage, roles and permissions, live sync over WebSocket, table chat and server-side dice.
The user interface is in Turkish.

- **Data** stays only on the host's computer (`server-data/`, never committed). No telemetry.
- **Free to use, not open source.** Under the proprietary
  [TheDEvorger Universal Proprietary Software License 1.4](LICENSE.md), anyone may download official
  releases, play, host tables for players they invite and join tables as a player, free of charge and
  for non-commercial purposes (Section 6A). Re-uploading or mirroring the files, distributing modified
  versions, commercial use (including paid sessions), running it as a public open-registration service,
  and any AI/ML use require prior written permission.
- **No warranty, no liability.** Provided "AS IS". The host is responsible for their device, network,
  backups, invited players, personal data and shared content; third-party services such as Cloudflare
  are outside the developer's control. See [DISCLAIMER.md](DISCLAIMER.md).
- **Security issues:** report privately, see [SECURITY.md](SECURITY.md).

---

<div align="center">

<img src="web/blue-moon.webp" alt="" width="72">

<sub>Ałek’ryŧhæ · Meggy's JOA · Journey of Adventure</sub>
<br>
<sub>Copyright © 2026–present TheDEvorger · All Rights Reserved</sub>

</div>
