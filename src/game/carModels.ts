import * as THREE from 'three';

import {
  makeCarbonTexture,
  makeContactShadowTexture,
  makeKsu20UnifiedBodyTexture,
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
  rimColor: number;
  rimMetalness: number;
  rimRoughness: number;
  hubCapColor: number;
  hubCapRadius: number;
  hasBrakeDisc: boolean;
  caliperColor?: number;
}

/**
 * Generates a smooth, organically curved 3D automotive body shell from longitudinal stations
 * with outward-facing normals, closed front/rear caps, and unified wrap UV coordinates:
 *   u in [0..1] (rear -> front), v in [0..1] (left sill -> centerline crown -> right sill)
 */
function buildLoftedCarShell(stations: LoftStation[]): THREE.BufferGeometry {
  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  const zSpan = Math.max(0.01, zMax - zMin);

  // 13 profile angles around upper/side hull from left-bottom (0) -> top-center (6) -> right-bottom (12)
  const ringPts = 13;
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

      if (j <= 3) {
        // Left lower flank curving outward from sill to shoulder beltline
        const t = j / 3;
        const bulge = Math.sin(t * Math.PI * 0.5);
        x = -(st.wBot + (st.wBelt - st.wBot) * bulge);
        y = st.yBot + (st.yBelt - st.yBot) * t;
      } else if (j <= 6) {
        // Left upper greenhouse / hood curving smoothly inward to centerline crown (tumblehome!)
        const t = (j - 3) / 3;
        const ang = t * Math.PI * 0.5;
        x = -(st.wBelt * Math.cos(ang) + st.wTop * (1 - Math.cos(ang)) * 0.15) * (1 - t * 0.999);
        if (j === 6) x = 0;
        else {
          // Smooth superellipse transition from shoulder to crown
          const c = Math.cos(ang);
          const s = Math.sin(ang);
          x = -(st.wTop + (st.wBelt - st.wTop) * Math.pow(c, 0.85)) * (j === 6 ? 0 : Math.cos(ang * 0.85));
          // Cleanly interpolate X from -wBelt (t=0) through -wTop (t=0.55) to 0 (t=1)
          const invT = 1 - t;
          x = -(invT * invT * st.wBelt + 2 * invT * t * st.wTop);
          y = st.yBelt + (st.yTop - st.yBelt) * Math.pow(s, 0.82);
        }
        if (j === 6) y = st.yTop;
      } else if (j <= 9) {
        // Right upper greenhouse / hood descending symmetrically from crown to right beltline
        const t = (9 - j) / 3;
        const ang = t * Math.PI * 0.5;
        const s = Math.sin(ang);
        const invT = 1 - t;
        x = invT * invT * st.wBelt + 2 * invT * t * st.wTop;
        y = st.yBelt + (st.yTop - st.yBelt) * Math.pow(s, 0.82);
      } else {
        // Right lower flank descending from beltline to right sill
        const t = (12 - j) / 3;
        const bulge = Math.sin(t * Math.PI * 0.5);
        x = st.wBot + (st.wBelt - st.wBot) * bulge;
        y = st.yBot + (st.yBelt - st.yBot) * t;
      }

      positions.push(x, y, st.z);
      uvs.push(u, v);
    }
  }

  // Stitch side + top quads with mathematically verified outward winding
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < ringPts - 1; j++) {
      const a = i * ringPts + j;
      const b = i * ringPts + (j + 1);
      const c = (i + 1) * ringPts + j;
      const d = (i + 1) * ringPts + (j + 1);
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
    // Flat underbody floor closing bottom between left sill (0) and right sill (ringPts-1)
    const lb0 = i * ringPts;
    const rb0 = i * ringPts + (ringPts - 1);
    const lb1 = (i + 1) * ringPts;
    const rb1 = (i + 1) * ringPts + (ringPts - 1);
    indices.push(lb0, rb0, lb1);
    indices.push(rb0, rb1, lb1);
  }

  // Close rear cap (station 0, outward normal -Z)
  const rearCenterIdx = positions.length / 3;
  const st0 = stations[0];
  positions.push(0, (st0.yBot + st0.yTop) * 0.5, st0.z);
  uvs.push(0, 0.5);
  for (let j = 0; j < ringPts - 1; j++) {
    indices.push(rearCenterIdx, j, j + 1);
  }
  indices.push(rearCenterIdx, ringPts - 1, 0);

  // Close front nose cap (last station, outward normal +Z)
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

  // Contoured radial rubber tire (tread + rounded sidewalls)
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.84, metalness: 0.06 });
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  group.add(tire);

  // Rounded tire shoulder bevels
  const shoulderGeo = new THREE.TorusGeometry(radius - 0.035, 0.038, 10, 28);
  for (const side of [-1, 1]) {
    const sh = new THREE.Mesh(shoulderGeo, tireMat);
    sh.rotation.y = Math.PI / 2;
    sh.position.x = side * (width * 0.44);
    group.add(sh);
  }

  // Deep inner dark alloy barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width + 0.01, 24),
    new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.6, metalness: 0.5 })
  );
  barrel.rotation.z = Math.PI / 2;
  group.add(barrel);

  const rimMat = new THREE.MeshStandardMaterial({
    color: style.rimColor,
    metalness: style.rimMetalness,
    roughness: style.rimRoughness,
  });

  for (const side of [-1, 1]) {
    // Machined rim outer lip
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.71, 0.025, 10, 28), rimMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * (width * 0.46);
    group.add(lip);

    // Sculpted spokes
    for (let i = 0; i < style.spokeCount; i++) {
      const ang = (Math.PI * 2 * i) / style.spokeCount;
      const spokeW = style.spokeCount === 5 ? 0.032 : 0.056;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, radius * 0.67, spokeW),
        rimMat
      );
      spoke.position.set(
        side * (width * 0.44),
        Math.cos(ang) * radius * 0.34,
        Math.sin(ang) * radius * 0.34
      );
      spoke.rotation.x = ang;
      group.add(spoke);
    }

    // Center hub / Electric Hub-Motor Housing
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.05, 22),
      new THREE.MeshStandardMaterial({
        color: style.hubCapColor,
        metalness: 0.45,
        roughness: 0.32,
      })
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.x = side * (width * 0.31);
    group.add(hub);

    // Center metallic hub ring + axle bolt
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(style.hubCapRadius * 0.42, 0.012, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xdbe2ea, metalness: 0.92, roughness: 0.18 })
    );
    ring.rotation.y = Math.PI / 2;
    ring.position.x = side * (width * 0.45);
    group.add(ring);
  }

  // Visible metallic brake rotor + performance brake caliper inside front wheels
  if (style.hasBrakeDisc) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.028, 22),
      new THREE.MeshStandardMaterial({ color: 0xb0b8c4, metalness: 0.92, roughness: 0.25 })
    );
    disc.rotation.z = Math.PI / 2;
    group.add(disc);

    if (style.caliperColor !== undefined) {
      const caliper = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 0.13, 0.09),
        new THREE.MeshStandardMaterial({ color: style.caliperColor, roughness: 0.35, metalness: 0.4 })
      );
      caliper.position.set(0, 0.04, -radius * 0.36);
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
      opacity: 0.85,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);
}

