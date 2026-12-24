import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(canvas: HTMLCanvasElement, rx = 1, ry = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  return tex;
}

/**
 * KSÜ Elektromobil #20 Hood Livery Texture:
 * Glossy obsidian black hood with crisp white square #20 race number plate,
 * red-white TEKNOFEST/TÜBİTAK badge above it, and sharp geometric orange fender lines.
 */
export function makeKsu20HoodTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#090b10';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle glossy sheen gradient
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, 'rgba(255,255,255,0.06)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(255,255,255,0.04)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Sharp bright orange geometric wireframe lines on left & right fenders
  ctx.strokeStyle = '#ff5a00';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'miter';
  const drawFenderLines = (mirror: boolean) => {
    ctx.save();
    if (mirror) {
      ctx.translate(512, 0);
      ctx.scale(-1, 1);
    }
    ctx.beginPath();
    ctx.moveTo(12, 460);
    ctx.lineTo(125, 340);
    ctx.lineTo(32, 230);
    ctx.lineTo(148, 120);
    ctx.lineTo(42, 45);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(14, 320);
    ctx.lineTo(132, 280);
    ctx.lineTo(86, 175);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(75, 420);
    ctx.lineTo(140, 415);
    ctx.lineTo(110, 315);
    ctx.stroke();
    ctx.restore();
  };
  drawFenderLines(false);
  drawFenderLines(true);

  // Red-white TEKNOFEST / TÜBİTAK rectangular sticker near top of hood
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(184, 58, 144, 34);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(184, 92, 144, 22);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TEKNOFEST', 256, 81);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('TÜBİTAK • KSÜ', 256, 108);

  // White square race number plate in center of hood with bold black "20"
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(172, 166, 168, 172);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(172, 166, 168, 172);

  // Small top strip inside plate
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('EFFICIENCY CHALLENGE', 256, 190);

  // Big bold "20"
  ctx.fillStyle = '#0a0c12';
  ctx.font = '900 116px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('20', 256, 266);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * KSÜ Elektromobil #20 Side Panel Texture (matching reference photo 2):
 * - Glossy black base
 * - Front fender: angular orange wireframe stripes
 * - Mid door: metallic silver-grey shattered polygon shards + "brt" badge on lower rocker
 * - Rear quarter & fender arch: bright orange shattered polygon mosaic + solid orange rear arch rim
 */
