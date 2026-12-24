import * as THREE from 'three';

import {
  makeAero28Textures,
  makeCarbonTexture,
  makeContactShadowTexture,
  makeHand51Textures,
  makeKsu20UltraTextures,
  makeNavyGtTextures,
  makeRed46Textures,
  makeTireTreadTexture,
  makeWindshieldStripTexture,
} from './textures';
import { CarVisualRig, VehicleId } from './types';

interface LoftStation {
  z: number;
  yBot: number;
  yBelt: number;
  yTop: number;
  wBot: number;
  wBelt: number;
  wTop: number;
}

interface WheelStyle {
  spokeCount: number;
  spokeBaseW: number;
  spokeTipW: number;
  rimColor: number;
  rimMetalness: number;
  rimRoughness: number;
  hubCapColor: number;
  hubCapRadius: number;
  isRearHubMotor?: boolean;
  isAeroDisc?: boolean;
  hasBrakeDisc: boolean;
  caliperColor?: number;
}

let cachedTireTreadTex: THREE.CanvasTexture | null = null;
function getTireTreadTex(): THREE.CanvasTexture {
  if (!cachedTireTreadTex) {
    cachedTireTreadTex = makeTireTreadTexture();
  }
  return cachedTireTreadTex;
}

function sampleCatmullArray(vals: number[], tNorm: number): number {
  const n = vals.length;
  if (n <= 1) return vals[0] ?? 0;
  const scaled = Math.max(0, Math.min(1, tNorm)) * (n - 1);
  const i = Math.min(n - 2, Math.floor(scaled));
  const f = scaled - i;

  const p0 = vals[Math.max(0, i - 1)];
  const p1 = vals[i];
  const p2 = vals[i + 1];
  const p3 = vals[Math.min(n - 1, i + 2)];

  const f2 = f * f;
  const f3 = f2 * f;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * f +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * f3)
  );
}

function subdivideStations(control: LoftStation[], targetCount: number): LoftStation[] {
  const zs = control.map((s) => s.z);
  const yBots = control.map((s) => s.yBot);
  const yBelts = control.map((s) => s.yBelt);
  const yTops = control.map((s) => s.yTop);
  const wBots = control.map((s) => s.wBot);
  const wBelts = control.map((s) => s.wBelt);
  const wTops = control.map((s) => s.wTop);

  const out: LoftStation[] = [];
  for (let i = 0; i < targetCount; i++) {
    const t = i / (targetCount - 1);
    const yBot = sampleCatmullArray(yBots, t);
    const yBelt = Math.max(yBot + 0.04, sampleCatmullArray(yBelts, t));
    const yTop = Math.max(yBelt + 0.02, sampleCatmullArray(yTops, t));
    out.push({
      z: sampleCatmullArray(zs, t),
      yBot,
      yBelt,
      yTop,
      wBot: Math.max(0.05, sampleCatmullArray(wBots, t)),
      wBelt: Math.max(0.06, sampleCatmullArray(wBelts, t)),
      wTop: Math.max(0.04, sampleCatmullArray(wTops, t)),
    });
  }
  return out;
}

