import * as THREE from 'three';

import {
  AVSAR_BUILDINGS,
  AVSAR_LANDMARKS,
  AVSAR_SATELLITE_TREES,
  AVSAR_WORLD_HEIGHT,
  AVSAR_WORLD_WIDTH,
} from '../data/avsarSatelliteData';
import ksuCampusOsm from '../data/ksu_campus_osm.json';
import {
  makeArchitecturalFacadePbr,
  makeAsphaltPbrTextures,
  makeBarkTexture,
  makeCheckeredLineTexture,
  makeChevronSignTexture,
  makeGrassTuftTexture,
  makeGroundTexture,
  makeKerbTexture,
  makeMicroTerrainDetailTexture,
  makePineBranchTexture,
  makeStartBannerTexture,
  makeTerracottaRoofPbr,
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

const SAMPLE_COUNT = 420;

export function buildTrackWorld(scene: THREE.Scene, spec: TrackSpec): BuiltTrack {
  const group = new THREE.Group();

  // Golden Hour atmospheric horizon fog harmonized with Three.js physical Sky shader!
  const goldenFogColor =
    spec.id === 'menzelet' ? 0xc8d8e6 : spec.id === 'ahirdagi' ? 0xc9d0d8 : 0xd8cbb8;
  scene.fog = new THREE.FogExp2(goldenFogColor, spec.fogDensity * 0.68);

  const controlPts = spec.waypoints.map((w) => new THREE.Vector3(w.x, w.y, w.z));
  const curve = new THREE.CatmullRomCurve3(controlPts, true, 'centripetal', 0.45);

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

  // 1. Rich Crisp Mediterranean Campus Lawn & Earth Terrain (Zero Blurry Pixels!)
  // Every landmark, road, building, parking lot & 450 trees sit at their EXACT 1:1 KSÜ Avşar satellite coordinates!
  const microDetailTex = makeMicroTerrainDetailTexture();
  const groundTex = makeGroundTexture(
    spec.id === 'avsar' ? '#4d6138' : spec.id === 'ahirdagi' ? '#445338' : '#6c6848',
    spec.id === 'avsar' ? 'rgba(62,78,42,0.5)' : 'rgba(48,60,36,0.48)'
  );
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800),
    new THREE.MeshStandardMaterial({
      map: groundTex,
      bumpMap: microDetailTex,
      bumpScale: 0.25,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.14;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Subtle lush manicured lawn patches & stone plazas aligned 1:1 with KSÜ Avşar Campus zones
  if (spec.id === 'avsar') {
    const lawnMat = new THREE.MeshStandardMaterial({
      map: makeGroundTexture('#3f5d2f', 'rgba(54,84,38,0.45)'),
      bumpMap: microDetailTex,
      bumpScale: 0.18,
      roughness: 0.92,
    });
    const innerCampusLawn = new THREE.Mesh(
      new THREE.PlaneGeometry(AVSAR_WORLD_WIDTH * 0.96, AVSAR_WORLD_HEIGHT * 0.92),
      lawnMat
    );
    innerCampusLawn.rotation.x = -Math.PI / 2;
    innerCampusLawn.position.set(0, -0.06, 0);
    innerCampusLawn.receiveShadow = true;
    group.add(innerCampusLawn);

    // Crisp Stone Plazas, Concrete Courtyards & Dark Tarmac Campus Parking Lots (1:1 satellite layout!)
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xbcb8ae,
      bumpMap: microDetailTex,
      bumpScale: 0.15,
      roughness: 0.86,
    });
    const tarmacLotMat = new THREE.MeshStandardMaterial({
      color: 0x323740,
      bumpMap: microDetailTex,
      bumpScale: 0.16,
      roughness: 0.8,
    });

    const pavedAreas: Array<[number, number, number, number, 'plaza' | 'lot']> = [
      [-196, 20, 74, 24, 'lot'], // SW Campus Parking Lot
      [2, -96, 68, 22, 'lot'], // North Ziraat Parking Lot
      [164, 30, 52, 26, 'lot'], // SE Rektörlük Parking Lot
      [114, 28, 48, 28, 'plaza'], // Central Ceremonial Plaza
      [68, -22, 92, 68, 'plaza'], // 3 Parallel Faculty Courtyard Esplanade
      [-60, -28, 72, 64, 'plaza'], // Kültür Merkezi & Camii Stone Courtyard
      [176, -32, 64, 52, 'plaza'], // Rektörlük Entrance Plaza
    ];
    for (const [px, pz, pw, pd, kind] of pavedAreas) {
      const pMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(pw, pd),
        kind === 'plaza' ? plazaMat : tarmacLotMat
      );
      pMesh.rotation.x = -Math.PI / 2;
      pMesh.position.set(px, -0.02, pz);
      pMesh.receiveShadow = true;
      group.add(pMesh);
    }

    // Semicircular terraced garden behind KSÜ İlahiyat Fakültesi (exact satellite feature!)
    const ilahiyatGarden = new THREE.Mesh(
      new THREE.CircleGeometry(21, 32),
      new THREE.MeshStandardMaterial({ color: 0x3c6630, roughness: 0.92 })
    );
    ilahiyatGarden.rotation.x = -Math.PI / 2;
    ilahiyatGarden.position.set(-71, -0.01, 74);
    ilahiyatGarden.receiveShadow = true;
    group.add(ilahiyatGarden);
  }

  // 2. 360° Natural Sculpted Kahramanmaraş & Ahır Dağı Horizon Mountain Range
  buildHorizonMountainRing(group, spec.id);

  // 3. Photorealistic PBR Asphalt Roadway + 3D Sloped FIA Curbs + Concrete Shoulders
  const buildSlopedRibbon = (
    offsetInner: number,
    offsetOuter: number,
    yInner: number,
    yOuter: number,
    vScale: number
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= SAMPLE_COUNT; i++) {
      const s = samples[i % SAMPLE_COUNT];
      const dist = i === SAMPLE_COUNT ? totalLength : s.distanceFromStart;
      const v = dist / vScale;

      const pL = s.pos.clone().addScaledVector(s.right, offsetInner);
      const pR = s.pos.clone().addScaledVector(s.right, offsetOuter);
      pL.y += yInner;
      pR.y += yOuter;

      positions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      uvs.push(0, v, 1, v);

      if (i < SAMPLE_COUNT) {
        const base = i * 2;
        // CRITICAL: Counter-clockwise winding viewed from +Y so face normals point UP (+Y) and never backface-cull!
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const asphaltPbr = makeAsphaltPbrTextures();
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltPbr.map,
    normalMap: asphaltPbr.normalMap,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: asphaltPbr.roughnessMap,
    roughness: 1.0,
    metalness: 0.08,
    envMapIntensity: 1.15,
  });
  const roadMesh = new THREE.Mesh(
    buildSlopedRibbon(-halfWidth, halfWidth, 0.05, 0.05, 16),
    asphaltMat
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Real 3D Sloped Red/White FIA Motorsport Rumble Curbs!
  const kerbMat = new THREE.MeshStandardMaterial({
    map: makeKerbTexture(),
    roughness: 0.65,
    metalness: 0.06,
  });
  const kerbL = new THREE.Mesh(
    buildSlopedRibbon(-halfWidth - 0.95, -halfWidth, 0.14, 0.06, 5.5),
    kerbMat
  );
  const kerbR = new THREE.Mesh(
    buildSlopedRibbon(halfWidth, halfWidth + 0.95, 0.06, 0.14, 5.5),
    kerbMat
  );
  kerbL.receiveShadow = true;
  kerbR.receiveShadow = true;
  group.add(kerbL, kerbR);

  // Sloped Gravel / Concrete Verge Dropping Seamlessly to Earth
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0x8e959c,
    bumpMap: microDetailTex,
    bumpScale: 0.25,
    roughness: 0.92,
  });
  const shL = new THREE.Mesh(
    buildSlopedRibbon(-halfWidth - 2.4, -halfWidth - 0.95, -0.02, 0.13, 10),
    shoulderMat
  );
  const shR = new THREE.Mesh(
    buildSlopedRibbon(halfWidth + 0.95, halfWidth + 2.4, 0.13, -0.02, 10),
    shoulderMat
  );
  shL.receiveShadow = true;
  shR.receiveShadow = true;
  group.add(shL, shR);

  // Elevated concrete bridge/viaduct piers for Ahır Dağı & Menzelet
  if (spec.id !== 'avsar') {
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.85 });
    const pillarGeo = new THREE.CylinderGeometry(0.9, 1.08, 1, 16);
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

  // Continuous Seamless 3D Galvanized Steel W-Beam Armco Guardrails (Zero Gaps!)
  const buildGuardrailStrip = (side: number): THREE.BufferGeometry => {
    const positions: number[] = [];
    const indices: number[] = [];
    const offset = side * (halfWidth + 2.0);
    for (let i = 0; i <= SAMPLE_COUNT; i++) {
      const s = samples[i % SAMPLE_COUNT];
      const p = s.pos.clone().addScaledVector(s.right, offset);
      positions.push(p.x, p.y + 0.46, p.z, p.x, p.y + 0.82, p.z);
      if (i < SAMPLE_COUNT) {
        const base = i * 2;
        if (side > 0) {
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        } else {
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const armcoMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.78,
    roughness: 0.3,
    envMapIntensity: 1.45,
    side: THREE.DoubleSide,
  });
  group.add(
    new THREE.Mesh(buildGuardrailStrip(-1), armcoMat),
    new THREE.Mesh(buildGuardrailStrip(1), armcoMat)
  );

  // 4. Instanced Steel Guardrail Posts, Reflective Cat's-Eye Studs, Apex Tire Stacks, Lamps & Chevrons
  const guardrailPosts: THREE.Matrix4[] = [];
  const reflectorStuds: THREE.Matrix4[] = [];
  const tireWallM: THREE.Matrix4[] = [];
  const lampPosts: THREE.Matrix4[] = [];
  const lampArms: THREE.Matrix4[] = [];
  const lampBulbs: THREE.Matrix4[] = [];
  const chevrons: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < SAMPLE_COUNT; i += 3) {
    const s = samples[i];
    const sNext = samples[(i + 6) % SAMPLE_COUNT];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);

    for (const side of [-1, 1]) {
      if (i % 6 === 0) {
        const pp = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 2.1));
        dummy.position.set(pp.x, pp.y + 0.42, pp.z);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        guardrailPosts.push(dummy.matrix.clone());

        const rp = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.92));
        dummy.position.set(rp.x, rp.y + 0.66, rp.z);
        dummy.updateMatrix();
        reflectorStuds.push(dummy.matrix.clone());
      }
    }

    // Sharp corner: Motorsport Chevron Signs + 3D Rubber Tire Barrier Stacks on outer apex!
    const turnDot = s.tangent.x * sNext.tangent.x + s.tangent.z * sNext.tangent.z;
    if (turnDot < 0.945) {
      const crossY = s.tangent.x * sNext.tangent.z - s.tangent.z * sNext.tangent.x;
      const outerSide = crossY > 0 ? -1 : 1;

      if (i % 6 === 0) {
        const cp = s.pos.clone().addScaledVector(s.right, outerSide * (halfWidth + 2.75));
        dummy.position.set(cp.x, cp.y + 1.55, cp.z);
        dummy.rotation.set(0, yaw + (outerSide > 0 ? -0.42 : 0.42), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        chevrons.push(dummy.matrix.clone());
      }

      // 2-high stacked rubber tire barriers on outer apex
      const tp = s.pos.clone().addScaledVector(s.right, outerSide * (halfWidth + 1.48));
      for (let stack = 0; stack < 2; stack++) {
        dummy.position.set(tp.x, tp.y + 0.24 + stack * 0.34, tp.z);
        dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tireWallM.push(dummy.matrix.clone());
      }
    }

    if (i % 15 === 0) {
      const side = (i / 15) % 2 === 0 ? 1 : -1;
      const p = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 2.65));
      dummy.position.set(p.x, p.y + 3.6, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPosts.push(dummy.matrix.clone());

      const ap = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.9));
      dummy.position.set(ap.x, ap.y + 7.1, ap.z);
      dummy.updateMatrix();
      lampArms.push(dummy.matrix.clone());

      const bp = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.25));
      dummy.position.set(bp.x, bp.y + 7.02, bp.z);
      dummy.updateMatrix();
      lampBulbs.push(dummy.matrix.clone());
    }
  }

  const postMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.14, 0.88, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.5 }),
    guardrailPosts.length
  );
  guardrailPosts.forEach((m, idx) => postMesh.setMatrixAt(idx, m));
  postMesh.instanceMatrix.needsUpdate = true;

  const refMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.06, 0.14, 0.24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.9, 0.65, 0.1) }),
    reflectorStuds.length
  );
  reflectorStuds.forEach((m, idx) => refMesh.setMatrixAt(idx, m));
  refMesh.instanceMatrix.needsUpdate = true;
  group.add(postMesh, refMesh);

  if (tireWallM.length > 0) {
    const tireBarrierMesh = new THREE.InstancedMesh(
      new THREE.TorusGeometry(0.36, 0.17, 10, 18),
      new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.85, metalness: 0.05 }),
      tireWallM.length
    );
    const tc = new THREE.Color();
    tireWallM.forEach((m, idx) => {
      tireBarrierMesh.setMatrixAt(idx, m);
      // Alternating dark rubber & FIA red/white tire walls
      const col = idx % 6 < 2 ? 0xdc2626 : idx % 6 < 4 ? 0xf1f5f9 : 0x181b21;
      tireBarrierMesh.setColorAt(idx, tc.setHex(col));
    });
    tireBarrierMesh.instanceMatrix.needsUpdate = true;
    if (tireBarrierMesh.instanceColor) tireBarrierMesh.instanceColor.needsUpdate = true;
    group.add(tireBarrierMesh);
  }

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.36 });
  const poleMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.09, 0.14, 7.2, 10),
    poleMat,
    lampPosts.length
  );
  lampPosts.forEach((m, idx) => poleMesh.setMatrixAt(idx, m));
  poleMesh.instanceMatrix.needsUpdate = true;

  const armMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.55, 0.11, 0.14),
    poleMat,
    lampArms.length
  );
  lampArms.forEach((m, idx) => armMesh.setMatrixAt(idx, m));
  armMesh.instanceMatrix.needsUpdate = true;

  const bulbMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.65, 0.14, 0.32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.45, 1.32, 0.98) }),
    lampBulbs.length
  );
  lampBulbs.forEach((m, idx) => bulbMesh.setMatrixAt(idx, m));
  bulbMesh.instanceMatrix.needsUpdate = true;
  group.add(poleMesh, armMesh, bulbMesh);

  if (chevrons.length > 0) {
    const chevMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.5, 1.35, 0.14),
      new THREE.MeshStandardMaterial({ map: makeChevronSignTexture(), roughness: 0.38 }),
      chevrons.length
    );
    chevrons.forEach((m, idx) => chevMesh.setMatrixAt(idx, m));
    chevMesh.instanceMatrix.needsUpdate = true;
    group.add(chevMesh);
  }

  // 5. Start / Finish Motorsport Arch, F1 Start Lights, Grandstand, Paddock Tents & Flagpoles
  buildStartFinishComplex(group, samples[0], spec, halfWidth);

  // 6. Track-Specific Architectural Landmarks & Real OSM Campus Integration
  if (spec.id === 'avsar') {
    buildAvsarArchitecturalCampus(group, samples, halfWidth);
  } else if (spec.id === 'ahirdagi') {
    buildAhirDagiTerrain(group);
  } else {
    buildMenzeletLakeScenery(group);
  }

  // 7. AAA Alpha-Cutout Photorealistic Pine Forest & 1,100 Roadside Wild Grass Tufts!
  buildAlphaCutoutPineForest(group, samples, halfWidth + 5.8, spec.id);
  buildRoadsideGrassTufts(group, samples, halfWidth + 2.45, spec.id);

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

