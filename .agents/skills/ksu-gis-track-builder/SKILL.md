---
name: ksu-gis-track-builder
description: >-
  OpenStreetMap Overpass API üzerinden KSÜ Avşar Kampüsü (37.586, 36.818) gerçek
  yol ve bina poligonlarını scripts/fetch_ksu_osm.mjs ile indirir,
  src/data/ksu_campus_osm.json olarak önbelleğe alır ve 1:1 GPS ölçeğinde 3B
  kampüs pisti, fakülte binaları, döner kavşak ve Akdeniz çam ormanı üretir.
---

# KSÜ GIS Pist ve Kampüs Üreticisi (`ksu-gis-track-builder`)

Gerçek OpenStreetMap (OSM) coğrafi verilerini kullanarak KSÜ Avşar Kampüsü'nün yol ağını, fakülte bina taban poligonlarını ve kampüs donatılarını birebir 3B sahneye taşır.

## 1. Tetikleyiciler (Ne Zaman Kullanılır)
- KSÜ Avşar Kampüsü'nün OSM yol/bina verisi güncelleneceğinde veya yeni kampüs binaları/pist rotaları ekleneceğinde.
- 3B yol yüzeyi (PBR asfalt, eğimli FIA kerb, Armco bariyer), bina cepheleri veya alpha-cutout Akdeniz bitki örtüsü geliştirildiğinde.

## 2. Negatif Tetikleyiciler (Ne Zaman KULLANILMAZ)
- 3B araç modelleri ve PBR boya kaplamaları -> `ksu-vehicle-foundry` kullan.
- Araç fiziği, enerji/menzil hesapları veya ADAS HUD -> `ev-physics-adas-sim` kullan.
- Otomatik QA tarayıcı testleri ve derleme doğrulaması -> `racing-qa-automator` kullan.

## 3. Adım Adım Karar Ağacı
1. **Gerçek OSM Verisini Çek ve Önbelleğe Al:**
   - [fetch_ksu_osm.mjs](./scripts/fetch_ksu_osm.mjs) script'ini çalıştır:
     ```powershell
     node ".agents\skills\ksu-gis-track-builder\scripts\fetch_ksu_osm.mjs"
     ```
   - Script, Overpass API'den `(37.5815, 36.8115, 37.5908, 36.8260)` sınır kutusundaki tüm `building` ve `highway` poligonlarını çeker, yerel metrik düzleme (`origin: 37.5862, 36.8188`, `North = -Z`, `East = +X`) dönüştürür ve `src/data/ksu_campus_osm.json` dosyasına yazar.
   - Overpass API zaman aşımına uğrar veya erişilemezse script otomatik olarak uydu fotoğrafından çıkarılmış 1:1 kalibreli kampüs veri setiyle temiz fallback üretir (`source: "satellite-calibrated-fallback"`).
2. **Pist Rotası ve 3B Yol Üretimi:**
   - Yol şeritleri mutlaka yukarı bakan (`+Y`) saat yönünün tersi (CCW) üçgen sarımıyla üretilir; asla backface culling yüzünden kaybolmaz.
   - `1024×1024` PBR asfalt (`map + normalMap + roughnessMap`), 3B eğimli kırmızı-beyaz kerb, kesintisiz galvanizli Armco bariyer ve keskin viraj lastik yığınları eklenir.
3. **1:1 Kampüs Binaları ve Çevre:**
   - `src/data/ksu_campus_osm.json` içindeki her bina poligonu `ExtrudeGeometry` (veya dikdörtgen tabanlı çokgen) + yansıtıcı cam PBR cephe + normal-map kiremit kırma çatı ile yükseltilir.
   - Kampüs Camii, Ziraat, Orman, İlahiyat, Rektörlük, Kültür Merkezi, güneydoğu döner kavşak anıtı ve 450+ alpha-cutout çam ağacı + 1.100 yol kenarı çimen kümesi yerleştirilir.

## 4. Kenar Durumları
- **Overpass API Hız Limiti (HTTP 429/504):** Script `15s` zaman aşımı ve 2 yedek Overpass sunucusu kullanır; başarısız olursa `src/data/ksu_campus_osm.json` dosyasını asla bozmaz, geçerli fallback JSON yazar.
- **Yol-Bina Kesişimi:** OSM'den gelen küçük kulübe/gölgelik poligonları pist ekseninden `halfWidth + 4.5m` mesafeden yakınsa sahneye alınmaz.
- **Büyük JSON Boyutu:** Önbellek JSON'u `250 KB` altında kalacak şekilde koordinatlar 1 ondalık basamağa (`0.1m`) yuvarlanır.

## 5. Doğrulama Kontrol Listesi
- [ ] `src/data/ksu_campus_osm.json` geçerli JSON ve en az 20 kampüs binası + kapalı pist rotası içeriyor.
- [ ] Pist yüzeyi + kerb + kesintisiz Armco bariyer kamera açısından eksiksiz görünüyor (`normal.y > 0`).
- [ ] Hiçbir OSM binası veya ağaç, yarış asfaltının içine taşmıyor.
