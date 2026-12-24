import * as THREE from 'three';

import {
  makeAsphaltTextures,
  makeBuildingFacadeTexture,
  makeChevronSignTexture,
  makeGroundTexture,
  makeKerbTexture,
  makeStartBannerTexture,
  makeTerracottaRoofTexture,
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

export function buildTrackWorld(scene: THREE.Scene, spec: TrackSpec): BuiltTrack {
  const group = new THREE.Group();

  scene.fog = new THREE.FogExp2(spec.fogColor, spec.fogDensity * 0.85);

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

    if (i > 0) accumDist += pos.distanceTo(rawPts[i - 1]);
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
    spec.id === 'avsar' ? '#657549' : spec.id === 'ahirdagi' ? '#4d5d3f' : '#857c56',
    spec.id === 'avsar' ? 'rgba(84,104,52,0.38)' : 'rgba(58,70,44,0.42)'
  );
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.18;
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Smooth 3D Asphalt Road Ribbon (with micro-aggregate bump map!) + Kerbs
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

  const asphaltTex = makeAsphaltTextures();
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltTex.map,
    bumpMap: asphaltTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.74,
    metalness: 0.08,
    envMapIntensity: 0.8,
  });
  const roadMesh = new THREE.Mesh(buildRibbon(-halfWidth, halfWidth, 0.04, 14), asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const kerbMat = new THREE.MeshStandardMaterial({ map: makeKerbTexture(), roughness: 0.7 });
  const kerbL = new THREE.Mesh(buildRibbon(-halfWidth - 0.95, -halfWidth, 0.06, 6), kerbMat);
  const kerbR = new THREE.Mesh(buildRibbon(halfWidth, halfWidth + 0.95, 0.06, 6), kerbMat);
  group.add(kerbL, kerbR);

  // Sidewalk gravel shoulders
  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.92 });
  const shL = new THREE.Mesh(buildRibbon(-halfWidth - 2.3, -halfWidth - 0.95, 0.02, 10), shoulderMat);
  const shR = new THREE.Mesh(buildRibbon(halfWidth + 0.95, halfWidth + 2.3, 0.02, 10), shoulderMat);
  group.add(shL, shR);

  // Viaduct / Mountain concrete piers underneath elevated stretches
  if (spec.id !== 'avsar') {
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.86 });
    const pillarGeo = new THREE.BoxGeometry(1.5, 1, 1.5);
    for (let i = 0; i < SAMPLE_COUNT; i += 6) {
      const s = samples[i];
      if (s.pos.y > 2.2) {
        const h = s.pos.y;
        const deck = new THREE.Mesh(new THREE.BoxGeometry(spec.roadWidth + 2.2, 0.85, 4.6), skirtMat);
        deck.position.set(s.pos.x, s.pos.y - 0.44, s.pos.z);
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

  // 3. Instanced Safety Barriers, Street Lamps (with glowing lamp bulbs!) & Sharp Corner Chevron Signs
  const lampPosts: THREE.Matrix4[] = [];
  const lampBulbs: THREE.Matrix4[] = [];
  const barrierPanels: THREE.Matrix4[] = [];
  const chevrons: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    const s = samples[i];
    const sNext = samples[(i + 6) % SAMPLE_COUNT];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);

    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.8));
      dummy.position.set(p.x, p.y + 0.48, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barrierPanels.push(dummy.matrix.clone());
    }

    // Place orange motorsport chevron signs on outer apex of sharp corners
    const turnDot = s.tangent.x * sNext.tangent.x + s.tangent.z * sNext.tangent.z;
    if (turnDot < 0.94 && i % 8 === 0) {
      const crossY = s.tangent.x * sNext.tangent.z - s.tangent.z * sNext.tangent.x;
      const outerSide = crossY > 0 ? -1 : 1;
      const cp = s.pos.clone().addScaledVector(s.right, outerSide * (halfWidth + 2.5));
      dummy.position.set(cp.x, cp.y + 1.5, cp.z);
      dummy.rotation.set(0, yaw + (outerSide > 0 ? -0.4 : 0.4), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chevrons.push(dummy.matrix.clone());
    }

    if (i % 12 === 0) {
      const side = (i / 12) % 2 === 0 ? 1 : -1;
      const p = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 2.5));
      dummy.position.set(p.x, p.y + 3.4, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPosts.push(dummy.matrix.clone());

      const bp = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.7));
      dummy.position.set(bp.x, bp.y + 6.75, bp.z);
      dummy.updateMatrix();
      lampBulbs.push(dummy.matrix.clone());
    }
  }

  const barrierMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 0.78, 3.6),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.52, metalness: 0.3 }),
    barrierPanels.length
  );
  barrierPanels.forEach((m, idx) => barrierMesh.setMatrixAt(idx, m));
  barrierMesh.instanceMatrix.needsUpdate = true;
  group.add(barrierMesh);

  const poleMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.16, 6.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.42 }),
    lampPosts.length
  );
  lampPosts.forEach((m, idx) => poleMesh.setMatrixAt(idx, m));
  poleMesh.instanceMatrix.needsUpdate = true;
  group.add(poleMesh);

  const bulbMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.75, 0.18, 0.35),
    new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
    lampBulbs.length
  );
  lampBulbs.forEach((m, idx) => bulbMesh.setMatrixAt(idx, m));
  bulbMesh.instanceMatrix.needsUpdate = true;
  group.add(bulbMesh);

  if (chevrons.length > 0) {
    const chevMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.5, 1.35, 0.14),
      new THREE.MeshStandardMaterial({ map: makeChevronSignTexture(), roughness: 0.4 }),
      chevrons.length
    );
    chevrons.forEach((m, idx) => chevMesh.setMatrixAt(idx, m));
    chevMesh.instanceMatrix.needsUpdate = true;
    group.add(chevMesh);
  }

  // 4. Start / Finish Motorsport Arch
  const s0 = samples[0];
  const archGroup = new THREE.Group();
  archGroup.position.copy(s0.pos);
  archGroup.rotation.y = Math.atan2(s0.tangent.x, s0.tangent.z);

  const gantryMat = new THREE.MeshStandardMaterial({ color: 0x161c28, metalness: 0.65, roughness: 0.32 });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 7.8, 0.95), gantryMat);
    leg.position.set(side * (halfWidth + 1.2), 3.9, 0);
    leg.castShadow = true;
    archGroup.add(leg);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(spec.roadWidth + 3.4, 2.25, 0.7),
    new THREE.MeshStandardMaterial({ map: makeStartBannerTexture(spec.name), roughness: 0.35 })
  );
  banner.position.set(0, 6.9, 0);
  archGroup.add(banner);

  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.roadWidth - 0.6, 2.3),
    new THREE.MeshBasicMaterial({ map: makeKerbTexture() })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.09, 0);
  archGroup.add(startLine);
  group.add(archGroup);

  // 5. Track-Specific Iconic Landmarks
  if (spec.id === 'avsar') {
    buildAvsarCampusLandmarks(group);
  } else if (spec.id === 'ahirdagi') {
    buildAhirDagiScenery(group);
  } else {
    buildMenzeletLakeScenery(group);
  }

  // 6. Realistic 3-Tier Instanced Mediterranean Pine Forest
  buildMultiTierPineForest(group, samples, halfWidth + 6.5, spec.id);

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