function buildStartFinishComplex(
  group: THREE.Group,
  s0: SampledTrackPoint,
  spec: TrackSpec,
  halfWidth: number
): void {
  const archGroup = new THREE.Group();
  archGroup.position.copy(s0.pos);
  archGroup.rotation.y = Math.atan2(s0.tangent.x, s0.tangent.z);

  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0x161c28,
    metalness: 0.72,
    roughness: 0.28,
  });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 8.0, 14), gantryMat);
    leg.position.set(side * (halfWidth + 1.3), 4.0, 0);
    leg.castShadow = true;
    archGroup.add(leg);
  }

  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(spec.roadWidth + 3.5, 2.3, 0.65),
    new THREE.MeshStandardMaterial({ map: makeStartBannerTexture(spec.name), roughness: 0.32 })
  );
  banner.position.set(0, 7.0, 0);
  archGroup.add(banner);

  // 5 F1-style LED Start Light Pods facing both approaching & starting drivers!
  for (let l = -2; l <= 2; l++) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 16), gantryMat);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(l * 1.05, 5.5, 0);
    const lensMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(2.1, 0.22, 0.12),
      side: THREE.DoubleSide,
    });
    const lensBack = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), lensMat);
    lensBack.position.set(l * 1.05, 5.5, -0.15);
    const lensFront = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), lensMat);
    lensFront.position.set(l * 1.05, 5.5, 0.15);
    archGroup.add(pod, lensBack, lensFront);
  }

  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.roadWidth - 0.5, 2.0),
    new THREE.MeshStandardMaterial({ map: makeCheckeredLineTexture(), roughness: 0.72 })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.095, 0);
  archGroup.add(startLine);

  // Shaded Motorsport Spectator Grandstand on open North lawn side (zero building overlap!)
  const standGroup = new THREE.Group();
  standGroup.position.set(halfWidth + 11.2, 0, -14);
  standGroup.rotation.y = Math.PI;
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.84 });
  const seatOrange = new THREE.MeshStandardMaterial({ color: 0xff5a00, roughness: 0.5 });
  const seatNavy = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
  for (let tier = 0; tier < 5; tier++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.75, 22), concreteMat);
    step.position.set(-tier * 1.25, 0.4 + tier * 0.75, 0);
    step.castShadow = true;
    step.receiveShadow = true;
    const seats = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.28, 21.2),
      tier % 2 === 0 ? seatOrange : seatNavy
    );
    seats.position.set(-tier * 1.25 + 0.3, 0.9 + tier * 0.75, 0);
    standGroup.add(step, seats);
  }
  const canopyRoof = new THREE.Mesh(
    new THREE.BoxGeometry(8.4, 0.28, 23.2),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38, metalness: 0.2 })
  );
  canopyRoof.position.set(-2.6, 6.65, 0);
  canopyRoof.rotation.z = -0.14;
  canopyRoof.castShadow = true;
  standGroup.add(canopyRoof);
  for (const pz of [-10, 0, 10]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 6.8, 10), gantryMat);
    col.position.set(-5.8, 3.4, pz);
    standGroup.add(col);
  }
  archGroup.add(standGroup);

  // Motorsport Paddock Canopies + Turkish & KSÜ Flags along open North straight!
  const tentColors = [0xff5a00, 0xf8fafc, 0x0ea5e9];
  for (let t = 0; t < 3; t++) {
    const tx = halfWidth + 7.6;
    const tz = 10 + t * 10.5;
    const tentTop = new THREE.Mesh(
      new THREE.ConeGeometry(3.4, 1.7, 4),
      new THREE.MeshStandardMaterial({ color: tentColors[t], roughness: 0.5 })
    );
    tentTop.rotation.y = Math.PI / 4;
    tentTop.position.set(tx, 3.4, tz);
    tentTop.castShadow = true;
    archGroup.add(tentTop);
    for (const dx of [-2.0, 2.0]) {
      for (const dz of [-2.0, 2.0]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.55, 6), gantryMat);
        leg.position.set(tx + dx, 1.27, tz + dz);
        archGroup.add(leg);
      }
    }
  }

  // Tall Flagpoles lining the Start/Finish straight
  const poleSilver = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
  const trFlagMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65, side: THREE.DoubleSide });
  const ksuFlagMat = new THREE.MeshStandardMaterial({ color: 0xff5a00, roughness: 0.65, side: THREE.DoubleSide });
  for (let f = 0; f < 4; f++) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 9.5, 8), poleSilver);
    pole.position.set(halfWidth + 4.4, 4.75, -14 + f * 9.5);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.25), f % 2 === 0 ? trFlagMat : ksuFlagMat);
    flag.position.set(halfWidth + 5.45, 8.75, -14 + f * 9.5);
    archGroup.add(pole, flag);
  }

  group.add(archGroup);
}