function buildSculptedBodyShell(
  controlStations: LoftStation[],
  options?: {
    longitudinalRings?: number;
    ringPts?: number;
    frontAxleZ?: number;
    rearAxleZ?: number;
    archRadius?: number;
    fenderFlare?: number;
    carveFrontArch?: boolean;
    carveRearArch?: boolean;
    doorScallop?: number;
  }
): THREE.BufferGeometry {
  const longitudinalRings = options?.longitudinalRings ?? 68;
  const ringPts = options?.ringPts ?? 37;
  const frontAxleZ = options?.frontAxleZ ?? 1.24;
  const rearAxleZ = options?.rearAxleZ ?? -1.16;
  const archR = options?.archRadius ?? 0.41;
  const fenderFlare = options?.fenderFlare ?? 0.048;
  const carveFront = options?.carveFrontArch ?? true;
  const carveRear = options?.carveRearArch ?? true;
  const doorScallop = options?.doorScallop ?? 0.028;

  const baseStations = subdivideStations(controlStations, longitudinalRings);

  const first = baseStations[0];
  const last = baseStations[baseStations.length - 1];
  const stations: LoftStation[] = [];

  for (const [dz, s] of [
    [-0.072, 0.34],
    [-0.042, 0.72],
    [-0.016, 0.93],
  ]) {
    const midY = (first.yBot + first.yTop) * 0.52;
    stations.push({
      z: first.z + dz,
      yBot: midY + (first.yBot - midY) * s,
      yBelt: midY + (first.yBelt - midY) * s,
      yTop: midY + (first.yTop - midY) * s,
      wBot: first.wBot * s,
      wBelt: first.wBelt * s,
      wTop: first.wTop * s,
    });
  }
  stations.push(...baseStations);
  for (const [dz, s] of [
    [0.02, 0.92],
    [0.05, 0.71],
    [0.082, 0.32],
  ]) {
    const midY = (last.yBot + last.yTop) * 0.48;
    stations.push({
      z: last.z + dz,
      yBot: midY + (last.yBot - midY) * s,
      yBelt: midY + (last.yBelt - midY) * s,
      yTop: midY + (last.yTop - midY) * s,
      wBot: last.wBot * s,
      wBelt: last.wBelt * s,
      wTop: last.wTop * s,
    });
  }

  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  const zSpan = Math.max(0.01, zMax - zMin);
  const halfRing = (ringPts - 1) / 2;
  const quarterRing = halfRing / 2;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const u = (st.z - zMin) / zSpan;

    let archLiftY = 0;
    if (carveFront) {
      const df = Math.abs(st.z - frontAxleZ);
      if (df < archR) {
        archLiftY = Math.max(archLiftY, Math.sqrt(archR * archR - df * df) * 0.96);
      }
    }
    if (carveRear) {
      const dr = Math.abs(st.z - rearAxleZ);
      const rr = archR * 1.03;
      if (dr < rr) {
        archLiftY = Math.max(archLiftY, Math.sqrt(rr * rr - dr * dr) * 0.98);
      }
    }
    const effectiveYBot = Math.min(st.yBelt - 0.08, Math.max(st.yBot, 0.34 + archLiftY - 0.01));
    const yBotFinal = archLiftY > 0.01 ? effectiveYBot : st.yBot;

    const dF = (st.z - frontAxleZ) / 0.48;
    const dR = (st.z - rearAxleZ) / 0.5;
    const flare = fenderFlare * (Math.exp(-dF * dF) + 0.92 * Math.exp(-dR * dR));
    const midDoor = (st.z - 0.04) / 0.65;
    const scallop = doorScallop * Math.exp(-midDoor * midDoor);

    for (let j = 0; j < ringPts; j++) {
      const v = j / (ringPts - 1);
      const isRight = j > halfRing;
      const symJ = isRight ? ringPts - 1 - j : j;
      const signX = isRight ? 1 : -1;

      let absX = 0;
      let y = yBotFinal;

      if (symJ <= quarterRing) {
        const t = symJ / quarterRing;
        const smoothCurve = Math.sin(t * Math.PI * 0.5);
        const flareBell = Math.sin(t * Math.PI) * flare;
        const doorIndent = Math.sin(t * Math.PI) * scallop;
        const rockerTuck = (1 - smoothCurve) * 0.04;
        absX =
          st.wBot -
          rockerTuck +
          (st.wBelt - st.wBot + rockerTuck) * smoothCurve +
          flareBell -
          doorIndent;
        y = yBotFinal + (st.yBelt - yBotFinal) * Math.pow(t, 0.92);
      } else {
        const t = (symJ - quarterRing) / (halfRing - quarterRing);
        const invT = 1 - t;
        const ang = t * Math.PI * 0.5;
        const s = Math.sin(ang);
        if (symJ === halfRing) {
          absX = 0;
          y = st.yTop;
        } else {
          absX = invT * invT * (st.wBelt + flare * 0.35) + 2 * invT * t * st.wTop;
          y = st.yBelt + (st.yTop - st.yBelt) * Math.pow(s, 0.82);
        }
      }

      positions.push(signX * absX, y, st.z);
      uvs.push(u, v);
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < ringPts - 1; j++) {
      const a = i * ringPts + j;
      const b = i * ringPts + (j + 1);
      const c = (i + 1) * ringPts + j;
      const d = (i + 1) * ringPts + (j + 1);
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
    const lb0 = i * ringPts;
    const rb0 = i * ringPts + (ringPts - 1);
    const lb1 = (i + 1) * ringPts;
    const rb1 = (i + 1) * ringPts + (ringPts - 1);
    indices.push(lb0, rb0, lb1);
    indices.push(rb0, rb1, lb1);
  }

  const rearCenterIdx = positions.length / 3;
  const st0 = stations[0];
  positions.push(0, (st0.yBot + st0.yTop) * 0.52, st0.z - 0.015);
  uvs.push(0, 0.5);
  for (let j = 0; j < ringPts - 1; j++) {
    indices.push(rearCenterIdx, j, j + 1);
  }
  indices.push(rearCenterIdx, ringPts - 1, 0);

  const frontBase = (stations.length - 1) * ringPts;
  const frontCenterIdx = positions.length / 3;
  const stLast = stations[stations.length - 1];
  positions.push(0, (stLast.yBot + stLast.yTop) * 0.48, stLast.z + 0.015);
  uvs.push(1, 0.5);
  for (let j = 0; j < ringPts - 1; j++) {
    indices.push(frontCenterIdx, frontBase + j + 1, frontBase + j);
  }
  indices.push(frontCenterIdx, frontBase, frontBase + ringPts - 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildHighPolyWheel(radius: number, width: number, style: WheelStyle): THREE.Group {
  const group = new THREE.Group();
  const treadTex = getTireTreadTex();

  const hw = width * 0.5;
  const rRim = radius * 0.72;
  const tireProfile: THREE.Vector2[] = [
    new THREE.Vector2(rRim, -hw * 0.86),
    new THREE.Vector2(radius * 0.82, -hw * 0.99),
    new THREE.Vector2(radius * 0.92, -hw * 1.0),
    new THREE.Vector2(radius * 0.984, -hw * 0.88),
    new THREE.Vector2(radius, -hw * 0.64),
    new THREE.Vector2(radius * 1.008, 0),
    new THREE.Vector2(radius, hw * 0.64),
    new THREE.Vector2(radius * 0.984, hw * 0.88),
    new THREE.Vector2(radius * 0.92, hw * 1.0),
    new THREE.Vector2(radius * 0.82, hw * 0.99),
    new THREE.Vector2(rRim, hw * 0.86),
  ];
  const tireGeo = new THREE.LatheGeometry(tireProfile, 44);
  tireGeo.rotateZ(Math.PI / 2);

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x191d24,
    map: treadTex,
    bumpMap: treadTex,
    bumpScale: 0.015,
    roughness: 0.78,
    metalness: 0.06,
  });
  const tireMesh = new THREE.Mesh(tireGeo, tireMat);
  tireMesh.castShadow = true;
  group.add(tireMesh);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rRim + 0.004, rRim + 0.004, width * 0.84, 40),
    new THREE.MeshStandardMaterial({ color: 0x080a0f, roughness: 0.45, metalness: 0.65 })
  );
  barrel.rotation.z = Math.PI / 2;
  group.add(barrel);

  const rimMat = new THREE.MeshStandardMaterial({
    color: style.rimColor,
    metalness: style.rimMetalness,
    roughness: style.rimRoughness,
    envMapIntensity: 1.9,
  });
  const boltMat = new THREE.MeshStandardMaterial({
    color: 0xedf2f7,
    metalness: 0.96,
    roughness: 0.12,
  });

  if (style.isAeroDisc) {
    // Smooth carbon/dark aerodynamic full wheel disc cover (authentic on Turuncu Aero #28 & Lacivert GT!)
    const discMat = new THREE.MeshPhysicalMaterial({
      color: style.rimColor,
      map: makeCarbonTexture(2, 2),
      roughness: 0.25,
      metalness: 0.45,
      clearcoat: 0.8,
      envMapIntensity: 1.5,
    });
    for (const side of [-1, 1]) {
      const cover = new THREE.Mesh(new THREE.CylinderGeometry(rRim, rRim, 0.025, 36), discMat);
      cover.rotation.z = Math.PI / 2;
      cover.position.x = side * (hw * 0.84);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(rRim + 0.002, 0.018, 10, 36), boltMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = side * (hw * 0.86);
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 12), boltMat);
      nut.rotation.z = Math.PI / 2;
      nut.position.x = side * (hw * 0.88);
      group.add(cover, lip, nut);
    }
    return group;
  }

  const spokeLen = radius * 0.685;
  const spokeShape = new THREE.Shape();
  spokeShape.moveTo(-style.spokeBaseW * 0.5, 0.02);
  spokeShape.lineTo(style.spokeBaseW * 0.5, 0.02);
  spokeShape.lineTo(style.spokeTipW * 0.5, spokeLen);
  spokeShape.lineTo(-style.spokeTipW * 0.5, spokeLen);
  spokeShape.closePath();

  const spokeGeo = new THREE.ExtrudeGeometry(spokeShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  spokeGeo.center();
  spokeGeo.rotateY(Math.PI / 2);

  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rRim + 0.003, 0.021, 12, 44), rimMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * (hw * 0.87);
    group.add(lip);

    for (let i = 0; i < style.spokeCount; i++) {
      const ang = (Math.PI * 2 * i) / style.spokeCount;
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.set(
        side * (hw * 0.83),
        Math.cos(ang) * (spokeLen * 0.5),
        Math.sin(ang) * (spokeLen * 0.5)
      );
      spoke.rotation.x = ang;
      group.add(spoke);
    }

    if (style.isRearHubMotor) {
      const statorPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.06, 40),
        new THREE.MeshStandardMaterial({
          color: style.hubCapColor,
          metalness: 0.4,
          roughness: 0.25,
          envMapIntensity: 1.6,
        })
      );
      statorPlate.rotation.z = Math.PI / 2;
      statorPlate.position.x = side * (hw * 0.6);
      group.add(statorPlate);

      const statorRing = new THREE.Mesh(
        new THREE.TorusGeometry(style.hubCapRadius * 0.84, 0.012, 10, 32),
        new THREE.MeshStandardMaterial({ color: 0xcc2c00, metalness: 0.55, roughness: 0.28 })
      );
      statorRing.rotation.y = Math.PI / 2;
      statorRing.position.x = side * (hw * 0.73);
      group.add(statorRing);

      const flange = new THREE.Mesh(
        new THREE.CylinderGeometry(style.hubCapRadius * 0.46, style.hubCapRadius * 0.5, 0.04, 28),
        rimMat
      );
      flange.rotation.z = Math.PI / 2;
      flange.position.x = side * (hw * 0.82);
      group.add(flange);

      const centerCap = new THREE.Mesh(new THREE.SphereGeometry(0.044, 16, 12), boltMat);
      centerCap.scale.set(0.45, 1, 1);
      centerCap.position.x = side * (hw * 0.88);
      group.add(centerCap);

      for (let b = 0; b < 6; b++) {
        const bAng = (Math.PI * 2 * b) / 6 + Math.PI / 6;
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.028, 8), boltMat);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(
          side * (hw * 0.87),
          Math.cos(bAng) * 0.074,
          Math.sin(bAng) * 0.074
        );
        group.add(bolt);
      }
    } else {
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.044, 24),
        new THREE.MeshStandardMaterial({ color: style.hubCapColor, metalness: 0.55, roughness: 0.26 })
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.x = side * (hw * 0.78);
      group.add(hub);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(style.hubCapRadius * 0.48, 0.01, 8, 22),
        boltMat
      );
      ring.rotation.y = Math.PI / 2;
      ring.position.x = side * (hw * 0.86);
      group.add(ring);
    }
  }

  if (style.hasBrakeDisc) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, 0.024, 36),
      new THREE.MeshStandardMaterial({ color: 0xc5cfd9, metalness: 0.95, roughness: 0.2 })
    );
    disc.rotation.z = Math.PI / 2;
    group.add(disc);

    if (style.caliperColor !== undefined) {
      const caliper = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.044, 0.075, 8, 14),
        new THREE.MeshStandardMaterial({
          color: style.caliperColor,
          roughness: 0.26,
          metalness: 0.5,
        })
      );
      caliper.position.set(0, 0.045, -radius * 0.37);
      group.add(caliper);
    }
  }

  return group;
}

