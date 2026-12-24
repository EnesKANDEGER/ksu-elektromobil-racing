import * as THREE from 'three';

import {
  makeAsphaltTexture,
  makeBuildingFacadeTexture,
  makeGroundTexture,
  makeKerbTexture,
  makeStartBannerTexture,
  makeWaterTexture,
} from './textures';
import { TrackSpec } from './types';

export interface SampledTrackPoint {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  distanceFromStart: number;
}

export interface BuiltTrack {
  spec: TrackSpec;
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: SampledTrackPoint[];
  totalLength: number;
  halfWidth: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

const SAMPLE_COUNT = 360;

/**
 * Generates the smooth closed spline, 3D asphalt ribbon, kerbs, guardrails,
 * start/finish arch, instanced Mediterranean pine forest, and track-specific
 * landmarks (KSÜ Avşar Campus buildings, Ahır Dağı cliffs, Menzelet Dam water & viaduct).
 */
export function buildTrackWorld(scene: THREE.Scene, spec: TrackSpec): BuiltTrack {
  const group = new THREE.Group();

  scene.background = new THREE.Color(spec.skyColor);
  scene.fog = new THREE.FogExp2(spec.fogColor, spec.fogDensity);

  // Build closed centripetal Catmull-Rom spline for smooth, kink-free racing curves
  const controlPts = spec.waypoints.map((w) => new THREE.Vector3(w.x, w.y, w.z));
  const curve = new THREE.CatmullRomCurve3(controlPts, true, 'centripetal', 0.5);

  const rawPts = curve.getSpacedPoints(SAMPLE_COUNT);
  const samples: SampledTrackPoint[] = [];
  let accumDist = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const pos = rawPts[i].clone();
    const next = rawPts[(i + 1) % SAMPLE_COUNT];
    const prev = rawPts[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

    if (i > 0) {
      accumDist += pos.distanceTo(rawPts[i - 1]);
    }
    minX = Math.min(minX, pos.x);
    maxX = Math.max(maxX, pos.x);
    minZ = Math.min(minZ, pos.z);
    maxZ = Math.max(maxZ, pos.z);

    samples.push({ pos, tangent, right, distanceFromStart: accumDist });
  }
  const totalLength = accumDist + rawPts[SAMPLE_COUNT - 1].distanceTo(rawPts[0]);
  const halfWidth = spec.roadWidth * 0.5;

  // 1. Ground Terrain Plane
  const groundTex = makeGroundTexture(
    spec.id === 'avsar' ? '#6a784e' : spec.id === 'ahirdagi' ? '#516042' : '#89805a',
    spec.id === 'avsar' ? 'rgba(90,108,58,0.35)' : 'rgba(62,74,48,0.4)'
  );
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Smooth 3D Asphalt Road Ribbon + Kerbs + Sidewalks + Guardrails
  const buildRibbon = (
    offsetInner: number,
    offsetOuter: number,
    yLift: number,
    vScale: number
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= SAMPLE_COUNT; i++) {
      const s = samples[i % SAMPLE_COUNT];
      const dist = i === SAMPLE_COUNT ? totalLength : s.distanceFromStart;
      const v = dist / vScale;

      const pL = s.pos.clone().addScaledVector(s.right, offsetInner);
      const pR = s.pos.clone().addScaledVector(s.right, offsetOuter);
      pL.y += yLift;
      pR.y += yLift;

      positions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, v, 1, v);

      if (i < SAMPLE_COUNT) {
        const base = i * 2;
        indices.push(base, base + 2, base + 1);
        indices.push(base + 1, base + 2, base + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  };

  const asphaltMat = new THREE.MeshStandardMaterial({
    map: makeAsphaltTexture(),
    roughness: 0.82,
    metalness: 0.06,
  });
  const roadMesh = new THREE.Mesh(buildRibbon(-halfWidth, halfWidth, 0.04, 14), asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Red-white kerbs on both edges
  const kerbMat = new THREE.MeshStandardMaterial({ map: makeKerbTexture(), roughness: 0.72 });
  const kerbL = new THREE.Mesh(buildRibbon(-halfWidth - 0.9, -halfWidth, 0.06, 6), kerbMat);
  const kerbR = new THREE.Mesh(buildRibbon(halfWidth, halfWidth + 0.9, 0.06, 6), kerbMat);
  group.add(kerbL, kerbR);

  // Raised road embankment skirt underneath elevated stretches (Ahır Dağı & Menzelet Viaduct!)
  if (spec.id !== 'avsar') {
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
    const pillarGeo = new THREE.BoxGeometry(1.4, 1, 1.4);
    for (let i = 0; i < SAMPLE_COUNT; i += 6) {
      const s = samples[i];
      if (s.pos.y > 2.2) {
        const h = s.pos.y;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(spec.roadWidth + 1.8, 0.8, 4.6), skirtMat);
        deck.position.set(s.pos.x, s.pos.y - 0.42, s.pos.z);
        deck.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
        group.add(deck);

        if (i % 12 === 0) {
          for (const side of [-halfWidth * 0.65, halfWidth * 0.65]) {
            const p = s.pos.clone().addScaledVector(s.right, side);
            const col = new THREE.Mesh(pillarGeo, skirtMat);
            col.scale.y = h;
            col.position.set(p.x, h * 0.5 - 0.2, p.z);
            group.add(col);
          }
        }
      }
    }
  }

  // 3. Instanced Safety Barrier Posts & Street Lamps along track edges
  const lampPosts: THREE.Matrix4[] = [];
  const barrierPanels: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    const s = samples[i];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);

    // Barriers along outer & inner perimeter
    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.65));
      dummy.position.set(p.x, p.y + 0.48, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barrierPanels.push(dummy.matrix.clone());
    }

    // Trackside streetlamps every 12 samples
    if (i % 12 === 0) {
      const side = (i / 12) % 2 === 0 ? 1 : -1;
      const p = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 2.4));
      dummy.position.set(p.x, p.y + 3.2, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPosts.push(dummy.matrix.clone());
    }
  }

  const barrierMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 0.78, 3.6),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, metalness: 0.25 }),
    barrierPanels.length
  );
  barrierPanels.forEach((m, idx) => barrierMesh.setMatrixAt(idx, m));
  barrierMesh.instanceMatrix.needsUpdate = true;
  group.add(barrierMesh);

  const poleMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.16, 6.4, 6),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.5 }),
    lampPosts.length
  );
  lampPosts.forEach((m, idx) => poleMesh.setMatrixAt(idx, m));
  poleMesh.instanceMatrix.needsUpdate = true;
  group.add(poleMesh);

  // 4. Start / Finish Gantry Arch at sample 0
  const s0 = samples[0];
  const archGroup = new THREE.Group();
  archGroup.position.copy(s0.pos);
  archGroup.rotation.y = Math.atan2(s0.tangent.x, s0.tangent.z);

  const gantryMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 7.6, 0.9), gantryMat);
    leg.position.set(side * (halfWidth + 1.1), 3.8, 0);
    leg.castShadow = true;
    archGroup.add(leg);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(spec.roadWidth + 3.2, 2.2, 0.65),
    new THREE.MeshStandardMaterial({ map: makeStartBannerTexture(spec.name), roughness: 0.4 })
  );
  banner.position.set(0, 6.8, 0);
  archGroup.add(banner);

  // Checkered start line strip painted on asphalt
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.roadWidth - 0.6, 2.2),
    new THREE.MeshBasicMaterial({ map: makeKerbTexture() })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.09, 0);
  archGroup.add(startLine);
  group.add(archGroup);

  // 5. Track-Specific Iconic Landmarks & Architecture
  if (spec.id === 'avsar') {
    buildAvsarCampusLandmarks(group);
  } else if (spec.id === 'ahirdagi') {
    buildAhirDagiScenery(group);
  } else {
    buildMenzeletLakeScenery(group);
  }

  // 6. Dense Instanced Mediterranean Pine Forest (safe distance from road!)
  buildInstancedPineForest(group, samples, halfWidth + 6.5, spec.id);

  scene.add(group);
  return {
    spec,
    group,
    curve,
    samples,
    totalLength,
    halfWidth,
    bounds: { minX, maxX, minZ, maxZ },
  };
}

