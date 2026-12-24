import * as THREE from 'three';

import {
  makeCarbonTexture,
  makeContactShadowTexture,
  makeKsu20UltraTextures,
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

/**
 * Ground-Up Sculpted Multi-Contour Automotive Body Shell:
 * - 72 Catmull-Rom longitudinal rings x 39 circumferential points (~5,500 smooth curved triangles!)
 * - TRUE carved semicircular wheel-arch cutouts around Front & Rear wheels so tires sit INSIDE real arches!
 * - Subtle concave door flank sculpting + muscular aerodynamic fender flares + smoothly domed nose & tail!
 */
function buildSculptedBodyShell(
  controlStations: LoftStation[],
  options?: {
    longitudinalRings?: number;
    ringPts?: number;
    frontAxleZ?: number;
    rearAxleZ?: number;
    archRadius?: number;
    fenderFlare?: number;
    carveWheelArches?: boolean;
    doorScallop?: number;
  }
): THREE.BufferGeometry {
  const longitudinalRings = options?.longitudinalRings ?? 72;
  const ringPts = options?.ringPts ?? 39;
  const frontAxleZ = options?.frontAxleZ ?? 1.24;
  const rearAxleZ = options?.rearAxleZ ?? -1.16;
  const archR = options?.archRadius ?? 0.41;
  const fenderFlare = options?.fenderFlare ?? 0.05;
  const carveArches = options?.carveWheelArches ?? true;
  const doorScallop = options?.doorScallop ?? 0.032;

  const baseStations = subdivideStations(controlStations, longitudinalRings);

  // Smooth rounded hemispherical nose & tail end domes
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

    // Carved semicircular wheel-arch lift directly in the lower body silhouette!
    let archLiftY = 0;
    if (carveArches) {
      const df = Math.abs(st.z - frontAxleZ);
      const dr = Math.abs(st.z - rearAxleZ);
      if (df < archR) {
        archLiftY = Math.max(archLiftY, Math.sqrt(archR * archR - df * df) * 0.96);
      }
      if (dr < archR * 1.03) {
        const rr = archR * 1.03;
        archLiftY = Math.max(archLiftY, Math.sqrt(rr * rr - dr * dr) * 0.98);
      }
    }
    const effectiveYBot = Math.min(st.yBelt - 0.08, Math.max(st.yBot, 0.34 + archLiftY - 0.01));
    const yBotFinal = carveArches && archLiftY > 0.01 ? effectiveYBot : st.yBot;

    // Muscular rounded fender flare swelling smoothly around each wheel arch
    const dF = (st.z - frontAxleZ) / 0.48;
    const dR = (st.z - rearAxleZ) / 0.5;
    const flare = fenderFlare * (Math.exp(-dF * dF) + 0.95 * Math.exp(-dR * dR));

    // Subtle concave aerodynamic door waist scallop between the front & rear wheels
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
        const rockerTuck = (1 - smoothCurve) * 0.042;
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
    // Recessed flat chassis floor pan inside sills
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

/**
 * High-Polygon 48-Segment Lathe-Profiled Tire & Forged Motorsport Alloy Wheel
 */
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
  const tireGeo = new THREE.LatheGeometry(tireProfile, 48);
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
    new THREE.CylinderGeometry(rRim + 0.004, rRim + 0.004, width * 0.84, 44),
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
    const lip = new THREE.Mesh(new THREE.TorusGeometry(rRim + 0.003, 0.021, 14, 48), rimMat);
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
        new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.06, 44),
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
        new THREE.TorusGeometry(style.hubCapRadius * 0.84, 0.012, 10, 36),
        new THREE.MeshStandardMaterial({ color: 0xcc2c00, metalness: 0.55, roughness: 0.28 })
      );
      statorRing.rotation.y = Math.PI / 2;
      statorRing.position.x = side * (hw * 0.73);
      group.add(statorRing);

      const flange = new THREE.Mesh(
        new THREE.CylinderGeometry(style.hubCapRadius * 0.46, style.hubCapRadius * 0.5, 0.04, 32),
        rimMat
      );
      flange.rotation.z = Math.PI / 2;
      flange.position.x = side * (hw * 0.82);
      group.add(flange);

      const centerCap = new THREE.Mesh(new THREE.SphereGeometry(0.044, 18, 12), boltMat);
      centerCap.scale.set(0.45, 1, 1);
      centerCap.position.x = side * (hw * 0.88);
      group.add(centerCap);

      for (let b = 0; b < 6; b++) {
        const bAng = (Math.PI * 2 * b) / 6 + Math.PI / 6;
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.028, 10), boltMat);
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
        new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.044, 28),
        new THREE.MeshStandardMaterial({ color: style.hubCapColor, metalness: 0.55, roughness: 0.26 })
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.x = side * (hw * 0.78);
      group.add(hub);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(style.hubCapRadius * 0.48, 0.01, 10, 24),
        boltMat
      );
      ring.rotation.y = Math.PI / 2;
      ring.position.x = side * (hw * 0.86);
      group.add(ring);

      for (let b = 0; b < 5; b++) {
        const bAng = (Math.PI * 2 * b) / 5;
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.025, 8), boltMat);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(
          side * (hw * 0.855),
          Math.cos(bAng) * 0.052,
          Math.sin(bAng) * 0.052
        );
        group.add(bolt);
      }
    }
  }

  if (style.hasBrakeDisc) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, 0.024, 40),
      new THREE.MeshStandardMaterial({ color: 0xc5cfd9, metalness: 0.95, roughness: 0.2 })
    );
    disc.rotation.z = Math.PI / 2;
    group.add(disc);

    for (const side of [-1, 1]) {
      const groove = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.41, 0.008, 8, 36),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.45 })
      );
      groove.rotation.y = Math.PI / 2;
      groove.position.x = side * 0.014;
      group.add(groove);
    }

    if (style.caliperColor !== undefined) {
      const caliper = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.044, 0.075, 8, 16),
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
    curveSegments: 28,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 4,
  });
  geo.center();
  return geo;
}

