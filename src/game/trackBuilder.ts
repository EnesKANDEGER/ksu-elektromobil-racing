import * as THREE from 'three';

import {
  AVSAR_BUILDINGS,
  AVSAR_LANDMARKS,
  AVSAR_SATELLITE_TREES,
  AVSAR_WORLD_HEIGHT,
  AVSAR_WORLD_WIDTH,
} from '../data/avsarSatelliteData';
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

const SAMPLE_COUNT = 420;

export function buildTrackWorld(scene: THREE.Scene, spec: TrackSpec): BuiltTrack {
  const group = new THREE.Group();

  scene.fog = new THREE.FogExp2(spec.fogColor, spec.fogDensity * 0.78);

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

  // 1. Base Outer Terrain Apron + 1:1 Real Satellite Ground Orthoplane for KSÜ Avşar!
  const groundTex = makeGroundTexture(
    spec.id === 'avsar' ? '#5e6b48' : spec.id === 'ahirdagi' ? '#4a5a3c' : '#7d7552',
    spec.id === 'avsar' ? 'rgba(72,88,48,0.4)' : 'rgba(54,66,40,0.42)'
  );
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800),
    new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96, metalness: 0.02 })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.24;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  if (spec.id === 'avsar') {
    const loader = new THREE.TextureLoader();
    const satTex = loader.load('./maps/avsar-satellite.jpg');
    satTex.colorSpace = THREE.SRGBColorSpace;
    satTex.anisotropy = 8;

    const satPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(AVSAR_WORLD_WIDTH, AVSAR_WORLD_HEIGHT),
      new THREE.MeshStandardMaterial({
        map: satTex,
        roughness: 0.92,
        metalness: 0.02,
      })
    );
    satPlane.rotation.x = -Math.PI / 2;
    satPlane.position.set(0, -0.04, 0);
    satPlane.receiveShadow = true;
    group.add(satPlane);
  }

  // 2. Surrounding 360° Natural Sculpted Kahramanmaraş & Ahır Dağı Horizon Mountain Ring!
  buildHorizonMountainRing(group, spec.id);

  // 3. Smooth 3D Asphalt Road Ribbon + Kerbs + Concrete Sidewalk Curbs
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
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.85,
  });
  const roadMesh = new THREE.Mesh(buildRibbon(-halfWidth, halfWidth, 0.05, 14), asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const kerbMat = new THREE.MeshStandardMaterial({ map: makeKerbTexture(), roughness: 0.68 });
  const kerbL = new THREE.Mesh(buildRibbon(-halfWidth - 0.9, -halfWidth, 0.075, 6), kerbMat);
  const kerbR = new THREE.Mesh(buildRibbon(halfWidth, halfWidth + 0.9, 0.075, 6), kerbMat);
  kerbL.receiveShadow = true;
  kerbR.receiveShadow = true;
  group.add(kerbL, kerbR);

  const shoulderMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.9 });
  const shL = new THREE.Mesh(buildRibbon(-halfWidth - 2.1, -halfWidth - 0.9, 0.03, 10), shoulderMat);
  const shR = new THREE.Mesh(buildRibbon(halfWidth + 0.9, halfWidth + 2.1, 0.03, 10), shoulderMat);
  shL.receiveShadow = true;
  shR.receiveShadow = true;
  group.add(shL, shR);

  // Elevated viaduct concrete piers for Ahır Dağı & Menzelet
  if (spec.id !== 'avsar') {
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.86 });
    const pillarGeo = new THREE.CylinderGeometry(0.9, 1.05, 1, 14);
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

  // 4. Instanced Safety Barriers, Street Lamps (with arm + HDR warm LED bulb!) & Sharp Corner Chevrons
  const lampPosts: THREE.Matrix4[] = [];
  const lampArms: THREE.Matrix4[] = [];
  const lampBulbs: THREE.Matrix4[] = [];
  const barrierPanels: THREE.Matrix4[] = [];
  const chevrons: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < SAMPLE_COUNT; i += 4) {
    const s = samples[i];
    const sNext = samples[(i + 6) % SAMPLE_COUNT];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);

    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.85));
      dummy.position.set(p.x, p.y + 0.46, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      barrierPanels.push(dummy.matrix.clone());
    }

    const turnDot = s.tangent.x * sNext.tangent.x + s.tangent.z * sNext.tangent.z;
    if (turnDot < 0.94 && i % 8 === 0) {
      const crossY = s.tangent.x * sNext.tangent.z - s.tangent.z * sNext.tangent.x;
      const outerSide = crossY > 0 ? -1 : 1;
      const cp = s.pos.clone().addScaledVector(s.right, outerSide * (halfWidth + 2.55));
      dummy.position.set(cp.x, cp.y + 1.5, cp.z);
      dummy.rotation.set(0, yaw + (outerSide > 0 ? -0.4 : 0.4), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chevrons.push(dummy.matrix.clone());
    }

    if (i % 14 === 0) {
      const side = (i / 14) % 2 === 0 ? 1 : -1;
      const p = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 2.55));
      dummy.position.set(p.x, p.y + 3.5, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampPosts.push(dummy.matrix.clone());

      const ap = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.85));
      dummy.position.set(ap.x, ap.y + 6.9, ap.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      lampArms.push(dummy.matrix.clone());

      const bp = s.pos.clone().addScaledVector(s.right, side * (halfWidth + 1.25));
      dummy.position.set(bp.x, bp.y + 6.82, bp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      lampBulbs.push(dummy.matrix.clone());
    }
  }

  const barrierMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.24, 0.72, 3.3),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.35 }),
    barrierPanels.length
  );
  barrierPanels.forEach((m, idx) => barrierMesh.setMatrixAt(idx, m));
  barrierMesh.instanceMatrix.needsUpdate = true;
  group.add(barrierMesh);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.38 });
  const poleMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.09, 0.14, 7.0, 10),
    poleMat,
    lampPosts.length
  );
  lampPosts.forEach((m, idx) => poleMesh.setMatrixAt(idx, m));
  poleMesh.instanceMatrix.needsUpdate = true;

  const armMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.5, 0.12, 0.14),
    poleMat,
    lampArms.length
  );
  lampArms.forEach((m, idx) => armMesh.setMatrixAt(idx, m));
  armMesh.instanceMatrix.needsUpdate = true;

  const bulbMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.65, 0.15, 0.32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.4, 1.32, 1.05) }),
    lampBulbs.length
  );
  lampBulbs.forEach((m, idx) => bulbMesh.setMatrixAt(idx, m));
  bulbMesh.instanceMatrix.needsUpdate = true;
  group.add(poleMesh, armMesh, bulbMesh);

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

  // 5. Start / Finish Motorsport Arch + Spectator Grandstand & Paddock Tents!
  const s0 = samples[0];
  const archGroup = new THREE.Group();
  archGroup.position.copy(s0.pos);
  archGroup.rotation.y = Math.atan2(s0.tangent.x, s0.tangent.z);

  const gantryMat = new THREE.MeshStandardMaterial({ color: 0x161c28, metalness: 0.68, roughness: 0.3 });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 7.8, 12), gantryMat);
    leg.position.set(side * (halfWidth + 1.25), 3.9, 0);
    leg.castShadow = true;
    archGroup.add(leg);
  }
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(spec.roadWidth + 3.4, 2.25, 0.65),
    new THREE.MeshStandardMaterial({ map: makeStartBannerTexture(spec.name), roughness: 0.35 })
  );
  banner.position.set(0, 6.9, 0);
  archGroup.add(banner);

  // Starting light gantry pods (5 motorsport start lights!)
  for (let l = -2; l <= 2; l++) {
    const lightPod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.25, 14), gantryMat);
    lightPod.rotation.x = Math.PI / 2;
    lightPod.position.set(l * 1.05, 5.45, 0.35);
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.8, 0.25, 0.15) })
    );
    lens.position.set(l * 1.05, 5.45, 0.49);
    archGroup.add(lightPod, lens);
  }

  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.roadWidth - 0.6, 2.3),
    new THREE.MeshBasicMaterial({ map: makeKerbTexture() })
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(0, 0.1, 0);
  archGroup.add(startLine);

  // Motorsport Grandstand & Team Paddock Canopies alongside Start/Finish Straight
  const standGroup = new THREE.Group();
  standGroup.position.set(-(halfWidth + 9.5), 0, -4);
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
  const seatOrange = new THREE.MeshStandardMaterial({ color: 0xff5a00, roughness: 0.55 });
  const seatNavy = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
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
    new THREE.BoxGeometry(8.2, 0.28, 23),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.2 })
  );
  canopyRoof.position.set(-2.6, 6.6, 0);
  canopyRoof.rotation.z = -0.14;
  canopyRoof.castShadow = true;
  standGroup.add(canopyRoof);
  for (const pz of [-10, 0, 10]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 6.8, 10), gantryMat);
    col.position.set(-5.8, 3.4, pz);
    standGroup.add(col);
  }
  archGroup.add(standGroup);

  // Motorsport Paddock Tents & Flags on opposite side
  const tentColors = [0xff5a00, 0xf8fafc, 0x0ea5e9];
  for (let t = 0; t < 3; t++) {
    const tx = halfWidth + 7.2;
    const tz = -12 + t * 11;
    const tentTop = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, 1.8, 4),
      new THREE.MeshStandardMaterial({ color: tentColors[t], roughness: 0.55 })
    );
    tentTop.rotation.y = Math.PI / 4;
    tentTop.position.set(tx, 3.5, tz);
    tentTop.castShadow = true;
    archGroup.add(tentTop);
    for (const dx of [-2.1, 2.1]) {
      for (const dz of [-2.1, 2.1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), gantryMat);
        leg.position.set(tx + dx, 1.3, tz + dz);
        archGroup.add(leg);
      }
    }
  }

  group.add(archGroup);

  // 6. Track-Specific Iconic Landmarks
  if (spec.id === 'avsar') {
    buildAvsarRealSatelliteCampus(group);
  } else if (spec.id === 'ahirdagi') {
    buildAhirDagiTerrain(group);
  } else {
    buildMenzeletLakeScenery(group);
  }

  // 7. Realistic Organic Rounded Mediterranean Pine & Cypress Forests
  buildRealisticMediterraneanForest(group, samples, halfWidth + 5.8, spec.id);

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
 * 360° Smooth Undulating Kahramanmaraş & Ahır Dağı Mountain Horizon Ring
 * Replaces flat distant emptiness with realistic organically displaced natural mountain ranges!
 */