/**
 * Next-Gen Photorealistic Procedural KSÜ Elektromobil #20 Hero Coupe:
 * - 14-station sculpted aerodynamic teardrop coupe shell with unified 1024x1024 wrap livery
 * - Real clearcoat PBR reflections (envMapIntensity = 1.65)
 * - Recessed dark tinted glass cabin revealing racing seat, steering wheel, roll bar & EV dash
 * - Sculpted orange-framed triple-ring LED halo headlights with internal projector lenses
 * - Chrome lower front grille lip, carbon rear diffuser fins, single wiper, mirrors, antenna, kill-switch
 * - Distinct Front (5-spoke matte black + rotor + caliper) & Rear (6-spoke silver + bright orange hub-motor) wheels
 */
function buildKsu20HeroCar(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.25, 4.55);

  const bodyTex = makeKsu20UnifiedBodyTexture();
  const carbonTex = makeCarbonTexture(4, 4);

  const shellMat = new THREE.MeshPhysicalMaterial({
    map: bodyTex,
    roughness: 0.14,
    metalness: 0.28,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.65,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    roughness: 0.42,
    metalness: 0.35,
    envMapIntensity: 1.1,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.96,
    roughness: 0.08,
    envMapIntensity: 2.0,
  });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xff5a00,
    emissive: 0x6b2200,
    emissiveIntensity: 0.32,
    roughness: 0.26,
    metalness: 0.2,
  });
  const tintedGlass = new THREE.MeshPhysicalMaterial({
    color: 0x09101a,
    roughness: 0.05,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.72,
    envMapIntensity: 2.1,
  });

  // 1. Sculpted Teardrop Coupe Loft Stations (exact silhouette of reference Photos 1 & 2!)
  const stations: LoftStation[] = [
    { z: -2.02, yBot: 0.34, yBelt: 0.58, yTop: 0.68, wBot: 0.58, wBelt: 0.64, wTop: 0.46 },
    { z: -1.82, yBot: 0.27, yBelt: 0.74, yTop: 0.86, wBot: 0.68, wBelt: 0.77, wTop: 0.54 },
    { z: -1.42, yBot: 0.23, yBelt: 0.88, yTop: 1.1, wBot: 0.76, wBelt: 0.84, wTop: 0.58 },
    { z: -0.95, yBot: 0.22, yBelt: 0.94, yTop: 1.3, wBot: 0.79, wBelt: 0.85, wTop: 0.56 },
    { z: -0.45, yBot: 0.22, yBelt: 0.96, yTop: 1.4, wBot: 0.8, wBelt: 0.84, wTop: 0.54 },
    { z: 0.05, yBot: 0.22, yBelt: 0.95, yTop: 1.38, wBot: 0.79, wBelt: 0.83, wTop: 0.53 },
    { z: 0.48, yBot: 0.22, yBelt: 0.92, yTop: 1.24, wBot: 0.78, wBelt: 0.82, wTop: 0.55 },
    { z: 0.88, yBot: 0.22, yBelt: 0.86, yTop: 1.0, wBot: 0.77, wBelt: 0.83, wTop: 0.6 },
    { z: 1.28, yBot: 0.22, yBelt: 0.8, yTop: 0.89, wBot: 0.76, wBelt: 0.82, wTop: 0.62 },
    { z: 1.66, yBot: 0.24, yBelt: 0.68, yTop: 0.75, wBot: 0.68, wBelt: 0.75, wTop: 0.54 },
    { z: 1.94, yBot: 0.28, yBelt: 0.52, yTop: 0.58, wBot: 0.54, wBelt: 0.6, wTop: 0.42 },
    { z: 2.08, yBot: 0.34, yBelt: 0.43, yTop: 0.46, wBot: 0.38, wBelt: 0.42, wTop: 0.28 },
  ];

  const shellMesh = new THREE.Mesh(buildLoftedCarShell(stations), shellMat);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  bodyGroup.add(shellMesh);

  // 2. Curved Panoramic Glass Canopy (Windshield + Side Windows + Fastback Glass)
  const canopyStations: LoftStation[] = [
    { z: -1.48, yBot: 0.84, yBelt: 0.92, yTop: 1.07, wBot: 0.64, wBelt: 0.62, wTop: 0.44 },
    { z: -0.92, yBot: 0.91, yBelt: 1.04, yTop: 1.29, wBot: 0.74, wBelt: 0.71, wTop: 0.48 },
    { z: -0.35, yBot: 0.93, yBelt: 1.12, yTop: 1.39, wBot: 0.76, wBelt: 0.72, wTop: 0.48 },
    { z: 0.22, yBot: 0.92, yBelt: 1.08, yTop: 1.33, wBot: 0.75, wBelt: 0.71, wTop: 0.48 },
    { z: 0.78, yBot: 0.88, yBelt: 0.96, yTop: 1.04, wBot: 0.72, wBelt: 0.68, wTop: 0.5 },
  ];
  const canopyMesh = new THREE.Mesh(buildLoftedCarShell(canopyStations), tintedGlass);
  canopyMesh.position.y = 0.015;
  bodyGroup.add(canopyMesh);

  // 3. Visible Interior Cockpit (Racing Bucket Seat + Steering Wheel + Roll Bar + Glowing EV Dash!)
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.8 });
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.12), seatMat);
  seatBack.position.set(0, 0.92, -0.34);
  seatBack.rotation.x = -0.18;
  const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.11), orangeMat);
  headrest.position.set(0, 1.22, -0.39);
  const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 18), carbonMat);
  steerWheel.position.set(0, 0.95, 0.32);
  steerWheel.rotation.x = 0.35;
  const dashScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.12),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  dashScreen.position.set(0, 0.96, 0.48);
  dashScreen.rotation.y = Math.PI;
  const rollBar = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.026, 8, 18, Math.PI), carbonMat);
  rollBar.position.set(0, 0.86, -0.45);
  bodyGroup.add(seatBack, headrest, steerWheel, dashScreen, rollBar);

  // 4. Sculpted Dark Wheel-Well Arch Liners
  const archGeo = new THREE.TorusGeometry(0.41, 0.055, 8, 18, Math.PI);
  for (const s of [-1, 1]) {
    for (const zPos of [1.24, -1.16]) {
      const arch = new THREE.Mesh(archGeo, carbonMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(s * 0.8, 0.35, zPos);
      bodyGroup.add(arch);
    }
  }

  // 5. Front Lower Honeycomb Air Intake + Bright Silver Chrome Trim Lip
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.2, 0.12), carbonMat);
  grille.position.set(0, 0.36, 1.98);
  const chromeLip = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.042, 0.15), chromeMat);
  chromeLip.position.set(0, 0.27, 2.02);
  const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.035, 0.26), carbonMat);
  frontSplitter.position.set(0, 0.23, 1.94);
  bodyGroup.add(grille, chromeLip, frontSplitter);

  // 6. Signature Orange-Surrounded TRIPLE-RING White LED Halo Headlights + Projector Lenses!
  const ledWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const drlGlow = new THREE.MeshBasicMaterial({ color: 0xfff3c4 });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: 0x1e293b, roughness: 0.05, metalness: 0.9, clearcoat: 1 });

  for (const s of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(s * 0.56, 0.62, 1.84);
    hlGroup.rotation.y = s * 0.42;
    hlGroup.rotation.x = -0.32;

    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.19, 0.07), carbonMat);
    hlGroup.add(pod);

    // Bright orange outline frame
    const topB = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.025, 0.085), orangeMat);
    topB.position.y = 0.098;
    const botB = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.025, 0.085), orangeMat);
    botB.position.y = -0.098;
    const outB = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.21, 0.085), orangeMat);
    outB.position.x = s * 0.25;
    hlGroup.add(topB, botB, outB);

    // 3 glowing white hexagonal halo rings + inner projector glass sphere
    for (const idx of [-1, 0, 1]) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.012, 8, 6), ledWhite);
      halo.position.set(idx * 0.136, 0.012, 0.042);
      const proj = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), lensMat);
      proj.position.set(idx * 0.136, 0.012, 0.028);
      hlGroup.add(halo, proj);
    }

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.016, 0.025), drlGlow);
    drl.position.set(0, -0.062, 0.045);
    hlGroup.add(drl);

    bodyGroup.add(hlGroup);
  }

  // 7. Single Wiper, Carbon Side Mirrors, Roof Whip Antenna & Red Emergency Kill Switch
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.024, 0.028), carbonMat);
  wiper.position.set(0.06, 0.94, 0.92);
  wiper.rotation.z = 0.09;
  bodyGroup.add(wiper);

  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.045), carbonMat);
    stalk.position.set(s * 0.85, 0.96, 0.62);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.095, 0.11), carbonMat);
    cap.position.set(s * 0.95, 0.99, 0.6);
    bodyGroup.add(stalk, cap);
  }

  const antBase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 0.03, 8), carbonMat);
  antBase.position.set(0, 1.4, -0.24);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.012, 0.38, 6), carbonMat);
  antenna.position.set(0, 1.59, -0.26);
  antenna.rotation.x = -0.14;
  bodyGroup.add(antBase, antenna);

  const killBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.032, 0.055, 12),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25 })
  );
  killBtn.position.set(-0.68, 0.94, -1.14);
  bodyGroup.add(killBtn);

  // 8. Rear Diffuser Fins + LED Tail Light Signature + ERS Neon Bar
  for (const fx of [-0.42, -0.18, 0.18, 0.42]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.24), carbonMat);
    fin.position.set(fx, 0.3, -1.92);
    bodyGroup.add(fin);
  }

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const ersGlow: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const blMat = new THREE.MeshBasicMaterial({ color: 0xaa1111 });
    brakeLights.push(blMat);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.06), blMat);
    tl.position.set(s * 0.38, 0.66, -2.01);
    bodyGroup.add(tl);
  }
  const ersBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.055, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x00f5d4 })
  );
  ersBar.position.set(0, 0.42, -2.0);
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  // 9. Distinct Front (5-spoke matte black + rotor + caliper) & Rear (6-spoke silver + orange hub-motor) Wheels!
  const frontWheelStyle: WheelStyle = {
    spokeCount: 5,
    rimColor: 0x161920,
    rimMetalness: 0.42,
    rimRoughness: 0.58,
    hubCapColor: 0x262a33,
    hubCapRadius: 0.075,
    hasBrakeDisc: true,
    caliperColor: 0xff5a00,
  };
  const rearWheelStyle: WheelStyle = {
    spokeCount: 6,
    rimColor: 0xe2e8f0,
    rimMetalness: 0.92,
    rimRoughness: 0.14,
    hubCapColor: 0xe63900,
    hubCapRadius: 0.19,
    hasBrakeDisc: false,
  };

  const r = 0.34;
  const w = 0.23;
  const frontZ = 1.24;
  const rearZ = -1.16;
  const hx = 0.83;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-hx, r, frontZ);
  const frontLeftWheel = buildRealisticWheel(r, w, frontWheelStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(hx, r, frontZ);
  const frontRightWheel = buildRealisticWheel(r, w, frontWheelStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildRealisticWheel(r + 0.015, w + 0.03, rearWheelStyle);
  rearLeftWheel.position.set(-hx, r + 0.015, rearZ);

  const rearRightWheel = buildRealisticWheel(r + 0.015, w + 0.03, rearWheelStyle);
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
 * Upgraded sculpted lofted 3D models for Alya Aero Prototype, Maraş Drift GT & Toros Hyper-EV!
 */
function buildAdditionalEvCar(vehicleId: Exclude<VehicleId, 'ksu20'>): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  addContactShadow(root, 2.4, 4.75);

  const carbonMat = new THREE.MeshStandardMaterial({
    map: makeCarbonTexture(5, 5),
    roughness: 0.35,
    metalness: 0.4,
    envMapIntensity: 1.3,
  });

  const cfg =
    vehicleId === 'alya'
      ? { color: 0x161e2e, accent: 0x00e5ff, rim: 0x00d9be, useCarbon: true, wide: 0.86, low: 1.24 }
      : vehicleId === 'maras'
      ? { color: 0xb91c1c, accent: 0xfbbf24, rim: 0xf8fafc, useCarbon: false, wide: 0.94, low: 1.34 }
      : { color: 0xe2e8f0, accent: 0x22c55e, rim: 0x111827, useCarbon: false, wide: 0.9, low: 1.28 };

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: cfg.color,
    map: cfg.useCarbon ? makeCarbonTexture(6, 6) : undefined,
    roughness: 0.16,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.7,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: cfg.accent,
    emissive: cfg.accent,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x09101a,
    roughness: 0.05,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.78,
    envMapIntensity: 2.0,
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

  // Tinted canopy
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

  // Racing hood & roof stripe + front splitter + rear carbon wing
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

  // Full-width aggressive front LED signature bar
  const frontLed = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.wide * 1.45, 0.065, 0.07),
    new THREE.MeshBasicMaterial({ color: vehicleId === 'toros' ? 0x86efac : 0xf8fafc })
  );
  frontLed.position.set(0, 0.52, 2.08);
  bodyGroup.add(frontLed);

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const blMat = new THREE.MeshBasicMaterial({ color: 0xaa1111 });
  brakeLights.push(blMat);
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(cfg.wide * 1.65, 0.085, 0.06), blMat);
  rearBar.position.set(0, 0.68, -2.1);
  bodyGroup.add(rearBar);

  const ersGlow: THREE.Mesh[] = [];
  const ersBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 0.075, 0.08),
    new THREE.MeshBasicMaterial({ color: cfg.accent })
  );
  ersBar.position.set(0, 0.36, -2.1);
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  const wheelStyle: WheelStyle = {
    spokeCount: 6,
    rimColor: cfg.rim,
    rimMetalness: 0.85,
    rimRoughness: 0.2,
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
