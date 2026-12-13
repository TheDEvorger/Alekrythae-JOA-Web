# Sorumluluk Reddi · Disclaimer

**Ałek’ryŧhæ · Meggy's JOA — Web Masası**
<br>
Copyright © 2026–present TheDEvorger. All Rights Reserved.

> Bu belge, [LICENSE.md](LICENSE.md) içindeki garanti reddi, sorumluluk sınırlaması ve tazminat
> hükümlerini (Bölüm 29, 30, 31) web uygulamasının nasıl çalıştığına göre açıklar. Lisansın yerine
> geçmez ve ona yeni bir hak eklemez; çelişki olursa **LICENSE.md'deki İngilizce metin geçerlidir**.
> Bu belge hukuki danışmanlık değildir.
>
> _English version below._

---

## Türkçe

### 1. Yazılım "olduğu gibi" sunulur

Bu yazılım, yasaların izin verdiği en geniş ölçüde, **"OLDUĞU GİBİ", "TÜM KUSURLARIYLA" ve
"ERİŞİLEBİLDİĞİ KADARIYLA"**, açık ya da örtülü **hiçbir garanti olmadan** sunulur. Özellikle şunlar
garanti edilmez:

- yazılımın hatasız, kesintisiz ya da beklentilerine uygun çalışacağı;
- verilerinin kaybolmayacağı, bozulmayacağı ya da geri getirilebileceği;
- güvenlik açığı bulunmadığı;
- belirli bir cihazda, tarayıcıda, işletim sisteminde ya da ağda çalışacağı;
- gelecekteki sürümlerle, eski kayıtlarla ya da Ałek’ryŧhæ Core ile uyumlu kalacağı;
- üçüncü taraf hizmetlerin (ör. Cloudflare) erişilebilir kalacağı.

### 2. Sorumluluk kabul edilmez

Geliştirici (TheDEvorger), yasaların izin verdiği en geniş ölçüde, yazılımın kullanımından ya da
kullanılamamasından doğan **hiçbir zarardan sorumlu tutulamaz**. Buna doğrudan, dolaylı, arızi, özel ve
sonuç olarak doğan zararlar dahildir:

- veri, kayıt, macera, karakter ya da sohbet kaybı;
- masanın kapanması, bağlantının kopması, tünelin düşmesi;
- güvenlik olayları, yetkisiz erişim, parola ya da davet bağlantısının sızması;
- cihaz, ağ ya da başka yazılımlarda oluşan zararlar;
- üçüncü kişilerin talepleri ve kullanıcılar arasındaki anlaşmazlıklar;
- kâr, gelir, itibar ya da fırsat kaybı.

Ücretsiz edinilen kopyalarda sözleşmesel sorumluluk sınırı, zorunlu yasaların izin verdiği ölçüde
**sıfırdır** (LICENSE.md Bölüm 30). Kasıt, ağır ihmal ya da yasal olarak sınırlanamayan haller saklıdır.

### 3. Web uygulaması nasıl çalışır ve bu neden önemlidir

- Masa, **masayı açan kişinin (host) bilgisayarında** çalışan bir web sunucusudur. Geliştirici hiçbir
  masayı barındırmaz, görmez, denetlemez, yedeklemez ve kayıtlara erişemez.
- İnternetten katılım için **Cloudflare hızlı tüneli** kullanılır. Tünel açıkken masanın adresi
  internetten erişilebilir. Cloudflare bağımsız bir üçüncü taraftır; hizmetin sürekliliği, hızı,
  koşulları ve gizlilik uygulamaları Cloudflare'e aittir. Hızlı tüneller Cloudflare'e göre deneme
  amaçlıdır ve çalışma süresi garantisi yoktur.
- Uygulama geliştiriciye veri göndermez ve telemetri içermez. Tarayıcı, Node.js ve işletim sistemi
  gibi bileşenlerin kendi davranışları ise kendi sağlayıcılarının sorumluluğundadır.

### 4. Host'un sorumlulukları

Masayı açan kişi aşağıdakilerden **yalnızca kendisi** sorumludur:

- kendi bilgisayarının, ağının, güvenlik duvarının, işletim sisteminin ve Node.js kurulumunun
  güvenliği ve güncelliği;
- **yedek almak** (Dışarı aktar ile `.alekdata` dosyası ya da masa kapalıyken `server-data/`
  klasörünün kopyası). Yedeği olmayan veriler geri getirilemez;
- davet bağlantısını, sunucu anahtarını ve parolaları kimlerle paylaştığı;
- masaya kimleri davet ettiği ve onların masadaki davranışları;
- masada işlenen kişisel verilerin (oyuncu adları, sohbetler, yüklenen dosyalar) korunması ve
  geçerli yasalara (ör. 6698 sayılı KVKK, GDPR) uygun işlenmesi. Host, oyuncuların verilerinin kendi
  bilgisayarında tutulduğunu onlara bildirmelidir;
- yazılımı [LICENSE.md](LICENSE.md)'ye uygun kullanmak: masayı yalnız davet ettiği oyuncular için, ücretsiz ve
  ticari olmayan amaçla açmak (Bölüm 6A).

### 5. Oyuncuların bilmesi gerekenler

- Katıldığın masanın tüm verileri **host'un bilgisayarındadır.** Host masadaki sohbeti, karakterleri
  ve paylaşılan dosyaları görebilir. Yalnız güvendiğin kişilerin masalarına katıl.
- Parolan host bilgisayarında scrypt ile saklanır. Yine de **başka hiçbir yerde kullandığın bir parolayı
  kullanma.**
- Host masayı kapatırsa ya da bağlantı koparsa masaya erişemezsin. Masanın sürekliliği host'a bağlıdır.