function buildHorizonMountainRing(group: THREE.Group, trackId: string): void {
  const segsR = 14;
  const segsA = 96;
  const innerR = trackId === 'avsar' ? 335 : 310;
  const outerR = 720;

  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cValley = new THREE.Color(trackId === 'menzelet' ? 0x5c7252 : 0x4f6443);
  const cMid = new THREE.Color(trackId === 'ahirdagi' ? 0x576659 : 0x627359);
  const cPeak = new THREE.Color(trackId === 'ahirdagi' ? 0x9aa7b4 : 0x869288);
  const tmpColor = new THREE.Color();

  for (let ir = 0; ir <= segsR; ir++) {
    const tr = ir / segsR;
    const r = innerR + (outerR - innerR) * tr;
    // Smooth rise from valley edge -> mountain ridge peak -> distant gentle drop
    const envelope = Math.sin(tr * Math.PI) * Math.pow(tr, 0.55);

    for (let ia = 0; ia <= segsA; ia++) {
      const ang = (ia / segsA) * Math.PI * 2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;

      // Multi-octave organic ridge height (tallest to the North = Ahır Dağı!)
      const northBoost = 1.0 + Math.max(0, -Math.sin(ang)) * 0.85;
      const n1 = Math.sin(ang * 3.0 + 0.5) * 0.5 + 0.5;
      const n2 = Math.sin(ang * 7.0 - 1.2 + tr * 2.5) * 0.5 + 0.5;
      const n3 = Math.cos(ang * 13.0 + tr * 5.0) * 0.5 + 0.5;
      const heightFactor = trackId === 'ahirdagi' ? 125 : 88;
      let y = -0.3 + envelope * northBoost * heightFactor * (0.45 * n1 + 0.35 * n2 + 0.2 * n3);

      // Keep Menzelet eastern lake side lower so the reservoir opens wide to the horizon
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

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    })
  );
  group.add(mesh);
}