function buildAlmondPodGeometry(width: number, height: number, depth: number): THREE.ExtrudeGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh * 0.15);
  shape.quadraticCurveTo(-hw * 0.55, hh * 1.05, hw * 0.45, hh * 0.92);
  shape.quadraticCurveTo(hw * 1.05, hh * 0.62, hw, -hh * 0.3);
  shape.quadraticCurveTo(hw * 0.45, -hh * 1.05, -hw * 0.5, -hh * 0.85);
  shape.quadraticCurveTo(-hw * 1.05, -hh * 0.65, -hw, -hh * 0.15);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    curveSegments: 24,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  geo.center();
  return geo;
}

function addContactShadow(root: THREE.Group, width = 2.32, length = 4.6): void {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({
      map: makeContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.9,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);
}

/** Attaches dual physical Auto-Headlight SpotLights (controlled by KSÜ ADAS Otomatik Far!) */
function attachAutoHeadlightBeams(bodyGroup: THREE.Group, zFront = 1.98): THREE.SpotLight[] {
  const beams: THREE.SpotLight[] = [];
  for (const s of [-1, 1]) {
    const spot = new THREE.SpotLight(0xfff4dd, 0, 58, Math.PI * 0.24, 0.55, 1.3);
    spot.position.set(s * 0.48, 0.62, zFront);
    const target = new THREE.Object3D();
    target.position.set(s * 1.6, 0.05, zFront + 26);
    bodyGroup.add(spot, target);
    spot.target = target;
    beams.push(spot);
  }
  return beams;
}

function addWheelSet(
  root: THREE.Group,
  r: number,
  w: number,
  hx: number,
  frontZ: number,
  rearZ: number,
  frontStyle: WheelStyle,
  rearStyle: WheelStyle
) {
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-hx, r, frontZ);
  const frontLeftWheel = buildHighPolyWheel(r, w, frontStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(hx, r, frontZ);
  const frontRightWheel = buildHighPolyWheel(r, w, frontStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildHighPolyWheel(r + 0.012, w + 0.025, rearStyle);
  rearLeftWheel.position.set(-hx, r + 0.012, rearZ);

  const rearRightWheel = buildHighPolyWheel(r + 0.012, w + 0.025, rearStyle);
  rearRightWheel.position.set(hx, r + 0.012, rearZ);

  root.add(frontLeftPivot, frontRightPivot, rearLeftWheel, rearRightWheel);
  return {
    frontLeftWheel,
    frontRightWheel,
    rearLeftWheel,
    rearRightWheel,
    frontLeftPivot,
    frontRightPivot,
  };
}

/** 1) TEKNO-GT #20 — KSÜ Elektromobil Flagship Hero Coupe */
function buildTeknoGt20(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.28, 4.58);

  const { map: bodyMap, roughnessMap: bodyRoughMap, normalMap: flakeNormal } = makeKsu20UltraTextures();
  const carbonTex = makeCarbonTexture(4, 4);

  const shellMat = new THREE.MeshPhysicalMaterial({
    map: bodyMap,
    roughnessMap: bodyRoughMap,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.16, 0.16),
    roughness: 1.0,
    metalness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.25,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    roughness: 0.36,
    metalness: 0.42,
    envMapIntensity: 1.35,
  });
  const deepBlackMat = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.88, metalness: 0.1 });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf8fbff,
    metalness: 0.98,
    roughness: 0.04,
    envMapIntensity: 2.4,
  });
  const brushedSilverMat = new THREE.MeshStandardMaterial({
    color: 0xe2eaf2,
    metalness: 0.92,
    roughness: 0.15,
    envMapIntensity: 2.0,
  });
  const orangeTrimMat = new THREE.MeshStandardMaterial({
    color: 0xff5a00,
    emissive: 0x8a2c00,
    emissiveIntensity: 0.48,
    roughness: 0.2,
    metalness: 0.2,
  });
  const tintedGlass = new THREE.MeshPhysicalMaterial({
    color: 0x07101c,
    roughness: 0.025,
    metalness: 0.15,
    ior: 1.52,
    reflectivity: 0.96,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.64,
    envMapIntensity: 2.6,
  });
  const headlightGlassCover = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.02,
    metalness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.22,
    envMapIntensity: 2.6,
    depthWrite: false,
  });

  const controlStations: LoftStation[] = [
    { z: -2.02, yBot: 0.42, yBelt: 0.66, yTop: 0.74, wBot: 0.54, wBelt: 0.63, wTop: 0.45 },
    { z: -1.82, yBot: 0.28, yBelt: 0.78, yTop: 0.91, wBot: 0.67, wBelt: 0.76, wTop: 0.54 },
    { z: -1.42, yBot: 0.23, yBelt: 0.88, yTop: 1.1, wBot: 0.75, wBelt: 0.83, wTop: 0.57 },
    { z: -0.94, yBot: 0.22, yBelt: 0.94, yTop: 1.29, wBot: 0.79, wBelt: 0.85, wTop: 0.56 },
    { z: -0.35, yBot: 0.22, yBelt: 0.96, yTop: 1.4, wBot: 0.8, wBelt: 0.84, wTop: 0.54 },
    { z: 0.18, yBot: 0.22, yBelt: 0.94, yTop: 1.35, wBot: 0.79, wBelt: 0.83, wTop: 0.53 },
    { z: 0.68, yBot: 0.22, yBelt: 0.89, yTop: 1.13, wBot: 0.77, wBelt: 0.82, wTop: 0.57 },
    { z: 1.08, yBot: 0.22, yBelt: 0.84, yTop: 0.94, wBot: 0.76, wBelt: 0.83, wTop: 0.62 },
    { z: 1.46, yBot: 0.23, yBelt: 0.76, yTop: 0.84, wBot: 0.73, wBelt: 0.8, wTop: 0.59 },
    { z: 1.82, yBot: 0.27, yBelt: 0.62, yTop: 0.68, wBot: 0.61, wBelt: 0.68, wTop: 0.48 },
    { z: 2.05, yBot: 0.34, yBelt: 0.47, yTop: 0.51, wBot: 0.42, wBelt: 0.48, wTop: 0.32 },
  ];

  const shellMesh = new THREE.Mesh(
    buildSculptedBodyShell(controlStations, {
      longitudinalRings: 70,
      ringPts: 39,
      frontAxleZ: 1.24,
      rearAxleZ: -1.16,
      archRadius: 0.415,
      fenderFlare: 0.052,
      carveFrontArch: true,
      carveRearArch: true,
      doorScallop: 0.032,
    }),
    shellMat
  );
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  bodyGroup.add(shellMesh);

  const underbody = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 3.65), deepBlackMat);
  underbody.position.set(0, 0.25, 0.02);
  bodyGroup.add(underbody);

  const archLipGeo = new THREE.TorusGeometry(0.42, 0.028, 10, 32, Math.PI);
  for (const s of [-1, 1]) {
    for (const zPos of [1.24, -1.16]) {
      const backing = new THREE.Mesh(new THREE.CircleGeometry(0.41, 24), deepBlackMat);
      backing.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      backing.position.set(s * 0.56, 0.36, zPos);
      const lip = new THREE.Mesh(archLipGeo, carbonMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(s * 0.84, 0.35, zPos);
      bodyGroup.add(backing, lip);
    }
  }

  const canopyControl: LoftStation[] = [
    { z: -1.48, yBot: 0.86, yBelt: 0.93, yTop: 1.08, wBot: 0.64, wBelt: 0.62, wTop: 0.45 },
    { z: -0.92, yBot: 0.92, yBelt: 1.05, yTop: 1.3, wBot: 0.74, wBelt: 0.71, wTop: 0.49 },
    { z: -0.32, yBot: 0.94, yBelt: 1.13, yTop: 1.41, wBot: 0.76, wBelt: 0.72, wTop: 0.48 },
    { z: 0.24, yBot: 0.92, yBelt: 1.08, yTop: 1.32, wBot: 0.75, wBelt: 0.71, wTop: 0.48 },
    { z: 0.82, yBot: 0.87, yBelt: 0.95, yTop: 1.04, wBot: 0.71, wBelt: 0.67, wTop: 0.52 },
  ];
  const canopyMesh = new THREE.Mesh(
    buildSculptedBodyShell(canopyControl, {
      longitudinalRings: 34,
      ringPts: 27,
      fenderFlare: 0,
      carveFrontArch: false,
      carveRearArch: false,
      doorScallop: 0,
    }),
    tintedGlass
  );
  canopyMesh.position.y = 0.012;
  bodyGroup.add(canopyMesh);

  for (const s of [-1, 1]) {
    const aPillarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.66, 0.89, 0.82),
      new THREE.Vector3(s * 0.58, 1.07, 0.48),
      new THREE.Vector3(s * 0.46, 1.24, 0.08),
      new THREE.Vector3(s * 0.43, 1.29, -0.35),
      new THREE.Vector3(s * 0.48, 1.18, -0.88),
    ]);
    bodyGroup.add(
      new THREE.Mesh(new THREE.TubeGeometry(aPillarCurve, 32, 0.014, 10, false), brushedSilverMat)
    );
  }

  // Interior cockpit
  const sunStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.16),
    new THREE.MeshBasicMaterial({ map: makeWindshieldStripTexture(), transparent: true, side: THREE.DoubleSide })
  );
  sunStrip.position.set(0, 1.18, 0.36);
  sunStrip.rotation.x = -0.68;
  const interiorMirror = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.022, 16),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28 })
  );
  interiorMirror.rotation.x = Math.PI / 2;
  interiorMirror.position.set(0.06, 1.13, 0.34);
  const mainHoop = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.02, 10, 24, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.8 })
  );
  mainHoop.position.set(0, 0.82, -0.42);
  const seatBack = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.2, 0.32, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.82 })
  );
  seatBack.scale.set(1.05, 1.0, 0.34);
  seatBack.position.set(0, 0.88, -0.34);
  seatBack.rotation.x = -0.18;
  const headrest = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.07, 6, 12), orangeTrimMat);
  headrest.scale.set(1.1, 1, 0.55);
  headrest.position.set(0, 1.15, -0.39);
  const dashScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.1),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.4, 1.5, 2.2) })
  );
  dashScreen.position.set(0, 0.93, 0.48);
  dashScreen.rotation.y = Math.PI;
  bodyGroup.add(sunStrip, interiorMirror, mainHoop, seatBack, headrest, dashScreen);

  // Lower intake + curved chrome U/V lip
  const grilleRecess = new THREE.Mesh(buildAlmondPodGeometry(0.98, 0.19, 0.12), carbonMat);
  grilleRecess.position.set(0, 0.38, 1.99);
  bodyGroup.add(grilleRecess);

  const chromeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.47, 1.96),
    new THREE.Vector3(-0.48, 0.33, 2.04),
    new THREE.Vector3(-0.24, 0.295, 2.09),
    new THREE.Vector3(0.0, 0.29, 2.11),
    new THREE.Vector3(0.24, 0.295, 2.09),
    new THREE.Vector3(0.48, 0.33, 2.04),
    new THREE.Vector3(0.56, 0.47, 1.96),
  ]);
  bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(chromeCurve, 32, 0.017, 10, false), chromeMat));

  // Unobstructed Triple-Halo LED Headlights + L-DRL + Polycarbonate Lens
  const hdrHaloWhite = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.0, 2.15, 2.5) });
  const hdrDrlWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(1.9, 1.72, 1.25) });
  const projectorLensMat = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.03, metalness: 0.94, clearcoat: 1 });
  const podGeo = buildAlmondPodGeometry(0.46, 0.145, 0.045);
  const coverGeo = buildAlmondPodGeometry(0.47, 0.15, 0.012);

  for (const s of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(s * 0.525, 0.585, 1.872);
    hlGroup.rotation.y = s * 0.45;
    hlGroup.rotation.x = -0.35;
    hlGroup.rotation.z = -s * 0.1;

    const pod = new THREE.Mesh(podGeo, carbonMat);
    if (s < 0) pod.scale.x = -1;
    hlGroup.add(pod);

    const pinCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(-s * 0.23, -0.015, 0.03),
        new THREE.Vector3(-s * 0.11, 0.076, 0.03),
        new THREE.Vector3(s * 0.12, 0.072, 0.03),
        new THREE.Vector3(s * 0.24, 0.015, 0.03),
        new THREE.Vector3(s * 0.21, -0.058, 0.03),
        new THREE.Vector3(0.0, -0.078, 0.03),
        new THREE.Vector3(-s * 0.19, -0.062, 0.03),
      ],
      true
    );
    hlGroup.add(new THREE.Mesh(new THREE.TubeGeometry(pinCurve, 32, 0.009, 8, true), orangeTrimMat));

    for (const idx of [-1, 0, 1]) {
      const xOff = idx * 0.124;
      const yOff = 0.01 + idx * s * 0.012;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.009, 10, 24), hdrHaloWhite);
      halo.position.set(xOff, yOff, 0.034);
      const proj = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 10), projectorLensMat);
      proj.position.set(xOff, yOff, 0.022);
      hlGroup.add(halo, proj);
    }

    const drlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-s * 0.18, -0.048, 0.036),
      new THREE.Vector3(0.0, -0.056, 0.036),
      new THREE.Vector3(s * 0.175, -0.044, 0.036),
      new THREE.Vector3(s * 0.205, 0.008, 0.036),
      new THREE.Vector3(s * 0.185, 0.048, 0.036),
    ]);
    hlGroup.add(new THREE.Mesh(new THREE.TubeGeometry(drlCurve, 24, 0.008, 8, false), hdrDrlWarm));

    const lensCover = new THREE.Mesh(coverGeo, headlightGlassCover);
    if (s < 0) lensCover.scale.x = -1;
    lensCover.position.z = 0.042;
    hlGroup.add(lensCover);
    bodyGroup.add(hlGroup);
  }

  // Wiper, flush handles, teardrop mirrors, antenna, red kill-switch
  const wiperCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.94, 0.94),
    new THREE.Vector3(0.02, 0.96, 0.955),
    new THREE.Vector3(0.32, 0.985, 0.92),
  ]);
  bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(wiperCurve, 18, 0.011, 8, false), carbonMat));

  for (const s of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.13, 6, 10), carbonMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(s * 0.83, 0.82, -0.18);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.18, 8), carbonMat);
    stalk.rotation.z = -s * 1.3;
    stalk.position.set(s * 0.86, 0.97, 0.63);
    const mirrorPod = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), carbonMat);
    mirrorPod.scale.set(1.25, 0.68, 0.95);
    mirrorPod.position.set(s * 0.96, 0.995, 0.61);
    bodyGroup.add(handle, stalk, mirrorPod);
  }

  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.01, 0.36, 8), carbonMat);
  antenna.position.set(0, 1.58, -0.26);
  antenna.rotation.x = -0.14;
  const killCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.22 })
  );
  killCap.scale.set(1, 0.58, 1);
  killCap.position.set(-0.67, 0.955, -1.16);
  bodyGroup.add(antenna, killCap);

  // Rear LED tail bar & ERS neon bar
  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const ersGlow: THREE.Mesh[] = [];
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.07, 0.06) });
  brakeLights.push(tailMat);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.71, -1.96),
    new THREE.Vector3(0.0, 0.73, -2.085),
    new THREE.Vector3(0.56, 0.71, -1.96),
  ]);
  bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 28, 0.024, 10, false), tailMat));

  const ersCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.36, 0.45, -2.04),
    new THREE.Vector3(0.0, 0.455, -2.08),
    new THREE.Vector3(0.36, 0.45, -2.04),
  ]);
  const ersBar = new THREE.Mesh(
    new THREE.TubeGeometry(ersCurve, 20, 0.022, 8, false),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.1, 2.2, 1.9) })
  );
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  const headlightBeams = attachAutoHeadlightBeams(bodyGroup, 1.96);

  const wheels = addWheelSet(
    root,
    0.34,
    0.23,
    0.84,
    1.24,
    -1.16,
    {
      spokeCount: 5,
      spokeBaseW: 0.036,
      spokeTipW: 0.024,
      rimColor: 0x161920,
      rimMetalness: 0.44,
      rimRoughness: 0.52,
      hubCapColor: 0x262a33,
      hubCapRadius: 0.075,
      hasBrakeDisc: true,
      caliperColor: 0xff5a00,
    },
    {
      spokeCount: 6,
      spokeBaseW: 0.068,
      spokeTipW: 0.048,
      rimColor: 0xeef3f8,
      rimMetalness: 0.95,
      rimRoughness: 0.12,
      hubCapColor: 0xff3b00,
      hubCapRadius: 0.215,
      isRearHubMotor: true,
      hasBrakeDisc: false,
    }
  );

  return {
    root,
    bodyGroup,
    ...wheels,
    brakeLights,
    ersGlow,
    headlightBeams,
    headlightEmitterMats: [hdrHaloWhite, hdrDrlWarm],
  };
}

