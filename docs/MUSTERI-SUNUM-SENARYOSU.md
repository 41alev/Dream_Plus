# Dream Plus — müşteri sunumu ve kabul senaryosu

Bu senaryo 2.0.6 içindir. Müşterinin canlı verisinden ayrı bir demo kurulumunda gösterin. Demo hesaplarını gerçek kuruluma taşımayın.

## 20 dakikalık gösterim

| Süre | Kimin sorusu? | Gösterilecek işlem | Beklenen kanıt |
|---|---|---|---|
| 0–3 dk | Patron: Nerede risk var? | Panelde düşük stok, karantina, teslim gecikmesi ve açık kalite kayıtları. Kritik ürün satırından filtreli ürün listesine geçiş. | Fiziksel ve kullanılabilir miktar ayrıdır. Tarihi geçmiş stok eksikliği gizlemez. |
| 3–7 dk | Satın alma ve kalite: Hatalı mal üretime girer mi? | Sipariş → mal kabul → karantina → muayene → kabul/ret. | Kullanıma açılan ve reddedilen miktarlar ayrı partilerde izlenir; yetkisiz rol karar veremez. |
| 7–11 dk | Üretim: Gerçek maliyet ne? | Reçeteli üretim; işçilik ve genel gideri TL tutarıyla girme; üretimi tamamlama. | Malzeme, işçilik, genel gider ve fire toplam maliyette görünür; tüketilen partiler saklanır. |
| 11–14 dk | Kalite: Sorunlu parti nereye gitti? | Mamulden hammaddeye geri izleme; hammadde partisinden etkilenen sevkiyat ve müşteriye ileri izleme. | Parti bölünmeleri ve iptal edilen sevkler doğru değerlendirilir. |
| 14–17 dk | Finans: Bakiye neden böyle? | Sevkiyat → fatura kaydı → iki kısmi tahsilat → yanlış tahsilatın gerekçeli ters kaydı. | Kalan tutar ve denetim izi tutarlıdır; aynı işlem tekrar uygulanmaz. |
| 17–20 dk | Yönetici: Sistem aksarsa ne olur? | Rol farkı, yükleme hatasında tekrar deneme, yedek/kurtarma kanıtı ve pilot kabul kartı. | Yerel prova ile müşterinin sahasında henüz yapılmamış adımlar ayrılır. |

Patron rolünde panelden **Geciken sipariş** ve **Onay bekleyen** kartlarını
açın. Operatör rolünde üretim deposunu değiştirip malzeme önizlemesini
karşılaştırın. Tamamlama ekranında iyi çıktı ve fire miktarlarını değiştirerek
malzeme ihtiyacının yeniden hesaplandığını gösterin. Depo sayımında ölçülmüş
sıfırın ve henüz sayılmamış boş satırın farkını gösterin.

Üretim hesabı örneği: 2 birim × 10 TL malzeme + 5 TL işçilik + 40 TL genel gider = 65 TL toplam; 1 iyi çıktı için birim maliyet 65 TL. Bu bir maliyet örneğidir, satış fiyatı değildir.

## Sunumdan önce

1. Müşterinin sektörünü, günlük işlem hacmini, eşzamanlı kullanıcılarını, depo sayısını ve en kritik üç iş akışını yazın. Gösterimi bunlara göre hazırlayın.
2. Demo sürümünü ve `/health` sonucunu kontrol edin; aynı tarayıcıdan senaryoyu bir kez baştan sona yürütün.
3. Yönetici, müdür, operatör, kalite ve görüntüleyici rollerini ayrı hesaplarda hazırlayın. Şifreleri slayta koymayın.
4. Bir stok yetersizliği, bir yetki reddi ve bir bağlantı hatasını da gösterin. Başarısız işlemin veriyi değiştirmediğini açıklayın.
5. Kurulum, veri aktarımı, eğitim, destek ve yedek sorumlularını teklif kapsamına yazın. Paket adları ve fiyatlar bu belgeyle kararlaştırılmış sayılmaz.

## Vaatlerin sınırı

- Ürün müşteri başına ayrı kurulum içindir; ortak veritabanında çok firmalı SaaS izolasyonu vaat etmeyin.
- Fatura ekranları işletme içi kayıt/raporlama içindir. Resmî e-Fatura/e-İrsaliye entegrasyonu yoktur.
- Yerel yük testini müşterinin gerçek hacmi için SLA olarak sunmayın. Büyük hacim için aynı veri büyüklüğü ve eşzamanlılıkla pilot ölçüm yapın.
- “Hiç hata olmaz” veya ölçülmemiş rakip üstünlüğü iddiası yerine parti izi, maliyet açıklığı, bağlı iş akışları ve hata sonrası tutarlı durumu gösterin.
- Canlıya geçişten önce [saha kurulum kartı](SAHA-KURULUM-KARTI.md) ve [pilot kabul planı](PILOT-KABUL-PLANI.md) müşteri ortamında tamamlanmalıdır.