### 6. Kullanıcı içeriği

Masada paylaşılan metin, görsel, ses, video ve diğer içeriklerin **hukuki sorumluluğu onları paylaşan
kullanıcıya aittir**. Buna telif hakları, kişilik hakları, kişisel veriler ve yasa dışı içerik dahildir.
Geliştirici kullanıcı içeriğini görmez, denetlemez, saklamaz ve yayımlamaz (LICENSE.md Bölüm 20.6).

### 7. Güvenlik

Uygulamada parola özeti, oturum ve yetki denetimleri, içerik güvenlik politikası (CSP), yükleme
kısıtları ve kaynak sınırları gibi önlemler vardır. Ancak **hiçbir yazılım tamamen güvenli değildir.**
Bu önlemler bir garanti oluşturmaz. Güvenlik açıklarını [SECURITY.md](SECURITY.md) üzerinden özelden
bildir.

### 8. Destek, güncelleme ve süreklilik

Destek, bakım, güncelleme, hata düzeltme ya da uyumluluk sağlama zorunluluğu yoktur. Özellikler
değiştirilebilir ya da kaldırılabilir (LICENSE.md Bölüm 23).

### 9. Yüksek riskli kullanım

Yazılım, arızası ölüme, yaralanmaya, çevresel ya da ciddi maddi zarara yol açabilecek hiçbir amaç için
tasarlanmamıştır ve bu amaçlarla kullanılamaz (LICENSE.md Bölüm 24).

### 10. Tazminat

Yazılımı lisansa aykırı kullanman, yasaları ya da üçüncü kişilerin haklarını ihlal etmen ya da masada
paylaştığın içerik nedeniyle geliştiriciye yöneltilen taleplerden, yasaların izin verdiği ölçüde sen
sorumlusun (LICENSE.md Bölüm 31).

### 11. Uygulanacak hukuk

Türkiye Cumhuriyeti hukuku uygulanır; yetkili yer İstanbul mahkemeleri ve icra daireleridir
(LICENSE.md Bölüm 32–33). Tüketicilerin vazgeçilemeyen yasal hakları saklıdır.

---

## English

### 1. Provided "as is"

To the maximum extent permitted by applicable law, this software is provided **"AS IS", "WITH ALL
FAULTS" and "AS AVAILABLE", without warranty of any kind**, express or implied. In particular, there
is no warranty that it will run without errors or interruption, that data will not be lost or
corrupted, that it is free of security vulnerabilities, that it will run on any particular device,
browser or network, that it will stay compatible with future versions or saves, or that third-party
services (such as Cloudflare) will remain available.

### 2. No liability

To the maximum extent permitted by applicable law, the developer (TheDEvorger) is **not liable for any
damage** arising from the use of, or inability to use, the software, including loss of data, saves,
adventures, characters or chats; table shutdowns, dropped connections or tunnels; security incidents,
unauthorized access or leaked passwords or invite links; damage to devices, networks or other software;
third-party claims and disputes between users; and loss of profit, revenue, reputation or opportunity.
For copies obtained free of charge, the contractual liability cap is **zero** where permitted by law
(LICENSE.md Section 30). Liability that cannot lawfully be excluded remains unaffected.

### 3. How the web application works

- A table is a web server running **on the host's own computer**. The developer does not host, see,
  moderate or back up any table and has no access to its data.
- Internet access uses a **Cloudflare quick tunnel**. While the tunnel is open, the table's address is
  reachable from the internet. Cloudflare is an independent third party; its availability, terms and
  privacy practices are its own. Quick tunnels are intended for testing and carry no uptime guarantee.
- The application sends no data to the developer and contains no telemetry.

### 4. Host responsibilities

The person running the table is **solely** responsible for the security and updates of their computer,
network, firewall, operating system and Node.js; for **backups** (Export to `.alekdata`, or a copy of
`server-data/` while the table is closed); for whom they share invite links, the server key and
passwords with; for the players they invite; for protecting personal data processed at the table and
complying with applicable law (e.g. GDPR, Turkish KVKK), including telling players that their data is
stored on the host's computer; and for using the software in accordance with [LICENSE.md](LICENSE.md),
which allows hosting only for invited players, free of charge and for non-commercial purposes (Section 6A).

### 5. For players

All data of a table you join is stored **on the host's computer**; the host can see the chat,
characters and shared files. Join tables only of people you trust. Do not reuse a password you use
anywhere else. When the host closes the table or loses connection, the table is unavailable.

### 6. User content

Legal responsibility for text, images, audio, video and other content shared at a table **lies with the
user who shares it**, including copyright, personality rights, personal data and unlawful content. The
developer does not see, moderate, store or publish user content (LICENSE.md Section 20.6).

### 7. Security

The application includes measures such as password hashing, session and permission checks, a Content
Security Policy, upload restrictions and resource limits. **No software is completely secure**, and
these measures are not a guarantee. Report vulnerabilities privately via [SECURITY.md](SECURITY.md).

### 8. Support and continuity

There is no obligation to provide support, maintenance, updates, fixes or compatibility. Features may be
changed or removed (LICENSE.md Section 23).

### 9. High-risk use

The software is not designed for, and may not be used in, any activity where failure could lead to
death, injury, environmental harm or substantial property damage (LICENSE.md Section 24).

### 10. Indemnification

To the extent permitted by law, you are responsible for claims against the developer arising from your
breach of the license, of law or of third-party rights, or from content you share (LICENSE.md
Section 31).

### 11. Governing law

The laws of the Republic of Türkiye apply; the courts and execution offices of Istanbul have
jurisdiction (LICENSE.md Sections 32–33). Mandatory consumer rights remain unaffected.