/** 2) Turuncu Aero #28 — Ultra-Aerodynamic Metallic Burnt-Orange Streamliner Bullet Coupe! */
function buildTuruncuAero28(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.2, 4.75);

  const { map, roughnessMap } = makeAero28Textures();
  const shellMat = new THREE.MeshPhysicalMaterial({
    map,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    envMapIntensity: 2.2,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x091322,
    roughness: 0.025,
    ior: 1.52,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.68,
    envMapIntensity: 2.5,
  });
  const carbonMat = new THREE.MeshStandardMaterial({ map: makeCarbonTexture(4, 4), roughness: 0.35, metalness: 0.4 });

  // Elongated boat-tail teardrop streamliner silhouette (matches photo f9c9658a bottom-left & 075146 right!)
  const stations: LoftStation[] = [
    { z: -2.28, yBot: 0.56, yBelt: 0.64, yTop: 0.69, wBot: 0.22, wBelt: 0.26, wTop: 0.16 },
    { z: -1.9, yBot: 0.34, yBelt: 0.78, yTop: 0.95, wBot: 0.54, wBelt: 0.62, wTop: 0.42 },
    { z: -1.3, yBot: 0.22, yBelt: 0.88, yTop: 1.18, wBot: 0.74, wBelt: 0.82, wTop: 0.54 },
    { z: -0.6, yBot: 0.21, yBelt: 0.93, yTop: 1.32, wBot: 0.78, wBelt: 0.84, wTop: 0.54 },
    { z: 0.05, yBot: 0.21, yBelt: 0.92, yTop: 1.3, wBot: 0.77, wBelt: 0.83, wTop: 0.52 },
    { z: 0.72, yBot: 0.21, yBelt: 0.86, yTop: 1.1, wBot: 0.76, wBelt: 0.82, wTop: 0.54 },
    { z: 1.35, yBot: 0.23, yBelt: 0.78, yTop: 0.88, wBot: 0.74, wBelt: 0.81, wTop: 0.58 },
    { z: 1.85, yBot: 0.32, yBelt: 0.64, yTop: 0.7, wBot: 0.6, wBelt: 0.68, wTop: 0.48 },
    { z: 2.15, yBot: 0.44, yBelt: 0.52, yTop: 0.55, wBot: 0.34, wBelt: 0.4, wTop: 0.26 },
  ];
  const shell = new THREE.Mesh(
    buildSculptedBodyShell(stations, {
      longitudinalRings: 66,
      ringPts: 37,
      frontAxleZ: 1.18,
      rearAxleZ: -1.18,
      archRadius: 0.4,
      fenderFlare: 0.04,
      carveFrontArch: true,
      carveRearArch: false, // Signature enclosed aerodynamic rear wheel skirts!
      doorScallop: 0.02,
    }),
    shellMat
  );
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  // Flush bubble glass windshield + D-shaped side windows
  const canopy = new THREE.Mesh(
    buildSculptedBodyShell(
      [
        { z: -1.15, yBot: 0.88, yBelt: 0.98, yTop: 1.18, wBot: 0.66, wBelt: 0.63, wTop: 0.44 },
        { z: -0.35, yBot: 0.92, yBelt: 1.08, yTop: 1.33, wBot: 0.72, wBelt: 0.68, wTop: 0.46 },
        { z: 0.58, yBot: 0.87, yBelt: 0.98, yTop: 1.14, wBot: 0.69, wBelt: 0.66, wTop: 0.48 },
        { z: 1.15, yBot: 0.82, yBelt: 0.88, yTop: 0.94, wBot: 0.62, wBelt: 0.6, wTop: 0.48 },
      ],
      { longitudinalRings: 30, ringPts: 25, fenderFlare: 0, carveFrontArch: false, carveRearArch: false, doorScallop: 0 }
    ),
    glassMat
  );
  canopy.position.y = 0.012;
  bodyGroup.add(canopy);

  // Sleek triangular black-bezel LED headlights with crisp white C-LED border (photo 075146 right!)
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.1, 2.2, 2.5) });
  for (const s of [-1, 1]) {
    const hl = new THREE.Group();
    hl.position.set(s * 0.53, 0.63, 1.88);
    hl.rotation.y = s * 0.48;
    hl.rotation.x = -0.28;
    const housing = new THREE.Mesh(buildAlmondPodGeometry(0.42, 0.13, 0.04), carbonMat);
    if (s < 0) housing.scale.x = -1;
    const ledStrip = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-s * 0.18, 0.04, 0.03),
          new THREE.Vector3(s * 0.18, 0.03, 0.03),
          new THREE.Vector3(s * 0.15, -0.04, 0.03),
          new THREE.Vector3(-s * 0.14, -0.04, 0.03),
        ]),
        20,
        0.009,
        8,
        false
      ),
      ledMat
    );
    hl.add(housing, ledStrip);
    bodyGroup.add(hl);
  }

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const blMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.07, 0.06) });
  brakeLights.push(blMat);
  const rearLed = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.26, 0.64, -2.26),
        new THREE.Vector3(0, 0.65, -2.33),
        new THREE.Vector3(0.26, 0.64, -2.26),
      ]),
      18,
      0.022,
      8,
      false
    ),
    blMat
  );
  bodyGroup.add(rearLed);

  const ersBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.022, 0.42, 6, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 1.1, 0.1) })
  );
  ersBar.rotation.z = Math.PI / 2;
  ersBar.position.set(0, 0.56, -2.31);
  ersBar.visible = false;
  bodyGroup.add(ersBar);

  const headlightBeams = attachAutoHeadlightBeams(bodyGroup, 2.02);

  const wheels = addWheelSet(
    root,
    0.34,
    0.22,
    0.82,
    1.18,
    -1.18,
    {
      spokeCount: 5,
      spokeBaseW: 0.052,
      spokeTipW: 0.038,
      rimColor: 0xe2e8f0,
      rimMetalness: 0.92,
      rimRoughness: 0.16,
      hubCapColor: 0x1e293b,
      hubCapRadius: 0.09,
      hasBrakeDisc: true,
      caliperColor: 0xea580c,
    },
    {
      spokeCount: 5,
      spokeBaseW: 0.04,
      spokeTipW: 0.03,
      rimColor: 0x181c24,
      rimMetalness: 0.5,
      rimRoughness: 0.3,
      hubCapColor: 0x181c24,
      hubCapRadius: 0.1,
      isAeroDisc: true,
      hasBrakeDisc: false,
    }
  );

  return {
    root,
    bodyGroup,
    ...wheels,
    brakeLights,
    ersGlow: [ersBar],
    headlightBeams,
    headlightEmitterMats: [ledMat],
  };
}

