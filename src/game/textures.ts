import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(canvas: HTMLCanvasElement, rx = 1, ry = 1, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 8;
  return tex;
}

/** Convert a heightfield grayscale canvas into a crisp OpenGL Tangent-Space Normal Map! */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength = 2.0,
  rx = 1,
  ry = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [nc, nctx] = makeCanvas(w, h);
  const out = nctx.createImageData(w, h);
  const dst = out.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  nctx.putImageData(out, 0, 0);
  return toTexture(nc, rx, ry, false);
}

/**
 * ULTRA-HD 2048x2048 KSÜ Elektromobil #20 Unified Body PBR Maps (Albedo + Roughness + Metallic Micro-Flake Normal!)
 */
export function makeKsu20UltraTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const S = 2048;
  const [c, ctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  // Mirror-gloss obsidian black automotive paint
  ctx.fillStyle = '#06080d';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#141414'; // ~0.08 roughness for deep mirror clearcoat paint
  rctx.fillRect(0, 0, S, S);

  // Subtle pearlescent metallic paint depth
  for (let i = 0; i < 9000; i++) {
    const x = (i * 197) % S;
    const y = (i * 313 + Math.floor(i / 256) * 41) % S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(18,28,46,0.028)';
    ctx.fillRect(x, y, 2, 2);
  }

  const paintFlank = (isRight: boolean) => {
    const applyFlip = (context: CanvasRenderingContext2D) => {
      context.save();
      if (isRight) {
        context.translate(0, S);
        context.scale(1, -1);
      }
    };
    applyFlip(ctx);
    applyFlip(rctx);

    // 1. Front Fender Sharp Orange Wireframe Geometric Lines
    const drawOrangeWireframe = (context: CanvasRenderingContext2D, color: string) => {
      context.strokeStyle = color;
      context.lineWidth = 12;
      context.lineJoin = 'miter';
      context.beginPath();
      context.moveTo(1955, 650);
      context.lineTo(1745, 520);
      context.lineTo(1540, 745);
      context.lineTo(1350, 445);
      context.lineTo(1180, 520);

      context.moveTo(1900, 380);
      context.lineTo(1640, 625);
      context.lineTo(1435, 310);
      context.lineTo(1275, 420);

      context.moveTo(1820, 560);
      context.lineTo(1585, 430);
      context.lineTo(1405, 595);
      context.lineTo(1160, 465);

      context.moveTo(1680, 340);
      context.lineTo(1480, 510);
      context.lineTo(1310, 290);

      context.moveTo(1355, 455);
      context.lineTo(1065, 525);
      context.moveTo(1265, 340);
      context.lineTo(1145, 605);
      context.stroke();

      context.lineWidth = 7;
      context.beginPath();
      context.moveTo(1860, 760);
      context.lineTo(1615, 775);
      context.lineTo(1395, 695);
      context.stroke();
    };
    drawOrangeWireframe(ctx, '#ff5900');
    drawOrangeWireframe(rctx, '#444444');

    // 2. Center Door & Upper C-Pillar Satin Metallic Silver Polygons
    const silverPolys: Array<Array<[number, number]>> = [
      [[945, 220], [1085, 175], [1120, 315], [968, 352]],
      [[1098, 338], [1195, 385], [1110, 462], [1042, 415]],
      [[815, 170], [935, 205], [898, 342], [782, 282]],
      [[865, 368], [978, 395], [935, 488], [848, 452]],
      [[755, 325], [835, 355], [798, 432]],
      [[985, 475], [1048, 520], [968, 555]],
      [[692, 498], [820, 475], [855, 595], [715, 615]],
      [[488, 632], [638, 592], [685, 725], [520, 745]],
      [[342, 650], [472, 622], [492, 748], [362, 760]],
      [[640, 565], [755, 555], [745, 660]],
    ];
    for (let i = 0; i < silverPolys.length; i++) {
      const poly = silverPolys[i];
      const drawPoly = (context: CanvasRenderingContext2D, fill: string) => {
        context.fillStyle = fill;
        context.beginPath();
        poly.forEach(([px, py], idx) => (idx === 0 ? context.moveTo(px, py) : context.lineTo(px, py)));
        context.closePath();
        context.fill();
      };
      drawPoly(ctx, i % 3 === 0 ? '#d8e1ec' : i % 3 === 1 ? '#b2becd' : '#c6d1de');
      drawPoly(rctx, '#3a3a3a');
    }

    // 3. Dense Bright-Orange Rear Quarter Mosaic Shards + Solid Trailing Arch Band
    const orangeMosaic: Array<Array<[number, number]>> = [
      [[678, 250], [748, 285], [712, 378], [648, 338]],
      [[602, 222], [672, 245], [642, 342], [575, 308]],
      [[525, 255], [595, 282], [572, 385], [505, 348]],
      [[645, 365], [718, 392], [682, 480], [612, 445]],
      [[568, 400], [635, 422], [608, 512], [542, 482]],
      [[495, 420], [560, 448], [538, 540], [468, 505]],
      [[422, 455], [488, 482], [465, 578], [398, 542]],
      [[345, 488], [415, 512], [392, 608], [322, 575]],
      [[272, 495], [338, 520], [318, 622], [248, 588]],
      [[445, 315], [512, 342], [492, 428], [428, 395]],
      [[375, 365], [435, 388], [418, 468], [358, 438]],
      [[312, 405], [368, 428], [348, 502], [295, 478]],
      [[225, 415], [298, 440], [278, 525], [208, 495]],
      [[155, 368], [238, 395], [218, 492], [138, 458]],
      [[112, 275], [198, 308], [178, 405], [95, 368]],
      [[78, 175], [168, 210], [148, 305], [62, 265]],
      [[175, 510], [248, 535], [225, 628], [152, 595]],
      [[105, 480], [168, 505], [145, 602], [85, 568]],
      [[55, 420], [115, 445], [95, 548], [38, 515]],
      [[242, 250], [312, 278], [285, 355], [220, 325]],
      [[545, 535], [612, 558], [585, 622], [518, 595]],
      [[472, 560], [538, 580], [512, 638], [448, 612]],
      [[395, 595], [462, 615], [438, 668], [372, 645]],
      [[192, 165], [268, 195], [245, 275], [172, 240]],
      [[120, 565], [215, 595], [192, 668], [98, 635]],
      [[40, 528], [122, 555], [102, 642], [26, 610]],
      // Solid bright-orange trailing band behind rear wheel arch
      [[18, 115], [125, 138], [152, 295], [105, 425], [16, 402]],
    ];
    for (let i = 0; i < orangeMosaic.length; i++) {
      const poly = orangeMosaic[i];
      const drawPoly = (context: CanvasRenderingContext2D, fill: string) => {
        context.fillStyle = fill;
        context.beginPath();
        poly.forEach(([px, py], idx) => (idx === 0 ? context.moveTo(px, py) : context.lineTo(px, py)));
        context.closePath();
        context.fill();
      };
      drawPoly(ctx, i % 4 === 0 ? '#ff6900' : i % 4 === 1 ? '#ff4d00' : i % 4 === 2 ? '#ff5c00' : '#ea4400');
      drawPoly(rctx, '#484848');
    }

    // Crisp recessed door panel shut-lines
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(772, 110);
    ctx.lineTo(758, 575);
    ctx.moveTo(1315, 110);
    ctx.lineTo(1305, 575);
    ctx.stroke();

    // Lower rocker sill 'brt' + Turkish Flag sponsor badge
    ctx.fillStyle = '#090b10';
    ctx.fillRect(1025, 92, 168, 54);
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(1038, 104);
    ctx.lineTo(1062, 118);
    ctx.lineTo(1038, 132);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('brt', 1070, 130);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(1140, 102, 42, 28);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(1156, 116, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(1159, 116, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    rctx.restore();
  };

  paintFlank(false);
  paintFlank(true);

  // 4. Hood Centerline: Crisp White #20 Plate + TEKNOFEST/TÜBİTAK Upper-Right Decal + Hood Seam
  ctx.save();
  ctx.translate(1695, 1024);
  ctx.rotate(-Math.PI / 2);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-124, -124, 248, 236);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 5;
  ctx.strokeRect(-124, -124, 248, 236);
  ctx.fillStyle = '#0a0d14';
  ctx.fillRect(-124, -124, 248, 42);
  ctx.fillStyle = '#ff6a00';
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('EFFICIENCY CHALLENGE', 0, -96);
  ctx.fillStyle = '#070a10';
  ctx.font = '900 162px sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('20', 0, 16);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(108, -238, 178, 88);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(108, -238, 178, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px sans-serif';
  ctx.fillText('TEKNOFEST', 197, -214);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('TÜBİTAK', 197, -172);
  ctx.restore();

  rctx.save();
  rctx.translate(1695, 1024);
  rctx.rotate(-Math.PI / 2);
  rctx.fillStyle = '#383838';
  rctx.fillRect(-124, -124, 248, 236);
  rctx.fillRect(108, -238, 178, 88);
  rctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(1480, 790);
  ctx.lineTo(1810, 815);
  ctx.quadraticCurveTo(1865, 1024, 1810, 1233);
  ctx.lineTo(1480, 1258);
  ctx.stroke();

  // Metallic micro-flake normal map (creates realistic metallic clearcoat sparkle under sunlight!)
  const [fc, fctx] = makeCanvas(256, 256);
  fctx.fillStyle = '#808080';
  fctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const x = (i * 73) % 256;
    const y = (i * 139 + Math.floor(i / 64) * 19) % 256;
    const v = 116 + ((i * 29) % 24);
    fctx.fillStyle = `rgb(${v},${v},${v})`;
    fctx.fillRect(x, y, 1, 1);
  }
  const normalMap = heightCanvasToNormalTexture(fc, 0.35, 10, 10);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap, normalMap };
}

