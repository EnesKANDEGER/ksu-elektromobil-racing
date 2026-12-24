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
  spokeWidth: number;
  rimColor: number;
  rimMetalness: number;
  rimRoughness: number;
  hubCapColor: number;
  hubCapRadius: number;
  isRearHubMotor?: boolean;
  hasBrakeDisc: boolean;
  caliperColor?: number;
}

// Shared cached radial tire tread texture
let cachedTireTreadTex: THREE.CanvasTexture | null = null;
function getTireTreadTex(): THREE.CanvasTexture {
  if (!cachedTireTreadTex) {
    cachedTireTreadTex = makeTireTreadTexture();
  }
  return cachedTireTreadTex;
}

/**
 * Generates an ultra-smooth, organically curved 3D automotive body shell from longitudinal stations
 * with outward-facing normals, closed front/rear caps, and unified wrap UV coordinates:
 *   u in [0..1] (rear -> front), v in [0..1] (left sill -> centerline crown -> right sill)
 */
function buildLoftedCarShell(stations: LoftStation[]): THREE.BufferGeometry {
  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  const zSpan = Math.max(0.01, zMax - zMin);

  // 17 profile points around upper/side hull for smoother curved tumblehome & reflections
  // 0..4: left lower flank, 4..8: left upper shoulder -> crown, 8..12: crown -> right shoulder, 12..16: right lower flank
  const ringPts = 17;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const u = (st.z - zMin) / zSpan;

    for (let j = 0; j < ringPts; j++) {
      const v = j / (ringPts - 1); // 0 = left sill, 0.5 = crown, 1 = right sill
      let x = 0;
      let y = st.yBot;

      if (j <= 4) {
        const t = j / 4;
        const bulge = Math.sin(t * Math.PI * 0.5);
        x = -(st.wBot + (st.wBelt - st.wBot) * bulge);
        y = st.yBot + (st.yBelt - st.yBot) * Math.pow(t, 0.94);
      } else if (j <= 8) {
        const t = (j - 4) / 4;
        const ang = t * Math.PI * 0.5;
        const s = Math.sin(ang);
        const invT = 1 - t;
        x = j === 8 ? 0 : -(invT * invT * st.wBelt + 2 * invT * t * st.wTop);
        y = j === 8 ? st.yTop : st.yBelt + (st.yTop - st.yBelt) * Math.pow(s, 0.84);
      } else if (j <= 12) {
        const t = (12 - j) / 4;
        const ang = t * Math.PI * 0.5;
        const s = Math.sin(ang);
        const invT = 1 - t;
        x = invT * invT * st.wBelt + 2 * invT * t * st.wTop;
        y = st.yBelt + (st.yTop - st.yBelt) * Math.pow(s, 0.84);
      } else {
        const t = (16 - j) / 4;
        const bulge = Math.sin(t * Math.PI * 0.5);
        x = st.wBot + (st.wBelt - st.wBot) * bulge;
        y = st.yBot + (st.yBelt - st.yBot) * Math.pow(t, 0.94);
      }

      positions.push(x, y, st.z);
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

  // Rear cap (outward normal -Z)
  const rearCenterIdx = positions.length / 3;
  const st0 = stations[0];
  positions.push(0, (st0.yBot + st0.yTop) * 0.5, st0.z);
  uvs.push(0, 0.5);
  for (let j = 0; j < ringPts - 1; j++) {
    indices.push(rearCenterIdx, j, j + 1);
  }
  indices.push(rearCenterIdx, ringPts - 1, 0);

  // Front nose cap (outward normal +Z)
  const frontBase = (stations.length - 1) * ringPts;
  const frontCenterIdx = positions.length / 3;
  const stLast = stations[stations.length - 1];
  positions.push(0, (stLast.yBot + stLast.yTop) * 0.5, stLast.z);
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

function buildRealisticWheel(radius: number, width: number, style: WheelStyle): THREE.Group {
  const group = new THREE.Group();
  const treadTex = getTireTreadTex();

  // Contoured radial rubber tire with grooved tread bump map
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d24,
    map: treadTex,
    bumpMap: treadTex,
    bumpScale: 0.015,
    roughness: 0.82,
    metalness: 0.06,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    roughness: 0.78,
    metalness: 0.08,
  });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width * 0.9, 32), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  group.add(tire);

  // Rounded tire shoulder bevels + sidewall bead rings
  const shoulderGeo = new THREE.TorusGeometry(radius - 0.036, 0.038, 12, 32);
  const beadGeo = new THREE.TorusGeometry(radius * 0.82, 0.012, 8, 28);
  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(shoulderGeo, sidewallMat);
    sh.rotation.y = Math.PI / 2;
    sh.position.x = side * (width * 0.41);
    group.add(sh);

    const bead = new THREE.Mesh(beadGeo, sidewallMat);
    bead.rotation.y = Math.PI / 2;
    bead.position.x = side * (width * 0.45);
    group.add(bead);
  }

  // Deep dark inner wheel barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.73, radius * 0.73, width + 0.008, 28),
    new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.55, metalness: 0.55 })
  );
  barrel.rotation.z = Math.PI / 2;
  group.add(barrel);

  const rimMat = new THREE.MeshStandardMaterial({
    color: style.rimColor,
    metalness: style.rimMetalness,
    roughness: style.rimRoughness,
    envMapIntensity: 1.6,
  });
  const boltMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.95,
    roughness: 0.16,
  });

  for (const side of [-1, 1]) {
    // Outer machined alloy rim lip
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.72, 0.022, 12, 32), rimMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * (width * 0.45);
    group.add(lip);

    // Sculpted alloy spokes (slender 5-spoke front / bold flat 6-spoke rear!)
    for (let i = 0; i < style.spokeCount; i++) {
      const ang = (Math.PI * 2 * i) / style.spokeCount;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.024, radius * 0.68, style.spokeWidth),
        rimMat
      );
      spoke.position.set(
        side * (width * 0.43),
        Math.cos(ang) * radius * 0.35,
        Math.sin(ang) * radius * 0.35
      );
      spoke.rotation.x = ang;
      group.add(spoke);
    }

    if (style.isRearHubMotor) {
      // KSÜ #20 SIGNATURE REAR ELECTRIC HUB-MOTOR STATOR PLATE (huge vivid orange-red drum behind 6 silver spokes!)
      const statorPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.06, 32),
        new THREE.MeshStandardMaterial({
          color: style.hubCapColor,
          metalness: 0.38,
          roughness: 0.28,
          envMapIntensity: 1.4,
        })
      );
      statorPlate.rotation.z = Math.PI / 2;
      statorPlate.position.x = side * (width * 0.32);
      group.add(statorPlate);

      // Brushed silver hub flange over the stator
      const flange = new THREE.Mesh(
        new THREE.CylinderGeometry(style.hubCapRadius * 0.48, style.hubCapRadius * 0.52, 0.04, 24),
        rimMat
      );
      flange.rotation.z = Math.PI / 2;
      flange.position.x = side * (width * 0.42);
      group.add(flange);

      // Machined center axle cap + 6 lug bolts
      const centerCap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16),
        boltMat
      );
      centerCap.rotation.z = Math.PI / 2;
      centerCap.position.x = side * (width * 0.45);
      group.add(centerCap);

      for (let b = 0; b < 6; b++) {
        const bAng = (Math.PI * 2 * b) / 6 + Math.PI / 6;
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.03, 8), boltMat);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(
          side * (width * 0.45),
          Math.cos(bAng) * 0.075,
          Math.sin(bAng) * 0.075
        );
        group.add(bolt);
      }
    } else {
      // Standard center hub + machined axle ring + 5 lug bolts
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.045, 20),
        new THREE.MeshStandardMaterial({
          color: style.hubCapColor,
          metalness: 0.5,
          roughness: 0.3,
        })
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.x = side * (width * 0.39);
      group.add(hub);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(style.hubCapRadius * 0.46, 0.011, 8, 18),
        boltMat
      );
      ring.rotation.y = Math.PI / 2;
      ring.position.x = side * (width * 0.45);
      group.add(ring);

      for (let b = 0; b < 5; b++) {
        const bAng = (Math.PI * 2 * b) / 5;
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.025, 6), boltMat);
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(
          side * (width * 0.445),
          Math.cos(bAng) * 0.052,
          Math.sin(bAng) * 0.052
        );
        group.add(bolt);
      }
    }
  }

  // Visible drilled steel brake rotor + detailed mechanical brake caliper inside front wheels!
  if (style.hasBrakeDisc) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, 0.026, 28),
      new THREE.MeshStandardMaterial({ color: 0xbac4d0, metalness: 0.94, roughness: 0.24 })
    );
    disc.rotation.z = Math.PI / 2;
    group.add(disc);

    // Subtle dark slotted groove ring on brake disc
    for (const side of [-1, 1]) {
      const groove = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.4, 0.008, 6, 24),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.5 })
      );
      groove.rotation.y = Math.PI / 2;
      groove.position.x = side * 0.015;
      group.add(groove);
    }

    if (style.caliperColor !== undefined) {
      const caliper = new THREE.Mesh(
        new THREE.BoxGeometry(0.078, 0.135, 0.088),
        new THREE.MeshStandardMaterial({
          color: style.caliperColor,
          roughness: 0.3,
          metalness: 0.45,
        })
      );
      caliper.position.set(0, 0.045, -radius * 0.37);
      group.add(caliper);
    }
  }

  return group;
}