/** 3) El İzli Beyaz #51 — 2023 Kurul Özel Ödülü Pearl-White Handprint Compact Teardrop Coupe! */
function buildElIzli51(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.15, 4.25);

  const { map, roughnessMap } = makeHand51Textures();
  const shellMat = new THREE.MeshPhysicalMaterial({
    map,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.9,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1524,
    roughness: 0.03,
    ior: 1.5,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.65,
    envMapIntensity: 2.4,
  });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.5, metalness: 0.25 });

  // Iconic compact taller rounded bubble teardrop silhouette (photo 075146 left!)
  const stations: LoftStation[] = [
    { z: -1.86, yBot: 0.28, yBelt: 0.68, yTop: 0.82, wBot: 0.54, wBelt: 0.64, wTop: 0.44 },
    { z: -1.48, yBot: 0.22, yBelt: 0.88, yTop: 1.18, wBot: 0.72, wBelt: 0.8, wTop: 0.54 },
    { z: -0.92, yBot: 0.21, yBelt: 0.98, yTop: 1.44, wBot: 0.77, wBelt: 0.83, wTop: 0.54 },
    { z: -0.28, yBot: 0.21, yBelt: 1.0, yTop: 1.5, wBot: 0.78, wBelt: 0.83, wTop: 0.53 },
    { z: 0.34, yBot: 0.21, yBelt: 0.96, yTop: 1.38, wBot: 0.76, wBelt: 0.81, wTop: 0.54 },
    { z: 0.95, yBot: 0.21, yBelt: 0.86, yTop: 1.08, wBot: 0.75, wBelt: 0.81, wTop: 0.58 },
    { z: 1.48, yBot: 0.22, yBelt: 0.74, yTop: 0.84, wBot: 0.7, wBelt: 0.76, wTop: 0.54 },
    { z: 1.88, yBot: 0.25, yBelt: 0.56, yTop: 0.62, wBot: 0.54, wBelt: 0.6, wTop: 0.42 },
  ];
  const shell = new THREE.Mesh(
    buildSculptedBodyShell(stations, {
      longitudinalRings: 62,
      ringPts: 37,
      frontAxleZ: 1.12,
      rearAxleZ: -1.08,
      archRadius: 0.4,
      fenderFlare: 0.032,
      carveFrontArch: true,
      carveRearArch: false,
      doorScallop: 0.015,
    }),
    shellMat
  );
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  // Steep panoramic windshield + D-shaped dark side windows
  const canopy = new THREE.Mesh(
    buildSculptedBodyShell(
      [
        { z: -0.96, yBot: 0.96, yBelt: 1.12, yTop: 1.44, wBot: 0.72, wBelt: 0.68, wTop: 0.47 },
        { z: -0.25, yBot: 0.98, yBelt: 1.2, yTop: 1.51, wBot: 0.75, wBelt: 0.7, wTop: 0.47 },
        { z: 0.42, yBot: 0.94, yBelt: 1.1, yTop: 1.34, wBot: 0.72, wBelt: 0.68, wTop: 0.48 },
        { z: 1.06, yBot: 0.84, yBelt: 0.92, yTop: 1.03, wBot: 0.66, wBelt: 0.64, wTop: 0.5 },
      ],
      { longitudinalRings: 28, ringPts: 25, fenderFlare: 0, carveFrontArch: false, carveRearArch: false, doorScallop: 0 }
    ),
    glassMat
  );
  canopy.position.y = 0.012;
  bodyGroup.add(canopy);

  // Single wiper + compact mirrors + horizontal white LED headlights
  const wiper = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.5, 6, 8), blackMat);
  wiper.rotation.z = Math.PI / 2 - 0.1;
  wiper.position.set(0.04, 0.95, 1.14);
  bodyGroup.add(wiper);

  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.0, 2.15, 2.4) });
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.18, 8, 12), ledMat);
    hl.rotation.z = Math.PI / 2;
    hl.rotation.y = s * 0.35;
    hl.position.set(s * 0.46, 0.55, 1.82);
    const mPod = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), blackMat);
    mPod.scale.set(1.2, 0.7, 0.9);
    mPod.position.set(s * 0.88, 1.04, 0.62);
    bodyGroup.add(hl, mPod);
  }

  const blMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.07, 0.06) });
  const tailBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.86, 6, 10), blMat);
  tailBar.rotation.z = Math.PI / 2;
  tailBar.position.set(0, 0.74, -1.91);
  bodyGroup.add(tailBar);

  const ersBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.022, 0.6, 6, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.1, 0.35, 1.5) })
  );
  ersBar.rotation.z = Math.PI / 2;
  ersBar.position.set(0, 0.42, -1.9);
  ersBar.visible = false;
  bodyGroup.add(ersBar);

  const headlightBeams = attachAutoHeadlightBeams(bodyGroup, 1.88);

  const matteBlackWheel: WheelStyle = {
    spokeCount: 5,
    spokeBaseW: 0.042,
    spokeTipW: 0.03,
    rimColor: 0x161a22,
    rimMetalness: 0.4,
    rimRoughness: 0.55,
    hubCapColor: 0x262c36,
    hubCapRadius: 0.08,
    hasBrakeDisc: true,
    caliperColor: 0xec4899,
  };
  const wheels = addWheelSet(root, 0.34, 0.22, 0.82, 1.12, -1.08, matteBlackWheel, {
    ...matteBlackWheel,
    hasBrakeDisc: false,
  });

  return {
    root,
    bodyGroup,
    ...wheels,
    brakeLights: [blMat],
    ersGlow: [ersBar],
    headlightBeams,
    headlightEmitterMats: [ledMat],
  };
}