/**
 * 2) Turuncu Aero #28 — Metallic Burnt-Copper-Orange Streamliner Bullet PBR Textures!
 * Matches reference photos: glossy pearlescent orange body, white circle #28, tech sticker & red Turkish crescent/star.
 */
export function makeAero28Textures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const [c, ctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  // Rich metallic copper-orange automotive gradient
  const grad = ctx.createLinearGradient(0, 0, S, 0);
  grad.addColorStop(0.0, '#9c3e08');
  grad.addColorStop(0.35, '#cc5810');
  grad.addColorStop(0.7, '#e26d18');
  grad.addColorStop(1.0, '#b94c0c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#181818'; // high-gloss pearlescent clearcoat
  rctx.fillRect(0, 0, S, S);

  // Subtle metallic copper flake shimmer
  for (let i = 0; i < 4500; i++) {
    const x = (i * 173) % S;
    const y = (i * 293 + Math.floor(i / 128) * 29) % S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,210,140,0.045)' : 'rgba(90,28,0,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  const paintSide = (isRight: boolean) => {
    ctx.save();
    rctx.save();
    if (isRight) {
      ctx.translate(0, S);
      ctx.scale(1, -1);
      rctx.translate(0, S);
      rctx.scale(1, -1);
    }

    // White circular #28 race number roundel on lower mid-door (upright on both flanks!)
    ctx.save();
    ctx.translate(545, 195);
    ctx.scale(isRight ? -1 : 1, -1);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('28', 0, 2);
    ctx.restore();

    // Secondary technical inspection white circle above door (upright!)
    ctx.save();
    ctx.translate(635, 280);
    ctx.scale(isRight ? -1 : 1, -1);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EC', 0, -6);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('KSÜ', 0, 10);
    ctx.restore();

    // Red Turkish crescent & star on rear haunch (clearly seen in photo 075146!)
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(240, 290, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(236, 290, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(241, 290, 10.5, 0, Math.PI * 2);
    ctx.fill();

    // Door seam & dark aerodynamic carbon sill stripe
    ctx.strokeStyle = 'rgba(20, 10, 4, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(465, 95);
    ctx.lineTo(465, 340);
    ctx.moveTo(670, 95);
    ctx.lineTo(670, 340);
    ctx.stroke();

    rctx.fillStyle = '#404040';
    rctx.beginPath();
    rctx.arc(545, 195, 42, 0, Math.PI * 2);
    rctx.fill();

    ctx.restore();
    rctx.restore();
  };
  paintSide(false);
  paintSide(true);

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, roughnessMap: new THREE.CanvasTexture(rc) };
}

/**
 * 3) El İzli Beyaz #51 — 2023 Kurul Özel Ödülü Pearl-White Handprint Livery!
 * Authentic colorful painted handprints stamped all across the white teardrop body + '51 / 2023' door badge.
 */
export function makeHand51Textures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const [c, ctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  ctx.fillStyle = '#f3f6fa';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#1c1c1c';
  rctx.fillRect(0, 0, S, S);

  // Vector painted handprint stamper (palm + 5 spread fingers!)
  const drawHandprint = (x: number, y: number, scale: number, rot: number, color: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.fillStyle = color;

    // Palm
    ctx.beginPath();
    ctx.ellipse(0, 8, 12, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // 5 spread fingers (thumb + index + middle + ring + pinky)
    const fingers: Array<[number, number, number, number, number]> = [
      [-14, 4, 3.6, 10, -0.62],
      [-8, -11, 3.2, 13, -0.22],
      [-1, -14, 3.3, 15, -0.02],
      [6, -12, 3.1, 13.5, 0.16],
      [12, -7, 2.7, 10.5, 0.36],
    ];
    for (const [fx, fy, rx, ry, a] of fingers) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };

  let seed = 202351;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const handColors = [
    '#e11d48',
    '#2563eb',
    '#16a34a',
    '#eab308',
    '#9333ea',
    '#f97316',
    '#06b6d4',
    '#db2777',
    '#1e293b',
  ];

  // Stamp 115 vibrant colorful handprints across hood, fenders, doors & rear!
  for (let i = 0; i < 115; i++) {
    const hx = 40 + rand() * (S - 80);
    const hy = 55 + rand() * (S - 110);
    // Keep door number circle relatively clear
    if (Math.hypot(hx - 540, hy - 210) < 52 || Math.hypot(hx - 540, hy - (S - 210)) < 52) {
      continue;
    }
    const sc = 0.72 + rand() * 0.62;
    const rot = (rand() - 0.5) * Math.PI * 1.8;
    const col = handColors[Math.floor(rand() * handColors.length)];
    drawHandprint(hx, hy, sc, rot, col);
  }

  // Paint crisp upright '51 / 2023' door race plate on both sides
  for (const isRight of [false, true]) {
    ctx.save();
    if (isRight) {
      ctx.translate(0, S);
      ctx.scale(1, -1);
    }
    ctx.translate(540, 211);
    ctx.scale(isRight ? -1 : 1, -1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-48, -46, 96, 92);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    ctx.strokeRect(-48, -46, 96, 92);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('51', 0, -13);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('2023', 0, 25);
    ctx.restore();
  }

  // Hood circular KSÜ emblem
  ctx.save();
  ctx.translate(820, 512);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#1e3a8a';
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KSÜ', 0, 0);
  ctx.restore();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, roughnessMap: new THREE.CanvasTexture(rc) };
}

/**
 * 4) Lacivert Çift Şeritli — Deep Midnight-Navy Racing Coupe with Twin White Racing Stripes & Wave Accents!
 */
export function makeNavyGtTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const [c, ctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  ctx.fillStyle = '#0a1b38';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#141414'; // ultra glossy deep midnight blue
  rctx.fillRect(0, 0, S, S);

  // Twin crisp white center racing stripes from front nose tip right over hood & roof!
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 474, S, 28);
  ctx.fillRect(0, 522, S, 28);

  // Signature curved white wave/mustache stripes sweeping out across the front fenders (photo f9c9658a top-right!)
  for (const sign of [-1, 1]) {
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(940, 512 + sign * 42);
    ctx.quadraticCurveTo(875, 512 + sign * 120, 845, 512 + sign * 185);
    ctx.quadraticCurveTo(820, 512 + sign * 235, 765, 512 + sign * 265);
    ctx.stroke();
  }

  // Side white circular number roundels (upright on both doors!)
  for (const isRight of [false, true]) {
    ctx.save();
    if (isRight) {
      ctx.translate(0, S);
      ctx.scale(1, -1);
    }
    ctx.translate(380, 210);
    ctx.scale(isRight ? -1 : 1, -1);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, 0, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0a1b38';
    ctx.font = '900 32px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KSÜ', 0, 0);
    ctx.restore();
  }

  // Small red tow-hook lightning emblem on lower nose
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(972, 512);
  ctx.lineTo(954, 524);
  ctx.lineTo(962, 512);
  ctx.lineTo(944, 500);
  ctx.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, roughnessMap: new THREE.CanvasTexture(rc) };
}

