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
  tex.anisotropy = 8;
  return tex;
}

/**
 * High-resolution KSÜ Elektromobil #20 Unified Wrap Livery Texture (1024x1024):
 * UV Convention for the sculpted teardrop coupe mesh:
 *   u = 0.0 -> rear tail (-Z), u = 1.0 -> front nose (+Z)
 *   v = 0.0 -> left bottom sill, v = 0.5 -> roof/hood centerline, v = 1.0 -> right bottom sill
 * This wraps ALL graphics seamlessly across the curved 3D shell with zero floating decal seams!
 */
export function makeKsu20UnifiedBodyTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 1024);

  // Glossy deep obsidian black base
  ctx.fillStyle = '#080a0f';
  ctx.fillRect(0, 0, 1024, 1024);

  // Helper to paint symmetrically on Left (v: 0..0.42) and Right (v: 0.58..1.0) flanks
  const paintSideFlank = (isRight: boolean) => {
    ctx.save();
    if (isRight) {
      // Mirror vertically around centerline v = 512
      ctx.translate(0, 1024);
      ctx.scale(1, -1);
    }

    // 1. Front Fender Sharp Orange Wireframe Geometric Lines (u: 0.62..0.98, v: 0.06..0.40)
    ctx.strokeStyle = '#ff5a00';
    ctx.lineWidth = 6.5;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(980, 320);
    ctx.lineTo(860, 260);
    ctx.lineTo(745, 365);
    ctx.lineTo(660, 225);
    ctx.moveTo(940, 185);
    ctx.lineTo(815, 315);
    ctx.lineTo(710, 145);
    ctx.lineTo(615, 210);
    ctx.moveTo(895, 290);
    ctx.lineTo(785, 215);
    ctx.lineTo(680, 295);
    ctx.moveTo(760, 195);
    ctx.lineTo(585, 240);
    ctx.stroke();

    // Subtle orange hood crease accent
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(920, 388);
    ctx.lineTo(780, 392);
    ctx.lineTo(665, 345);
    ctx.stroke();

    // 2. Center Door & Upper C-Pillar Metallic Silver Shattered Polygons (u: 0.28..0.60)
    const silverShards: Array<Array<[number, number]>> = [
      [[480, 120], [545, 95], [560, 165], [492, 180]],
      [[548, 172], [595, 195], [555, 232]],
      [[415, 92], [472, 110], [452, 178], [395, 145]],
      [[440, 192], [496, 205], [475, 248]],
      [[345, 260], [412, 245], [428, 305], [358, 316]],
      // C-pillar upper silver shards (seen in Photo 2!)
      [[245, 315], [322, 298], [342, 362], [260, 372]],
      [[175, 305], [238, 286], [248, 346], [184, 355]],
      [[125, 292], [170, 275], [164, 324]],
    ];
    ctx.fillStyle = '#b4bac4';
    for (const poly of silverShards) {
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Rear Quarter & Wheel Arch Dense Bright Orange Mosaic (u: 0.04..0.44)
    const orangeShards: Array<Array<[number, number]>> = [
      [[382, 185], [426, 172], [418, 212], [386, 208]],
      [[342, 152], [384, 142], [378, 186], [340, 182]],
      [[312, 195], [356, 188], [362, 236], [318, 234]],
      [[264, 162], [316, 148], [324, 198], [272, 202]],
      [[252, 214], [304, 208], [296, 258], [258, 254]],
      [[202, 175], [256, 162], [262, 212], [208, 218]],
      [[192, 224], [248, 218], [242, 268], [198, 266]],
      [[142, 186], [196, 176], [194, 226], [148, 232]],
      [[136, 236], [188, 232], [182, 278], [140, 272]],
      [[92, 198], [142, 192], [136, 246], [96, 248]],
      [[55, 212], [96, 204], [90, 258], [52, 252]],
      // Bold orange trailing rear arch band
      [[84, 92], [146, 118], [164, 178], [122, 184], [104, 134], [64, 112]],
      [[330, 96], [368, 102], [358, 142], [322, 136]],
    ];
    ctx.fillStyle = '#ff5a00';
    for (const poly of orangeShards) {
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i][0], poly[i][1]);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Lower Rocker Panel "brt" + mini Turkish flag badge (u: 0.36..0.46, v: 0.05..0.11)
    ctx.save();
    ctx.translate(425, 66);
    if (isRight) {
      ctx.scale(1, -1);
    }
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-26, -8);
    ctx.lineTo(-13, 0);
    ctx.lineTo(-26, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 20px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('brt', -9, 1);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(28, -5, 14, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(28, 1, 14, 3);
    ctx.restore();

    ctx.restore();
  };

  paintSideFlank(false);
  paintSideFlank(true);

  // 5. Center Hood Graphics (u: 0.72..0.94, centered around v = 512)
  // Rotate so top of "20" faces windshield (-u) and reads cleanly from front of car!
  ctx.save();
  ctx.translate(840, 512);
  ctx.rotate(-Math.PI / 2);

  // Red-white TEKNOFEST / TÜBİTAK sticker at upper hood cowl
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(-52, -108, 104, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-52, -84, 104, 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TEKNOFEST', 0, -96);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 9.5px sans-serif';
  ctx.fillText('TÜBİTAK • KSÜ', 0, -76);

  // White square race number plate with crisp black "20"
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-58, -56, 116, 112);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(-58, -56, 116, 112);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 9px sans-serif';
  ctx.fillText('EFFICIENCY CHALLENGE', 0, -40);

  ctx.fillStyle = '#0a0c12';
  ctx.font = '900 72px sans-serif';
  ctx.fillText('20', 0, 12);

  ctx.restore();

  // Subtle hood panel shut-line around nose
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(920, 420);
  ctx.quadraticCurveTo(950, 512, 920, 604);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Carbon fiber weave texture for spoilers, splitters, and Alya Aero prototype */
export function makeCarbonTexture(rx = 6, ry = 6): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  ctx.fillStyle = '#11151d';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const diag = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = diag ? '#1e2430' : '#0b0e14';
      ctx.fillRect(x, y, 7, 4);
      ctx.fillStyle = diag ? '#151a24' : '#252d3b';
      ctx.fillRect(x, y + 4, 7, 4);
    }
  }
  return toTexture(c, rx, ry);
}