/**
 * Places KSÜ Avşar Kampüsü buildings matching the satellite reference image 1-to-1:
 * - North: Ziraat Fakültesi (multi-block terracotta red roofs)
 * - North-Inside: Orman Fakültesi & 3 parallel main faculty rows
 * - East-Inside: KSÜ Rektörlük & Merkez Binaları + SE Roundabout island monument
 * - South: KSÜ İlahiyat Fakültesi (red roof + semicircular lawn)
 * - Center-West Inside: Domed Kampüs Camii (dome + 2 minarets) + Kültür Merkezi/Spor Salonu + parking lots
 */
function buildAvsarCampusLandmarks(group: THREE.Group): void {
  const facadeBeige = new THREE.MeshStandardMaterial({
    map: makeBuildingFacadeTexture('#e6dcc8', '#b94a39'),
    roughness: 0.78,
  });
  const facadeCream = new THREE.MeshStandardMaterial({
    map: makeBuildingFacadeTexture('#efe6d5', '#c85a32'),
    roughness: 0.76,
  });
  const redRoof = new THREE.MeshStandardMaterial({ color: 0xb24432, roughness: 0.72 });
  const slateRoof = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.68 });
  const plazaMat = new THREE.MeshStandardMaterial({ color: 0xcbd2d9, roughness: 0.9 });
  const parkMat = new THREE.MeshStandardMaterial({ color: 0x3e4451, roughness: 0.9 });
  const domeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, metalness: 0.45, roughness: 0.3 });

  const addCampusBuilding = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    roofMat = redRoof,
    mat = facadeBeige,
    rotY = 0
  ) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(x, 0, z);
    bGroup.rotation.y = rotY;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.y = h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 1.2, d + 0.8), roofMat);
    roof.position.y = h + 0.6;
    roof.castShadow = true;
    bGroup.add(roof);

    group.add(bGroup);
  };

  // 1. Ziraat Fakültesi (North of North Straight, multi-wing red-roofed complex)
  addCampusBuilding(72, -124, 48, 12, 13, redRoof, facadeBeige);
  addCampusBuilding(72, -145, 44, 12, 12, redRoof, facadeBeige);
  addCampusBuilding(72, -135, 16, 11, 34, redRoof, facadeCream);
  // North Parking Lot west of Ziraat
  const northPark = new THREE.Mesh(new THREE.PlaneGeometry(58, 22), parkMat);
  northPark.rotation.x = -Math.PI / 2;
  northPark.position.set(2, 0.01, -112);
  group.add(northPark);

  // 2. Orman Fakültesi & 3 Parallel Main Faculty Rows (inside central-east campus)
  for (let row = 0; row < 3; row++) {
    const rz = -52 + row * 26;
    addCampusBuilding(34, rz, 28, 11, 13, row === 2 ? redRoof : slateRoof, facadeCream);
    addCampusBuilding(78, rz, 30, 11, 13, row === 0 ? slateRoof : redRoof, facadeBeige);
    // Connecting walkway wing
    addCampusBuilding(56, rz, 14, 9, 9, slateRoof, facadeBeige);
  }

  // 3. KSÜ Rektörlük & Merkez Binaları (East inside)
  addCampusBuilding(148, -46, 36, 13, 14, slateRoof, facadeCream);
  addCampusBuilding(152, -16, 40, 14, 16, redRoof, facadeBeige);
  // Central Parade Plaza & East Parking
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(42, 28), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(106, 0.02, 24);
  group.add(plaza);

  const eastPark = new THREE.Mesh(new THREE.PlaneGeometry(46, 24), parkMat);
  eastPark.rotation.x = -Math.PI / 2;
  eastPark.position.set(158, 0.01, 24);
  group.add(eastPark);

  // 4. SE Roundabout Central Island Monument (Döner Kavşak!)
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 9.2, 0.6, 24),
    new THREE.MeshStandardMaterial({ color: 0x4d7c41, roughness: 0.9 })
  );
  island.position.set(217, 0.25, 84);
  const monument = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 7.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  monument.position.set(217, 4.1, 84);
  group.add(island, monument);

  // 5. KSÜ İlahiyat Fakültesi (South of track, red roof + semicircular garden!)
  addCampusBuilding(-68, 66, 36, 11, 16, redRoof, facadeCream, -0.08);
  const garden = new THREE.Mesh(
    new THREE.CircleGeometry(18, 24),
    new THREE.MeshStandardMaterial({ color: 0x4d7c41, roughness: 0.92 })
  );
  garden.rotation.x = -Math.PI / 2;
  garden.position.set(-68, 0.02, 82);
  group.add(garden);

  // 6. Domed Kampüs Camii (Central-west inside courtyard)
  const mosque = new THREE.Group();
  mosque.position.set(-16, 0, -14);
  const mBase = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 20), facadeCream);
  mBase.position.y = 5;
  mBase.castShadow = true;
  const mDome = new THREE.Mesh(new THREE.SphereGeometry(9.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
  mDome.position.y = 9.5;
  mosque.add(mBase, mDome);
  // Twin slender minarets
  for (const mx of [-11.5, 11.5]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 24, 10), facadeCream);
    shaft.position.set(mx, 12, -9.5);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5, 10), domeMat);
    spire.position.set(mx, 26.5, -9.5);
    mosque.add(shaft, spire);
  }
  group.add(mosque);

  // 7. Kültür Merkezi / Spor Salonu (West-North inside)
  addCampusBuilding(-78, -50, 32, 13, 30, redRoof, facadeBeige);
  addCampusBuilding(-42, -52, 20, 11, 22, slateRoof, facadeCream);
  addCampusBuilding(-52, -16, 30, 9, 13, redRoof, facadeCream);

  // 8. West Campus Faculty Blocks & Parking
  addCampusBuilding(-185, -34, 24, 10, 22, slateRoof, facadeCream);
  const westPark = new THREE.Mesh(new THREE.PlaneGeometry(58, 20), parkMat);
  westPark.rotation.x = -Math.PI / 2;
  westPark.position.set(-178, 0.01, 22);
  group.add(westPark);
  // SW external buildings
  addCampusBuilding(-202, 74, 42, 10, 14, slateRoof, facadeBeige);
}

