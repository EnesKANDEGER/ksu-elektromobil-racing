import { TrackId, TrackSpec } from '../game/types';

/**
 * 3 Kahramanmaraş closed-circuit racing tracks.
 * Track 1 ("avsar") traces the exact yellow closed-loop polyline from the
 * KSÜ Avşar Kampüsü satellite map (North = -Z, South = +Z, West = -X, East = +X).
 */
export const TRACKS: Record<TrackId, TrackSpec> = {
  avsar: {
    id: 'avsar',
    name: 'KSÜ Avşar Kampüsü GP',
    location: 'Batı Çevreyolu Bulv. 251/A • Onikişubat',
    subtitle: 'Uydu haritasıyla birebir kapalı kampüs devresi: Kuzey Düzlüğü, Rektörlük, Döner Kavşak ve İlahiyat virajları',
    difficulty: 'Dengeli',
    roadWidth: 13.5,
    laps: 3,
    skyColor: 0x87b8e8,
    fogColor: 0xb7d2e8,
    fogDensity: 0.0014,
    groundColor: 0x6c7a52,
    waypoints: [
      // North Straight (Batı Çevreyolu line, Start/Finish near center-west)
      { x: -135, y: 0, z: -90 },
      { x: -55, y: 0, z: -87 },
      { x: 30, y: 0, z: -83 },
      { x: 125, y: 0, z: -79 },
      { x: 205, y: 0, z: -75 },
      // NE corner & East Section past KSÜ Rektörlük
      { x: 222, y: 0, z: -64 },
      { x: 202, y: 0, z: -34 },
      { x: 204, y: 0, z: -4 },
      { x: 222, y: 0, z: 32 },
      // SE Roundabout (Döner Kavşak hairpin!)
      { x: 234, y: 0, z: 74 },
      { x: 228, y: 0, z: 95 },
      { x: 205, y: 0, z: 89 },
      // South Fast Diagonal past parking lots & Kampüs Camii
      { x: 135, y: 0, z: 68 },
      { x: 58, y: 0, z: 46 },
      { x: -14, y: 0, z: 34 },
      // South curve past KSÜ İlahiyat Fakültesi
      { x: -85, y: 0, z: 43 },
      { x: -158, y: 0, z: 48 },
      { x: -222, y: 0, z: 46 },
      // SW 90-degree corner & West Connector
      { x: -236, y: 0, z: 34 },
      { x: -232, y: 0, z: -20 },
      { x: -228, y: 0, z: -66 },
      // NW corner + signature diagonal S-kink climbing back to North Straight
      { x: -212, y: 0, z: -75 },
      { x: -176, y: 0, z: -74 },
      { x: -154, y: 0, z: -88 },
    ],
  },

  ahirdagi: {
    id: 'ahirdagi',
    name: 'Ahır Dağı & Başkonuş',
    location: 'Başkonuş Yaylası • 1.850m Rakım',
    subtitle: 'Yükselti değişimli, çam ormanları ve kayalık yamaçlar arasında ardışık drift virajları',
    difficulty: 'Teknik / Drift',
    roadWidth: 12.2,
    laps: 3,
    skyColor: 0x6ea4d8,
    fogColor: 0xa9c3db,
    fogDensity: 0.0018,
    groundColor: 0x566447,
    waypoints: [
      { x: -120, y: 2, z: -90 },
      { x: -20, y: 4, z: -95 },
      { x: 85, y: 10, z: -88 },
      { x: 165, y: 16, z: -60 },
      { x: 190, y: 20, z: -10 },
      { x: 140, y: 18, z: 22 },
      { x: 175, y: 15, z: 68 },
      { x: 118, y: 11, z: 102 },
      { x: 45, y: 8, z: 72 },
      { x: -12, y: 13, z: 98 },
      { x: -86, y: 16, z: 86 },
      { x: -145, y: 12, z: 48 },
      { x: -110, y: 7, z: 6 },
      { x: -175, y: 4, z: -26 },
      { x: -172, y: 2, z: -74 },
    ],
  },

  menzelet: {
    id: 'menzelet',
    name: 'Menzelet & Kılavuzlu Sahil',
    location: 'Menzelet Baraj Gölü • Kılavuzlu',
    subtitle: 'Turkuaz baraj gölü kıyısında köprü/viyadük geçişli yüksek hızlı akıcı sahil pisti',
    difficulty: 'Yüksek Hız',
    roadWidth: 14.2,
    laps: 3,
    skyColor: 0x73c2f5,
    fogColor: 0xbbe0f5,
    fogDensity: 0.0012,
    groundColor: 0x857c58,
    waypoints: [
      // Fast coastal straight overlooking lake
      { x: -155, y: 1.2, z: -92 },
      { x: -30, y: 1.2, z: -96 },
      { x: 115, y: 1.5, z: -92 },
      { x: 215, y: 2.0, z: -64 },
      // Elevated Viaduct Bridge over Menzelet Reservoir!
      { x: 235, y: 6.5, z: -8 },
      { x: 222, y: 9.0, z: 54 },
      { x: 155, y: 6.2, z: 98 },
      // Flowing fast shoreline sweepers
      { x: 65, y: 2.0, z: 104 },
      { x: -20, y: 1.5, z: 78 },
      { x: -115, y: 1.5, z: 96 },
      { x: -205, y: 2.0, z: 68 },
      { x: -232, y: 1.8, z: 8 },
      { x: -215, y: 1.5, z: -56 },
    ],
  },
};

export const TRACK_LIST: TrackSpec[] = [
  TRACKS.avsar,
  TRACKS.ahirdagi,
  TRACKS.menzelet,
];