/**
 * 5) Kırmızı-Siyah #46 — Kahramanmaraş Crimson-Red & Matte-Black Nose Mask Wedge Prototype!
 * Authentic curved matte-black front hood mask, black center stripe, white #46 side badge & circled lightning icons.
 */
export function makeRed46Textures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const [c, ctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  // Vibrant crimson racing red glossy body
  ctx.fillStyle = '#d91c1c';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#1c1c1c';
  rctx.fillRect(0, 0, S, S);

  // Iconic curved MATTE-BLACK front nose & hood mask (photo f9c9658a top-left!)
  const drawNoseMask = (context: CanvasRenderingContext2D, fill: string) => {
    context.fillStyle = fill;
    context.beginPath();
    context.moveTo(S, 230);
    context.lineTo(805, 285);
    context.quadraticCurveTo(745, 512, 805, 739);
    context.lineTo(S, 794);
    context.closePath();
    context.fill();
  };
  drawNoseMask(ctx, '#121419');
  drawNoseMask(rctx, '#888888'); // distinct matte-black roughness contrast against glossy red!

  // Matte-black center roof racing stripe
  ctx.fillStyle = '#121419';
  ctx.fillRect(0, 494, 810, 36);
  rctx.fillStyle = '#7a7a7a';
  rctx.fillRect(0, 494, 810, 36);

  // Both flanks: white '46' rear quarter plate + black circled lightning bolt icons + door shut-lines
  for (const isRight of [false, true]) {
    ctx.save();
    if (isRight) {
      ctx.translate(0, S);
      ctx.scale(1, -1);
    }

    // White upright '46' plate on rear C-pillar/quarter
    ctx.save();
    ctx.translate(253, 326);
    ctx.scale(isRight ? -1 : 1, -1);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-43, -31, 86, 62);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(-43, -31, 86, 62);
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('46', 0, 2);
    ctx.restore();

    // Circled black lightning bolt electric symbols along side flank (photo f9c9658a top-left!)
    for (const [lx, ly] of [
      [430, 170],
      [255, 185],
    ]) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(lx, ly, 32, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(lx + 4, ly - 22);
      ctx.lineTo(lx - 12, ly + 2);
      ctx.lineTo(lx, ly + 2);
      ctx.lineTo(lx - 6, ly + 22);
      ctx.lineTo(lx + 12, ly - 2);
      ctx.lineTo(lx, ly - 2);
      ctx.closePath();
      ctx.fill();
    }

    // Crisp black door outline
    ctx.strokeStyle = '#0c0e12';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(355, 110);
    ctx.lineTo(355, 360);
    ctx.moveTo(640, 110);
    ctx.lineTo(640, 360);
    ctx.stroke();

    ctx.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, roughnessMap: new THREE.CanvasTexture(rc) };
}