function addContactShadow(root: THREE.Group, width = 2.35, length = 4.65): void {
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({
      map: makeContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.028;
  root.add(shadow);
}

/**
 * ULTRA Photo-Faithful 3D Hero Model: KSÜ Elektromobil #20
 * Mirrors EVERY visual detail from both real reference photographs:
 *  - 20-station sculpted teardrop coupe shell with undercut aero chin & concave Kammback rear tail
 *  - 2048x2048 PBR obsidian-black clearcoat + satin vinyl roughnessMap (#20 plate, TEKNOFEST/TÜBİTAK, orange wireframe, silver door/C-pillar polygons, 30+ rear orange mosaic shards, 'brt' + Turkish flag)
 *  - Bright brushed-silver A-pillar trim strips + wraparound tinted glass + interior sponsor sun-strip, red sensor mirror, full roll-cage, bucket seat & telemetry dash
 *  - Recessed trapezoidal front intake with bright V/U chrome lip strip
 *  - Angled carbon headlight pods with bright-orange pinstripe outline, 3 HDR glowing white LED halo rings + projector lenses + warm-white curved L-shaped DRL light guide
 *  - Single articulated wiper, flush horizontal door handles, slender carbon mirrors, roof whip antenna, red emergency kill-switch, rear diffuser fins & HDR LED tail bar
 *  - Exact mismatched wheels: Front 5-spoke matte-black + drilled brake rotor & caliper; Rear 6-spoke brushed silver + huge bright orange-red hub-motor stator plate & 6 lug bolts
 */
function buildKsu20HeroCar(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.25, 4.55);

  const { map: bodyMap, roughnessMap: bodyRoughMap } = makeKsu20UltraTextures();
  const carbonTex = makeCarbonTexture(4, 4);

  const shellMat = new THREE.MeshPhysicalMaterial({
    map: bodyMap,
    roughnessMap: bodyRoughMap,
    roughness: 1.0, // Driven directly by roughnessMap (0.09 mirror black paint vs 0.27 satin vinyl decals)
    metalness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.045,
    envMapIntensity: 1.95,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    roughness: 0.4,
    metalness: 0.38,
    envMapIntensity: 1.2,
  });
  const deepBlackMat = new THREE.MeshStandardMaterial({
    color: 0x05070a,
    roughness: 0.85,
    metalness: 0.1,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8fc,
    metalness: 0.97,
    roughness: 0.06,
    envMapIntensity: 2.2,
  });
  const brushedSilverMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    metalness: 0.9,
    roughness: 0.18,
    envMapIntensity: 1.85,
  });
  const orangeTrimMat = new THREE.MeshStandardMaterial({
    color: 0xff5a00,
    emissive: 0x8a2c00,
    emissiveIntensity: 0.45,
    roughness: 0.24,
    metalness: 0.18,
  });
  const tintedGlass = new THREE.MeshPhysicalMaterial({
    color: 0x08101b,
    roughness: 0.04,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.64,
    envMapIntensity: 2.35,
  });

  // 1. 20-Station Ultra-Smooth Teardrop Coupe Loft Shell (exact silhouette of Photos 1 & 2!)
  const stations: LoftStation[] = [
    // Concave undercut Kammback tail & crisp fastback ducktail lip
    { z: -2.06, yBot: 0.43, yBelt: 0.66, yTop: 0.74, wBot: 0.54, wBelt: 0.62, wTop: 0.45 },
    { z: -1.94, yBot: 0.34, yBelt: 0.73, yTop: 0.84, wBot: 0.62, wBelt: 0.71, wTop: 0.51 },
    { z: -1.76, yBot: 0.27, yBelt: 0.81, yTop: 0.94, wBot: 0.69, wBelt: 0.78, wTop: 0.55 },
    { z: -1.52, yBot: 0.23, yBelt: 0.87, yTop: 1.06, wBot: 0.74, wBelt: 0.83, wTop: 0.57 },
    { z: -1.24, yBot: 0.22, yBelt: 0.91, yTop: 1.18, wBot: 0.77, wBelt: 0.84, wTop: 0.57 },
    { z: -0.94, yBot: 0.22, yBelt: 0.94, yTop: 1.29, wBot: 0.79, wBelt: 0.85, wTop: 0.56 },
    { z: -0.62, yBot: 0.22, yBelt: 0.96, yTop: 1.37, wBot: 0.8, wBelt: 0.85, wTop: 0.55 },
    { z: -0.3, yBot: 0.22, yBelt: 0.96, yTop: 1.4, wBot: 0.8, wBelt: 0.84, wTop: 0.54 },
    { z: 0.02, yBot: 0.22, yBelt: 0.95, yTop: 1.38, wBot: 0.79, wBelt: 0.83, wTop: 0.53 },
    { z: 0.32, yBot: 0.22, yBelt: 0.93, yTop: 1.31, wBot: 0.78, wBelt: 0.82, wTop: 0.54 },
    { z: 0.6, yBot: 0.22, yBelt: 0.9, yTop: 1.18, wBot: 0.77, wBelt: 0.82, wTop: 0.56 },
    { z: 0.86, yBot: 0.22, yBelt: 0.86, yTop: 1.02, wBot: 0.77, wBelt: 0.83, wTop: 0.6 },
    { z: 1.1, yBot: 0.22, yBelt: 0.83, yTop: 0.93, wBot: 0.76, wBelt: 0.83, wTop: 0.62 },
    { z: 1.34, yBot: 0.22, yBelt: 0.79, yTop: 0.88, wBot: 0.75, wBelt: 0.82, wTop: 0.61 },
    { z: 1.56, yBot: 0.24, yBelt: 0.73, yTop: 0.8, wBot: 0.71, wBelt: 0.78, wTop: 0.57 },
    { z: 1.76, yBot: 0.26, yBelt: 0.65, yTop: 0.71, wBot: 0.64, wBelt: 0.71, wTop: 0.51 },
    { z: 1.92, yBot: 0.29, yBelt: 0.56, yTop: 0.61, wBot: 0.55, wBelt: 0.62, wTop: 0.43 },
    { z: 2.04, yBot: 0.33, yBelt: 0.48, yTop: 0.52, wBot: 0.44, wBelt: 0.5, wTop: 0.34 },
    { z: 2.11, yBot: 0.36, yBelt: 0.43, yTop: 0.45, wBot: 0.32, wBelt: 0.36, wTop: 0.24 },
  ];

  const shellMesh = new THREE.Mesh(buildLoftedCarShell(stations), shellMat);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  bodyGroup.add(shellMesh);

  // 2. Seamless Wraparound Panoramic Glass Canopy + Bright Brushed-Silver A-Pillar Trim Strips!
  const canopyStations: LoftStation[] = [
    { z: -1.52, yBot: 0.85, yBelt: 0.92, yTop: 1.07, wBot: 0.64, wBelt: 0.62, wTop: 0.45 },
    { z: -1.14, yBot: 0.9, yBelt: 1.0, yTop: 1.22, wBot: 0.72, wBelt: 0.69, wTop: 0.48 },
    { z: -0.72, yBot: 0.93, yBelt: 1.09, yTop: 1.35, wBot: 0.76, wBelt: 0.72, wTop: 0.49 },
    { z: -0.28, yBot: 0.94, yBelt: 1.13, yTop: 1.4, wBot: 0.76, wBelt: 0.72, wTop: 0.48 },
    { z: 0.14, yBot: 0.93, yBelt: 1.1, yTop: 1.35, wBot: 0.75, wBelt: 0.71, wTop: 0.48 },
    { z: 0.52, yBot: 0.9, yBelt: 1.03, yTop: 1.21, wBot: 0.73, wBelt: 0.69, wTop: 0.5 },
    { z: 0.86, yBot: 0.87, yBelt: 0.94, yTop: 1.03, wBot: 0.71, wBelt: 0.67, wTop: 0.52 },
  ];
  const canopyMesh = new THREE.Mesh(buildLoftedCarShell(canopyStations), tintedGlass);
  canopyMesh.position.y = 0.014;
  bodyGroup.add(canopyMesh);

  // Signature brushed-silver chrome A-pillar trim strips bordering left & right windshield edges (Photo 1!)
  for (const s of [-1, 1]) {
    const aPillarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.72, 0.9, 0.86),
      new THREE.Vector3(s * 0.66, 1.14, 0.5),
      new THREE.Vector3(s * 0.55, 1.34, 0.1),
      new THREE.Vector3(s * 0.52, 1.39, -0.35),
      new THREE.Vector3(s * 0.57, 1.27, -0.88),
    ]);
    const trimGeo = new THREE.TubeGeometry(aPillarCurve, 18, 0.016, 6, false);
    const trimMesh = new THREE.Mesh(trimGeo, brushedSilverMat);
    bodyGroup.add(trimMesh);
  }

  // 3. Detailed Visible Interior Cockpit (Sponsor Sun-Strip, Red Mirror/Sensor, Full Roll-Cage, Bucket Seat, Wheel & EV Dash)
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

  // Red round interior sensor/mirror visible inside upper windshield (Photo 1!)
  const interiorMirror = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.03, 14),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.2 })
  );
  interiorMirror.rotation.x = Math.PI / 2;
  interiorMirror.position.set(0.08, 1.21, 0.32);
  bodyGroup.add(interiorMirror);

  // Full tubular roll-cage
  const cageMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.75 });
  const mainHoop = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.024, 8, 20, Math.PI), cageMat);
  mainHoop.position.set(0, 0.86, -0.45);
  bodyGroup.add(mainHoop);

  for (const s of [-1, 1]) {
    const frontBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.86, 8), cageMat);
    frontBar.position.set(s * 0.44, 1.1, 0.16);
    frontBar.rotation.x = 0.88;
    const rearBrace = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.75, 8), cageMat);
    rearBrace.position.set(s * 0.36, 1.04, -0.82);
    rearBrace.rotation.x = -0.78;
    bodyGroup.add(frontBar, rearBrace);
  }

  // Racing bucket seat + orange headrest + flat-bottom steering wheel + glowing EV telemetry screen
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.82 });
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.11), seatMat);
  seatBack.position.set(0, 0.92, -0.34);
  seatBack.rotation.x = -0.18;
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.11), orangeTrimMat);
  headrest.position.set(0, 1.22, -0.39);
  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 8, 18), carbonMat);
  steerWheel.position.set(0, 0.95, 0.32);
  steerWheel.rotation.x = 0.34;
  const steerSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.032, 0.02), brushedSilverMat);
  steerSpoke.position.set(0, 0.95, 0.32);
  const dashScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.11),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.4, 1.5, 2.2) })
  );
  dashScreen.position.set(0, 0.96, 0.48);
  dashScreen.rotation.y = Math.PI;
  bodyGroup.add(seatBack, headrest, steerWheel, steerSpoke, dashScreen);

  // 4. Deep Matte-Black Wheel-Well Cavities + Sculpted Wheel Arch Lips
  const wellGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.28, 22);
  const archLipGeo = new THREE.TorusGeometry(0.415, 0.042, 8, 22, Math.PI);
  for (const s of [-1, 1]) {
    for (const zPos of [1.24, -1.16]) {
      const cavity = new THREE.Mesh(wellGeo, deepBlackMat);
      cavity.rotation.z = Math.PI / 2;
      cavity.position.set(s * 0.72, 0.36, zPos);
      const lip = new THREE.Mesh(archLipGeo, carbonMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.set(s * 0.815, 0.35, zPos);
      bodyGroup.add(cavity, lip);
    }
  }

  // 5. Recessed Trapezoidal Front Intake + Bright V/U-Shaped Chrome Trim Frame (Photo 1!)
  const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.19, 0.14), carbonMat);
  grilleRecess.position.set(0, 0.39, 1.98);
  bodyGroup.add(grilleRecess);

  // Continuous polished chrome V/U frame hugging bottom + angled sides of lower intake
  const chromeBottom = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.034, 0.12), chromeMat);
  chromeBottom.position.set(0, 0.3, 2.04);
  bodyGroup.add(chromeBottom);
  for (const s of [-1, 1]) {
    const chromeSide = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.19, 0.12), chromeMat);
    chromeSide.position.set(s * 0.52, 0.38, 2.01);
    chromeSide.rotation.z = -s * 0.32;
    chromeSide.rotation.y = s * 0.28;
    bodyGroup.add(chromeSide);
  }

  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.028, 0.24), carbonMat);
  frontSplitter.position.set(0, 0.25, 1.92);
  bodyGroup.add(frontSplitter);

  // 6. Signature Angled Headlight Pods: Bright-Orange Pinstripe + 3 HDR White LED Halo Rings + Warm-White L-DRL!
  const hdrHaloWhite = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(2.3, 2.45, 2.85),
  });
  const hdrDrlWarm = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(2.15, 1.95, 1.4),
  });
  const projectorLensMat = new THREE.MeshPhysicalMaterial({
    color: 0x111827,
    roughness: 0.04,
    metalness: 0.92,
    clearcoat: 1.0,
  });

  for (const s of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(s * 0.55, 0.61, 1.85);
    hlGroup.rotation.y = s * 0.44;
    hlGroup.rotation.x = -0.34;
    hlGroup.rotation.z = -s * 0.1;

    // Dark recessed almond carbon housing
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.19, 0.07), carbonMat);
    hlGroup.add(pod);

    // Smooth bright-orange pinstripe surround connecting visually into front fender wireframe
    const topPin = new THREE.Mesh(new THREE.BoxGeometry(0.53, 0.02, 0.082), orangeTrimMat);
    topPin.position.y = 0.098;
    const botPin = new THREE.Mesh(new THREE.BoxGeometry(0.53, 0.02, 0.082), orangeTrimMat);
    botPin.position.y = -0.098;
    const outerPin = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.21, 0.082), orangeTrimMat);
    outerPin.position.x = s * 0.255;
    const innerPin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.18, 0.082), orangeTrimMat);
    innerPin.position.x = -s * 0.255;
    hlGroup.add(topPin, botPin, outerPin, innerPin);

    // 3 diagonally stepped bright-white HDR glowing LED halo rings + internal glass projector spheres
    for (const idx of [-1, 0, 1]) {
      const xOff = idx * 0.142;
      const yOff = 0.015 + idx * s * 0.014;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 10, 6), hdrHaloWhite);
      halo.position.set(xOff, yOff, 0.042);
      const proj = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), projectorLensMat);
      proj.position.set(xOff, yOff, 0.028);
      hlGroup.add(halo, proj);
    }

    // Continuous glowing warm-white L-shaped DRL light guide along lower + outer pod edge (Photo 1!)
    const drlBottom = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.017, 0.025), hdrDrlWarm);
    drlBottom.position.set(0, -0.064, 0.044);
    const drlOuter = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.125, 0.025), hdrDrlWarm);
    drlOuter.position.set(s * 0.215, -0.008, 0.044);
    hlGroup.add(drlBottom, drlOuter);

    bodyGroup.add(hlGroup);
  }

  // 7. Articulated Single Windshield Wiper, Flush Horizontal Door Handles, Sculpted Mirrors, Antenna & Kill-Switch
  const wiperPivot = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.03, 8), carbonMat);
  wiperPivot.position.set(-0.22, 0.94, 0.94);
  const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.02, 0.024), carbonMat);
  wiperArm.position.set(0.06, 0.955, 0.93);
  wiperArm.rotation.z = 0.08;
  bodyGroup.add(wiperPivot, wiperArm);

  // Flush black horizontal door handles on both doors (Photo 2!)
  for (const s of [-1, 1]) {
    const handleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.055, 0.18), deepBlackMat);
    handleRecess.position.set(s * 0.84, 0.82, -0.18);
    const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.028, 0.15), carbonMat);
    handleBar.position.set(s * 0.85, 0.82, -0.18);
    bodyGroup.add(handleRecess, handleBar);

    // Slender aerodynamic A-pillar carbon side mirrors with reflective glass face
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.028, 0.044), carbonMat);
    stalk.position.set(s * 0.84, 0.96, 0.64);
    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.088, 0.11), carbonMat);
    mirrorCap.position.set(s * 0.94, 0.99, 0.62);
    const mirrorFace = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.068), chromeMat);
    mirrorFace.position.set(s * 0.94, 0.99, 0.564);
    mirrorFace.rotation.y = Math.PI;
    bodyGroup.add(stalk, mirrorCap, mirrorFace);
  }

  // Roof whip antenna + base
  const antBase = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.038, 0.028, 10), carbonMat);
  antBase.position.set(0, 1.4, -0.24);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.36, 6), carbonMat);
  antenna.position.set(0, 1.58, -0.26);
  antenna.rotation.x = -0.14;
  bodyGroup.add(antBase, antenna);

  // Red mushroom emergency kill-switch button atop left rear fender (Photo 2!)
  const killBase = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.022, 12), carbonMat);
  killBase.position.set(-0.67, 0.92, -1.16);
  const killBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.044, 0.034, 0.052, 14),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.24, metalness: 0.15 })
  );
  killBtn.position.set(-0.67, 0.955, -1.16);
  bodyGroup.add(killBase, killBtn);

  // 8. Concave Kammback Rear Diffuser Fins + Thin Continuous Rear LED Tail Strip + ERS Neon Bar
  for (const fx of [-0.42, -0.16, 0.16, 0.42]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.17, 0.24), carbonMat);
    fin.position.set(fx, 0.34, -1.94);
    bodyGroup.add(fin);
  }

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const ersGlow: THREE.Mesh[] = [];
  // Sleek thin LED tail bar under fastback ducktail overhang (Photo 2!)
  const centerTailMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(0.8, 0.07, 0.06),
  });
  brakeLights.push(centerTailMat);
  const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.048, 0.055), centerTailMat);
  tailStrip.position.set(0, 0.72, -2.05);
  bodyGroup.add(tailStrip);

  for (const s of [-1, 1]) {
    const podMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(0.95, 0.08, 0.06),
    });
    brakeLights.push(podMat);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.072, 0.06), podMat);
    tl.position.set(s * 0.42, 0.72, -2.04);
    bodyGroup.add(tl);
  }

  const ersBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.74, 0.052, 0.08),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.1, 2.2, 1.9) })
  );
  ersBar.position.set(0, 0.46, -2.04);
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  // 9. Exact Photo-Faithful Mismatched Front & Rear Wheels!
  // Front: Ultra-slender 5-spoke matte-black lightweight alloy + drilled steel brake rotor + caliper
  const frontWheelStyle: WheelStyle = {
    spokeCount: 5,
    spokeWidth: 0.028,
    rimColor: 0x161920,
    rimMetalness: 0.42,
    rimRoughness: 0.56,
    hubCapColor: 0x262a33,
    hubCapRadius: 0.075,
    hasBrakeDisc: true,
    caliperColor: 0xff5a00,
  };
  // Rear: Bold 6-spoke bright brushed-silver alloy + HUGE vivid orange-red electric hub-motor stator plate + 6 lug bolts!
  const rearWheelStyle: WheelStyle = {
    spokeCount: 6,
    spokeWidth: 0.056,
    rimColor: 0xeaf0f6,
    rimMetalness: 0.94,
    rimRoughness: 0.14,
    hubCapColor: 0xff3b00,
    hubCapRadius: 0.215,
    isRearHubMotor: true,
    hasBrakeDisc: false,
  };

  const r = 0.34;
  const w = 0.23;
  const frontZ = 1.24;
  const rearZ = -1.16;
  const hx = 0.835;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-hx, r, frontZ);
  const frontLeftWheel = buildRealisticWheel(r, w, frontWheelStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(hx, r, frontZ);
  const frontRightWheel = buildRealisticWheel(r, w, frontWheelStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildRealisticWheel(r + 0.015, w + 0.032, rearWheelStyle);
  rearLeftWheel.position.set(-hx, r + 0.015, rearZ);

  const rearRightWheel = buildRealisticWheel(r + 0.015, w + 0.032, rearWheelStyle);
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

/**
 * Upgraded sculpted lofted 3D models for Alya Aero Prototype, Maraş Drift GT & Toros Hyper-EV
 * with HDR emissive LEDs (for UnrealBloomPass) and realistic radial tire treads!
 */
function buildAdditionalEvCar(vehicleId: Exclude<VehicleId, 'ksu20'>): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.4, 4.75);

  const carbonMat = new THREE.MeshStandardMaterial({
    map: makeCarbonTexture(5, 5),
    roughness: 0.34,
    metalness: 0.42,
    envMapIntensity: 1.35,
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
    roughness: 0.14,
    metalness: 0.44,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.85,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: cfg.accent,
    emissive: cfg.accent,
    emissiveIntensity: 0.55,
    roughness: 0.24,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x08101b,
    roughness: 0.04,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 2.2,
  });

  const stations: LoftStation[] = [
    { z: -2.1, yBot: 0.32, yBelt: 0.68, yTop: 0.76, wBot: cfg.wide * 0.85, wBelt: cfg.wide * 0.94, wTop: 0.66 },
    { z: -1.5, yBot: 0.22, yBelt: 0.86, yTop: 1.02, wBot: cfg.wide * 0.96, wBelt: cfg.wide, wTop: 0.62 },
    { z: -0.6, yBot: 0.21, yBelt: 0.9, yTop: cfg.low, wBot: cfg.wide * 0.98, wBelt: cfg.wide, wTop: 0.54 },
    { z: 0.25, yBot: 0.21, yBelt: 0.88, yTop: cfg.low - 0.04, wBot: cfg.wide * 0.96, wBelt: cfg.wide * 0.98, wTop: 0.54 },
    { z: 0.92, yBot: 0.21, yBelt: 0.8, yTop: 0.9, wBot: cfg.wide * 0.94, wBelt: cfg.wide * 0.98, wTop: 0.66 },
    { z: 1.68, yBot: 0.22, yBelt: 0.64, yTop: 0.72, wBot: cfg.wide * 0.84, wBelt: cfg.wide * 0.88, wTop: 0.6 },
    { z: 2.12, yBot: 0.26, yBelt: 0.44, yTop: 0.48, wBot: cfg.wide * 0.62, wBelt: cfg.wide * 0.66, wTop: 0.42 },
  ];

  const shell = new THREE.Mesh(buildLoftedCarShell(stations), bodyMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  bodyGroup.add(shell);

  const canopy = new THREE.Mesh(
    buildLoftedCarShell([
      { z: -1.15, yBot: 0.86, yBelt: 0.96, yTop: 1.12, wBot: 0.68, wBelt: 0.64, wTop: 0.44 },
      { z: -0.35, yBot: 0.9, yBelt: 1.08, yTop: cfg.low + 0.01, wBot: 0.72, wBelt: 0.68, wTop: 0.46 },
      { z: 0.65, yBot: 0.84, yBelt: 0.92, yTop: 0.98, wBot: 0.68, wBelt: 0.64, wTop: 0.48 },
    ]),
    glassMat
  );
  canopy.position.y = 0.015;
  bodyGroup.add(canopy);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 3.8), accentMat);
  stripe.position.set(0, 0.76, 0.1);
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(cfg.wide * 1.85, 0.04, 0.34), carbonMat);
  splitter.position.set(0, 0.22, 1.98);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(cfg.wide * 2.02, 0.06, 0.36), carbonMat);
  wing.position.set(0, 1.18, -1.96);
  wing.rotation.x = 0.12;
  bodyGroup.add(stripe, splitter, wing);

  for (const s of [-1, 1]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.42, 0.24), carbonMat);
    pylon.position.set(s * 0.56, 0.94, -1.94);
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.42), accentMat);
    endplate.position.set(s * cfg.wide * 1.01, 1.18, -1.96);
    bodyGroup.add(pylon, endplate);
  }

  // HDR glowing front LED signature bar
  const frontLedColor =
    vehicleId === 'toros'
      ? new THREE.Color().setRGB(0.6, 2.4, 1.1)
      : new THREE.Color().setRGB(2.2, 2.35, 2.65);
  const frontLed = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.wide * 1.45, 0.06, 0.07),
    new THREE.MeshBasicMaterial({ color: frontLedColor })
  );
  frontLed.position.set(0, 0.52, 2.08);
  bodyGroup.add(frontLed);

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const blMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.85, 0.07, 0.06) });
  brakeLights.push(blMat);
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(cfg.wide * 1.65, 0.08, 0.06), blMat);
  rearBar.position.set(0, 0.68, -2.1);
  bodyGroup.add(rearBar);

  const ersGlow: THREE.Mesh[] = [];
  const ersBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.07, 0.08),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.accent).multiplyScalar(2.2) })
  );
  ersBar.position.set(0, 0.36, -2.1);
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  const wheelStyle: WheelStyle = {
    spokeCount: 6,
    spokeWidth: 0.052,
    rimColor: cfg.rim,
    rimMetalness: 0.88,
    rimRoughness: 0.18,
    hubCapColor: cfg.accent,
    hubCapRadius: 0.11,
    hasBrakeDisc: true,
    caliperColor: cfg.accent,
  };

  const r = 0.35;
  const w = 0.26;
  const hx = cfg.wide + 0.02;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-hx, r, 1.32);
  const frontLeftWheel = buildRealisticWheel(r, w, wheelStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(hx, r, 1.32);
  const frontRightWheel = buildRealisticWheel(r, w, wheelStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildRealisticWheel(r + 0.012, w + 0.03, wheelStyle);
  rearLeftWheel.position.set(-hx, r + 0.012, -1.28);

  const rearRightWheel = buildRealisticWheel(r + 0.012, w + 0.03, wheelStyle);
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
