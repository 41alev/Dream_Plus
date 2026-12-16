# PROJECT_STATUS.md

## 16 Aralık 2026 — 2.0.10, depo operatörü provası

Barkod aramasında geçici sunucu hatası girilen barkodu korur. Ürün
kartından stok girişi açılır. Elle girişte seçilen karantina durumu partiye
ve stok hareketine işlenir. Transferde hedef depo ve miktar açıkça seçilir.
Son kullanma günündeki partiler “Süresi dolmuş” filtresine girmez.

Telefonda sayım satırları kart olarak açılır. Ürün veya parti araması
girilen miktar ve gerekçeleri korur. Barkod, stok girişi, transfer,
izlenebilirlik, sayım, mal kabul ve sevkiyat operatör rolüyle örnek veri
üzerinden sınanır.

## 16 Aralık 2026 — 2.0.9, depo işlemlerinde kullanım kolaylığı

Mal kabul ekranı siparişin deposunu ve ürünün kaliteye yönlendirilip
yönlendirilmeyeceğini gösterir. Kısmi kabul için teslim alınan miktar
yazılır. Tam teslimde kalan miktarlar tek tuşla doldurulur. Telefonda
her ürün ayrı bir kartta gösterilir.

Bağımsız sevkiyatta ürün seçilerek başlanır. Elle seçilebilen partiler
depoya ve son kullanma tarihine göre süzülür. Parti seçimi boşsa FEFO
uygulanır. Mal kabul, sevkiyat ve sayımda hata formun içinde gösterilir.
Sayım onayı aynı ekranda tamamlanır ve bir hata olursa girilen miktarlar
üzerinden tekrar denenebilir.

## 16 Aralık 2026 — 2.0.7, kurulum ve kurtarma provası

Windows üzerinde kaynak ve kurtarma için iki ayrı temiz müşteri paketi
kuruldu. Üretim bağımlılıkları kilitli ağaçtan kuruldu. İlk yönetici girişi,
stok kaydı, gerçek ek yükleme ve indirme, tam yedek doğrulama, hasarlı
paketin reddi ve boş konuma geri yükleme sınandı. Prova betiği
`.ai-team/checks/install-restore.cjs` altında yeniden çalıştırılabilir.

Docker paketindeki hazır arayüz dosyaları ve sürüm bilgisi çalışma
imajına dahil edildi. Kaynaktan imaj derlerken gereken bakım kilidi
modülü de derleme aşamasına eklendi. Docker yapılandırması paket testiyle
kontrol edildi. Bu makinede Docker ve yükseltilmiş Windows oturumu
bulunmadığından gerçek konteyner ve otomatik başlatma görevi provası
müşteri hedefinde açık. Müşterinin TLS adresi, tesis dışı yedek hedefi
ve kendi verisiyle pilot kabul ayrıca doğrulanmalı.

## 15 Aralık 2026 — 2.0.6, müşteri ve kullanıcı akışları

İlk açılışta panelden veri aktarımı doğrudan açılır. Satın alma ekranı
ürün, tedarikçi veya depo yüklenemezse hatayı gösterir ve yeniden denemeye
izin verir. Yönetim panelindeki teslim bekleyen, geciken ve onay bekleyen
satın alma kartları ilgili filtreyi açar. Karışık para birimli siparişlerde
farklı para birimlerinin ham toplamı tek döviz tutarı olarak gösterilmez.
Termin günü satış, satın alma ve kalite ekranlarında gecikmiş sayılmaz.
İptal edilmiş satın alma siparişi tekrar onaylanamaz. Onaya açık MRP
taslakları onay listesinde görünmeye devam eder.

Üretimde ürün listesi reçeteli ürünleri sunucuda filtreler ve arama
sayfalama sınırının ötesine ulaşır. Önizleme seçilen deponun stoğunu
gösterir. Tamamlama ekranı iyi çıktı ve fire değiştikçe malzeme ihtiyacını
yeniden hesaplar. Yönetici veya operatör uygun fiili miktarla emri
tamamlayabilir. Bu işlem mevcut sistemde emri kapatır.

Sayımlarda boş miktar ile ölçülmüş sıfır ayrıdır. Daha önce kaydedilmiş bir
miktar temizlenebilir. Görüntüleme yetkisine sahip kullanıcıya düzenleme
alanları gösterilmez. Sonuçlar izole örnek veriyle doğrulandı.