/**
 * Exact 1:1 KSÜ Avşar Campus Buildings, Kampüs Camii, Roundabout Monument, Fountain Plaza & Parked Cars
 * Positioned directly over their real footprints on `public/maps/avsar-satellite.jpg`!
 */
function buildAvsarRealSatelliteCampus(group: THREE.Group): void {
  const facadeBeige = new THREE.MeshStandardMaterial({
    map: makeBuildingFacadeTexture('#e7decb', '#b94a39'),
    roughness: 0.72,
  });
  const facadeCream = new THREE.MeshStandardMaterial({
    map: makeBuildingFacadeTexture('#f1e9d8', '#c85a32'),
    roughness: 0.68,
  });
  const redRoof = new THREE.MeshStandardMaterial({
    map: makeTerracottaRoofTexture(),
    roughness: 0.74,
  });
  const slateRoof = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.62,
    metalness: 0.22,
  });
  const creamRoof = new THREE.MeshStandardMaterial({
    color: 0xd9cfc0,
    roughness: 0.78,
  });
  const corniceMat = new THREE.MeshStandardMaterial({ color: 0xdcd2c0, roughness: 0.8 });
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xe6edf4,
    metalness: 0.68,
    roughness: 0.2,
    envMapIntensity: 1.65,
  });

  // Reusable 4-sided pitched hip roof geometry (rotated 45 deg so edges align cleanly with rectangle!)
  const hipRoofGeo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4);
  hipRoofGeo.rotateY(Math.PI / 4);

  for (const b of AVSAR_BUILDINGS) {
    const bGroup = new THREE.Group();
    bGroup.position.set(b.x, 0, b.z);
    bGroup.rotation.y = b.rot;

    const wallMat = b.mat === 'cream' ? facadeCream : facadeBeige;
    const roofMat = b.roof === 'red' ? redRoof : b.roof === 'slate' ? slateRoof : creamRoof;

    const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), wallMat);
    body.position.y = b.h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    bGroup.add(body);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.9, 0.55, b.d + 0.9), corniceMat);
    cornice.position.y = b.h + 0.27;
    bGroup.add(cornice);

    // Authentic sloped hipped terracotta/slate roof!
    const roofH = Math.min(4.2, Math.max(2.1, Math.min(b.w, b.d) * 0.22));
    const pitchedRoof = new THREE.Mesh(hipRoofGeo, roofMat);
    pitchedRoof.scale.set(b.w + 0.8, roofH, b.d + 0.8);
    pitchedRoof.position.y = b.h + 0.55 + roofH * 0.5;
    pitchedRoof.castShadow = true;
    bGroup.add(pitchedRoof);

    group.add(bGroup);
  }

  // Exact 1:1 Domed Kampüs Camii with 4 corner half-domes & twin minarets
  const mPos = AVSAR_LANDMARKS.mosque;
  const mosque = new THREE.Group();
  mosque.position.set(mPos.x, 0, mPos.z);

  const mBase = new THREE.Mesh(new THREE.BoxGeometry(18, 9.5, 18), facadeCream);
  mBase.position.y = 4.75;
  mBase.castShadow = true;
  mBase.receiveShadow = true;

  const mDrum = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.6, 2.2, 24), facadeCream);
  mDrum.position.y = 10.4;
  const mDome = new THREE.Mesh(
    new THREE.SphereGeometry(8.2, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.52),
    domeMat
  );
  mDome.position.y = 11.3;
  const finial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.14, 2.4, 8),
    new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.9, roughness: 0.2 })
  );
  finial.position.y = 20.5;
  mosque.add(mBase, mDrum, mDome, finial);

  for (const sx of [-6.5, 6.5]) {
    for (const sz of [-6.5, 6.5]) {
      const subDome = new THREE.Mesh(
        new THREE.SphereGeometry(2.6, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
        domeMat
      );
      subDome.position.set(sx, 9.5, sz);
      mosque.add(subDome);
    }
  }
  for (const mx of [-10.5, 10.5]) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 23, 16), facadeCream);
    shaft.position.set(mx, 11.5, -8.5);
    shaft.castShadow = true;
    const b1 = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 0.98, 0.85, 16), domeMat);
    b1.position.set(mx, 16.5, -8.5);
    const b2 = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 0.9, 0.8, 16), domeMat);
    b2.position.set(mx, 20.5, -8.5);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.82, 4.6, 16), domeMat);
    spire.position.set(mx, 25.3, -8.5);
    mosque.add(shaft, b1, b2, spire);
  }
  group.add(mosque);

  // Exact SE Roundabout Island Monument
  const rb = AVSAR_LANDMARKS.roundabout;
  const rbCurb = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.6, 0.45, 32),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 })
  );
  rbCurb.position.set(rb.x, 0.22, rb.z);
  const rbLawn = new THREE.Mesh(
    new THREE.CylinderGeometry(6.6, 6.6, 0.52, 32),
    new THREE.MeshStandardMaterial({ color: 0x3f7036, roughness: 0.92 })
  );
  rbLawn.position.set(rb.x, 0.26, rb.z);
  const rbSpire = new THREE.Mesh(
    new THREE.ConeGeometry(1.5, 6.8, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.35, roughness: 0.3 })
  );
  rbSpire.position.set(rb.x, 3.8, rb.z);
  group.add(rbCurb, rbLawn, rbSpire);

  // Rektörlük Ceremonial Circular Fountain Pool
  const fp = AVSAR_LANDMARKS.fountain;
  const poolRim = new THREE.Mesh(
    new THREE.TorusGeometry(6.2, 0.55, 12, 32),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.8 })
  );
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(fp.x, 0.45, fp.z);
  const poolWater = new THREE.Mesh(
    new THREE.CircleGeometry(6.0, 28),
    new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      roughness: 0.1,
      metalness: 0.25,
      clearcoat: 1,
    })
  );
  poolWater.rotation.x = -Math.PI / 2;
  poolWater.position.set(fp.x, 0.35, fp.z);
  group.add(poolRim, poolWater);

  // Instanced Parked 3D Cars inside real campus parking lots (adds instant living campus scale!)
  const parkingLots: Array<[number, number, number, number]> = [
    [-198, 20, 6, 2], // SW parking lot
    [2, -96, 8, 2], // North Ziraat parking lot
    [164, 30, 5, 2], // SE Rektörlük parking lot
  ];
  const carMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (const [cx, cz, cols, rows] of parkingLots) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((c + r * 3) % 3 === 0) continue; // realistic partial occupancy
        dummy.position.set(cx + (c - cols * 0.5) * 4.4, 0.62, cz + (r - 0.5) * 6.5);
        dummy.rotation.set(0, r === 0 ? 0 : Math.PI, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        carMatrices.push(dummy.matrix.clone());
      }
    }
  }
  const parkedCarGeo = new THREE.CapsuleGeometry(0.82, 2.2, 6, 12);
  parkedCarGeo.rotateX(Math.PI / 2);
  const parkedCars = new THREE.InstancedMesh(
    parkedCarGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0xdbe4ee,
      roughness: 0.25,
      metalness: 0.4,
      clearcoat: 0.8,
    }),
    carMatrices.length
  );
  const palette = [0xe2e8f0, 0x334155, 0x991b1b, 0x1d4ed8, 0x64748b, 0xf8fafc];
  const tmpC = new THREE.Color();
  carMatrices.forEach((m, i) => {
    const mScaled = m.clone();
    mScaled.scale(new THREE.Vector3(1.0, 0.72, 1.0));
    parkedCars.setMatrixAt(i, mScaled);
    parkedCars.setColorAt(i, tmpC.setHex(palette[i % palette.length]));
  });
  parkedCars.instanceMatrix.needsUpdate = true;
  if (parkedCars.instanceColor) parkedCars.instanceColor.needsUpdate = true;
  group.add(parkedCars);
}