/** 4) Lacivert Çift Şeritli — Deep Midnight-Navy Classic Teardrop Coupe with Twin White Racing Stripes! */
function buildLacivertGt(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.22, 4.45);

  const { map, roughnessMap } = makeNavyGtTextures();
  const shellMat = new THREE.MeshPhysicalMaterial({
    map,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.25,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x07101c,
    roughness: 0.025,
    ior: 1.52,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.66,
    envMapIntensity: 2.5,
  });

  const stations: LoftStation[] = [
    { z: -2.02, yBot: 0.3, yBelt: 0.68, yTop: 0.8, wBot: 0.52, wBelt: 0.62, wTop: 0.42 },
    { z: -1.52, yBot: 0.22, yBelt: 0.88, yTop: 1.14, wBot: 0.72, wBelt: 0.8, wTop: 0.53 },
    { z: -0.82, yBot: 0.21, yBelt: 0.96, yTop: 1.38, wBot: 0.78, wBelt: 0.84, wTop: 0.54 },
    { z: -0.18, yBot: 0.21, yBelt: 0.97, yTop: 1.42, wBot: 0.79, wBelt: 0.84, wTop: 0.53 },
    { z: 0.46, yBot: 0.21, yBelt: 0.92, yTop: 1.24, wBot: 0.77, wBelt: 0.82, wTop: 0.54 },
    { z: 1.12, yBot: 0.21, yBelt: 0.82, yTop: 0.95, wBot: 0.76, wBelt: 0.82, wTop: 0.58 },
    { z: 1.66, yBot: 0.23, yBelt: 0.66, yTop: 0.74, wBot: 0.68, wBelt: 0.74, wTop: 0.52 },
    { z: 2.02, yBot: 0.27, yBelt: 0.48, yTop: 0.52, wBot: 0.46, wBelt: 0.52, wTop: 0.34 },
  ];
  const shell = new THREE.Mesh(
    buildSculptedBodyShell(stations, {
      longitudinalRings: 64,
      ringPts: 37,
      frontAxleZ: 1.2,
      rearAxleZ: -1.14,
      archRadius: 0.4,
      fenderFlare: 0.04,
      carveFrontArch: true,
      carveRearArch: false,
      doorScallop: 0.02,
    }),
    shellMat
  );
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  const canopy = new THREE.Mesh(
    buildSculptedBodyShell(
      [
        { z: -1.1, yBot: 0.92, yBelt: 1.06, yTop: 1.32, wBot: 0.72, wBelt: 0.68, wTop: 0.46 },
        { z: -0.22, yBot: 0.95, yBelt: 1.15, yTop: 1.43, wBot: 0.75, wBelt: 0.7, wTop: 0.46 },
        { z: 0.52, yBot: 0.9, yBelt: 1.04, yTop: 1.22, wBot: 0.72, wBelt: 0.68, wTop: 0.48 },
        { z: 1.04, yBot: 0.82, yBelt: 0.9, yTop: 0.98, wBot: 0.66, wBelt: 0.63, wTop: 0.5 },
      ],
      { longitudinalRings: 30, ringPts: 25, fenderFlare: 0, carveFrontArch: false, carveRearArch: false, doorScallop: 0 }
    ),
    glassMat
  );
  canopy.position.y = 0.012;
  bodyGroup.add(canopy);

  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.0, 2.2, 2.6) });
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.22, 8, 12), ledMat);
    hl.rotation.z = Math.PI / 2;
    hl.rotation.y = s * 0.4;
    hl.position.set(s * 0.5, 0.54, 1.9);
    bodyGroup.add(hl);
  }

  const blMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.07, 0.06) });
  const tailBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.92, 6, 10), blMat);
  tailBar.rotation.z = Math.PI / 2;
  tailBar.position.set(0, 0.72, -2.06);
  bodyGroup.add(tailBar);

  const ersBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.022, 0.68, 6, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.35, 1.5, 2.4) })
  );
  ersBar.rotation.z = Math.PI / 2;
  ersBar.position.set(0, 0.42, -2.05);
  ersBar.visible = false;
  bodyGroup.add(ersBar);

  const headlightBeams = attachAutoHeadlightBeams(bodyGroup, 1.98);

  const aeroStyle: WheelStyle = {
    spokeCount: 6,
    spokeBaseW: 0.04,
    spokeTipW: 0.03,
    rimColor: 0x151a24,
    rimMetalness: 0.55,
    rimRoughness: 0.25,
    hubCapColor: 0x60a5fa,
    hubCapRadius: 0.09,
    isAeroDisc: true,
    hasBrakeDisc: false,
  };
  const wheels = addWheelSet(root, 0.34, 0.22, 0.82, 1.2, -1.14, aeroStyle, aeroStyle);

  return {
    root,
    bodyGroup,
    ...wheels,
    brakeLights: [blMat],
    ersGlow: [ersBar],
    headlightBeams,
    headlightEmitterMats: [ledMat],
  };
}

