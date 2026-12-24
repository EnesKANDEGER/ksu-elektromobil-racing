import * as THREE from 'three';

export interface OutdoorAtmosphere {
  envMap: THREE.Texture;
  sky: THREE.Mesh;
  cloudDome: THREE.Mesh;
  sunDirection: THREE.Vector3;
}

/**
 * High-contrast Gran Turismo 7 Motorsport Showroom IBL
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0.0, '#141a26');
  bg.addColorStop(0.36, '#1f293b');
  bg.addColorStop(0.49, '#2b3547');
  bg.addColorStop(0.51, '#0b0e14');
  bg.addColorStop(0.75, '#07090d');
  bg.addColorStop(1.0, '#040508');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  const drawSoftbox = (x: number, y: number, w: number, h: number, core = '#ffffff', glow = 'rgba(224,242,254,0.35)') => {
    ctx.fillStyle = glow;
    ctx.fillRect(x - 14, y - 10, w + 28, h + 20);
    ctx.fillStyle = core;
    ctx.fillRect(x, y, w, h);
  };
  drawSoftbox(110, 42, 310, 36, '#ffffff', 'rgba(241,245,249,0.45)');
  drawSoftbox(600, 42, 310, 36, '#ffffff', 'rgba(241,245,249,0.45)');
  drawSoftbox(320, 112, 384, 22, '#f0f9ff', 'rgba(186,230,253,0.3)');
  drawSoftbox(36, 226, 220, 10, '#fff7ed', 'rgba(255,107,0,0.45)');
  drawSoftbox(768, 226, 220, 10, '#e0f2fe', 'rgba(56,189,248,0.45)');

  const equirect = new THREE.CanvasTexture(c);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

function makeVolumetricCloudTexture(): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, S, S);

  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let bank = 0; bank < 48; bank++) {
    const cx = rand() * S;
    const cy = 90 + rand() * (S - 200);
    const puffs = 6 + Math.floor(rand() * 7);
    for (let p = 0; p < puffs; p++) {
      const px = cx + (rand() - 0.5) * 160;
      const py = cy + (rand() - 0.5) * 44;
      const r = 28 + rand() * 58;
      // Soft backlit sunlit cloud top + cooler slate-blue underside
      const g = ctx.createRadialGradient(px - r * 0.2, py - r * 0.25, r * 0.1, px, py, r);
      g.addColorStop(0, 'rgba(255, 248, 236, 0.44)');
      g.addColorStop(0.55, 'rgba(235, 232, 236, 0.22)');
      g.addColorStop(1, 'rgba(210, 218, 232, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Exposure-Balanced Mediterranean Golden Hour Atmospheric Sky Shader (Forza Horizon style!)
 * Rich deep azure zenith -> crisp cerulean mid-sky -> warm golden-amber horizon + crisp sun disc,
 * carefully balanced in [0..0.92] luminance (except solar core) so UnrealBloomPass NEVER washes out the sky!
 */
export function createOutdoorEnvironment(
  renderer: THREE.WebGLRenderer,
  trackId: 'avsar' | 'ahirdagi' | 'menzelet',
  lightingMode: 'sunset' | 'night' = 'sunset'
): OutdoorAtmosphere {
  const isNight = lightingMode === 'night';
  const elevationDeg = isNight ? 5 : trackId === 'menzelet' ? 25 : trackId === 'ahirdagi' ? 21 : 22;
  const azimuthDeg = trackId === 'menzelet' ? 142 : 124;

  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);
  const sunDirection = new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();

  const zenithColor = isNight
    ? new THREE.Color('#060b18')
    : trackId === 'menzelet'
    ? new THREE.Color('#134e9c')
    : trackId === 'ahirdagi'
    ? new THREE.Color('#18488a')
    : new THREE.Color('#19529e');
  const midSkyColor = isNight
    ? new THREE.Color('#0d1b34')
    : trackId === 'menzelet'
    ? new THREE.Color('#3b88d6')
    : trackId === 'ahirdagi'
    ? new THREE.Color('#4784c6')
    : new THREE.Color('#4685cb');
  const horizonColor = isNight
    ? new THREE.Color('#182744')
    : trackId === 'menzelet'
    ? new THREE.Color('#d2e4f0')
    : trackId === 'ahirdagi'
    ? new THREE.Color('#d7d9dc')
    : new THREE.Color('#e6d2b6');
  const sunGlowColor = isNight ? new THREE.Color('#3b82f6') : new THREE.Color('#ffcf86');
  const groundColor = isNight ? new THREE.Color('#090d14') : new THREE.Color('#3c4832');

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone() },
      uZenith: { value: zenithColor },
      uMidSky: { value: midSkyColor },
      uHorizon: { value: horizonColor },
      uSunGlow: { value: sunGlowColor },
      uGround: { value: groundColor },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uSunGlow;
      uniform vec3 uGround;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = dir.y;

        vec3 col;
        if (h >= 0.0) {
          float t1 = smoothstep(0.0, 0.24, h);
          float t2 = smoothstep(0.18, 0.85, h);
          col = mix(uHorizon, uMidSky, t1);
          col = mix(col, uZenith, t2);
        } else {
          col = mix(uHorizon, uGround, smoothstep(0.0, -0.25, h));
        }

        // Physical Mie forward-scattering golden glow around the sun
        float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
        float wideHalo = pow(sunDot, 5.0) * 0.28 * (1.0 - smoothstep(0.0, 0.65, max(0.0, h)));
        float tightHalo = pow(sunDot, 64.0) * 0.42;
        float sunDisc = smoothstep(0.9986, 0.9994, sunDot) * 1.15;

        col += uSunGlow * (wideHalo + tightHalo) + vec3(1.0, 0.94, 0.82) * sunDisc;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 36, 24), skyMat);

  // Bake true crisp IBL cubemap directly from this calibrated Sky shader!
  const iblScene = new THREE.Scene();
  const iblSky = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 20), skyMat);
  iblScene.add(iblSky);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(iblScene, 0.03);
  pmrem.dispose();

  const cloudTex = makeVolumetricCloudTexture();
  const cloudDome = new THREE.Mesh(
    new THREE.SphereGeometry(820, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.45),
    new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.78,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );

  return {
    envMap: envRT.texture,
    sky,
    cloudDome,
    sunDirection,
  };
}