/** Windshield interior sponsor sun-strip decal */
export function makeWindshieldStripTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(10, 15, 26, 0.62)';
  ctx.fillRect(0, 0, 512, 56);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KSÜ • MİLLİ TEKNOLOJİ ATÖLYESİ • #20', 256, 28);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** High-Detail 1024x1024 PBR Racing Asphalt Triplet (Albedo + Normal + Roughness!) */
export function makeAsphaltPbrTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 1024;
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  // Dark sun-weathered Turkish highway basalt asphalt
  ctx.fillStyle = '#2c3037';
  ctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#c8c8c8'; // rough stone aggregate ~0.78
  rctx.fillRect(0, 0, S, S);

  // Multi-scale crushed stone aggregate grain
  for (let i = 0; i < 65000; i++) {
    const x = (i * 131 + Math.floor(i / 512) * 29) % S;
    const y = (i * 257 + Math.floor(i / 256) * 43) % S;
    const bright = i % 3 === 0;
    const sz = i % 7 === 0 ? 3 : 2;
    ctx.fillStyle = bright ? 'rgba(230,235,245,0.065)' : 'rgba(8,10,14,0.14)';
    ctx.fillRect(x, y, sz, sz);
    const hv = bright ? 168 : 88;
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, sz, sz);
  }

  // Polished dark rubber tire tracks (LOWER roughness -> catches realistic Golden Hour sun sheen!)
  const drawTireTrack = (cx: number) => {
    const g = ctx.createLinearGradient(cx - 105, 0, cx + 105, 0);
    g.addColorStop(0, 'rgba(12,14,18,0)');
    g.addColorStop(0.5, 'rgba(10,12,16,0.36)');
    g.addColorStop(1, 'rgba(12,14,18,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 105, 0, 210, S);

    const rg = rctx.createLinearGradient(cx - 95, 0, cx + 95, 0);
    rg.addColorStop(0, 'rgba(90,90,90,0)');
    rg.addColorStop(0.5, 'rgba(72,72,72,0.72)'); // smoother rubber sheen (~0.42 roughness)
    rg.addColorStop(1, 'rgba(90,90,90,0)');
    rctx.fillStyle = rg;
    rctx.fillRect(cx - 95, 0, 190, S);
  };
  drawTireTrack(240);
  drawTireTrack(784);

  // Subtle realistic sealed asphalt micro-cracks
  ctx.strokeStyle = 'rgba(12, 13, 16, 0.55)';
  ctx.lineWidth = 2.5;
  hctx.strokeStyle = '#303030';
  hctx.lineWidth = 3;
  for (let k = 0; k < 5; k++) {
    let cx = 140 + k * 190;
    let cy = (k * 217) % S;
    ctx.beginPath();
    hctx.beginPath();
    ctx.moveTo(cx, cy);
    hctx.moveTo(cx, cy);
    for (let s = 0; s < 10; s++) {
      cx += ((s * 37 + k * 19) % 34) - 17;
      cy += 22;
      ctx.lineTo(cx, cy);
      hctx.lineTo(cx, cy);
    }
    ctx.stroke();
    hctx.stroke();
  }

  // Crisp worn highway edge lines & dashed center lane markings
  ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
  ctx.fillRect(28, 0, 22, S);
  ctx.fillRect(S - 50, 0, 22, S);

  ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
  for (let y = 36; y < S; y += 256) {
    ctx.fillRect(S / 2 - 9, y, 18, 132);
  }

  const map = toTexture(c, 1, 1, true);
  map.wrapS = THREE.ClampToEdgeWrapping;
  const normalMap = heightCanvasToNormalTexture(hc, 1.05, 1, 1);
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  const roughnessMap = toTexture(rc, 1, 1, false);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;

  return { map, normalMap, roughnessMap };
}