## 15 Aralık 2026 — 2.0.4, müşteri gösterimi öncesi yeniden denetim (Codex)

Kaynak başlangıcı `f55dec5`. Ödeme ters kaydı anahtar çakışması (müşteri ve
tedarikçi), sayım maliyeti, geçersiz stok miktarı, gece yarısı belge tarihi,
takvim günü/DST, üretim ekranının kaybettiği genel gider, ihtiyaç/panel hata
durumları, tarihi geçmiş stokla gizlenen eksiklik, karışık para biriminde
panel tutarı, ihtiyaç gününe göre MRP parti ömrü, sayfalama ve kurulum sağlık
kontrolü düzeltildi. Kritik panel satırından filtreli ürüne geçiş eklendi.
Genel gider mevcut API sözleşmesine uygun **TL tutarıdır**; geçmişte 0
kaydedilen giderler veya eski yanlış tarihler sessizce değiştirilmedi.

Bağımlılık duyuruları tekrar incelendi; Excel alt zinciri ve kilitteki
minimatch/cross-spawn düzeltildi. Uyumsuz Archiver 7 denemesi bırakıldı;
5.3.2 API'si korundu. Gerçek streaming XLSX ve ZIP/glob sınır testleri var.

**Doğrulama:** build/typecheck/lint PASS; **47/47 test paketi**;
**Chromium 69/69, Firefox 69/69, WebKit 69/69**; geliştirme dahil npm audit
**0 bilinen açık**. Temiz 2.0.4 production paketi: npm ci, setup, health,
giriş, yazma, tam DB+dosya backup/restore ve tekrar okuma PASS. Gerçek müşteri
verisi veya `.env` değiştirilmedi; `.claude/` kullanıcı çalışması korundu.

**Sınırlar:** Bütün kaynak satırlarının bağımsız elle denetlendiği veya
rakiplerden üstünlüğün ölçüldüğü iddia edilmez. Müşteri hacmi/rolleriyle
pilot, gerçek Windows hizmeti/reboot, TLS ve tesis dışı kurtarma kabulü
gereklidir. Bu tur Linux/Docker/Node 22 ve uzak CI çalıştırılmadı. Merkezi
`ORTAK_AI.md` hedefi bu makinede yok; ortak model onayı alınmış sayılmadı.

Bulgu–düzeltme–kanıt eşlemesi ve önceki başarısız koşular:
[`DENETIM-2026-12-15.md`](docs/DENETIM-2026-12-15.md).
Gösterim akışı: [`MUSTERI-SUNUM-SENARYOSU.md`](docs/MUSTERI-SUNUM-SENARYOSU.md).

## 16 Kasım 2026 — bakım turu: CI, bağımlılıklar, tip borcu, tek tık Windows kurulumu (Claude)

**Kapsam:** Uzak CI 10 Ekim'den beri kırmızıydı. Nedeni: Firefox ve WebKit tek
Playwright komutunda aynı sunucu/sandbox veritabanını paylaşıyordu; WebKit,
Firefox'un oluşturduğu kayıtları görüyordu (yinelenen fixture adları, UNIQUE
ihlalleri). Motorlar artık ayrı komutla, ayrı temiz sandbox'ta koşar
(`npm run test:cross-browser`). Aynı neden 14 Dependabot PR'ını da kırmızı
tutuyordu; güncellemeler tek dalda uygulandı (dotenv 18, jsdom 31 dahil) ve
Actions v7/v6'ya çıkarıldı. Dependabot artık minor/patch güncellemeleri gruplar.

**Lisans anahtarı:** `license-signing-key.pem` proje klasöründen
`~/.dream-plus/` altına taşındı (özet doğrulamalı). Üretici artık anahtarı
gömülü genel anahtarla eşleştirir, eşleşmezse durur; anahtar yoksa sessizce
yeni çift üretmez (`--init-key` gerekir). 4 yeni regresyon testi.

**Tip borcu:** Ön yüzdeki 34 `@ts-nocheck` kaldırıldı; typecheck 0 hata.
`moduleDetection: "auto"` paylaşılan `Api/UI/App` globallerini görünür yaptı;
`frontend-react/types/browser-globals.d.ts` tarayıcı globallerini ve "seçiciler
HTMLElement döndürür" proje varsayımını açıkça tanımlar; form alanlarında
açık JSDoc dönüşümleri var. `strict` hâlâ kapalı.