/** 360° Smooth Undulating Kahramanmaraş & Ahır Dağı Mountain Horizon Ring */
function buildHorizonMountainRing(group: THREE.Group, trackId: string): void {
  const segsR = 16;
  const segsA = 112;
  const innerR = trackId === 'avsar' ? 335 : 310;
  const outerR = 760;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cValley = new THREE.Color(trackId === 'menzelet' ? 0x586d4f : 0x4f6143);
  const cMid = new THREE.Color(trackId === 'ahirdagi' ? 0x5c6a5d : 0x67725c);
  const cPeak = new THREE.Color(trackId === 'ahirdagi' ? 0x9ca5ae : 0x8e9389);
  const tmpColor = new THREE.Color();

  for (let ir = 0; ir <= segsR; ir++) {
    const tr = ir / segsR;
    const r = innerR + (outerR - innerR) * tr;
    const envelope = Math.sin(tr * Math.PI) * Math.pow(tr, 0.55);

    for (let ia = 0; ia <= segsA; ia++) {
      const ang = (ia / segsA) * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;

      const northBoost = 1.0 + Math.max(0, -Math.sin(ang)) * 0.9;
      const n1 = Math.sin(ang * 3.0 + 0.5) * 0.5 + 0.5;
      const n2 = Math.sin(ang * 7.0 - 1.2 + tr * 2.5) * 0.5 + 0.5;
      const n3 = Math.cos(ang * 13.0 + tr * 5.0) * 0.5 + 0.5;
      const heightFactor = trackId === 'ahirdagi' ? 128 : 92;
      let y = -0.3 + envelope * northBoost * heightFactor * (0.45 * n1 + 0.35 * n2 + 0.2 * n3);

      if (trackId === 'menzelet' && Math.cos(ang) > 0.25) {
        y *= 0.22;
      }

      positions.push(x, y, z);

      const hNorm = Math.min(1, Math.max(0, y / 95));
      if (hNorm < 0.45) {
        tmpColor.copy(cValley).lerp(cMid, hNorm / 0.45);
      } else {
        tmpColor.copy(cMid).lerp(cPeak, (hNorm - 0.45) / 0.55);
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  for (let ir = 0; ir < segsR; ir++) {
    for (let ia = 0; ia < segsA; ia++) {
      const a = ir * (segsA + 1) + ia;
      const b = a + 1;
      const c = (ir + 1) * (segsA + 1) + ia;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  group.add(
    new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.02,
      })
    )
  );
}

/**
 * Architectural-Grade 1:1 KSÜ Avşar Campus Buildings:
 * - Reflective glass PBR facades (windows catch Golden Hour sky reflections while travertine walls stay matte!)
 * - Ground stone plinths, protruding horizontal story ledges, sloped normal-mapped terracotta hip roofs & rooftop details
 * - Hero Domed Kampüs Camii, Rektörlük Fountain Plaza, SE Roundabout Monument & Parked Campus Cars!
 */
function buildAvsarArchitecturalCampus(
  group: THREE.Group,
  samples: SampledTrackPoint[],
  halfWidth: number
): void {
  const beigePbr = makeArchitecturalFacadePbr('#e6dcc8', '#b84b36');
  const creamPbr = makeArchitecturalFacadePbr('#f0e7d6', '#c85a32');
  const roofPbr = makeTerracottaRoofPbr();

  const facadeBeige = new THREE.MeshStandardMaterial({
    map: beigePbr.map,
    normalMap: beigePbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: beigePbr.roughnessMap,
    roughness: 1.0,
    metalness: 0.14,
    envMapIntensity: 1.45,
  });
  const facadeCream = new THREE.MeshStandardMaterial({
    map: creamPbr.map,
    normalMap: creamPbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: creamPbr.roughnessMap,
    roughness: 1.0,
    metalness: 0.14,
    envMapIntensity: 1.45,
  });
  const redRoof = new THREE.MeshStandardMaterial({
    map: roofPbr.map,
    normalMap: roofPbr.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.72,
  });
  const slateRoof = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.58,
    metalness: 0.25,
  });
  const creamRoof = new THREE.MeshStandardMaterial({
    color: 0xd8cec0,
    roughness: 0.78,
  });
  const stonePlinthMat = new THREE.MeshStandardMaterial({ color: 0xbcb3a4, roughness: 0.86 });
  const corniceMat = new THREE.MeshStandardMaterial({ color: 0xe2d8c7, roughness: 0.78 });
  const hvacMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.45 });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf4,
    metalness: 0.72,
    roughness: 0.18,
    envMapIntensity: 1.85,
  });

  // Solar Energy Tunnel Arch along East/South boulevard (triggers KSÜ ADAS Automatic Headlights in daytime!)
  const tunnelStart = Math.floor(samples.length * 0.42);
  const tunnelEnd = Math.floor(samples.length * 0.475);
  const solarSteel = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.35 });
  const solarPanel = new THREE.MeshPhysicalMaterial({
    color: 0x0f2544,
    roughness: 0.12,
    metalness: 0.55,
    clearcoat: 1.0,
    envMapIntensity: 1.8,
  });
  for (let i = tunnelStart; i <= tunnelEnd; i += 2) {
    const s = samples[i % samples.length];
    const rib = new THREE.Group();
    rib.position.copy(s.pos);
    rib.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 0.45), solarSteel);
      col.position.set(side * (halfWidth + 1.5), 2.7, 0);
      rib.add(col);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(halfWidth * 2 + 3.6, 0.35, 3.6), solarPanel);
    roof.position.set(0, 5.45, 0);
    roof.castShadow = true;
    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(halfWidth * 1.4, 0.08, 0.25),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.6, 1.5, 2.2) })
    );
    ledStrip.position.set(0, 5.22, 0);
    rib.add(roof, ledStrip);
    group.add(rib);
  }

  // If live OpenStreetMap Overpass footprints were fetched, extrude real OSM polygon geometry cleanly!
  const isLiveOsm =
    typeof ksuCampusOsm.source === 'string' &&
    ksuCampusOsm.source.startsWith('openstreetmap-overpass') &&
    Array.isArray(ksuCampusOsm.buildings) &&
    ksuCampusOsm.buildings.length >= 12;

  if (isLiveOsm) {
    const clearSq = (halfWidth + 5.5) * (halfWidth + 5.5);
    for (const b of ksuCampusOsm.buildings) {
      if (!b.footprint || b.footprint.length < 3 || b.roof === 'dome') continue;
      // Reject polygons overlapping the racing asphalt corridor
      let collidesRoad = false;
      for (let i = 0; i < samples.length; i += 3) {
        const sp = samples[i].pos;
        const dx = b.center[0] - sp.x;
        const dz = b.center[1] - sp.z;
        if (dx * dx + dz * dz < clearSq) {
          collidesRoad = true;
          break;
        }
      }
      if (collidesRoad) continue;

      const shape = new THREE.Shape();
      b.footprint.forEach(([fx, fz], idx) => {
        if (idx === 0) shape.moveTo(fx, -fz);
        else shape.lineTo(fx, -fz);
      });
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: b.height, bevelEnabled: false });
      extrudeGeo.rotateX(-Math.PI / 2);
      const wallMat = b.mat === 'cream' ? facadeCream : facadeBeige;
      const roofMat = b.roof === 'red' ? redRoof : b.roof === 'slate' ? slateRoof : creamRoof;
      const mesh = new THREE.Mesh(extrudeGeo, [roofMat, wallMat]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  } else {
    const hipRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
    hipRoofGeo.rotateY(Math.PI / 4);

    for (const b of AVSAR_BUILDINGS) {
      const bGroup = new THREE.Group();
      bGroup.position.set(b.x, 0, b.z);
      bGroup.rotation.y = b.rot;

      const wallMat = b.mat === 'cream' ? facadeCream : facadeBeige;
      const roofMat = b.roof === 'red' ? redRoof : b.roof === 'slate' ? slateRoof : creamRoof;

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.8, 1.35, b.d + 0.8), stonePlinthMat);
      plinth.position.y = 0.675;
      plinth.receiveShadow = true;
      bGroup.add(plinth);

      const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
      body.position.y = b.h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      bGroup.add(body);

      const midBand = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.5, 0.36, b.d + 0.5), corniceMat);
      midBand.position.y = b.h * 0.52;
      const topCornice = new THREE.Mesh(new THREE.BoxGeometry(b.w + 1.25, 0.6, b.d + 1.25), corniceMat);
      topCornice.position.y = b.h + 0.3;
      bGroup.add(midBand, topCornice);

      const roofH = Math.min(4.0, Math.max(2.0, Math.min(b.w, b.d) * 0.21));
      const pitchedRoof = new THREE.Mesh(hipRoofGeo, roofMat);
      pitchedRoof.scale.set(b.w + 1.15, roofH, b.d + 1.15);
      pitchedRoof.position.y = b.h + 0.6 + roofH * 0.5;
      pitchedRoof.castShadow = true;
      bGroup.add(pitchedRoof);

      if (b.w > 22 && b.roof !== 'red') {
        const hvac = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.1, 2.2), hvacMat);
        hvac.position.set(b.w * 0.18, b.h + 1.2, 0);
        bGroup.add(hvac);
      }

      group.add(bGroup);
    }
  }

  // Hero Kampüs Camii
  const mPos = AVSAR_LANDMARKS.mosque;
  const mosque = new THREE.Group();
  mosque.position.set(mPos.x, 0, mPos.z);

  const mBase = new THREE.Mesh(new THREE.BoxGeometry(18, 9.5, 18), facadeCream);
  mBase.position.y = 4.75;
  mBase.castShadow = true;
  mBase.receiveShadow = true;

  const mDrum = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.6, 2.3, 28), facadeCream);
  mDrum.position.y = 10.4;
  const mDome = new THREE.Mesh(
    new THREE.SphereGeometry(8.2, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52),
    domeMat
  );
  mDome.position.y = 11.35;
  const finial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.14, 2.5, 10),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.92, roughness: 0.18 })
  );
  finial.position.y = 20.6;
  mosque.add(mBase, mDrum, mDome, finial);

  for (const sx of [-6.5, 6.5]) {
    for (const sz of [-6.5, 6.5]) {
      const subDome = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        domeMat
      );
      subDome.position.set(sx, 9.5, sz);
      mosque.add(subDome);
    }
  }
  for (const mx of [-10.5, 10.5]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 23.5, 16), corniceMat);
    shaft.position.set(mx, 11.75, -8.5);
    shaft.castShadow = true;
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.98, 0.85, 16), domeMat);
    b1.position.set(mx, 16.5, -8.5);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 0.9, 0.8, 16), domeMat);
    b2.position.set(mx, 20.6, -8.5);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.82, 4.7, 16), domeMat);
    spire.position.set(mx, 25.6, -8.5);
    mosque.add(shaft, b1, b2, spire);
  }
  group.add(mosque);

  // SE Roundabout Landscaped Island & Monument
  const rb = AVSAR_LANDMARKS.roundabout;
  const rbCurb = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.6, 0.45, 36),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.82 })
  );
  rbCurb.position.set(rb.x, 0.22, rb.z);
  const rbLawn = new THREE.Mesh(
    new THREE.CylinderGeometry(6.6, 6.6, 0.52, 36),
    new THREE.MeshStandardMaterial({ color: 0x3b6832, roughness: 0.92 })
  );
  rbLawn.position.set(rb.x, 0.26, rb.z);
  const rbSpire = new THREE.Mesh(
    new THREE.ConeGeometry(1.4, 7.0, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.4, roughness: 0.25 })
  );
  rbSpire.position.set(rb.x, 3.85, rb.z);
  group.add(rbCurb, rbLawn, rbSpire);

  // Rektörlük Ceremonial Circular Fountain Pool
  const fp = AVSAR_LANDMARKS.fountain;
  const poolRim = new THREE.Mesh(
    new THREE.TorusGeometry(6.2, 0.55, 14, 36),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.78 })
  );
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(fp.x, 0.45, fp.z);
  const poolWater = new THREE.Mesh(
    new THREE.CircleGeometry(6.0, 32),
    new THREE.MeshPhysicalMaterial({
      color: 0x0c8cc4,
      roughness: 0.06,
      metalness: 0.2,
      clearcoat: 1,
      envMapIntensity: 2.0,
    })
  );
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(fp.x, 0.35, fp.z);
  group.add(poolRim, poolWater);

  // Parked 3D Cars in Real Campus Parking Lots (horizontal capsule sedans!)
  const parkingLots: Array<[number, number, number, number]> = [
    [-198, 20, 6, 2],
    [2, -96, 8, 2],
    [164, 30, 5, 2],
  ];
  const carMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (const [cx, cz, cols, rows] of parkingLots) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((c + r * 3) % 3 === 0) continue;
        dummy.position.set(cx + (c - cols * 0.5) * 4.4, 0.6, cz + (r - 0.5) * 6.5);
        dummy.rotation.set(0, r === 0 ? 0 : Math.PI, 0);
        dummy.scale.set(1.0, 0.72, 1.0);
        dummy.updateMatrix();
        carMatrices.push(dummy.matrix.clone());
      }
    }
  }
  const parkedCarGeo = new THREE.CapsuleGeometry(0.82, 2.2, 6, 14);
  parkedCarGeo.rotateX(Math.PI / 2);
  const parkedCars = new THREE.InstancedMesh(
    parkedCarGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xdbe4ee,
      roughness: 0.22,
      metalness: 0.42,
      clearcoat: 0.85,
    }),
    carMatrices.length
  );
  const palette = [0xe2e8f0, 0x334155, 0x991b1b, 0x1d4ed8, 0x64748b, 0xf8fafc];
  const tmpC = new THREE.Color();
  carMatrices.forEach((m, i) => {
    parkedCars.setMatrixAt(i, m);
    parkedCars.setColorAt(i, tmpC.setHex(palette[i % palette.length]));
  });
  parkedCars.instanceMatrix.needsUpdate = true;
  if (parkedCars.instanceColor) parkedCars.instanceColor.needsUpdate = true;
  group.add(parkedCars);
}

