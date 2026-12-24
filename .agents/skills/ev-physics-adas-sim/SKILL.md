---
name: ev-physics-adas-sim
description: >-
  Elektrikli araç tork eğrisi, rejeneratif frenleme, 100 km menzil simülasyonu,
  drift/lastik izi fiziği ve KSÜ ADAS HUD sistemini (Otomatik Far, Kör Nokta
  Algılama, Şerit Takip, Trafik İşaret Algılayıcı, Geri Görüş Kamerası, Yarış
  Navigasyonu) yönetir ve doğrular.
---

# Elektrikli Araç Fiziği & KSÜ ADAS Simülatörü (`ev-physics-adas-sim`)

KSÜ Elektromobil araçlarının gerçek elektrikli güç aktarım karakteristiğini (anlık düşük devir torku, rejeneratif enerji geri kazanımı, 100 km menzil modeli) ve TEKNO-GT ADAS sürücü destek panelini simüle eder.

## 1. Tetikleyiciler (Ne Zaman Kullanılır)
- EV hızlanma/tork eğrisi, frenleme, rejeneratif şarj, ERS boost veya batarya/100 km menzil hesabı düzenleneceğinde.
- KSÜ ADAS HUD modülleri (Otomatik Far, Kör Nokta, Şerit Takip, Trafik İşaretleri, Geri Görüş Kamerası PiP, Mini-Harita) ekleneceğinde veya kalibre edileceğinde.

## 2. Negatif Tetikleyiciler (Ne Zaman KULLANILMAZ)
- 3B araç gövde/kaplama tasarımı -> `ksu-vehicle-foundry` kullan.
- OSM harita çekme veya 3B kampüs bina/yol üretimi -> `ksu-gis-track-builder` kullan.
- Otomatik test koşusu ve GitHub Pages dağıtımı -> `racing-qa-automator` kullan.

## 3. Adım Adım Karar Ağacı
1. **EV Güç Aktarım ve 100 km Menzil Modeli:**
   - Düşük hızda anlık yüksek tork (`torqueCurve = 1.25 - 0.55 * speedFrac`), yüksek hızda aerodinamik direnç (`0.0042 * v^2`).
   - Fren veya drift sırasında rejeneratif frenleme aktif olur (`regenActive = true`), bataryaya ve ERS kondansatörüne enerji geri kazanılır.
   - Kalan menzil (`rangeKm`) gerçek `100 km` nominal menzil baz alınarak batarya yüzdesi ve anlık çekiş katsayısına göre hesaplanır.
2. **KSÜ ADAS Algılama Döngüsü (`src/game/adas.ts`):**
   - [adas-telemetry-contract.md](./references/adas-telemetry-contract.md) sözleşmesindeki 6 ADAS modülünü her karede deterministik hesapla:
     1. **Otomatik Far:** Akşam/gece modunda veya başlangıç takı/gölgeli geçiş altında farlar otomatik açılır (`autoHeadlightsOn`), araç önündeki `SpotLight` ve far HDR parlaklığı artar.
     2. **Kör Nokta Algılama (`blindSpotLeft` / `blindSpotRight`):** Rakip araçlar göreceli lokal koordinatlarda `z ∈ [-11m, +2.5m]` ve `|x| ∈ [1.4m, 6.2m]` bölgesindeyse sol/sağ kör nokta uyarısı tetiklenir.
     3. **Şerit Takip (`laneStatus`):** Yol merkezinden yanal sapma `|lateralOffset| / halfWidth` oranına göre `center` (`< 0.58`), `drift_left`/`drift_right` (`0.58..0.82`) veya `departure` (`> 0.82`) durumunu üretir.
     4. **Trafik İşaret Algılayıcı (`trafficSign`):** Pist spline'ında `35m..85m` ilerideki eğrilik açısını ölçüp uygun işareti (`120`, `80`, `50`, `KESKİN VİRAJ`, `DÖNER KAVŞAK`) gösterir.
     5. **Geri Görüş Kamerası:** Aracın arka kapağına bağlı ikincil `PerspectiveCamera`, HUD'daki canlı dikiz aynası penceresine (`setViewport` + `setScissor`) yüksek performanslı (yarım çözünürlüklü) gerçek zamanlı görüntü basar.
     6. **Yarış Navigasyonu:** 2B canlı pist mini-haritası.

## 4. Kenar Durumları
- **Geri Görüş Kamerası Performansı:** İkincil kamera ana sahneyi post-processing bloom olmadan doğrudan küçük `scissor` dikdörtgenine render ederek iPhone'da 60 FPS'i korur; kullanıcı tek dokunuşla açıp kapatabilir.
- **Tek Kişilik Modda Kör Nokta:** Time Attack veya Drift modunda rakip yoksa kör nokta uyarıları daima `false` döner (yanlış alarm yasak).

## 5. Doğrulama Kontrol Listesi
- [ ] Rejeneratif frenleme sırasında batarya yüzdesi artar ve `⚡ REGEN` + anlık menzil (`km`) güncellenir.
- [ ] Kör nokta, şerit takip, trafik işareti, otomatik far ve geri görüş kamerası HUD'da canlı tepki verir.
- [ ] Geri görüş kamerası açılıp kapatıldığında ana kamera viewport/scissor durumu bozulmaz.