function buildAirfoilWingGeometry(span: number, chord: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(chord * 0.25, chord * 0.19, chord, chord * 0.06);
  shape.quadraticCurveTo(chord * 0.45, -chord * 0.03, 0, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: span,
    curveSegments: 20,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  return geo;
}

function addContactShadow(root: THREE.Group, width = 2.38, length = 4.65): void {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({
      map: makeContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);
}

/**
 * Ground-Up Gran Turismo-Grade KSÜ Elektromobil #20:
 * - Sculpted lower body tub with TRUE carved circular wheel arches + concave door flanks + metallic clearcoat micro-flake normal map
 * - Separate flush wraparound tinted Fresnel glass canopy + brushed-silver A-pillar moldings + full cockpit interior
 * - Clear polycarbonate outer headlight glass covers over 3 HDR glowing LED halo rings + curved L-DRL light pipes
 * - 48-segment Lathe contoured tires + forged 5-spoke black front / 6-spoke silver + orange hub-motor rear wheels
 */
function buildKsu20HeroCar(): CarVisualRig {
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
  const deepBlackMat = new THREE.MeshStandardMaterial({
    color: 0x05070a,
    roughness: 0.88,
    metalness: 0.1,
  });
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
    ior: 1.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.24,
    envMapIntensity: 2.6,
    depthWrite: false,
  });

  // 1. Sculpted Main Teardrop Body Shell WITH Carved Circular Wheel Arches (~5,500 smooth triangles!)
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
      longitudinalRings: 72,
      ringPts: 39,
      frontAxleZ: 1.24,
      rearAxleZ: -1.16,
      archRadius: 0.415,
      fenderFlare: 0.052,
      carveWheelArches: true,
      doorScallop: 0.032,
    }),
    shellMat
  );
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  bodyGroup.add(shellMesh);

  // Dark inner chassis underbody floor & recessed inner wheel-well housings (visible inside the carved arches!)
  const underbody = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 3.65), deepBlackMat);
  underbody.position.set(0, 0.25, 0.02);
  bodyGroup.add(underbody);

  const wellLinerGeo = new THREE.CylinderGeometry(0.415, 0.415, 0.34, 32, 1, true, 0, Math.PI);
  const archLipGeo = new THREE.TorusGeometry(0.42, 0.028, 12, 36, Math.PI);
  for (const s of [-1, 1]) {
    for (const zPos of [1.24, -1.16]) {
      const liner = new THREE.Mesh(
        wellLinerGeo,
        new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.9, side: THREE.DoubleSide })
      );
      liner.rotation.z = Math.PI / 2;
      liner.rotation.x = -Math.PI / 2;
      liner.position.set(s * 0.72, 0.35, zPos);

      const archBacking = new THREE.Mesh(new THREE.CircleGeometry(0.41, 28), deepBlackMat);
      archBacking.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      archBacking.position.set(s * 0.56, 0.36, zPos);

      const lip = new THREE.Mesh(archLipGeo, carbonMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(s * 0.84, 0.35, zPos);
      bodyGroup.add(liner, archBacking, lip);
    }
  }

  // 2. Separate Flush Panoramic Fresnel Glass Canopy + Curved Brushed-Silver A-Pillar Trim
  const canopyControl: LoftStation[] = [
    { z: -1.48, yBot: 0.86, yBelt: 0.93, yTop: 1.08, wBot: 0.64, wBelt: 0.62, wTop: 0.45 },
    { z: -0.92, yBot: 0.92, yBelt: 1.05, yTop: 1.3, wBot: 0.74, wBelt: 0.71, wTop: 0.49 },
    { z: -0.32, yBot: 0.94, yBelt: 1.13, yTop: 1.41, wBot: 0.76, wBelt: 0.72, wTop: 0.48 },
    { z: 0.24, yBot: 0.92, yBelt: 1.08, yTop: 1.32, wBot: 0.75, wBelt: 0.71, wTop: 0.48 },
    { z: 0.82, yBot: 0.87, yBelt: 0.95, yTop: 1.04, wBot: 0.71, wBelt: 0.67, wTop: 0.52 },
  ];
  const canopyMesh = new THREE.Mesh(
    buildSculptedBodyShell(canopyControl, {
      longitudinalRings: 36,
      ringPts: 29,
      fenderFlare: 0,
      carveWheelArches: false,
      doorScallop: 0,
    }),
    tintedGlass
  );
  canopyMesh.position.y = 0.012;
  bodyGroup.add(canopyMesh);

  for (const s of [-1, 1]) {
    const aPillarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.72, 0.9, 0.86),
      new THREE.Vector3(s * 0.66, 1.14, 0.5),
      new THREE.Vector3(s * 0.55, 1.34, 0.1),
      new THREE.Vector3(s * 0.52, 1.39, -0.35),
      new THREE.Vector3(s * 0.57, 1.27, -0.88),
    ]);
    bodyGroup.add(
      new THREE.Mesh(new THREE.TubeGeometry(aPillarCurve, 36, 0.016, 10, false), brushedSilverMat)
    );
  }

  // 3. Detailed Interior Cockpit
  const sunStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.22),
    new THREE.MeshBasicMaterial({
      map: makeWindshieldStripTexture(),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  sunStrip.position.set(0, 1.26, 0.34);
  sunStrip.rotation.x = -0.68;
  bodyGroup.add(sunStrip);

  const interiorMirror = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.026, 20),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.2 })
  );
  interiorMirror.rotation.x = Math.PI / 2;
  interiorMirror.position.set(0.08, 1.21, 0.32);
  bodyGroup.add(interiorMirror);

  const cageMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.8 });
  const mainHoop = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.023, 12, 28, Math.PI), cageMat);
  mainHoop.position.set(0, 0.86, -0.45);
  bodyGroup.add(mainHoop);

  for (const s of [-1, 1]) {
    const frontBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.86, 12), cageMat);
    frontBar.position.set(s * 0.44, 1.1, 0.16);
    frontBar.rotation.x = 0.88;
    const rearBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.75, 12), cageMat);
    rearBrace.position.set(s * 0.36, 1.04, -0.82);
    rearBrace.rotation.x = -0.78;
    bodyGroup.add(frontBar, rearBrace);
  }

  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.82 });
  const seatBack = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.36, 8, 16), seatMat);
  seatBack.scale.set(1.05, 1.0, 0.34);
  seatBack.position.set(0, 0.92, -0.34);
  seatBack.rotation.x = -0.18;
  const headrest = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.08, 8, 14), orangeTrimMat);
  headrest.scale.set(1.1, 1, 0.55);
  headrest.position.set(0, 1.22, -0.39);
  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 12, 26), carbonMat);
  steerWheel.position.set(0, 0.95, 0.32);
  steerWheel.rotation.x = 0.34;
  const dashScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.11),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.4, 1.5, 2.2) })
  );
  dashScreen.position.set(0, 0.96, 0.48);
  dashScreen.rotation.y = Math.PI;
  bodyGroup.add(seatBack, headrest, steerWheel, dashScreen);

  // 4. Rounded Front Lower Intake + Continuous Curved Polished Chrome U/V Lip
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
  bodyGroup.add(
    new THREE.Mesh(new THREE.TubeGeometry(chromeCurve, 36, 0.017, 10, false), chromeMat)
  );

  const chinCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.66, 0.25, 1.84),
    new THREE.Vector3(-0.36, 0.245, 2.01),
    new THREE.Vector3(0.0, 0.245, 2.06),
    new THREE.Vector3(0.36, 0.245, 2.01),
    new THREE.Vector3(0.66, 0.25, 1.84),
  ]);
  bodyGroup.add(
    new THREE.Mesh(new THREE.TubeGeometry(chinCurve, 28, 0.022, 8, false), carbonMat)
  );

  // 5. Glass-Covered Almond Headlights: Orange Outline + 3 HDR Halo Rings + Projectors + L-DRL + Outer Polycarbonate Lens!
  const hdrHaloWhite = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(2.4, 2.55, 2.95),
  });
  const hdrDrlWarm = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(2.2, 1.98, 1.42),
  });
  const projectorLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.03,
    metalness: 0.94,
    clearcoat: 1.0,
  });

  const podGeo = buildAlmondPodGeometry(0.5, 0.19, 0.055);
  const coverGeo = buildAlmondPodGeometry(0.51, 0.195, 0.015);

  for (const s of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(s * 0.54, 0.61, 1.86);
    hlGroup.rotation.y = s * 0.44;
    hlGroup.rotation.x = -0.34;
    hlGroup.rotation.z = -s * 0.1;

    const pod = new THREE.Mesh(podGeo, carbonMat);
    if (s < 0) pod.scale.x = -1;
    hlGroup.add(pod);

    const pinPts = [
      new THREE.Vector3(-s * 0.25, -0.02, 0.04),
      new THREE.Vector3(-s * 0.12, 0.098, 0.04),
      new THREE.Vector3(s * 0.13, 0.094, 0.04),
      new THREE.Vector3(s * 0.26, 0.02, 0.04),
      new THREE.Vector3(s * 0.23, -0.075, 0.04),
      new THREE.Vector3(0.0, -0.102, 0.04),
      new THREE.Vector3(-s * 0.21, -0.082, 0.04),
    ];
    const pinCurve = new THREE.CatmullRomCurve3(pinPts, true);
    hlGroup.add(new THREE.Mesh(new THREE.TubeGeometry(pinCurve, 36, 0.011, 8, true), orangeTrimMat));

    for (const idx of [-1, 0, 1]) {
      const xOff = idx * 0.138;
      const yOff = 0.015 + idx * s * 0.014;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.011, 12, 28), hdrHaloWhite);
      halo.position.set(xOff, yOff, 0.044);
      const proj = new THREE.Mesh(new THREE.SphereGeometry(0.032, 16, 12), projectorLensMat);
      proj.position.set(xOff, yOff, 0.03);
      hlGroup.add(halo, proj);
    }

    const drlCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-s * 0.2, -0.06, 0.046),
      new THREE.Vector3(0.0, -0.072, 0.046),
      new THREE.Vector3(s * 0.19, -0.056, 0.046),
      new THREE.Vector3(s * 0.225, 0.01, 0.046),
      new THREE.Vector3(s * 0.205, 0.062, 0.046),
    ]);
    hlGroup.add(new THREE.Mesh(new THREE.TubeGeometry(drlCurve, 28, 0.009, 8, false), hdrDrlWarm));

    // Glossy transparent polycarbonate outer headlight glass lens cover!
    const lensCover = new THREE.Mesh(coverGeo, headlightGlassCover);
    if (s < 0) lensCover.scale.x = -1;
    lensCover.position.z = 0.054;
    hlGroup.add(lensCover);

    bodyGroup.add(hlGroup);
  }

  // 6. Curved Single Wiper, Flush Capsule Door Handles, Teardrop Mirrors, Antenna & Kill-Switch
  const wiperCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.94, 0.94),
    new THREE.Vector3(0.02, 0.96, 0.955),
    new THREE.Vector3(0.32, 0.985, 0.92),
  ]);
  bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(wiperCurve, 20, 0.011, 8, false), carbonMat));

  for (const s of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.13, 6, 12), carbonMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(s * 0.83, 0.82, -0.18);
    bodyGroup.add(handle);

    const stalkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.77, 0.94, 0.65),
      new THREE.Vector3(s * 0.88, 0.975, 0.63),
      new THREE.Vector3(s * 0.95, 0.995, 0.61),
    ]);
    bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(stalkCurve, 12, 0.015, 8, false), carbonMat));

    const mirrorPod = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), carbonMat);
    mirrorPod.scale.set(1.25, 0.68, 0.95);
    mirrorPod.position.set(s * 0.96, 0.995, 0.61);
    const mirrorGlass = new THREE.Mesh(new THREE.CircleGeometry(0.056, 20), chromeMat);
    mirrorGlass.scale.set(1.2, 0.72, 1);
    mirrorGlass.position.set(s * 0.96, 0.995, 0.542);
    mirrorGlass.rotation.y = Math.PI;
    bodyGroup.add(mirrorPod, mirrorGlass);
  }

  const antBase = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 10), carbonMat);
  antBase.scale.set(1, 0.55, 1.3);
  antBase.position.set(0, 1.4, -0.24);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.01, 0.36, 10), carbonMat);
  antenna.position.set(0, 1.58, -0.26);
  antenna.rotation.x = -0.14;
  bodyGroup.add(antBase, antenna);

  const killStem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.032, 16), carbonMat);
  killStem.position.set(-0.67, 0.925, -1.16);
  const killCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.044, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.22, metalness: 0.15 })
  );
  killCap.scale.set(1, 0.58, 1);
  killCap.position.set(-0.67, 0.955, -1.16);
  bodyGroup.add(killStem, killCap);

  // 7. Rear Diffuser Strakes + Curved HDR LED Tail Strip + ERS Bar
  for (const fx of [-0.4, -0.15, 0.15, 0.4]) {
    const fin = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.14, 6, 10), carbonMat);
    fin.rotation.x = 0.25;
    fin.position.set(fx, 0.36, -1.97);
    bodyGroup.add(fin);
  }

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const ersGlow: THREE.Mesh[] = [];
  const tailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(0.85, 0.07, 0.06),
  });
  brakeLights.push(tailMat);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.56, 0.71, -1.96),
    new THREE.Vector3(-0.3, 0.725, -2.06),
    new THREE.Vector3(0.0, 0.73, -2.085),
    new THREE.Vector3(0.3, 0.725, -2.06),
    new THREE.Vector3(0.56, 0.71, -1.96),
  ]);
  bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 32, 0.024, 10, false), tailMat));

  const ersCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.36, 0.45, -2.04),
    new THREE.Vector3(0.0, 0.455, -2.08),
    new THREE.Vector3(0.36, 0.45, -2.04),
  ]);
  const ersBar = new THREE.Mesh(
    new THREE.TubeGeometry(ersCurve, 24, 0.022, 8, false),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.1, 2.2, 1.9) })
  );
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  // 8. High-Poly 48-Segment Mismatched Front & Rear Wheels
  const frontWheelStyle: WheelStyle = {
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
  };
  const rearWheelStyle: WheelStyle = {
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
  };

  const r = 0.34;
  const w = 0.23;
  const frontZ = 1.24;
  const rearZ = -1.16;
  const hx = 0.84;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-hx, r, frontZ);
  const frontLeftWheel = buildHighPolyWheel(r, w, frontWheelStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(hx, r, frontZ);
  const frontRightWheel = buildHighPolyWheel(r, w, frontWheelStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildHighPolyWheel(r + 0.015, w + 0.032, rearWheelStyle);
  rearLeftWheel.position.set(-hx, r + 0.015, rearZ);

  const rearRightWheel = buildHighPolyWheel(r + 0.015, w + 0.032, rearWheelStyle);
  rearRightWheel.position.set(hx, r + 0.015, rearZ);

  root.add(frontLeftPivot, frontRightPivot, rearLeftWheel, rearRightWheel);

  return {
    root,
    bodyGroup,
    frontLeftWheel,
    frontRightWheel,
    rearLeftWheel,
    rearRightWheel,
    frontLeftPivot,
    frontRightPivot,
    brakeLights,
    ersGlow,
  };
}

function buildAdditionalEvCar(vehicleId: Exclude<VehicleId, 'ksu20'>): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.4, 4.75);

  const carbonMat = new THREE.MeshStandardMaterial({
    map: makeCarbonTexture(5, 5),
    roughness: 0.32,
    metalness: 0.45,
    envMapIntensity: 1.5,
  });
  const deepBlackMat = new THREE.MeshStandardMaterial({
    color: 0x05070a,
    roughness: 0.88,
  });

  const cfg =
    vehicleId === 'alya'
      ? { color: 0x141d2c, accent: 0x00e5ff, rim: 0x00d9be, useCarbon: true, wide: 0.86, low: 1.24 }
      : vehicleId === 'maras'
      ? { color: 0xb91c1c, accent: 0xfbbf24, rim: 0xf8fafc, useCarbon: false, wide: 0.94, low: 1.34 }
      : { color: 0xe2e8f0, accent: 0x22c55e, rim: 0x111827, useCarbon: false, wide: 0.9, low: 1.28 };

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: cfg.color,
    map: cfg.useCarbon ? makeCarbonTexture(6, 6) : undefined,
    roughness: 0.11,
    metalness: 0.48,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    envMapIntensity: 2.15,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: cfg.accent,
    emissive: cfg.accent,
    emissiveIntensity: 0.55,
    roughness: 0.22,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x07101c,
    roughness: 0.025,
    ior: 1.52,
    reflectivity: 0.95,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.7,
    envMapIntensity: 2.5,
  });

  const controlStations: LoftStation[] = [
    { z: -2.06, yBot: 0.34, yBelt: 0.68, yTop: 0.76, wBot: cfg.wide * 0.84, wBelt: cfg.wide * 0.93, wTop: 0.64 },
    { z: -1.48, yBot: 0.22, yBelt: 0.86, yTop: 1.03, wBot: cfg.wide * 0.96, wBelt: cfg.wide, wTop: 0.61 },
    { z: -0.6, yBot: 0.21, yBelt: 0.9, yTop: cfg.low, wBot: cfg.wide * 0.98, wBelt: cfg.wide, wTop: 0.53 },
    { z: 0.25, yBot: 0.21, yBelt: 0.88, yTop: cfg.low - 0.04, wBot: cfg.wide * 0.96, wBelt: cfg.wide * 0.98, wTop: 0.54 },
    { z: 0.92, yBot: 0.21, yBelt: 0.8, yTop: 0.9, wBot: cfg.wide * 0.94, wBelt: cfg.wide * 0.98, wTop: 0.65 },
    { z: 1.66, yBot: 0.22, yBelt: 0.64, yTop: 0.72, wBot: cfg.wide * 0.83, wBelt: cfg.wide * 0.88, wTop: 0.58 },
    { z: 2.08, yBot: 0.28, yBelt: 0.44, yTop: 0.48, wBot: cfg.wide * 0.58, wBelt: cfg.wide * 0.64, wTop: 0.4 },
  ];

  const shell = new THREE.Mesh(
    buildSculptedBodyShell(controlStations, {
      longitudinalRings: 64,
      ringPts: 37,
      frontAxleZ: 1.32,
      rearAxleZ: -1.28,
      archRadius: 0.425,
      fenderFlare: 0.058,
      carveWheelArches: true,
      doorScallop: 0.038,
    }),
    bodyMat
  );
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  const underbody = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.12, 3.8), deepBlackMat);
  underbody.position.set(0, 0.24, 0.02);
  bodyGroup.add(underbody);

  const canopy = new THREE.Mesh(
    buildSculptedBodyShell(
      [
        { z: -1.18, yBot: 0.86, yBelt: 0.96, yTop: 1.12, wBot: 0.68, wBelt: 0.64, wTop: 0.44 },
        { z: -0.35, yBot: 0.9, yBelt: 1.08, yTop: cfg.low + 0.015, wBot: 0.72, wBelt: 0.68, wTop: 0.46 },
        { z: 0.66, yBot: 0.84, yBelt: 0.92, yTop: 0.98, wBot: 0.68, wBelt: 0.64, wTop: 0.48 },
      ],
      { longitudinalRings: 32, ringPts: 25, fenderFlare: 0, carveWheelArches: false, doorScallop: 0 }
    ),
    glassMat
  );
  canopy.position.y = 0.014;
  bodyGroup.add(canopy);

  const splitterCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-cfg.wide * 0.9, 0.22, 1.82),
    new THREE.Vector3(-cfg.wide * 0.5, 0.22, 2.06),
    new THREE.Vector3(0, 0.22, 2.13),
    new THREE.Vector3(cfg.wide * 0.5, 0.22, 2.06),
    new THREE.Vector3(cfg.wide * 0.9, 0.22, 1.82),
  ]);
  bodyGroup.add(
    new THREE.Mesh(new THREE.TubeGeometry(splitterCurve, 28, 0.026, 10, false), carbonMat)
  );

  const wingMesh = new THREE.Mesh(buildAirfoilWingGeometry(cfg.wide * 1.98, 0.36), carbonMat);
  wingMesh.position.set(0, 1.16, -1.96);
  wingMesh.rotation.x = 0.1;
  bodyGroup.add(wingMesh);

  for (const s of [-1, 1]) {
    const pylonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.54, 0.76, -1.84),
      new THREE.Vector3(s * 0.54, 0.98, -1.96),
      new THREE.Vector3(s * 0.54, 1.16, -1.95),
    ]);
    bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(pylonCurve, 14, 0.024, 8, false), carbonMat));

    const endplate = new THREE.Mesh(buildAlmondPodGeometry(0.42, 0.22, 0.022), accentMat);
    endplate.rotation.y = Math.PI / 2;
    endplate.position.set(s * cfg.wide * 0.99, 1.16, -1.96);
    bodyGroup.add(endplate);

    const mPod = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), carbonMat);
    mPod.scale.set(1.25, 0.65, 0.95);
    mPod.position.set(s * (cfg.wide + 0.08), 0.96, 0.56);
    bodyGroup.add(mPod);
  }

  const frontLedColor =
    vehicleId === 'toros'
      ? new THREE.Color().setRGB(0.6, 2.4, 1.1)
      : new THREE.Color().setRGB(2.2, 2.35, 2.65);
  const frontLedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-cfg.wide * 0.72, 0.51, 1.96),
    new THREE.Vector3(-cfg.wide * 0.38, 0.52, 2.1),
    new THREE.Vector3(0, 0.52, 2.145),
    new THREE.Vector3(cfg.wide * 0.38, 0.52, 2.1),
    new THREE.Vector3(cfg.wide * 0.72, 0.51, 1.96),
  ]);
  bodyGroup.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(frontLedCurve, 28, 0.024, 10, false),
      new THREE.MeshBasicMaterial({ color: frontLedColor })
    )
  );

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const blMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.07, 0.06) });
  brakeLights.push(blMat);
  const rearLedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-cfg.wide * 0.8, 0.67, -1.98),
    new THREE.Vector3(-cfg.wide * 0.42, 0.68, -2.1),
    new THREE.Vector3(0, 0.685, -2.135),
    new THREE.Vector3(cfg.wide * 0.42, 0.68, -2.1),
    new THREE.Vector3(cfg.wide * 0.8, 0.67, -1.98),
  ]);
  bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(rearLedCurve, 28, 0.028, 10, false), blMat));

  const ersGlow: THREE.Mesh[] = [];
  const ersCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.48, 0.36, -2.08),
    new THREE.Vector3(0, 0.365, -2.13),
    new THREE.Vector3(0.48, 0.36, -2.08),
  ]);
  const ersBar = new THREE.Mesh(
    new THREE.TubeGeometry(ersCurve, 20, 0.024, 8, false),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.accent).multiplyScalar(2.2) })
  );
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  const wheelStyle: WheelStyle = {
    spokeCount: 6,
    spokeBaseW: 0.064,
    spokeTipW: 0.044,
    rimColor: cfg.rim,
    rimMetalness: 0.9,
    rimRoughness: 0.16,
    hubCapColor: cfg.accent,
    hubCapRadius: 0.11,
    hasBrakeDisc: true,
    caliperColor: cfg.accent,
  };

  const r = 0.35;
  const w = 0.26;
  const hx = cfg.wide + 0.025;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-hx, r, 1.32);
  const frontLeftWheel = buildHighPolyWheel(r, w, wheelStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(hx, r, 1.32);
  const frontRightWheel = buildHighPolyWheel(r, w, wheelStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildHighPolyWheel(r + 0.012, w + 0.03, wheelStyle);
  rearLeftWheel.position.set(-hx, r + 0.012, -1.28);

  const rearRightWheel = buildHighPolyWheel(r + 0.012, w + 0.03, wheelStyle);
  rearRightWheel.position.set(hx, r + 0.012, -1.28);

  root.add(frontLeftPivot, frontRightPivot, rearLeftWheel, rearRightWheel);

  return {
    root,
    bodyGroup,
    frontLeftWheel,
    frontRightWheel,
    rearLeftWheel,
    rearRightWheel,
    frontLeftPivot,
    frontRightPivot,
    brakeLights,
    ersGlow,
  };
}

export function buildVehicleRig(vehicleId: VehicleId): CarVisualRig {
  if (vehicleId === 'ksu20') {
    return buildKsu20HeroCar();
  }
  return buildAdditionalEvCar(vehicleId);
}
