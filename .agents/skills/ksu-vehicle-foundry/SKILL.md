---
name: ksu-vehicle-foundry
description: >-
  KSÜ Elektromobil takımının 5 gerçek aracını (TEKNO-GT #20, Turuncu Aero #28,
  El İzli Beyaz #51, Lacivert Çift Şeritli, Kırmızı-Siyah #46) yüksek poligonlu
  spline 3B geometri, 2048px Canvas PBR kaplama ve MeshPhysicalMaterial clearcoat
  ile üretir; .glb/.stl CAD modellerini CarAssetLoader üzerinden bağlar.
---

# KSÜ Araç Dökümhanesi (`ksu-vehicle-foundry`)

KSÜ Elektromobil takımının tüm gerçek araçlarını fotoğraf sadakatiyle 3B WebGL sahnesine aktarır ve gelecekteki SolidWorks/Blender `.glb`/`.stl` CAD aktarımları için birleşik yükleyici sözleşmesi sağlar.

## 1. Tetikleyiciler (Ne Zaman Kullanılır)
- Yeni bir KSÜ Elektromobil aracı eklendiğinde veya mevcut 5 araçtan birinin gövde, far, jant ya da kaplama (livery) detayı güncellendiğinde.
- SolidWorks/Blender çıktısı `.glb`, `.gltf` veya `.stl` CAD aracı sahneye entegre edileceğinde.
- Garaj stüdyosu PBR vernik yansıması, IBL veya tekerlek/fren detayı iyileştirildiğinde.

## 2. Negatif Tetikleyiciler (Ne Zaman KULLANILMAZ)
- Pist geometrisi, OpenStreetMap bina/yol aktarımı veya çevre bitki örtüsü -> `ksu-gis-track-builder` kullan.
- Motor torku, rejeneratif frenleme, menzil veya ADAS HUD uyarıları -> `ev-physics-adas-sim` kullan.
- Otomatik derleme, birim testi veya ekran görüntüsü QA doğrulaması -> `racing-qa-automator` kullan.

## 3. Adım Adım Karar Ağacı
1. **Araç Kimliği ve Referans Eşleştirme:**
   - [ksu-5-vehicles-spec.md](./references/ksu-5-vehicles-spec.md) dosyasındaki 5 resmi araç kimliğini (`ksu20`, `aero28`, `hand51`, `navy_gt`, `red46`) ve görsel imzalarını doğrula.
2. **Yükleme Stratejisi (`CarAssetLoader`):**
   - `public/models/<vehicleId>.glb` veya `.stl` mevcutsa `CarAssetLoader.loadVehicleRig()` ile yükle, bounding-box uzunluğunu `4.25m` hedefine normalize et, tekerlek pivotlarını eşle.
   - Harici CAD dosyası yoksa deterministik prosedürel spline dökümhanesine (`buildVehicleRig(id)`) sıfır gecikmeyle düş.
3. **Geometri ve PBR Materyal Kuralları:**
   - Ana gövde: En az `64×37` Catmull-Rom alt bölünmeli pürüzsüz yüzey, oyulmuş dairesel çamurluk kemerleri (`carveWheelArches: true`) ve yumuşak burun/kuyruk kubbesi.
   - Boya: `MeshPhysicalMaterial` (`clearcoat: 1.0`, `clearcoatRoughness <= 0.05`, `envMapIntensity >= 1.9`), vernik/vinil ayrımı yapan `roughnessMap` ve mikro-pul `normalMap`.
   - Farlar ve Stop: HDR renk değerleri (`RGB > 1.5`) + dış polikarbonat şeffaf cam lens kapağı; otomatik far açıldığında dinamik `SpotLight` ve yüksek HDR parlaklık.
   - Tekerlekler: En az 44 segmentli `LatheGeometry` yanak profilli lastik, konik pahlı jant kolları ve ön fren diski/kaliper detayı.

## 4. Kenar Durumları
- **Tavan/Cam Taşması:** İç kokpit takla kafesi (`roll-cage`), koltuk ve A-sütun çıtaları asla cam kubbe dışına taşmamalı (`y <= 1.24m`).
- **Tekerlek Kemeri Çakışması:** Ön tekerlekler `±0.52 rad` döndüğünde çamurluk gövdesiyle kesişmemeli; `archRadius >= wheelRadius + 0.065m` tutulmalı.
- **Mobil VRAM Bütçesi:** Her araç dokusu maksimum `2048×2048` (veya yan araçlarda `1024×1024`) olmalı ve doku önbelleği paylaşılmalı.

## 5. Doğrulama Kontrol Listesi
- [ ] 5 gerçek KSÜ aracının tamamı (`ksu20`, `aero28`, `hand51`, `navy_gt`, `red46`) Garaj ekranında seçilebilir ve 360° incelenebilir.
- [ ] `CarAssetLoader` `.glb`/`.stl` yükleme arayüzü TypeScript tip kontrolünden (`npx tsc --noEmit`) 0 hata ile geçer.
- [ ] Tüm araçların tekerlekleri dönüyor, ön tekerlekleri direksiyonla açılanıyor, far/fren/ERS ışıkları aktif.
- [ ] Garaj ekran görüntülerinde gövde dışına taşan parça veya ters yüzey (backface) yok.
