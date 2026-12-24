import * as THREE from 'three';

import { makeKsu20HoodTexture, makeKsu20SideTexture } from './textures';
import { CarVisualRig, VehicleId } from './types';

interface WheelStyle {
  spokeCount: number;
  rimColor: number;
  rimMetalness: number;
  rimRoughness: number;
  hubCapColor: number;
  hubCapRadius: number;
  hasBrakeDisc: boolean;
}

function buildWheelMesh(radius: number, width: number, style: WheelStyle): THREE.Group {
  const group = new THREE.Group();

  // Rubber tire
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.85, metalness: 0.05 });
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 24), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  group.add(tire);

  // Outer rim barrel
  const rimMat = new THREE.MeshStandardMaterial({
    color: style.rimColor,
    metalness: style.rimMetalness,
    roughness: style.rimRoughness,
  });
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, width + 0.015, 20),
    new THREE.MeshStandardMaterial({ color: 0x0d1015, roughness: 0.7 })
  );
  barrel.rotation.z = Math.PI / 2;
  group.add(barrel);

  // Rim outer ring lip on both sides
  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.7, 0.024, 8, 22), rimMat);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * (width * 0.48);
    group.add(lip);

    // Spokes
    for (let i = 0; i < style.spokeCount; i++) {
      const ang = (Math.PI * 2 * i) / style.spokeCount;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.025, radius * 0.66, style.spokeCount === 5 ? 0.035 : 0.055),
        rimMat
      );
      spoke.position.set(
        side * (width * 0.46),
        Math.cos(ang) * radius * 0.34,
        Math.sin(ang) * radius * 0.34
      );
      spoke.rotation.x = ang;
      group.add(spoke);
    }

    // Hub / Electric Hub-Motor Cap (prominent orange-red on KSU #20 rear wheels!)
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(style.hubCapRadius, style.hubCapRadius, 0.04, 18),
      new THREE.MeshStandardMaterial({
        color: style.hubCapColor,
        metalness: 0.45,
        roughness: 0.35,
      })
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.x = side * (width * 0.34);
    group.add(hub);

    // Center axle nut
    const nut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 })
    );
    nut.rotation.z = Math.PI / 2;
    nut.position.x = side * (width * 0.46);
    group.add(nut);
  }

  // Metallic ventilated brake disc inside front wheels
  if (style.hasBrakeDisc) {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.46, radius * 0.46, 0.03, 18),
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.9, roughness: 0.3 })
    );
    disc.rotation.z = Math.PI / 2;
    group.add(disc);
  }

  return group;
}

/**
 * Builds the iconic KSÜ Elektromobil #20 Hero Car faithful to both reference photos:
 * - Sculpted aerodynamic teardrop coupe body (glossy obsidian black)
 * - White #20 hood plate + red-white TEKNOFEST/TÜBİTAK sticker + orange fender lines
 * - Shattered orange & silver polygon side/rear mosaic + 'brt' sill badge
 * - Orange-trimmed triple-ring white LED halo headlights + silver lower intake chrome lip
 * - Single windshield wiper, slender black side mirrors, roof whip antenna, red kill-switch
 * - Front: matte black 5-spoke thin rims + brake discs | Rear: bright silver 6-spoke rims + orange-red hub motor
 */