function buildAhirDagiTerrain(group: THREE.Group): void {
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x5c6b5e, roughness: 0.92 });
  const peaks: Array<[number, number, number, number]> = [
    [-225, -155, 78, 54],
    [15, -205, 95, 68],
    [235, -140, 86, 62],
    [255, 70, 82, 56],
    [105, 195, 92, 60],
    [-145, 185, 86, 58],
    [-250, 50, 76, 52],
    [12, -4, 28, 18],
  ];
  for (const [x, z, r, h] of peaks) {
    const geo = new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const n = 1 + 0.14 * Math.sin(px * 0.08 + pz * 0.06) * Math.cos(pz * 0.09);
      pos.setXYZ(i, px * n, py * (h / r) * n, pz * n);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat);
    m.position.set(x, -1.5, z);
    group.add(m);
  }
}

function buildMenzeletLakeScenery(group: THREE.Group): void {
  const lake = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshPhysicalMaterial({
      map: makeWaterTexture(),
      roughness: 0.06,
      metalness: 0.35,
      clearcoat: 1.0,
      envMapIntensity: 2.1,
    })
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(310, 0.08, 25);
  group.add(lake);

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x5c7255, roughness: 0.94 });
  const hills: Array<[number, number, number, number]> = [
    [-290, -165, 95, 48],
    [-310, 55, 105, 44],
    [-225, 210, 95, 42],
    [55, -250, 120, 52],
  ];
  for (const [x, z, r, h] of hills) {
    const geo = new THREE.SphereGeometry(r, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    geo.scale(1, h / r, 1);
    const hill = new THREE.Mesh(geo, hillMat);
    hill.position.set(x, -1.2, z);
    group.add(hill);
  }
}