/** Procedural racing asphalt color + bump map pair for crisp road realism */
export function makeAsphaltTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#2a2e36';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 16000; i++) {
    const x = (i * 89) % 512;
    const y = (i * 151 + Math.floor(i / 256) * 37) % 512;
    const bright = i % 2 === 0;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.11)';
    ctx.fillRect(x, y, 2, 2);
    bctx.fillStyle = bright ? '#b4b4b4' : '#4a4a4a';
    bctx.fillRect(x, y, 2, 2);
  }

  // Polished dark rubber tire tracks along racing lanes
  ctx.fillStyle = 'rgba(12, 15, 20, 0.34)';
  ctx.fillRect(108, 0, 78, 512);
  ctx.fillRect(326, 0, 78, 512);

  // Crisp outer white boundary lines
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(16, 0, 13, 512);
  ctx.fillRect(483, 0, 13, 512);

  // Center dashed road divider
  ctx.fillStyle = 'rgba(248, 250, 252, 0.82)';
  for (let y = 24; y < 512; y += 128) {
    ctx.fillRect(251, y, 10, 68);
  }

  const map = toTexture(c, 1, 1);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

/** Procedural red-white racing kerb texture */
export function makeKerbTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 256);
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, y, 64, 64);
  }
  return toTexture(c, 1, 1);
}

/** Procedural terracotta roof tiles texture for KSÜ campus faculties */
export function makeTerracottaRoofTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#a83e2b';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 256; x += 24) {
      const shade = ((x * 3 + y * 5) % 22) - 11;
      ctx.fillStyle = `rgb(${168 + shade}, ${64 + Math.floor(shade * 0.5)}, ${44 + Math.floor(shade * 0.4)})`;
      ctx.fillRect(x, y, 22, 14);
      ctx.fillStyle = 'rgba(40, 12, 8, 0.35)';
      ctx.fillRect(x, y + 14, 24, 2);
    }
  }
  return toTexture(c, 4, 3);
}

/** Procedural university campus facade (beige stone + reflective windows + architectural piers) */
export function makeBuildingFacadeTexture(baseHex = '#e6dcc8', accentHex = '#b84a39'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle architectural stone bands
  ctx.fillStyle = 'rgba(60, 50, 40, 0.14)';
  for (let y = 0; y < 256; y += 64) {
    ctx.fillRect(0, y, 256, 7);
  }

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 256, 14);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const wx = 12 + col * 40;
      const wy = 22 + row * 60;
      const wGrad = ctx.createLinearGradient(wx, wy, wx + 26, wy + 34);
      wGrad.addColorStop(0, '#475569');
      wGrad.addColorStop(0.45, '#1e293b');
      wGrad.addColorStop(1, '#334155');
      ctx.fillStyle = wGrad;
      ctx.fillRect(wx, wy, 26, 34);
      // Sky reflection diagonal glint
      ctx.fillStyle = 'rgba(186, 230, 253, 0.32)';
      ctx.beginPath();
      ctx.moveTo(wx + 2, wy + 2);
      ctx.lineTo(wx + 16, wy + 2);
      ctx.lineTo(wx + 2, wy + 20);
      ctx.closePath();
      ctx.fill();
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
  ctx.fillStyle = '#0c1220';
  ctx.fillRect(0, 0, 1024, 192);

  const sq = 24;
  for (let y = 0; y < 192; y += sq) {
    for (let x = 0; x < 144; x += sq) {
      const even = (x / sq + y / sq) % 2 === 0;
      ctx.fillStyle = even ? '#ffffff' : '#0c1220';
      ctx.fillRect(x, y, sq, sq);
      ctx.fillRect(1024 - 144 + x, y, sq, sq);
    }
  }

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

/** Corner chevron warning arrow sign texture */
export function makeChevronSignTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#ff5a00';
  ctx.lineWidth = 22;
  ctx.lineCap = 'square';
  ctx.beginPath();
  ctx.moveTo(36, 24);
  ctx.lineTo(88, 64);
  ctx.lineTo(36, 104);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft radial AO contact shadow texture placed directly underneath cars */
export function makeContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 120);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/** Procedural ground terrain texture */
export function makeGroundTexture(baseHex: string, speckHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const x = (i * 71) % 256;
    const y = (i * 131 + Math.floor(i / 64) * 23) % 256;
    ctx.fillStyle = i % 3 === 0 ? speckHex : 'rgba(255,255,255,0.045)';
    ctx.fillRect(x, y, 3, 3);
  }
  return toTexture(c, 48, 48);
}

/** Procedural turquoise sparkling reservoir water texture for Menzelet Dam */
export function makeWaterTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#0ea5b7';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 12) {
    ctx.fillStyle = 'rgba(186, 245, 255, 0.2)';
    ctx.fillRect((y * 17) % 180, y, 92, 3);
    ctx.fillStyle = 'rgba(6, 78, 99, 0.2)';
    ctx.fillRect((y * 29 + 60) % 180, y + 6, 76, 3);
  }
  return toTexture(c, 24, 24);
}
