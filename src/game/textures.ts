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
 * ULTRA-HD 2048x2048 KSÜ Elektromobil #20 Unified Body Texture + Matching Roughness Map!
 * Mirrors EVERY detail from the 2 real KSÜ #20 reference photographs:
 *  - Mirror-gloss obsidian black base paint (very low roughness = 0.09)
 *  - Hood: crisp white square #20 race plate + red-white TEKNOFEST/TÜBİTAK upper-right decal + hood shut-lines
 *  - Front fenders: sharp angular bright-orange wireframe network radiating from headlight surround
 *  - Mid-door: large metallic satin-silver shattered polygons + flush door shut-lines + 'brt' + Turkish flag rocker decal
 *  - Rear quarter & wheel arch: 30+ dense irregular bright-orange mosaic shards + solid orange trailing arch arc + upper C-pillar silver polygons
 */
export function makeKsu20UltraTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const S = 2048;
  const [c, ctx] = makeCanvas(S, S);
  const [rc, rctx] = makeCanvas(S, S);

  // Base glossy obsidian black paint (roughness 0.09 -> dark grey #181818 in roughness map)
  ctx.fillStyle = '#07090e';
  ctx.fillRect(0, 0, S, S);
  rctx.fillStyle = '#181818';
  rctx.fillRect(0, 0, S, S);

  // Subtle metallic clearcoat micro-flake depth
  for (let i = 0; i < 6000; i++) {
    const x = (i * 197) % S;
    const y = (i * 313 + Math.floor(i / 256) * 41) % S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.018)' : 'rgba(20,30,50,0.025)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Paint left (v: 0..0.44) & right (v: 0.56..1.0) flanks symmetrically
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

    // 1. Front Fender Sharp Orange Wireframe Geometric Lines (Photo 1 & 2)
    const drawOrangeWireframe = (context: CanvasRenderingContext2D, color: string) => {
      context.strokeStyle = color;
      context.lineWidth = 12;
      context.lineJoin = 'miter';
      context.lineCap = 'butt';
      context.beginPath();
      // Main intersecting triangle web over front wheel arch & nose fender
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

      // Long sharp dart streaking back into the door (visible in Photo 2!)
      context.moveTo(1355, 455);
      context.lineTo(1065, 525);
      context.moveTo(1265, 340);
      context.lineTo(1145, 605);
      context.stroke();

      // Secondary thinner bright orange accent lines
      context.lineWidth = 7;
      context.beginPath();
      context.moveTo(1860, 760);
      context.lineTo(1615, 775);
      context.lineTo(1395, 695);
      context.stroke();
    };
    drawOrangeWireframe(ctx, '#ff5900');
    drawOrangeWireframe(rctx, '#464646');

    // 2. Center Door & Upper C-Pillar Satin Metallic Silver Polygons (Photo 2!)
    const silverPolys: Array<Array<[number, number]>> = [
      // Lower door big iconic silver shards
      [[945, 220], [1085, 175], [1120, 315], [968, 352]],
      [[1098, 338], [1195, 385], [1110, 462], [1042, 415]],
      [[815, 170], [935, 205], [898, 342], [782, 282]],
      [[865, 368], [978, 395], [935, 488], [848, 452]],
      [[755, 325], [835, 355], [798, 432]],
      [[985, 475], [1048, 520], [968, 555]],
      [[692, 498], [820, 475], [855, 595], [715, 615]],
      // Upper C-pillar bold metallic silver polygonal mosaic (very prominent in Photo 2!)
      [[488, 632], [638, 592], [685, 725], [520, 745]],
      [[350, 610], [472, 570], [496, 694], [368, 712]],
      [[242, 582], [336, 548], [326, 650], [238, 642]],
      [[156, 548], [228, 520], [218, 602]],
    ];
    for (const poly of silverPolys) {
      const drawPoly = (context: CanvasRenderingContext2D, fill: string) => {
        context.fillStyle = fill;
        context.beginPath();
        context.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) context.lineTo(poly[i][0], poly[i][1]);
        context.closePath();
        context.fill();
      };
      drawPoly(ctx, '#c0c4cc');
      drawPoly(rctx, '#585858'); // Slightly satin vinyl decal sheen
    }

    // 3. Dense Rear Quarter & Wheel Arch Bright Orange Mosaic Shards (Photo 2!)
    const orangePolys: Array<Array<[number, number]>> = [
      [[760, 365], [848, 342], [832, 422], [768, 414]],
      [[680, 302], [764, 282], [752, 370], [678, 362]],
      [[620, 388], [710, 374], [722, 470], [632, 466]],
      [[526, 322], [630, 294], [646, 394], [542, 402]],
      [[502, 426], [606, 414], [590, 514], [514, 506]],
      [[404, 348], [510, 322], [522, 422], [414, 434]],
      [[382, 446], [494, 434], [482, 534], [394, 530]],
      [[282, 370], [390, 350], [386, 450], [294, 462]],
      [[270, 470], [374, 462], [362, 554], [278, 542]],
      [[182, 394], [282, 382], [270, 490], [190, 494]],
      [[108, 422], [190, 406], [178, 514], [102, 502]],
      [[48, 448], [116, 436], [108, 520], [42, 512]],
      // Additional fine mosaic fragments around rear fender crest
      [[448, 548], [534, 532], [518, 588], [452, 594]],
      [[312, 560], [408, 545], [396, 598], [318, 596]],
      [[644, 488], [718, 476], [702, 532], [648, 526]],
      [[548, 224], [634, 212], [618, 286], [538, 280]],
      [[662, 186], [742, 200], [722, 276], [646, 266]],
      // Iconic thick solid orange trailing rear wheel-arch band (Photo 2!)
      [[168, 178], [294, 232], [332, 356], [248, 368], [212, 266], [128, 224]],
      // Small orange shard near rear upper C-pillar
      [[405, 725], [472, 704], [462, 756]],
    ];
    for (const poly of orangePolys) {
      const drawPoly = (context: CanvasRenderingContext2D, fill: string) => {
        context.fillStyle = fill;
        context.beginPath();
        context.moveTo(poly[0][0], poly[0][1]);
        for (let i = 1; i < poly.length; i++) context.lineTo(poly[i][0], poly[i][1]);
        context.closePath();
        context.fill();
      };
      drawPoly(ctx, '#ff5900');
      drawPoly(rctx, '#424242');
    }

    // 4. Crisp Door Shut-Lines (subtle dark seam + glint)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(1235, 115);
    ctx.lineTo(1245, 565);
    ctx.moveTo(765, 115);
    ctx.lineTo(758, 635);
    ctx.stroke();

    // 5. Rocker Panel "brt" + Turkish Flag Badge (exact location in Photo 2!)
    ctx.save();
    ctx.translate(845, 124);
    if (isRight) ctx.scale(1, -1);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(-48, -14);
    ctx.lineTo(-24, 0);
    ctx.lineTo(-48, 14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 38px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('brt', -18, 2);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(54, -10, 28, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(54, 1, 28, 6);
    ctx.restore();

    ctx.restore();
    rctx.restore();
  };

  paintFlank(false);
  paintFlank(true);

  // 6. Hood Race Plate (#20) + Red-White TEKNOFEST/TÜBİTAK Sticker (Photo 1!)
  ctx.save();
  ctx.translate(1680, 1024);
  ctx.rotate(-Math.PI / 2);

  // Red-white TEKNOFEST / TÜBİTAK sticker placed slightly right/upper on hood (matching Photo 1!)
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(108, -238, 178, 52);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(108, -186, 178, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TEKNOFEST', 197, -212);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('TÜBİTAK • KSÜ', 197, -168);

  // Centered White Square Race Number Plate with Bold Black "20"
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-124, -124, 248, 236);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 5;
  ctx.strokeRect(-124, -124, 248, 236);

  // Header & Footer micro-text inside race plate
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('EFFICIENCY CHALLENGE', 0, -94);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('ELEKTRİKLİ ARAÇ YARIŞLARI', 0, 86);

  // Crisp bold "20"
  ctx.fillStyle = '#090b10';
  ctx.font = '900 144px sans-serif';
  ctx.fillText('20', 0, 6);

  ctx.restore();

  // Make white plate slightly less mirror-glossy than paint
  rctx.save();
  rctx.translate(1680, 1024);
  rctx.rotate(-Math.PI / 2);
  rctx.fillStyle = '#505050';
  rctx.fillRect(-124, -124, 248, 236);
  rctx.fillRect(108, -238, 178, 88);
  rctx.restore();

  // Hood U-shaped panel shut-line on nose (clearly visible in Photo 1!)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(1480, 790);
  ctx.lineTo(1810, 815);
  ctx.quadraticCurveTo(1865, 1024, 1810, 1233);
  ctx.lineTo(1480, 1258);
  ctx.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

/** Windshield interior sponsor sun-strip decal (seen through windshield in Photo 1!) */
export function makeWindshieldStripTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.fillRect(0, 0, 512, 56);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KSÜ • MİLLİ TEKNOLOJİ ATÖLYESİ • #20', 256, 28);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Realistic radial tire tread bump texture */
export function makeTireTreadTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#20232a';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#090b0f';
  ctx.lineWidth = 5;
  for (let y = 0; y < 256; y += 22) {
    ctx.beginPath();
    ctx.moveTo(10, y);
    ctx.lineTo(54, y + 10);
    ctx.moveTo(118, y);
    ctx.lineTo(74, y + 10);
    ctx.stroke();
  }
  ctx.fillStyle = '#0c0e13';
  ctx.fillRect(58, 0, 12, 256);
  return toTexture(c, 1, 6);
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

  ctx.fillStyle = '#292d35';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 16000; i++) {
    const x = (i * 89) % 512;
    const y = (i * 151 + Math.floor(i / 256) * 37) % 512;
    const bright = i % 2 === 0;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.11)';
    ctx.fillRect(x, y, 2, 2);
    bctx.fillStyle = bright ? '#b8b8b8' : '#454545';
    bctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = 'rgba(12, 15, 20, 0.34)';
  ctx.fillRect(108, 0, 78, 512);
  ctx.fillRect(326, 0, 78, 512);

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(16, 0, 13, 512);
  ctx.fillRect(483, 0, 13, 512);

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

export function makeKerbTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 256);
  for (let y = 0; y < 256; y += 64) {
    ctx.fillStyle = (y / 64) % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.fillRect(0, y, 64, 64);
  }
  return toTexture(c, 1, 1);
}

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

export function makeBuildingFacadeTexture(baseHex = '#e6dcc8', accentHex = '#b84a39'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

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
      ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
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
  const grad = ctx.createRadialGradient(128, 128, 24, 128, 128, 122);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.48)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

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