/**
 * AAA Alpha-Cutout Photorealistic Mediterranean Pine & Cypress Forest (NO Cartoon Balls or Cones!)
 * Builds each tree from a real furrowed-bark trunk + 6 intersecting layered alpha-tested pine-needle branch cards!
 */
function buildAlphaCutoutPineForest(
  group: THREE.Group,
  samples: SampledTrackPoint[],
  clearance: number,
  trackId: string
): void {
  const trunkM: THREE.Matrix4[] = [];
  const cardM: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  let seed = trackId === 'avsar' ? 1337 : trackId === 'ahirdagi' ? 4242 : 7777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const addTree = (x: number, baseY: number, z: number, scale: number, kind: number) => {
    const baseRot = rand() * Math.PI * 2;

    // Furrowed bark tapered trunk
    dummy.position.set(x, baseY + 2.1 * scale, z);
    dummy.rotation.set((rand() - 0.5) * 0.06, baseRot, (rand() - 0.5) * 0.06);
    dummy.scale.set(scale, scale * (kind === 1 ? 1.2 : 1.0), scale);
    dummy.updateMatrix();
    trunkM.push(dummy.matrix.clone());

    // 3 intersecting vertical star-planes + 2 horizontal/tilted umbrella crown bough cards = crisp 360° pine needles!
    const heightScale = kind === 1 ? 1.45 : 1.05;
    const widthScale = kind === 1 ? 0.78 : 1.25;
    for (let c = 0; c < 3; c++) {
      dummy.position.set(x, baseY + (4.2 + c * 0.25) * scale, z);
      dummy.rotation.set(0, baseRot + (c * Math.PI) / 3, 0);
      dummy.scale.set(widthScale * scale, heightScale * scale, 1);
      dummy.updateMatrix();
      cardM.push(dummy.matrix.clone());
    }
    // Tilted sunlit crown canopy boughs (fills overhead/top-down angle realistically!)
    for (let t = 0; t < 2; t++) {
      dummy.position.set(x, baseY + (5.2 + t * 0.95) * scale, z);
      dummy.rotation.set(Math.PI * 0.36, baseRot + t * 1.55, 0.22 * (t === 0 ? 1 : -1));
      dummy.scale.set(widthScale * 1.08 * scale, widthScale * 1.08 * scale, 1);
      dummy.updateMatrix();
      cardM.push(dummy.matrix.clone());
    }
  };

  if (trackId === 'avsar') {
    for (const [tx, tz, sc, kind] of AVSAR_SATELLITE_TREES) {
      let tooClose = false;
      for (let i = 0; i < samples.length; i += 3) {
        const sp = samples[i].pos;
        const dx = tx - sp.x;
        const dz = tz - sp.z;
        if (dx * dx + dz * dz < clearance * clearance) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        addTree(tx, 0, tz, sc, kind);
      }
    }
    for (let k = 0; k < 150; k++) {
      const ang = rand() * Math.PI * 2;
      const rx = 325 + rand() * 90;
      const rz = 158 + rand() * 115;
      addTree(Math.cos(ang) * rx, 0, Math.sin(ang) * rz, 0.85 + rand() * 0.85, rand() < 0.62 ? 0 : 1);
    }
  } else {
    const targetCount = trackId === 'ahirdagi' ? 320 : 200;
    let attempts = 0;
    while (trunkM.length < targetCount && attempts < targetCount * 6) {
      attempts++;
      const x = (rand() - 0.5) * 620;
      const z = (rand() - 0.5) * 340;
      if (trackId === 'menzelet' && x > 140) continue;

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
      const baseY = trackId === 'ahirdagi' ? Math.max(0, nearestY * 0.45) : 0;
      addTree(x, baseY, z, 0.8 + rand() * 0.8, rand() < 0.62 ? 0 : 1);
    }
  }

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.16, 0.34, 4.4, 8),
    new THREE.MeshStandardMaterial({ map: makeBarkTexture(), roughness: 0.95 }),
    trunkM.length
  );
  const foliageCards = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(5.6, 5.8),
    new THREE.MeshStandardMaterial({
      map: makePineBranchTexture(),
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.02,
    }),
    cardM.length
  );

  const tintPalette = [0xffffff, 0xeef6e4, 0xd8ebd0, 0xf5f0da, 0xcce0c4];
  const tc = new THREE.Color();
  trunkM.forEach((m, i) => trunks.setMatrixAt(i, m));
  cardM.forEach((m, i) => {
    foliageCards.setMatrixAt(i, m);
    foliageCards.setColorAt(i, tc.setHex(tintPalette[i % tintPalette.length]));
  });

  trunks.instanceMatrix.needsUpdate = true;
  foliageCards.instanceMatrix.needsUpdate = true;
  if (foliageCards.instanceColor) foliageCards.instanceColor.needsUpdate = true;
  foliageCards.castShadow = true;
  foliageCards.receiveShadow = true;
  group.add(trunks, foliageCards);
}