export function makeKsu20SideTexture(flipHorizontal = false): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 384);
  ctx.fillStyle = '#090b10';
  ctx.fillRect(0, 0, 1024, 384);

  ctx.save();
  if (flipHorizontal) {
    ctx.translate(1024, 0);
    ctx.scale(-1, 1);
  }

  // Front-left area (x: 0..340): sharp orange geometric lines
  ctx.strokeStyle = '#ff5a00';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(18, 220);
  ctx.lineTo(130, 160);
  ctx.lineTo(290, 195);
  ctx.moveTo(65, 290);
  ctx.lineTo(185, 130);
  ctx.lineTo(310, 250);
  ctx.moveTo(215, 225);
  ctx.lineTo(430, 172);
  ctx.moveTo(260, 165);
  ctx.lineTo(350, 310);
  ctx.stroke();

  // Mid door (x: 420..650): bold metallic silver shattered polygons
  const silverPolys: Array<Array<[number, number]>> = [
    [[445, 255], [505, 240], [520, 295], [452, 322]],
    [[472, 185], [502, 225], [462, 232]],
    [[518, 275], [578, 305], [538, 345], [492, 332]],
    [[550, 248], [608, 258], [588, 292]],
    [[602, 175], [635, 195], [614, 218]],
    // Upper C-pillar silver polygons
    [[648, 72], [712, 48], [734, 108], [662, 118]],
    [[735, 76], [798, 52], [818, 104], [748, 122]],
    [[826, 94], [872, 112], [842, 136]],
  ];
  ctx.fillStyle = '#aeb4bd';
  for (const poly of silverPolys) {
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // Rear quarter & fender mosaic (x: 560..980): bright vibrant orange shattered polygons
  const orangePolys: Array<Array<[number, number]>> = [
    [[565, 175], [612, 168], [602, 202], [568, 198]],
    [[585, 215], [626, 208], [634, 246], [592, 242]],
    [[628, 152], [678, 138], [672, 184], [634, 186]],
    [[642, 200], [692, 194], [685, 238], [648, 235]],
    [[694, 146], [748, 134], [755, 176], [702, 182]],
    [[762, 132], [824, 124], [818, 164], [768, 168]],
    [[832, 130], [892, 144], [876, 186], [828, 170]],
    [[895, 160], [952, 192], [925, 224], [878, 195]],
    [[610, 265], [652, 255], [658, 304], [618, 308]],
    [[855, 196], [912, 242], [916, 338], [872, 338], [866, 258], [824, 216]],
  ];
  ctx.fillStyle = '#ff5a00';
  for (const poly of orangePolys) {
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  // Small "brt" rocker panel badge + mini Turkish flag accent
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(548, 344);
  ctx.lineTo(564, 353);
  ctx.lineTo(548, 362);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('brt', 568, 354);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(610, 346, 16, 6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(610, 353, 16, 4);

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Procedural racing asphalt texture with white edge lines and center dashes */
export function makeAsphaltTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#2b2f38';
  ctx.fillRect(0, 0, 512, 512);

  // Fine asphalt grain
  for (let i = 0; i < 9500; i++) {
    const x = (i * 89) % 512;
    const y = (i * 151 + Math.floor(i / 256) * 37) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire rubber racing line tracks
  ctx.fillStyle = 'rgba(15, 18, 24, 0.28)';
  ctx.fillRect(110, 0, 74, 512);
  ctx.fillRect(328, 0, 74, 512);

  // Crisp outer white boundary lines
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(16, 0, 12, 512);
  ctx.fillRect(484, 0, 12, 512);

  // Center dashed lane divider
  ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  for (let y = 24; y < 512; y += 128) {
    ctx.fillRect(251, y, 10, 68);
  }

  const tex = toTexture(c, 1, 1);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Procedural red-white racing kerb texture */
export function makeKerbTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 256);
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#ef4444' : '#f8fafc';
    ctx.fillRect(0, y, 64, 64);
  }
  return toTexture(c, 1, 1);
}

/** Procedural university campus facade (beige stone + rows of windows) */
export function makeBuildingFacadeTexture(baseHex = '#e6dcc8', accentHex = '#b84a39'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal floor bands
  ctx.fillStyle = 'rgba(60, 50, 40, 0.14)';
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(0, y, 256, 6);
  }

  // Accent cornice top strip
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 256, 14);

  // Glass windows grid
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const wx = 12 + col * 40;
      const wy = 22 + row * 60;
      ctx.fillStyle = '#334155';
      ctx.fillRect(wx, wy, 26, 34);
      ctx.fillStyle = 'rgba(148, 210, 255, 0.35)';
      ctx.fillRect(wx + 2, wy + 2, 10, 14);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(wx, wy, 26, 34);
    }
  }

  return toTexture(c, 2, 1);
}

/** Procedural KSÜ GP Start/Finish Banner texture */
export function makeStartBannerTexture(title: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 192);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 1024, 192);

  // Checkered borders left & right
  const sq = 24;
  for (let y = 0; y < 192; y += sq) {
    for (let x = 0; x < 144; x += sq) {
      const even = ((x / sq) + (y / sq)) % 2 === 0;
      ctx.fillStyle = even ? '#ffffff' : '#0f172a';
      ctx.fillRect(x, y, sq, sq);
      ctx.fillRect(1024 - 144 + x, y, sq, sq);
    }
  }

  // Orange motorsport trim lines
  ctx.fillStyle = '#ff5a00';
  ctx.fillRect(144, 0, 736, 14);
  ctx.fillRect(144, 178, 736, 14);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), 512, 84);

  ctx.fillStyle = '#fb923c';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('KSÜ ELEKTROMOBİL GP • START / FINISH', 512, 142);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural ground terrain texture (Mediterranean dry grass / soil / forest floor) */
export function makeGroundTexture(baseHex: string, speckHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 71) % 256;
    const y = (i * 131 + Math.floor(i / 64) * 23) % 256;
    ctx.fillStyle = i % 3 === 0 ? speckHex : 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, y, 3, 3);
  }
  return toTexture(c, 48, 48);
}

/** Procedural turquoise sparkling reservoir water texture for Menzelet Dam */
export function makeWaterTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#0ea5b7';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 14) {
    ctx.fillStyle = 'rgba(186, 245, 255, 0.16)';
    ctx.fillRect((y * 17) % 180, y, 88, 3);
    ctx.fillStyle = 'rgba(6, 78, 99, 0.18)';
    ctx.fillRect(((y * 29) + 60) % 180, y + 6, 72, 3);
  }
  return toTexture(c, 22, 22);
}