function buildAhirDagiScenery(group: THREE.Group): void {
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.94 });
  const peakMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 });
  const ridges: Array<[number, number, number, number]> = [
    [-250, -180, 95, 78],
    [0, -240, 120, 92],
    [260, -170, 110, 86],
    [290, 80, 100, 74],
    [120, 230, 115, 80],
    [-160, 220, 105, 76],
    [-280, 60, 90, 68],
    [15, -5, 34, 24],
  ];
  for (const [x, z, r, h] of ridges) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), h > 75 ? peakMat : rockMat);
    peak.position.set(x, h * 0.42 - 2, z);
    peak.rotation.y = (x + z) * 0.01;
    group.add(peak);
  }
}

function buildMenzeletLakeScenery(group: THREE.Group): void {
  // Sparkling turquoise Menzelet Reservoir lake on east/south-east side
  const lake = new THREE.Mesh(
    new THREE.PlaneGeometry(760, 760),
    new THREE.MeshStandardMaterial({
      map: makeWaterTexture(),
      roughness: 0.16,
      metalness: 0.35,
    })
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(290, 0.08, 25);
  group.add(lake);

  // Distant Kahramanmaraş coastal mountain hills on horizon
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x6b7d63, roughness: 0.95 });
  const hills: Array<[number, number, number, number]> = [
    [-310, -180, 110, 62],
    [-340, 60, 120, 56],
    [-240, 240, 110, 54],
    [60, -280, 140, 68],
  ];
  for (const [x, z, r, h] of hills) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), hillMat);
    hill.position.set(x, h * 0.4 - 2, z);
    group.add(hill);
  }
}

