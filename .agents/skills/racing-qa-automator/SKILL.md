---
name: racing-qa-automator
description: >-
  KSÜ Elektromobil GP 3D için TypeScript tip kontrolü, Vite production derlemesi,
  fizik/tur/çarpışma/ADAS birim testleri ve Playwright headless Chromium görsel +
  konsol/WebGL hata doğrulamasını scripts/qa_verify.mjs ile tek komutta yürütür.
---

# Yarış QA Otomasyon Motoru (`racing-qa-automator`)

Her büyük görsel, fizik veya harita güncellemesini üretime (GitHub Pages) göndermeden önce otomatik derleme, birim testi ve gerçek WebGL tarayıcı doğrulama kapısından geçirir.

## 1. Tetikleyiciler (Ne Zaman Kullanılır)
- Herhangi bir faz tamamlandığında, araç/pist/ADAS değişikliği yapıldığında veya GitHub Pages dağıtımı öncesinde.
- Konsol hatası, WebGL shader hatası, kırık asset veya fizik gerilemesi (regression) şüphesi doğduğunda.

## 2. Negatif Tetikleyiciler (Ne Zaman KULLANILMAZ)
- Yeni 3B araç veya kaplama üretimi -> `ksu-vehicle-foundry` kullan.
- OpenStreetMap kampüs verisi indirme -> `ksu-gis-track-builder` kullan.
- Fizik parametre ayarı veya ADAS mantığı tasarımı -> `ev-physics-adas-sim` kullan.

## 3. Adım Adım Karar Ağacı
1. **Statik Tip ve Üretim Derleme Kapısı:**
   - `npx tsc --noEmit` (`ExitCode: 0` zorunlu) ve `npm run build` (`ExitCode: 0` zorunlu) çalıştır.
2. **Fizik, Tur, Çarpışma ve ADAS Birim Testleri:**
   - [physics_unit_test.mjs](./scripts/physics_unit_test.mjs) script'i ile EV ivmelenme, rejeneratif şarj, 100 km menzil, duvar çarpışma sınırı, tur sayacı ve ADAS kör nokta/şerit takip doğrulamalarını koştur.
3. **Headless WebGL Görsel & Konsol Doğrulaması:**
   - [qa_verify.mjs](./scripts/qa_verify.mjs) script'ini çalıştır:
     ```powershell
     node ".agents\skills\racing-qa-automator\scripts\qa_verify.mjs"
     ```
   - Script yerel statik sunucudan `dist/` çıktısını açar, 5 KSÜ aracının Garaj görünümlerini ve KSÜ Avşar Kampüsü yarış + ADAS + Geri Görüş Kamerası ekran görüntülerini `qa-artifacts/` altına kaydeder, `0 pageerror` ve `0 console.error` doğrular.
4. **Görsel Müfettişlik:**
   - Üretilen `qa-artifacts/*.png` ekran görüntülerini inceleyip yüzen parça, siyah/boş ekran, ters asfalt yüzeyi veya kırpılan HUD olmadığını onayla.

## 4. Kenar Durumları
- **Playwright Konumu:** Node tarafında global `playwright` yoksa script otomatik olarak `C:\Dev\envs\env-automation\Scripts\python.exe` içindeki Python Playwright köprüsünü kullanarak gerçek Chromium WebGL testini tamamlar.
- **GitHub Pages Önbellek Gecikmesi:** `gh-pages` push sonrası canlı HTTP 200 kontrolü en fazla 30 sn içinde 5 denemeli retry ile yapılır.

## 5. Doğrulama Kontrol Listesi
- [ ] `npx tsc --noEmit` ve `npm run build` 0 hata ile geçti.
- [ ] `physics_unit_test.mjs` tüm EV/ADAS birim testlerini geçti.
- [ ] `qa_verify.mjs` 0 `pageerror`, 0 `console.error` ve eksiksiz ekran görüntüleriyle `ExitCode: 0` döndü.
- [ ] Canlı GitHub Pages URL'si (`https://eneskandeger.github.io/ksu-elektromobil-racing/`) HTTP 200 döndü.