/**
 * 1,100 Instanced Roadside Wild Mediterranean Grass Tufts & Dry Stalks
 * Grounds the road curbs naturally into the campus earth with zero harsh polygon seams!
 */
function buildRoadsideGrassTufts(
  group: THREE.Group,
  samples: SampledTrackPoint[],
  baseOffset: number,
  trackId: string
): void {
  const tuftM: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  let seed = trackId === 'avsar' ? 9901 : 4412;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    if (s.pos.y > 2.2) continue; // No grass floating on elevated bridge decks!
    for (const side of [-1, 1]) {
      for (let g = 0; g < 2; g++) {
        const distOut = baseOffset + rand() * 3.8;
        const p = s.pos.clone().addScaledVector(s.right, side * distOut);
        const sc = 0.65 + rand() * 0.75;
        const rot = rand() * Math.PI;

        // Crossed 2-card grass cluster for lush 3D visibility from every angle
        for (let k = 0; k < 2; k++) {
          dummy.position.set(p.x, p.y + 0.42 * sc, p.z);
          dummy.rotation.set(0, rot + k * Math.PI * 0.5, 0);
          dummy.scale.set(sc * 1.2, sc, 1);
          dummy.updateMatrix();
          tuftM.push(dummy.matrix.clone());
        }
      }
    }
  }

  const grassMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.15, 0.95),
    new THREE.MeshStandardMaterial({
      map: makeGrassTuftTexture(),
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.9,
    }),
    tuftM.length
  );
  const tints = [0xffffff, 0xeae6cc, 0xd8e6c8, 0xf2e4c2];
  const tc = new THREE.Color();
  tuftM.forEach((m, idx) => {
    grassMesh.setMatrixAt(idx, m);
    grassMesh.setColorAt(idx, tc.setHex(tints[idx % tints.length]));
  });
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  group.add(grassMesh);
}