function buildInstancedPineForest(
  group: THREE.Group,
  samples: SampledTrackPoint[],
  clearance: number,
  trackId: string
): void {
  const trunkMatrices: THREE.Matrix4[] = [];
  const crownMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  // Deterministic pseudo-random generator for clean, non-overlapping forest layout
  let seed = trackId === 'avsar' ? 1337 : trackId === 'ahirdagi' ? 4242 : 7777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const targetCount = trackId === 'ahirdagi' ? 320 : trackId === 'avsar' ? 260 : 180;
  let attempts = 0;

  while (trunkMatrices.length < targetCount && attempts < targetCount * 6) {
    attempts++;
    const x = (rand() - 0.5) * 620;
    const z = (rand() - 0.5) * 340;

    // Keep trees out of Menzelet Lake water
    if (trackId === 'menzelet' && x > 140) continue;

    // Keep trees out of KSÜ campus central building rectangles
    if (trackId === 'avsar') {
      if (x > 10 && x < 185 && z > -68 && z < 40) continue;
      if (x > 40 && x < 105 && z > -162 && z < -100) continue;
      if (x > -100 && x < 15 && z > -70 && z < 2) continue;
      if (x > -95 && x < -40 && z > 48 && z < 98) continue;
    }

    // Check minimum clearance from every road sample
    let tooClose = false;
    let nearestY = 0;
    let nearestDistSq = Infinity;
    for (let i = 0; i < samples.length; i += 3) {
      const sp = samples[i].pos;
      const dx = x - sp.x;
      const dz = z - sp.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < clearance * clearance) {
        tooClose = true;
        break;
      }
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestY = sp.y;
      }
    }
    if (tooClose) continue;

    const scale = 0.8 + rand() * 0.75;
    const baseY = trackId === 'ahirdagi' ? Math.max(0, nearestY * 0.45) : 0;

    dummy.position.set(x, baseY + 1.5 * scale, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkMatrices.push(dummy.matrix.clone());

    dummy.position.set(x, baseY + 4.8 * scale, z);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    crownMatrices.push(dummy.matrix.clone());
  }

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.24, 0.38, 3.2, 6),
    new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.92 }),
    trunkMatrices.length
  );
  const crowns = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.1, 6.2, 7),
    new THREE.MeshStandardMaterial({ color: 0x244f2c, roughness: 0.86 }),
    crownMatrices.length
  );

  for (let i = 0; i < trunkMatrices.length; i++) {
    trunks.setMatrixAt(i, trunkMatrices[i]);
    crowns.setMatrixAt(i, crownMatrices[i]);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  group.add(trunks, crowns);
}