/** High-Detail Architectural Facade PBR Triplet (Reflective Tinted Glass + Textured Stucco Stone!) */
export function makeArchitecturalFacadePbr(
  wallHex = '#e5dcc9',
  trimHex = '#b85038'
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  // Travertine / stucco wall base (matte roughness ~ 0.88)
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#b4b4b4';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#e0e0e0';
  rctx.fillRect(0, 0, S, S);

  // Subtle architectural stone block grain
  for (let i = 0; i < 6000; i++) {
    const x = (i * 97) % S;
    const y = (i * 173 + Math.floor(i / 64) * 17) % S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(60,48,36,0.05)';
    ctx.fillRect(x, y, 3, 2);
  }

  // Floor slab spandrel bands + subtle ambient occlusion under ledges
  for (let row = 0; row < 4; row++) {
    const y0 = row * 128;
    ctx.fillStyle = '#cfc5b2';
    ctx.fillRect(0, y0, S, 16);
    ctx.fillStyle = 'rgba(30,24,18,0.18)';
    ctx.fillRect(0, y0 + 16, S, 8);
    hctx.fillStyle = '#ffffff';
    hctx.fillRect(0, y0, S, 16);
  }

  // Accent parapet band at top
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 0, S, 14);

  // Recessed Reflective Glass Windows (roughness = 0.07 -> mirrors Golden Hour sky & sun!)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      const wx = 16 + col * 82;
      const wy = 32 + row * 128;
      const ww = 60;
      const wh = 76;

      // Deep recessed aluminum frame
      ctx.fillStyle = '#334155';
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      hctx.fillStyle = '#404040';
      hctx.fillRect(wx, wy, ww, wh);

      // Dark tinted architectural glazing with subtle interior blinds/warm office glow
      const warmLit = (row * 7 + col * 13) % 5 === 0;
      const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (warmLit) {
        g.addColorStop(0, '#46586e');
        g.addColorStop(0.55, '#6a5b48');
        g.addColorStop(1, '#9c7848');
      } else {
        g.addColorStop(0, '#2a3a4f');
        g.addColorStop(0.5, '#172233');
        g.addColorStop(1, '#263448');
      }
      ctx.fillStyle = g;
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion divider bar
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx + ww * 0.48, wy, 4, wh);
      ctx.fillRect(wx, wy + wh * 0.34, ww, 3);

      // Smooth reflective glass in roughnessMap (very dark = ~0.07 roughness!)
      rctx.fillStyle = '#121212';
      rctx.fillRect(wx, wy, ww, wh);
    }
  }

  return {
    map: toTexture(c, 2, 1, true),
    normalMap: heightCanvasToNormalTexture(hc, 2.4, 2, 1),
    roughnessMap: toTexture(rc, 2, 1, false),
  };
}