**Tek tık Windows kurulumu:** `Kurulum.cmd` → `windows/kurulum.ps1`: Node 22+
kontrolü, `npm ci --omit=dev`, rastgele `JWT_SECRET` ile `.env`, ilk kurulum,
açılışta başlayan `DreamPlus` görevi (LOCAL SERVICE, yeniden başlatma döngüsü,
`data\logs\server.log`), isteğe bağlı güvenlik duvarı, sağlık kontrolü.
`Kaldir.cmd` veriye dokunmadan kaldırır. Kullanıcı/OneDrive klasöründen
servis kurulumu reddedilir. Release paketine girer.

**Doğrulama:** Paket içinden gerçek kurulum (`-NoService`): bağımlılık kurulumu,
`.env`, parametreli ilk kurulum, sağlık 200, giriş 200 / yanlış şifre 401,
süreç öldürülünce otomatik yeniden başlama, ikinci çalıştırmada veri korunması.
`-DryRun` görev tanımını gösterdi. **Doğrulanmadı:** yönetici yetkisiyle gerçek
görev kaydı, yeniden başlatma sonrası açılış ve güvenlik duvarı kuralı — bunlar
temiz bir Windows makinede `Kurulum.cmd` ile bir kez denenmeli.

**Belgeler:** Tarihli denetim raporları `docs/arsiv/` altına taşındı, bağlantılar
güncellendi; `docs/README.md` hangi belgenin kimin için olduğunu gösterir.
23 Eylül – 10 Ekim günlüğü `docs/arsiv/PROJECT_STATUS-ARSIV-2026-10.md`'de.

**Not:** Bazı dosyalar (ör. `tsconfig.json`, `playwright.config.js`, bazı
belgeler/testler) Windows'ta salt okunur işaretli; nedeni belgelenmemiş
(muhtemelen 19 Eylül analiz turundan kalma). Düzenlenen dosyalarda işaret
korunarak geri kondu.

## 10 Ekim 2026 — 2.0.3, yeniden denetimde bulunan hatalar düzeltildi

**Tamamlanan kapsam:** Önceki denetimde yeniden üretilen 9 hata kapatıldı.
Rota kaybı ve sürüm çakışması, kısmi sevk iptali, kalite maliyeti, tarihi
geçmiş stok, tam fire, lisans bitişi, çift durum ilerletme, yükleme hatası
ve oturum modalı için kalıcı regresyonlar var. Ürün/parti sunucu araması,
bileşene sınırlı eylemler, gecikmiş parti/planlama yanıtı, yazma kilidi ve
fiziksel/kullanılabilir stok ayrımı da düzeltildi. Müşteri verisi değiştirilmedi.

**Doğrulama:** build/typecheck/lint PASS; 42/42 takım, son ilgili tekrarlar
PASS; Chromium/WebKit 65/65 PASS; dependency audit 0 bilinen açık. Ayrı
2.0.3 paketinde temiz production kurulum, setup/giriş/health, ürün yazımı,
tam DB+dosya yedek/restore ve tekrar giriş/okuma PASS. Plan ve review gerçek
çağrılardı; Gemini review zaman aşımı ve bağlam sınırları tam model onayı
olarak gösterilmedi. Ayrıntı:
[`DUZELTMELER-VE-YENIDEN-TARAMA-2026-10-10.md`](docs/arsiv/DUZELTMELER-VE-YENIDEN-TARAMA-2026-10-10.md).

**Kalan sınırlar:** frontend tip borcu, Firefox yerel başlatma, Docker/Linux/
Node 22, uzak CI ve gerçek müşteri saha/TLS/tesis dışı kurtarma kabulü
doğrulanmadı. Eski kayıtlar aşağıda tarihsel olarak korunur. Yeni API'de
boş rota silme clear:true ister; güncel istemci sürüm/durum kontrolü gönderir.

**Sonraki tek somut dış kabul adımı:** Gerçek müşteri test kurulumunda saha
kabul kartını proxy/TLS ve tesis dışı kurtarma provasıyla tamamlamak.

## Daha eski kayıtlar

23 Eylül – 10 Ekim 2026: [`docs/arsiv/PROJECT_STATUS-ARSIV-2026-10.md`](docs/arsiv/PROJECT_STATUS-ARSIV-2026-10.md).
12–20 Eylül 2026: [`docs/arsiv/PROJECT_STATUS-ARSIV-2026-09.md`](docs/arsiv/PROJECT_STATUS-ARSIV-2026-09.md).