function buildAvsarCampusLandmarks(group: THREE.Group): void {
  const facadeBeige = new THREE.MeshStandardMaterial({
    map: makeBuildingFacadeTexture('#e6dcc8', '#b94a39'),
    roughness: 0.72,
  });
  const facadeCream = new THREE.MeshStandardMaterial({
    map: makeBuildingFacadeTexture('#efe6d5', '#c85a32'),
    roughness: 0.7,
  });
  const redRoof = new THREE.MeshStandardMaterial({
    map: makeTerracottaRoofTexture(),
    roughness: 0.75,
  });
  const slateRoof = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65, metalness: 0.2 });
  const plazaMat = new THREE.MeshStandardMaterial({ color: 0xcbd2d9, roughness: 0.88 });
  const parkMat = new THREE.MeshStandardMaterial({ color: 0x3b4252, roughness: 0.9 });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.65,
    roughness: 0.22,
    envMapIntensity: 1.5,
  });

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

    // Pitched hipped-style tiered roof + subtle cornice trim
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(w + 1.0, 0.7, d + 1.0),
      new THREE.MeshStandardMaterial({ color: 0xd6cbb8, roughness: 0.8 })
    );
    cornice.position.y = h + 0.35;
    bGroup.add(cornice);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 1.5, d + 0.6), roofMat);
    roof.position.y = h + 1.4;
    roof.castShadow = true;
    bGroup.add(roof);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.75, 1.1, d * 0.6), roofMat);
    ridge.position.y = h + 2.55;
    bGroup.add(ridge);

    group.add(bGroup);
  };

  // Ziraat Fakültesi (North)
  addCampusBuilding(72, -124, 48, 12, 13, redRoof, facadeBeige);
  addCampusBuilding(72, -145, 44, 12, 12, redRoof, facadeBeige);
  addCampusBuilding(72, -135, 16, 11, 34, redRoof, facadeCream);
  const northPark = new THREE.Mesh(new THREE.PlaneGeometry(58, 22), parkMat);
  northPark.rotation.x = -Math.PI / 2;
  northPark.position.set(2, 0.01, -112);
  group.add(northPark);

  // Orman Fakültesi & 3 Parallel Main Faculty Rows
  for (let row = 0; row < 3; row++) {
    const rz = -52 + row * 26;
    addCampusBuilding(34, rz, 28, 11, 13, row === 2 ? redRoof : slateRoof, facadeCream);
    addCampusBuilding(78, rz, 30, 11, 13, row === 0 ? slateRoof : redRoof, facadeBeige);
    addCampusBuilding(56, rz, 14, 9, 9, slateRoof, facadeBeige);
  }

  // KSÜ Rektörlük & Merkez Binaları
  addCampusBuilding(148, -46, 36, 13, 14, slateRoof, facadeCream);
  addCampusBuilding(152, -16, 40, 14, 16, redRoof, facadeBeige);
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(42, 28), plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.set(106, 0.02, 24);
  group.add(plaza);
  const eastPark = new THREE.Mesh(new THREE.PlaneGeometry(46, 24), parkMat);
  eastPark.rotation.x = -Math.PI / 2;
  eastPark.position.set(158, 0.01, 24);
  group.add(eastPark);

  // SE Roundabout Central Island Monument
  const island = new THREE.Mesh(
    new THREE.CylinderGeometry(8.5, 9.2, 0.65, 28),
    new THREE.MeshStandardMaterial({ color: 0x4b7a3f, roughness: 0.9 })
  );
  island.position.set(217, 0.28, 84);
  const monument = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 8.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.25, roughness: 0.35 })
  );
  monument.position.set(217, 4.4, 84);
  group.add(island, monument);

  // KSÜ İlahiyat Fakültesi (South + Semicircular Garden)
  addCampusBuilding(-68, 66, 36, 11, 16, redRoof, facadeCream, -0.08);
  const garden = new THREE.Mesh(
    new THREE.CircleGeometry(18, 28),
    new THREE.MeshStandardMaterial({ color: 0x4b7a3f, roughness: 0.92 })
  );
  garden.rotation.x = -Math.PI / 2;
  garden.position.set(-68, 0.02, 82);
  group.add(garden);

  // Domed Kampüs Camii
  const mosque = new THREE.Group();
  mosque.position.set(-16, 0, -14);
  const mBase = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 20), facadeCream);
  mBase.position.y = 5;
  mBase.castShadow = true;
  const mDome = new THREE.Mesh(new THREE.SphereGeometry(9.2, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
  mDome.position.y = 9.5;
  mosque.add(mBase, mDome);
  for (const mx of [-11.5, 11.5]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.0, 24, 12), facadeCream);
    shaft.position.set(mx, 12, -9.5);
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.1, 0.9, 12), domeMat);
    balcony.position.set(mx, 20, -9.5);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5, 12), domeMat);
    spire.position.set(mx, 26.5, -9.5);
    mosque.add(shaft, balcony, spire);
  }
  group.add(mosque);

  // Kültür Merkezi / Spor Salonu & West Campus
  addCampusBuilding(-78, -50, 32, 13, 30, redRoof, facadeBeige);
  addCampusBuilding(-42, -52, 20, 11, 22, slateRoof, facadeCream);
  addCampusBuilding(-52, -16, 30, 9, 13, redRoof, facadeCream);
  addCampusBuilding(-185, -34, 24, 10, 22, slateRoof, facadeCream);
  const westPark = new THREE.Mesh(new THREE.PlaneGeometry(58, 20), parkMat);
  westPark.rotation.x = -Math.PI / 2;
  westPark.position.set(-178, 0.01, 22);
  group.add(westPark);
  addCampusBuilding(-202, 74, 42, 10, 14, slateRoof, facadeBeige);
}