function buildAhirDagiTerrain(group: THREE.Group): void {
  // Smooth organic mountain peaks around the Başkonuş highland circuit (no sharp 8-sided cones!)
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x607063, roughness: 0.92 });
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
    new THREE.PlaneGeometry(860, 860),
    new THREE.MeshPhysicalMaterial({
      map: makeWaterTexture(),
      roughness: 0.08,
      metalness: 0.38,
      clearcoat: 1.0,
      envMapIntensity: 1.8,
    })
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(310, 0.08, 25);
  group.add(lake);

  const hillMat = new THREE.MeshStandardMaterial({ color: 0x5d7457, roughness: 0.94 });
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
 * Realistic Rounded Botanical Mediterranean Stone Pines (Umbrella Canopies) & Cypresses via InstancedMesh!
 * On `avsar`, places all 450 trees at their EXACT 1:1 coordinates extracted from the real satellite photo!
 */
function buildRealisticMediterraneanForest(
  group: THREE.Group,
  samples: SampledTrackPoint[],
  clearance: number,
  trackId: string
): void {
  const trunkM: THREE.Matrix4[] = [];
  const umbrellaLowM: THREE.Matrix4[] = [];
  const umbrellaHighM: THREE.Matrix4[] = [];
  const cypressM: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  let seed = trackId === 'avsar' ? 1337 : trackId === 'ahirdagi' ? 4242 : 7777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const addTree = (x: number, baseY: number, z: number, scale: number, kind: number) => {
    const rotY = rand() * Math.PI * 2;
    dummy.rotation.set(0, rotY, 0);

    if (kind === 0) {
      // Mediterranean Umbrella Stone Pine (rounded multi-lobe organic foliage crown!)
      dummy.scale.set(scale, scale, scale);
      dummy.position.set(x, baseY + 1.8 * scale, z);
      dummy.updateMatrix();
      trunkM.push(dummy.matrix.clone());

      dummy.scale.set(1.25 * scale, 0.72 * scale, 1.15 * scale);
      dummy.position.set(x, baseY + 4.0 * scale, z);
      dummy.updateMatrix();
      umbrellaLowM.push(dummy.matrix.clone());

      dummy.scale.set(0.92 * scale, 0.64 * scale, 0.98 * scale);
      dummy.position.set(x + 0.35 * scale, baseY + 5.1 * scale, z - 0.25 * scale);
      dummy.updateMatrix();
      umbrellaHighM.push(dummy.matrix.clone());
    } else {
      // Soft Rounded Anatolian Cypress / Tall Pine
      dummy.scale.set(scale * 0.85, scale * 1.15, scale * 0.85);
      dummy.position.set(x, baseY + 1.4 * scale, z);
      dummy.updateMatrix();
      trunkM.push(dummy.matrix.clone());

      dummy.scale.set(0.85 * scale, 2.25 * scale, 0.85 * scale);
      dummy.position.set(x, baseY + 4.4 * scale, z);
      dummy.updateMatrix();
      cypressM.push(dummy.matrix.clone());
    }
  };

  if (trackId === 'avsar') {
    // 1. Place all 450 REAL 1:1 satellite-sampled trees inside the Avşar Campus footprint!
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

    // 2. Surrounding outer grove belt blending campus into Kahramanmaraş hills
    for (let k = 0; k < 160; k++) {
      const ang = rand() * Math.PI * 2;
      const rx = 325 + rand() * 85;
      const rz = 155 + rand() * 110;
      addTree(Math.cos(ang) * rx, 0, Math.sin(ang) * rz, 0.85 + rand() * 0.85, rand() < 0.65 ? 0 : 1);
    }
  } else {
    const targetCount = trackId === 'ahirdagi' ? 340 : 210;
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
      addTree(x, baseY, z, 0.78 + rand() * 0.78, rand() < 0.62 ? 0 : 1);
    }
  }

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.18, 0.34, 3.6, 8),
    new THREE.MeshStandardMaterial({ color: 0x5c3e28, roughness: 0.94 }),
    trunkM.length
  );
  const crownLow = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(2.1, 2),
    new THREE.MeshStandardMaterial({ color: 0x264f2c, roughness: 0.88 }),
    umbrellaLowM.length
  );
  const crownHigh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.75, 2),
    new THREE.MeshStandardMaterial({ color: 0x336638, roughness: 0.84 }),
    umbrellaHighM.length
  );
  const cypress = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1.45, 2),
    new THREE.MeshStandardMaterial({ color: 0x1f4528, roughness: 0.86 }),
    cypressM.length
  );

  const palette = [0x264f2c, 0x2f5e34, 0x1e4425, 0x38663a, 0x2a542f];
  const tmpC = new THREE.Color();

  trunkM.forEach((m, i) => trunks.setMatrixAt(i, m));
  umbrellaLowM.forEach((m, i) => {
    crownLow.setMatrixAt(i, m);
    crownLow.setColorAt(i, tmpC.setHex(palette[i % palette.length]));
  });
  umbrellaHighM.forEach((m, i) => {
    crownHigh.setMatrixAt(i, m);
    crownHigh.setColorAt(i, tmpC.setHex(palette[(i + 2) % palette.length]));
  });
  cypressM.forEach((m, i) => {
    cypress.setMatrixAt(i, m);
    cypress.setColorAt(i, tmpC.setHex(palette[(i + 1) % palette.length]));
  });

  [trunks, crownLow, crownHigh, cypress].forEach((m) => {
    if (m.count === 0) return;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.castShadow = m !== trunks;
    group.add(m);
  });
}