function buildKsu20HeroCar(): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const glossyBlack = new THREE.MeshPhysicalMaterial({
    color: 0x0a0d14,
    roughness: 0.14,
    metalness: 0.38,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.72, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.94, roughness: 0.12 });
  const orangeMat = new THREE.MeshStandardMaterial({
    color: 0xff5a00,
    emissive: 0x5c1d00,
    emissiveIntensity: 0.25,
    roughness: 0.32,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.88,
  });

  // 1. Sculpted Teardrop Side-Profile Extrusion (local +Z = front, -Z = rear!)
  // Profile coordinates: x = Z (-2.05 rear .. +2.05 front), y = height (0.24 .. 1.38)
  const profile = new THREE.Shape();
  profile.moveTo(-1.82, 0.3); // Rear lower diffuser bottom
  profile.lineTo(1.72, 0.28); // Flat aero underbody to front splitter
  profile.quadraticCurveTo(2.08, 0.34, 2.02, 0.56); // Low rounded nose tip
  profile.bezierCurveTo(1.88, 0.76, 1.38, 0.88, 0.92, 0.96); // Smooth sloped hood
  profile.bezierCurveTo(0.45, 1.24, 0.12, 1.38, -0.34, 1.37); // Raked windshield -> domed cabin roof
  profile.bezierCurveTo(-0.88, 1.36, -1.48, 1.06, -1.98, 0.72); // Sleek fastback tail drop
  profile.quadraticCurveTo(-2.02, 0.52, -1.82, 0.3); // Truncated Kammback undercut

  const bodyWidth = 1.46;
  const shellGeo = new THREE.ExtrudeGeometry(profile, {
    depth: bodyWidth,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.1,
    bevelSegments: 4,
    curveSegments: 18,
  });
  // Rotate so profile X maps to +Z (front) and extrusion depth centers on X axis
  shellGeo.translate(0, 0, -bodyWidth * 0.5);
  shellGeo.rotateY(-Math.PI / 2);

  const shellMesh = new THREE.Mesh(shellGeo, glossyBlack);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  bodyGroup.add(shellMesh);

  // 2. Hood Livery Decal Panel (#20 white plate + TEKNOFEST sticker + orange lines)
  const hoodTex = makeKsu20HoodTexture();
  const hoodPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 1.18),
    new THREE.MeshStandardMaterial({ map: hoodTex, roughness: 0.22, metalness: 0.25 })
  );
  hoodPlane.position.set(0, 0.835, 1.33);
  hoodPlane.rotation.x = -Math.PI / 2 + 0.255;
  bodyGroup.add(hoodPlane);

  // 3. Left & Right Side Livery Panels (orange wireframe + silver/orange mosaic + 'brt')
  const sideTexL = makeKsu20SideTexture(false);
  const sideTexR = makeKsu20SideTexture(true);
  const sideMatL = new THREE.MeshStandardMaterial({ map: sideTexL, roughness: 0.22, metalness: 0.3 });
  const sideMatR = new THREE.MeshStandardMaterial({ map: sideTexR, roughness: 0.22, metalness: 0.3 });

  const sidePanelGeo = new THREE.PlaneGeometry(3.4, 0.76);
  const leftPanel = new THREE.Mesh(sidePanelGeo, sideMatL);
  leftPanel.position.set(-bodyWidth * 0.5 - 0.105, 0.66, -0.05);
  leftPanel.rotation.y = -Math.PI / 2;
  bodyGroup.add(leftPanel);

  const rightPanel = new THREE.Mesh(sidePanelGeo, sideMatR);
  rightPanel.position.set(bodyWidth * 0.5 + 0.105, 0.66, -0.05);
  rightPanel.rotation.y = Math.PI / 2;
  bodyGroup.add(rightPanel);

  // 4. Sculpted Windshield, Side Windows & Fastback Rear Glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.04, 0.96), glassMat);
  windshield.position.set(0, 1.14, 0.54);
  windshield.rotation.x = 0.54;
  bodyGroup.add(windshield);

  const sideWinGeo = new THREE.BoxGeometry(0.04, 0.36, 0.92);
  for (const s of [-1, 1]) {
    const sw = new THREE.Mesh(sideWinGeo, glassMat);
    sw.position.set(s * (bodyWidth * 0.5 + 0.06), 1.07, -0.04);
    bodyGroup.add(sw);
  }

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.04, 1.12), glassMat);
  rearGlass.position.set(0, 1.06, -1.16);
  rearGlass.rotation.x = -0.46;
  bodyGroup.add(rearGlass);

  // Single black windshield wiper at base of windshield
  const wiperArm = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.025, 0.025), darkTrim);
  wiperArm.position.set(0.08, 0.97, 0.94);
  wiperArm.rotation.z = 0.08;
  bodyGroup.add(wiperArm);

  // Slender black side mirrors on stalks
  for (const s of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.04), darkTrim);
    stalk.position.set(s * 0.84, 0.98, 0.64);
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.09), darkTrim);
    housing.position.set(s * 0.93, 1.01, 0.62);
    bodyGroup.add(stalk, housing);
  }

  // Short black roof whip antenna
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.36, 6), darkTrim);
  antenna.position.set(0, 1.56, -0.22);
  antenna.rotation.x = -0.12;
  bodyGroup.add(antenna);

  // Red emergency kill-switch mushroom button atop rear fender (seen in Photo 2!)
  const killBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.032, 0.05, 10),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3 })
  );
  killBtn.position.set(-0.66, 0.95, -1.15);
  bodyGroup.add(killBtn);

  // 5. Front Lower Intake + Silver/Chrome Lip Trim
  const intake = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.2, 0.1), darkTrim);
  intake.position.set(0, 0.37, 1.98);
  const chromeLip = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.045, 0.14), chromeMat);
  chromeLip.position.set(0, 0.28, 2.0);
  bodyGroup.add(intake, chromeLip);

  // 6. Signature Orange-Framed TRIPLE-RING White LED Halo Headlights!
  const ledRingMat = new THREE.MeshBasicMaterial({ color: 0xf8fbff });
  const drlMat = new THREE.MeshBasicMaterial({ color: 0xfff4cc });

  for (const s of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(s * 0.56, 0.63, 1.88);
    hlGroup.rotation.y = s * 0.34;
    hlGroup.rotation.x = -0.24;

    // Dark recessed housing
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.06), darkTrim);
    hlGroup.add(housing);

    // Bright orange surround border
    const borderTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.026, 0.075), orangeMat);
    borderTop.position.y = 0.095;
    const borderBot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.026, 0.075), orangeMat);
    borderBot.position.y = -0.095;
    const borderOut = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.2, 0.075), orangeMat);
    borderOut.position.x = s * 0.24;
    hlGroup.add(borderTop, borderBot, borderOut);

    // 3 glowing white hexagonal/circular halo rings side-by-side
    for (const rIdx of [-1, 0, 1]) {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.011, 8, 6), ledRingMat);
      halo.position.set(rIdx * 0.132, 0.01, 0.04);
      hlGroup.add(halo);
    }

    // Sleek DRL underline
    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.016, 0.02), drlMat);
    drl.position.set(0, -0.06, 0.04);
    hlGroup.add(drl);

    bodyGroup.add(hlGroup);
  }

  // 7. Rear Tail Lights + ERS Boost Strip
  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const ersGlow: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const blMat = new THREE.MeshBasicMaterial({ color: 0xaa1111 });
    brakeLights.push(blMat);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.075, 0.06), blMat);
    tl.position.set(s * 0.44, 0.72, -1.98);
    bodyGroup.add(tl);
  }
  const ersBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.74, 0.06, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x00f5d4 })
  );
  ersBar.position.set(0, 0.44, -1.94);
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  // 8. Authentic Front (5-spoke matte black) vs Rear (6-spoke silver + orange hub-motor) Wheels!
  const frontWheelStyle: WheelStyle = {
    spokeCount: 5,
    rimColor: 0x161920,
    rimMetalness: 0.4,
    rimRoughness: 0.65,
    hubCapColor: 0x262a33,
    hubCapRadius: 0.07,
    hasBrakeDisc: true,
  };
  const rearWheelStyle: WheelStyle = {
    spokeCount: 6,
    rimColor: 0xdbe2ea,
    rimMetalness: 0.88,
    rimRoughness: 0.18,
    hubCapColor: 0xe63900, // Bright orange-red electric hub-motor cap!
    hubCapRadius: 0.185,
    hasBrakeDisc: false,
  };

  const wheelRadius = 0.34;
  const wheelWidth = 0.22;
  const frontZ = 1.24;
  const rearZ = -1.16;
  const trackHalfX = 0.82;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-trackHalfX, wheelRadius, frontZ);
  const frontLeftWheel = buildWheelMesh(wheelRadius, wheelWidth, frontWheelStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(trackHalfX, wheelRadius, frontZ);
  const frontRightWheel = buildWheelMesh(wheelRadius, wheelWidth, frontWheelStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildWheelMesh(wheelRadius + 0.015, wheelWidth + 0.03, rearWheelStyle);
  rearLeftWheel.position.set(-trackHalfX, wheelRadius + 0.015, rearZ);

  const rearRightWheel = buildWheelMesh(wheelRadius + 0.015, wheelWidth + 0.03, rearWheelStyle);
  rearRightWheel.position.set(trackHalfX, wheelRadius + 0.015, rearZ);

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
 * Builds the 3 additional selectable EVs (Alya Aero, Maraş Drift GT, Toros Hyper-EV).
 */
function buildAdditionalEvCar(vehicleId: Exclude<VehicleId, 'ksu20'>): CarVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const palette =
    vehicleId === 'alya'
      ? { main: 0x161c28, accent: 0x00e5ff, rim: 0x00d9be, spoiler: true, wide: 1.56, low: true }
      : vehicleId === 'maras'
      ? { main: 0xb91c1c, accent: 0xfbbf24, rim: 0xf8fafc, spoiler: true, wide: 1.72, low: false }
      : { main: 0xe2e8f0, accent: 0x22c55e, rim: 0x111827, spoiler: true, wide: 1.66, low: true };

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: palette.main,
    roughness: 0.18,
    metalness: 0.45,
    clearcoat: 0.9,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: palette.accent,
    emissive: palette.accent,
    emissiveIntensity: 0.32,
    roughness: 0.25,
  });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.55, metalness: 0.4 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0b1220, roughness: 0.08, clearcoat: 1.0 });

  // Lower sculpted body
  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(palette.wide, palette.low ? 0.52 : 0.6, 4.15),
    bodyMat
  );
  lower.position.y = 0.56;
  lower.castShadow = true;
  bodyGroup.add(lower);

  // Sloped nose cone
  const nose = new THREE.Mesh(new THREE.BoxGeometry(palette.wide - 0.14, 0.3, 0.8), bodyMat);
  nose.position.set(0, 0.46, 2.02);
  nose.rotation.x = 0.22;
  bodyGroup.add(nose);

  // Aerodynamic greenhouse canopy
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(palette.wide - 0.36, palette.low ? 0.46 : 0.54, 1.95),
    glassMat
  );
  cabin.position.set(0, palette.low ? 0.98 : 1.06, -0.12);
  cabin.castShadow = true;
  bodyGroup.add(cabin);

  // Racing center stripe & side skirts
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 4.16), accentMat);
  stripe.position.set(0, palette.low ? 0.83 : 0.87, 0);
  bodyGroup.add(stripe);

  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 2.5), carbonMat);
    skirt.position.set(s * (palette.wide * 0.5 + 0.02), 0.3, 0);
    bodyGroup.add(skirt);
  }

  // Aggressive LED light bar on front
  const frontLed = new THREE.Mesh(
    new THREE.BoxGeometry(palette.wide - 0.24, 0.075, 0.06),
    new THREE.MeshBasicMaterial({ color: vehicleId === 'toros' ? 0x86efac : 0xf8fafc })
  );
  frontLed.position.set(0, 0.62, 2.18);
  bodyGroup.add(frontLed);

  // Rear carbon wing spoiler
  if (palette.spoiler) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(palette.wide + 0.08, 0.06, 0.34), carbonMat);
    wing.position.set(0, 1.18, -1.94);
    wing.rotation.x = 0.12;
    bodyGroup.add(wing);
    for (const s of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.22), carbonMat);
      pylon.position.set(s * 0.54, 0.98, -1.92);
      bodyGroup.add(pylon);
    }
  }

  const brakeLights: THREE.MeshBasicMaterial[] = [];
  const blMat = new THREE.MeshBasicMaterial({ color: 0xaa1111 });
  brakeLights.push(blMat);
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(palette.wide - 0.22, 0.09, 0.06), blMat);
  rearBar.position.set(0, 0.68, -2.09);
  bodyGroup.add(rearBar);

  const ersGlow: THREE.Mesh[] = [];
  const ersBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.08, 0.08),
    new THREE.MeshBasicMaterial({ color: palette.accent })
  );
  ersBar.position.set(0, 0.38, -2.1);
  ersBar.visible = false;
  ersGlow.push(ersBar);
  bodyGroup.add(ersBar);

  const wheelStyle: WheelStyle = {
    spokeCount: 6,
    rimColor: palette.rim,
    rimMetalness: 0.78,
    rimRoughness: 0.25,
    hubCapColor: palette.accent,
    hubCapRadius: 0.11,
    hasBrakeDisc: true,
  };

  const r = 0.35;
  const w = 0.25;
  const hx = palette.wide * 0.5 + 0.06;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-hx, r, 1.32);
  const frontLeftWheel = buildWheelMesh(r, w, wheelStyle);
  frontLeftPivot.add(frontLeftWheel);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(hx, r, 1.32);
  const frontRightWheel = buildWheelMesh(r, w, wheelStyle);
  frontRightPivot.add(frontRightWheel);

  const rearLeftWheel = buildWheelMesh(r + 0.01, w + 0.03, wheelStyle);
  rearLeftWheel.position.set(-hx, r + 0.01, -1.28);

  const rearRightWheel = buildWheelMesh(r + 0.01, w + 0.03, wheelStyle);
  rearRightWheel.position.set(hx, r + 0.01, -1.28);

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