/** 5) Kırmızı-Siyah #46 — Kahramanmaraş Crimson-Red & Matte-Black Wedge Prototype! */
function buildKirmizi46(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.34, 4.55);

  const { map, roughnessMap } = makeRed46Textures();
  const shellMat = new THREE.MeshPhysicalMaterial({
    map,
    roughnessMap,
    roughness: 1.0,
    metalness: 0.24,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    envMapIntensity: 2.0,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0a101a,
    roughness: 0.03,
    ior: 1.5,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.68,
    envMapIntensity: 2.3,
  });
  const blackMat = new THREE.MeshStandardMaterial({ color: 0x14171f, roughness: 0.6, metalness: 0.25 });

  // Authentic sharp-nosed crimson wedge coupe silhouette (photo f9c9658a top-left!)
  const stations: LoftStation[] = [
    { z: -2.02, yBot: 0.26, yBelt: 0.72, yTop: 0.96, wBot: 0.66, wBelt: 0.74, wTop: 0.52 },
    { z: -1.48, yBot: 0.22, yBelt: 0.88, yTop: 1.28, wBot: 0.78, wBelt: 0.85, wTop: 0.58 },
    { z: -0.78, yBot: 0.21, yBelt: 0.94, yTop: 1.44, wBot: 0.82, wBelt: 0.87, wTop: 0.56 },
    { z: -0.08, yBot: 0.21, yBelt: 0.94, yTop: 1.44, wBot: 0.82, wBelt: 0.87, wTop: 0.56 },
    { z: 0.58, yBot: 0.21, yBelt: 0.88, yTop: 1.18, wBot: 0.8, wBelt: 0.86, wTop: 0.6 },
    { z: 1.22, yBot: 0.21, yBelt: 0.78, yTop: 0.86, wBot: 0.78, wBelt: 0.84, wTop: 0.64 },
    { z: 1.76, yBot: 0.22, yBelt: 0.64, yTop: 0.7, wBot: 0.72, wBelt: 0.78, wTop: 0.58 },
    { z: 2.06, yBot: 0.25, yBelt: 0.5, yTop: 0.54, wBot: 0.56, wBelt: 0.62, wTop: 0.44 },
  ];
  const shell = new THREE.Mesh(
    buildSculptedBodyShell(stations, {
      longitudinalRings: 64,
      ringPts: 37,
      frontAxleZ: 1.24,
      rearAxleZ: -1.16,
      archRadius: 0.41,
      fenderFlare: 0.045,
      carveFrontArch: true,
      carveRearArch: true,
      doorScallop: 0.015,
    }),
    shellMat
  );
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  // Steep flat-raked glass windshield + trapezoidal black-framed side windows
  const canopy = new THREE.Mesh(
    buildSculptedBodyShell(
      [
        { z: -1.18, yBot: 0.9, yBelt: 1.06, yTop: 1.36, wBot: 0.76, wBelt: 0.72, wTop: 0.5 },
        { z: -0.25, yBot: 0.94, yBelt: 1.15, yTop: 1.45, wBot: 0.78, wBelt: 0.74, wTop: 0.5 },
        { z: 0.52, yBot: 0.88, yBelt: 1.02, yTop: 1.22, wBot: 0.76, wBelt: 0.72, wTop: 0.52 },
        { z: 1.14, yBot: 0.78, yBelt: 0.84, yTop: 0.9, wBot: 0.7, wBelt: 0.68, wTop: 0.56 },
      ],
      { longitudinalRings: 28, ringPts: 25, fenderFlare: 0, carveFrontArch: false, carveRearArch: false, doorScallop: 0 }
    ),
    glassMat
  );
  canopy.position.y = 0.012;
  bodyGroup.add(canopy);

  // Bright rectangular white LED headlights inset into matte-black nose mask (photo f9c9658a top-left!)
  const ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 2.3, 2.6) });
  for (const s of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.05), blackMat);
    bezel.position.set(s * 0.44, 0.5, 2.04);
    bezel.rotation.y = s * 0.24;
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.075, 0.03), ledMat);
    lamp.position.set(s * 0.44, 0.5, 2.065);
    lamp.rotation.y = s * 0.24;
    bodyGroup.add(bezel, lamp);
  }

  // Single wiper
  const wiper = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.52, 6, 8), blackMat);
  wiper.rotation.z = Math.PI / 2 - 0.08;
  wiper.position.set(0.05, 0.88, 1.16);
  bodyGroup.add(wiper);

  const blMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.07, 0.06) });
  const tailBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 1.08, 6, 10), blMat);
  tailBar.rotation.z = Math.PI / 2;
  tailBar.position.set(0, 0.76, -2.06);
  bodyGroup.add(tailBar);

  const ersBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.024, 0.78, 6, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 0.85, 0.15) })
  );
  ersBar.rotation.z = Math.PI / 2;
  ersBar.position.set(0, 0.4, -2.05);
  ersBar.visible = false;
  bodyGroup.add(ersBar);

  const headlightBeams = attachAutoHeadlightBeams(bodyGroup, 2.08);

  const silver5Spoke: WheelStyle = {
    spokeCount: 5,
    spokeBaseW: 0.056,
    spokeTipW: 0.04,
    rimColor: 0xe2e8f0,
    rimMetalness: 0.92,
    rimRoughness: 0.15,
    hubCapColor: 0x334155,
    hubCapRadius: 0.085,
    hasBrakeDisc: true,
    caliperColor: 0xdc2626,
  };
  const wheels = addWheelSet(root, 0.345, 0.235, 0.86, 1.24, -1.16, silver5Spoke, {
    ...silver5Spoke,
    hasBrakeDisc: false,
  });

  return {
    root,
    bodyGroup,
    ...wheels,
    brakeLights: [blMat],
    ersGlow: [ersBar],
    headlightBeams,
    headlightEmitterMats: [ledMat],
  };
}

export function buildVehicleRig(vehicleId: VehicleId): CarVisualRig {
  switch (vehicleId) {
    case 'ksu20':
      return buildTeknoGt20();
    case 'aero28':
      return buildTuruncuAero28();
    case 'hand51':
      return buildElIzli51();
    case 'navy_gt':
      return buildLacivertGt();
    case 'red46':
      return buildKirmizi46();
  }
}