/** Realistic Mediterranean Pine Needle & Branch Cluster Alpha-Cutout Texture (Zero Cartoon Balls!) */
export function makePineBranchTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  let seed = 46123;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Woody central twig & radiating sub-branches
  ctx.strokeStyle = '#4a3524';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(256, 485);
  ctx.quadraticCurveTo(250, 310, 256, 110);
  ctx.stroke();

  const boughs: Array<[number, number, number, number]> = [
    [256, 410, 95, 330],
    [256, 410, 415, 335],
    [256, 340, 72, 245],
    [256, 340, 440, 250],
    [256, 265, 95, 165],
    [256, 265, 415, 170],
    [256, 190, 145, 92],
    [256, 190, 365, 96],
    [256, 130, 256, 48],
  ];

  ctx.lineWidth = 6;
  for (const [x1, y1, x2, y2] of boughs) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Paint hundreds of crisp radiating pine needle fans along every bough!
  const needlePalette = ['#1b3a22', '#234a29', '#2d5c32', '#3a6c3a', '#487a40', '#16311d'];
  for (const [x1, y1, x2, y2] of boughs) {
    for (let step = 0; step <= 18; step++) {
      const t = step / 18;
      const bx = x1 + (x2 - x1) * t;
      const by = y1 + (y2 - y1) * t;
      const clusterNeedles = 14 + Math.floor(rand() * 8);
      for (let n = 0; n < clusterNeedles; n++) {
        const ang = rand() * Math.PI * 2;
        const len = 18 + rand() * 34;
        ctx.strokeStyle = needlePalette[Math.floor(rand() * needlePalette.length)];
        ctx.lineWidth = 2.6 + rand() * 2.2;
        ctx.beginPath();
        ctx.moveTo(bx + (rand() - 0.5) * 14, by + (rand() - 0.5) * 14);
        ctx.lineTo(bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
        ctx.stroke();
      }
    }
  }

  // Sunlit olive-gold outer tips catching late-afternoon Mediterranean sun
  for (let i = 0; i < 180; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 50 + rand() * 165;
    const gx = 256 + Math.cos(ang) * rad;
    const gy = 240 + Math.sin(ang) * rad * 0.85;
    ctx.strokeStyle = 'rgba(116, 148, 72, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + Math.cos(ang) * 16, gy + Math.sin(ang) * 16);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Crisp Alpha-Cutout Wild Mediterranean Grass & Dry Stalk Tuft Texture */
export function makeGrassTuftTexture(): THREE.CanvasTexture {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);

  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const blades = 52;
  const colors = ['#3b5e2b', '#4b6e33', '#627d3c', '#7c8444', '#9c8f52', '#2d4b22'];
  for (let i = 0; i < blades; i++) {
    const bx = 24 + rand() * 208;
    const h = 70 + rand() * 155;
    const bend = (rand() - 0.5) * 85;
    ctx.strokeStyle = colors[Math.floor(rand() * colors.length)];
    ctx.lineWidth = 3 + rand() * 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, 254);
    ctx.quadraticCurveTo(bx + bend * 0.45, 254 - h * 0.6, bx + bend, 254 - h);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic Furrowed Pine Tree Bark Texture */
export function makeBarkTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#4e3726';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 400; i++) {
    const x = (i * 37) % 128;
    const y = (i * 53) % 256;
    ctx.fillStyle = i % 2 === 0 ? '#362417' : '#684b34';
    ctx.fillRect(x, y, 4 + (i % 5), 18 + (i % 24));
  }
  return toTexture(c, 1, 2, true);
}

