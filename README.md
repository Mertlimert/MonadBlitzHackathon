<div align="center">

# The Trustless Blacksmith

### Oyunu biz yaptık, ama oyunun efendisi değiliz.

Eşyayı kimsenin kopyalayamadığı, zarı kimsenin ayarlayamadığı küçük bir MMO.<br>
Kuralları Monad'da, sahibi olmayan bir kontratta.

[![Oyna](https://img.shields.io/badge/OYNA-oyun.stilsan.com-e0a93b?style=for-the-badge)](https://oyun.stilsan.com)
[![Kontrat](https://img.shields.io/badge/KONTRAT-MONADSCAN'DE_DO%C4%9ERULANDI-7c5cff?style=for-the-badge)](https://testnet.monadscan.com/address/0xc8d9B058D39047dFE3a5b7559f7b48007Cab0C06)
![Testler](https://img.shields.io/badge/TEST-15_GE%C3%87%C4%B0YOR-3fa66b?style=for-the-badge)

<img src="docs/kapak.jpg" width="100%" alt="Demirci köyü: ocak başında demirci, meydanda parlayan kılıçlarıyla oyuncular">

<sub>Monad Blitz Antalya · 5 Aralık 2026 · Monad Testnet</sub>

</div>

---

## Sorun

Haftalarca taş kestin, malzeme biriktirdin. +8 kılıcını demirciye götürdün, "Bas"a dokundun. Ekranda tek satır:

> **Yükseltme başarısız. Eşyan yok oldu.**

Gerçekten şanssız mıydın? Oran sana söylenen oran mıydı? Aynı gece yöneticinin arkadaşı nasıl +9 yaptı? Soramazsın. Cevabı bilen tek kişi sunucunun sahibi ve ona inanmaktan başka seçeneğin yok.

Metin2 ve Knight Online oynayan herkes bu anı tanır. Sorun, sunucuların hepsinin hile yapması değil. Sorun şu: dürüst bir sunucu bile dürüst olduğunu **kanıtlayamaz**. Kılıcın onun bilgisayarında bir satırdır ve o satırı değiştirebilen biri her zaman vardır.

## Çözüm: kuralları kimsenin değiştiremeyeceği bir yere yazdık

Oyunun kurallarını kendi sunucumuza değil, Monad'a yazdık. Monad bir blockchain: herkesin okuyabildiği, kimsenin tek başına değiştiremediği ortak bir kayıt defteri. Oraya bir kez yazılan kural artık bizim elimizde değildir. Değiştiremeyiz, silemeyiz, kimseye ayrıcalık tanıyamayız.

Oyun aynı oyun: köyde dolaş, metin taşı kes, demirciye git, kılıcına +9'a kadar artı bas. Değişen şu:

| Eskiden | Burada |
|---|---|
| "Kılıcın yandı" dediler, inanmak zorundaydın | Zarı telefonun kendi hesaplar ve aynı sayıyı bulur |
| Oran gizliydi, istenirse değiştirilirdi | Oran tablosu herkese açık ve kilitli |
| Yönetici istediğine eşya verebilirdi | Yönetici yok. Kendimize +9 vermeyi denedik, reddedildi |

**Neden özellikle Monad?** Bu oyunda her taş kesme, her basış deftere yazılan ayrı bir kayıt. Yavaş bir blockchain'de her dokunuştan sonra yarım dakika beklerdin; bu bir oyun olmazdı. Monad'da yeni sayfa 0,3 saniyede bir açılıyor, yani basar basmaz sonucu görüyorsun. Kayıt ücreti de o kadar düşük ki hepsini biz karşılıyoruz: oyuncu cüzdan kurmaz, para ödemez, yalnızca oynar.

## Üç kilit kural

Yukarıdaki üç satırın ayrıntısı. Üçü de Monad'daki kontratta (kuralların yazılı olduğu program) duruyor. Her birinin altındaki örnek bugün salonda gerçekten oldu; bağlantıya tıklayıp zincirde görebilirsin.

<table>
<tr>
<td width="33%" align="center"><img src="docs/gm.jpg" alt="Yönetici paneli: hile denemesi reddedildi"><br><sub><b>1</b> · Yönetici hilesi zincirde reddedilir</sub></td>
<td width="33%" align="center"><img src="docs/kanit.jpg" alt="Kendin doğrula: telefonun hesapladığı zar kontratınkiyle eşleşti"><br><sub><b>2</b> · Zarı telefonun yeniden hesaplar</sub></td>
<td width="33%" align="center"><img src="docs/yandi.jpg" alt="Kılıç yandı ekranı, zar ve blok numarasıyla"><br><sub><b>3</b> · Yanan kılıç da kanıtıyla gelir</sub></td>
</tr>
</table>

### 1 · Eşyayı yalnızca oyunun kuralları değiştirir

Kılıç seviyen ve cevherin kontratın içinde durur. Kontratın sahibi yok, yönetici girişi yok, eşya üreten bir fonksiyon yok.

> **Örnek.** Kendi oyunumuzda kendimize +9 vermeyi denedik. İşlem zincire gitti ve [reddedildi](https://testnet.monadscan.com/tx/0x38f6a1b827807410324b04a932eb1b30549425c78948501fc7e18310a5db3653). Kontratta böyle bir kapı olmadığı için açabilecek kimse de yok. Aynı denemeyi sen de yapabilirsin: oyunda adresin sonuna `?gm=1` ekle.

**Engellediği:** yöneticinin kendine ya da arkadaşına eşya vermesi, eşya kopyalama, hesabından eşya silinmesi.<br>
**Sunucuda neden olmaz:** sunucuyu kim işletiyorsa veritabanı onundur. Bu yetki kaldırılamaz; yalnızca kullanılmayacağına söz verilebilir.

### 2 · Zar, sen bastıktan sonra atılır ve herkes yeniden hesaplayabilir

"Bas" dediğinde cevherin yanar ve zar için bir sonraki blok beklenir. O blok henüz üretilmemiştir; sonucu sen de biz de bilemeyiz. Blok gelince zar, bloğun özetinden ve senin adresinden hesaplanır.

> **Örnek.** Bugün salonda bir oyuncunun +7 kılıcı yandı. 85.523.141 numaralı blokta zar **8012** geldi; +8 için **4000'in altı** gerekiyordu ([işlem](https://testnet.monadscan.com/tx/0x40eb93854ae2211236a85a0acfdc183e69a1fd901beef9b0c821b4766a3699d1)). Bu sayıyı biz üretmedik. İsteyen herkes o bloğun özetini alıp aynı hesabı yapar ve 8012'yi bulur; oyundaki "Kendin doğrula" düğmesi bunu telefonunda yapar.

**Engellediği:** "sunucu yandı dedi, inanmak zorundayım" durumu. Oyuncu da hile yapamaz: sonucu herkes zincire yazabildiği için kötü zarı görüp vazgeçemez.<br>
**Sunucuda neden olmaz:** zarı sunucu atar. Dürüst bir sunucu bile tek bir zarın adil olduğunu gösteremez.

### 3 · Oranlar sabit ve herkese açık

| Basılan seviye | +1 | +2 | +3 | +4 | +5 | +6 | +7 | +8 | +9 |
|---|---|---|---|---|---|---|---|---|---|
| Başarı ihtimali | %100 | %95 | %90 | %80 | %70 | %60 | %50 | %40 | %30 |

Bu tablo kontratın kodunda. Kod [Monadscan'de](https://testnet.monadscan.com/address/0xc8d9B058D39047dFE3a5b7559f7b48007Cab0C06#code) herkese açık ve yüklendikten sonra değiştirilemez. +4 ve üstüne basarken başarısız olursan kılıç yanar ve +0'a döner; bu da kodda yazılı.

> **Örnek.** Salonda saat 15:49 itibarıyla 88 basış yapıldı: 74'ü başarılı oldu, 13 kılıç yandı. Hepsi zincirde kayıtlı; isteyen sayıp tabloyla karşılaştırabilir.

**Engellediği:** oranın sessizce düşürülmesi, bazı oyunculara farklı oran uygulanması.<br>
**Sunucuda neden olmaz:** oran bir ayar dosyasıdır. Gece değişir, sabah kimse fark etmez.

## 30 saniyede dene

1. [oyun.stilsan.com](https://oyun.stilsan.com) adresini aç, adını yaz, köye gir. Cüzdan kurmak yok.
2. Oku takip edip metin taşına git, **Kes** ile cevher topla.
3. Demirciye git, **Bas**. Sonuç ekranında **Kendin doğrula**'ya dokun.
4. Adresin sonuna `?gm=1` ekle ve hile yapmayı dene.

<table>
<tr>
<td width="25%"><img src="docs/oyun-1.jpg" alt="Köy meydanı"></td>
<td width="25%"><img src="docs/oyun-2.jpg" alt="Metin taşı"></td>
<td width="25%"><img src="docs/basma.jpg" alt="Demircide artı basma"></td>
<td width="25%"><img src="docs/duello.jpg" alt="Düello"></td>
</tr>
</table>

<br>

---

<div align="center">
<sub><b>Buradan aşağısı arka plan:</b> işin mantığı, teknik ayrıntılar ve sınırlar. Merak eden için.</sub>
</div>

---

## Zincirin kullanıldığı diğer yerler

Bunlar üç kilit kuralın doğal sonuçları; tek başlarına zinciri zorunlu kılmazlar.

| Ne | Nasıl |
|---|---|
| **Takas** | "Üstüne şu kadar cevher veriyorum, kılıçları değişelim." Tek işlemde olur: ya ikisi birden ya hiçbiri. İyi bir sunucu da güvenli takas yapabilir; buradaki fark, takası geri alabilecek ya da bir tarafı kayırabilecek bir aracının olmaması. |
| **Düello** | Rakibin yanına git, meydan oku. Kazanma ihtimali kılıç seviyelerine bağlı, zar yine sonraki bloktan gelir. Ekranda dövüş görürsün; sonucu zincir belirler. |
| **Bekleme süresi** | İki taş kesme arasındaki süreyi blok sayacı tutar. Hileli bir oyun ekranı bunu atlayamaz. |
| **Geçmiş** | Her basış, yanma, düello ve takas zincirde kalır. Silinemez, düzeltilemez. |
| **Kalıcılık** | Biz sunucuyu kapatsak da kurallar ve kılıçlar yerinde durur; aynı kontrata herkes kendi oyun ekranını yazabilir. |

Zincirde **olmayanlar**: grafik, ses, harita ve oyuncuların yürüyüşü. Sunucumuz konumlar hakkında yalan söylese bile kimsenin kılıcına dokunamaz.

## Bir basışın adımları

```mermaid
sequenceDiagram
    participant O as Oyuncu
    participant K as Kontrat (Monad)
    participant H as Herhangi biri
    O->>K: Bas (cevher yanar)
    Note over K: Zar bloğu = bir sonraki blok.<br/>Henüz üretilmedi, sonucu kimse bilemez.
    Note over K: 0,3 saniye sonra blok üretilir
    H->>K: Sonucu yaz
    Note over K: zar = özet(blok, oyuncu) mod 10000<br/>zar orandan küçükse kılıç +1, değilse yanar
    K-->>O: Sonuç, blok numarası, zar
    O->>O: Telefonda yeniden hesapla, eşleşti
```

Sonucu yazmayı bekletmek işe yaramaz: zar bloğu çok eskirse basış başarısız sayılır.

## Neden Monad: ölçümler

Her taş kesme, her basış, her düello ayrı bir işlem; bir basış iki işlem. Testnet'te 1000 bloğu 301 saniyede ölçtük: blok başına 0,3 saniye. Aynı tasarım 12 saniyelik bloklarda her basış için yarım dakika beklemek olurdu. Bir taş kesme yaklaşık 36 bin gas tutar; ücret, herkesin işlemini oyun kasasının karşılayabileceği kadar düşüktür.

## İtirazlar ve cevapları

<details>
<summary><b>"Sunucu sahibinin oranı değiştirmek için bir sebebi yok."</b></summary>
<br>

Var, hem de gündelik. Basma malzemesinin parayla satıldığı oyunda her başarısızlık yeni bir satıştır. Özel sunucularda yönetici arkadaşını kayırabilir. Şirket istemese bile veritabanına erişen tek bir çalışan ya da saldırgan yeter.

Asıl mesele ise niyet değil: oyuncu dışarıdan dürüst sunucuyla hileli sunucuyu ayırt edemez. Uygulama mağazaları şans kutularında oranın yazılmasını şart koşuyor; yazılan oranın uygulandığını kontrol etmenin yolu yok. Burada var.
</details>

<details>
<summary><b>"Bunu normal bir sunucuyla da yapardınız."</b></summary>
<br>

Oyunu evet, iddiayı hayır. Sunucuda yöneticinin yetkisi kaldırılamaz, çünkü sunucu yöneticidir. Zinciri çıkarırsanız geriye "bize güvenin" kalır; çözdüğümüzü söylediğimiz sorun tam olarak o. Zincir burada ödeme aracı değil (oyunda para yok), hakem.
</details>

<details>
<summary><b>"Zarı biri etkileyebilir."</b></summary>
<br>

Oyuncu ve biz etkileyemeyiz. Bloğu üreten doğrulayıcı teoride etkileyebilir; para değeri olmayan bir oyun için bu yeterli. Değer taşıyan bir sürümde zar kaynağı doğrulanabilir rastgelelik (VRF) ile değiştirilmeli; kontratın geri kalanı aynı kalır.
</details>

<details>
<summary><b>"Site sizin, sahte ekran gösterebilirsiniz."</b></summary>
<br>

Gösterebiliriz, ama gerçek durum sitemizde değil zincirde durur ve explorer'dan herkes okur. "Kendin doğrula" düğmesi ve açık kaynak kontrat bunun için var.
</details>

## Jüri kriterlerine göre

| Kriter | Bizim cevabımız |
|---|---|
| **Çalışan ürün** · %24 | Kontrat testnet'te ve doğrulanmış, 15 otomatik test geçiyor. Oyun yayında; salondan girenler taş kesti, artı bastı, kılıç yaktı. |
| **Zincir gerekliliği** · %20 | Yazma yetkisinin olmaması ve kanıtlanabilir zar, sunucuda tanım gereği yapılamıyor. |
| **Topluluk** · %20 | QR, isim, köy: on saniye. Kimin kılıcı yandı, kim +9 yaptı herkesin ekranında. |
| **Sorun ve kalıcılık** · %16 | Kullanıcı: "sunucu hile yapıyor mu" sorusunu hiç cevaplayamamış her oyuncu. Kurallar ve eşyalar bizden bağımsız yaşar. |
| **Özgünlük** · %12 | Zincir oyunlarının çoğu eşyayı satılabilir yapar. Biz kuralın dürüstlüğünü oyunun kendisi yaptık. |
| **Sunum** · %8 | Hile denemesi ekranda reddedilir, her zar telefonda doğrulanır, sınırlar aşağıda yazılıdır. |

## Nasıl yapıldı

```
contracts/   Demirci.sol (tek dosya, sahipsiz), Hardhat testleri
web/         Oyun: TypeScript, three.js, viem · tek süreçlik Node sunucusu
assets/      3B modelleri üreten Blender betikleri
```

- **Kontrat** bütün kuralları taşır. Yükseltilemez, para tutmaz.
- **Oyuncunun anahtarı** kendi tarayıcısında oluşur. Kasa yalnızca işlem ücreti gönderir; kimsenin yerine imza atamaz.
- **Sunucu** oyun dosyalarını sunar, zincir trafiğini aktarır, konumları iletir. Kurala karışamaz.

```bash
cd contracts && npm install && npm test     # 15 test
npm run node                                # Monad'ı taklit eden yerel zincir
npm run deploy:local
cd ../web && npm install && npm run dev     # oyun
```

## Sınırlar

- Zar kaynağı blok özeti; değer taşıyan sürümde VRF gerekir.
- Düello bir zar atışıdır, aksiyon dövüşü değildir.
- Geçici anahtar tarayıcıda durur; tarayıcı verisini silen kılıcını kaybeder.
- Bot ve suistimal önlemi yok. Bu bir günlük hackathon prototipi.

**Sırada:** oyun dışına taşınabilen eşya · doğrulanabilir rastgelelik · zincire yazılmış dövüş kuralları · kalıcı cüzdan.
