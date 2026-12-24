# KSÜ ADAS Telemetri Sözleşmesi (`AdasTelemetry`)

`src/game/types.ts` içinde `HudSnapshot.adas` olarak taşınan deterministik veri yapısı:

| Alan | Tip | Açıklama |
| :--- | :--- | :--- |
| `autoHeadlightsOn` | `boolean` | Akşam/gece ortamında veya gölgeli geçişte otomatik yanan far durumu |
| `lightingMode` | `'day' \| 'sunset' \| 'night'` | Kullanıcı veya otomatik zaman döngüsü ortam ışığı |
| `blindSpotLeft` | `boolean` | Sol kör noktada (`-11m..+2.5m`, `x ∈ [-6.2m, -1.4m]`) araç var |
| `blindSpotRight` | `boolean` | Sağ kör noktada (`-11m..+2.5m`, `x ∈ [+1.4m, +6.2m]`) araç var |
| `laneOffsetNorm` | `number` | `-1..+1` arası yol merkezinden yanal sapma oranı |
| `laneWarning` | `'ok' \| 'left' \| 'right'` | Şerit takip uyarısı (`|laneOffsetNorm| > 0.72` iken uyarı verir) |
| `trafficSign` | `{ code: string; label: string; severity: 'info' \| 'warn' \| 'danger' }` | İlerideki viraj/hız sınırı levhası (`80`, `50`, `↩`, `↻`) |
| `rearCamEnabled` | `boolean` | Canlı Geri Görüş Kamerası PiP penceresi açık/kapalı durumu |
| `rangeKm` | `number` | 100 km nominal menzil modelinden hesaplanan kalan tahmini menzil (km) |
| `powerKw` | `number` | Anlık motor çekiş gücü (`+kW`) veya rejeneratif şarj gücü (`-kW`) |