/** High-Frequency Micro-Detail Terrain Overlay Texture (eliminates blurry zoomed-in satellite ground!) */
export function makeMicroTerrainDetailTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 28000; i++) {
    const x = (i * 113 + Math.floor(i / 256) * 19) % S;
    const y = (i * 197 + Math.floor(i / 128) * 31) % S;
    const v = 98 + ((i * 23) % 62);
    ctx.fillStyle = `rgb(${v},${v + 4},${v - 4})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return toTexture(c, 42, 22, false);
}

/** Gran Turismo 7 Showroom Polished Architectural Concrete Floor PBR Triplet */
export function makeShowroomFloorPbr(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  ctx.fillStyle = '#181d26';
  ctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#909090';
  hctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#383838'; // glossy epoxy concrete (~0.22 roughness)
  rctx.fillRect(0, 0, S, S);

  // Subtle troweled concrete sheen clouds
  for (let i = 0; i < 120; i++) {
    const x = (i * 89) % S;
    const y = (i * 149) % S;
    const r = 30 + (i % 45);
    const g = rctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(95,95,95,0.28)' : 'rgba(20,20,20,0.32)');
    g.addColorStop(1, 'rgba(56,56,56,0)');
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(x, y, r, 0, Math.PI * 2);
    rctx.fill();
  }

  // Architectural expansion joint seams (2x2 large concrete slabs)
  ctx.strokeStyle = '#0c0f15';
  ctx.lineWidth = 4;
  hctx.strokeStyle = '#202020';
  hctx.lineWidth = 5;
  rctx.strokeStyle = '#c8c8c8';
  rctx.lineWidth = 5;
  for (const pos of [0, 256]) {
    for (const context of [ctx, hctx, rctx]) {
      context.beginPath();
      context.moveTo(pos, 0);
      context.lineTo(pos, S);
      context.moveTo(0, pos);
      context.lineTo(S, pos);
      context.stroke();
    }
  }

  return {
    map: toTexture(c, 10, 10, true),
    normalMap: heightCanvasToNormalTexture(hc, 1.4, 10, 10),
    roughnessMap: toTexture(rc, 10, 10, false),
  };
}

/** Soft Radial Billowing Tire Smoke Puff Sprite Texture (NO Solid Spheres!) */
export function makeSoftSmokeTexture(): THREE.CanvasTexture {
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  ctx.clearRect(0, 0, S, S);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(242, 245, 250, 0.72)');
  g.addColorStop(0.45, 'rgba(226, 232, 240, 0.36)');
  g.addColorStop(1, 'rgba(226, 232, 240, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic radial tire tread bump texture */
export function makeTireTreadTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#1e2128';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#080a0e';
  ctx.lineWidth = 5;
  for (let y = 0; y < 256; y += 22) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(54, y + 10);
    ctx.moveTo(118, y);
    ctx.lineTo(74, y + 10);
    ctx.stroke();
  }
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(58, 0, 12, 256);
  return toTexture(c, 1, 6, true);
}

/** Carbon fiber weave texture */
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
  return toTexture(c, rx, ry, true);
}

export function makeKerbTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 256);
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#dc2626' : '#f4f6f9';
    ctx.fillRect(0, y, 64, 64);
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, y + 60, 64, 4);
  }
  return toTexture(c, 1, 1, true);
}

/** Crisp Black & White Motorsport Checkered Start/Finish Grid Line Texture */
export function makeCheckeredLineTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 64);
  const sq = 32;
  for (let y = 0; y < 64; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#f8fafc' : '#11151d';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  return toTexture(c, 1, 1, true);
}

export function makeTerracottaRoofPbr(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const [hc, hctx] = makeCanvas(S, S);
  ctx.fillStyle = '#a43e2a';
  ctx.fillRect(0, 0, S, S);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, S, S);

  for (let y = 0; y < S; y += 16) {
    for (let x = 0; x < S; x += 24) {
      const shade = ((x * 3 + y * 5) % 24) - 12;
      ctx.fillStyle = `rgb(${164 + shade}, ${64 + Math.floor(shade * 0.5)}, ${44 + Math.floor(shade * 0.4)})`;
      ctx.fillRect(x, y, 22, 14);
      ctx.fillStyle = 'rgba(35, 10, 6, 0.36)';
      ctx.fillRect(x, y + 14, 24, 2);

      hctx.fillStyle = '#c8c8c8';
      hctx.fillRect(x + 2, y + 2, 18, 10);
      hctx.fillStyle = '#303030';
      hctx.fillRect(x, y + 14, 24, 2);
    }
  }
  return {
    map: toTexture(c, 4, 3, true),
    normalMap: heightCanvasToNormalTexture(hc, 2.0, 4, 3),
  };
}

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

export function makeContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 22, 128, 128, 122);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  grad.addColorStop(0.52, 'rgba(0, 0, 0, 0.56)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

export function makeGroundTexture(baseHex: string, speckHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const x = (i * 71) % 256;
    const y = (i * 131 + Math.floor(i / 64) * 23) % 256;
    ctx.fillStyle = i % 3 === 0 ? speckHex : 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, y, 3, 3);
  }
  return toTexture(c, 52, 52, true);
}

export function makeWaterTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#0c7c92';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 10) {
    ctx.fillStyle = 'rgba(186, 240, 255, 0.16)';
    ctx.fillRect((y * 17) % 180, y, 92, 3);
    ctx.fillStyle = 'rgba(6, 58, 76, 0.22)';
    ctx.fillRect((y * 29 + 60) % 180, y + 5, 76, 3);
  }
  return toTexture(c, 28, 28, true);
}