function buildAhirDagiScenery(group: THREE.Group): void {
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
  const peakMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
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
    const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), h > 75 ? peakMat : rockMat);
    peak.position.set(x, h * 0.42 - 2, z);
    peak.rotation.y = (x + z) * 0.01;
    group.add(peak);
  }
}

function buildMenzeletLakeScenery(group: THREE.Group): void {
  const lake = new THREE.Mesh(
    new THREE.PlaneGeometry(760, 760),
    new THREE.MeshPhysicalMaterial({
      map: makeWaterTexture(),
      roughness: 0.1,
      metalness: 0.35,
      clearcoat: 1.0,
      envMapIntensity: 1.6,
    })
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(290, 0.08, 25);
  group.add(lake);

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x647a5e, roughness: 0.94 });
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

/** Realistic 3-Tier Layered Mediterranean Pine Forest via InstancedMesh (60 FPS friendly) */
function buildMultiTierPineForest(
  group: THREE.Group,
  samples: SampledTrackPoint[],
  clearance: number,
  trackId: string
): void {
  const trunkM: THREE.Matrix4[] = [];
  const tier1M: THREE.Matrix4[] = [];
  const tier2M: THREE.Matrix4[] = [];
  const tier3M: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  let seed = trackId === 'avsar' ? 1337 : trackId === 'ahirdagi' ? 4242 : 7777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const targetCount = trackId === 'ahirdagi' ? 300 : trackId === 'avsar' ? 240 : 170;
  let attempts = 0;

  while (trunkM.length < targetCount && attempts < targetCount * 6) {
    attempts++;
    const x = (rand() - 0.5) * 620;
    const z = (rand() - 0.5) * 340;
    if (trackId === 'menzelet' && x > 140) continue;
    if (trackId === 'avsar') {
      if (x > 10 && x < 185 && z > -68 && z < 40) continue;
      if (x > 40 && x < 105 && z > -162 && z < -100) continue;
      if (x > -100 && x < 15 && z > -70 && z < 2) continue;
      if (x > -95 && x < -40 && z > 48 && z < 98) continue;
    }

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

    const scale = 0.8 + rand() * 0.72;
    const baseY = trackId === 'ahirdagi' ? Math.max(0, nearestY * 0.45) : 0;
    const rotY = rand() * Math.PI * 2;

    dummy.rotation.set(0, rotY, 0);
    dummy.scale.setScalar(scale);

    dummy.position.set(x, baseY + 1.4 * scale, z);
    dummy.updateMatrix();
    trunkM.push(dummy.matrix.clone());

    dummy.position.set(x, baseY + 3.4 * scale, z);
    dummy.updateMatrix();
    tier1M.push(dummy.matrix.clone());

    dummy.position.set(x, baseY + 5.1 * scale, z);
    dummy.updateMatrix();
    tier2M.push(dummy.matrix.clone());

    dummy.position.set(x, baseY + 6.6 * scale, z);
    dummy.updateMatrix();
    tier3M.push(dummy.matrix.clone());
  }

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.22, 0.38, 3.0, 6),
    new THREE.MeshStandardMaterial({ color: 0x543824, roughness: 0.94 }),
    trunkM.length
  );
  const t1 = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.3, 3.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x1d4324, roughness: 0.88 }),
    tier1M.length
  );
  const t2 = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.85, 2.9, 8),
    new THREE.MeshStandardMaterial({ color: 0x24522c, roughness: 0.86 }),
    tier2M.length
  );
  const t3 = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.25, 2.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x2d6236, roughness: 0.84 }),
    tier3M.length
  );

  for (let i = 0; i < trunkM.length; i++) {
    trunks.setMatrixAt(i, trunkM[i]);
    t1.setMatrixAt(i, tier1M[i]);
    t2.setMatrixAt(i, tier2M[i]);
    t3.setMatrixAt(i, tier3M[i]);
  }
  [trunks, t1, t2, t3].forEach((m) => {
    m.instanceMatrix.needsUpdate = true;
    group.add(m);
  });
}
