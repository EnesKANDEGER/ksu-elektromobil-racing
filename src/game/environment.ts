import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export interface OutdoorAtmosphere {
  envMap: THREE.Texture;
  sky: Sky;
  cloudDome: THREE.Mesh;
  sunDirection: THREE.Vector3;
}

/**
 * Generates a high-contrast Gran Turismo 7-style Motorsport Showroom IBL environment map:
 * Crisp overhead linear softbox light banks, subtle architectural horizon bounce,
 * and warm-amber / cool-steel side reflections for mirror-gloss black car paint.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Architectural dark charcoal showroom studio gradient
  const bg = ctx.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0.0, '#141923');
  bg.addColorStop(0.36, '#1e2636');
  bg.addColorStop(0.49, '#2b3342');
  bg.addColorStop(0.51, '#0b0e14');
  bg.addColorStop(0.75, '#07090d');
  bg.addColorStop(1.0, '#040508');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 512);

  // Sharp overhead photographic studio softboxes (create razor-clean white reflections along hood & roof!)
  const drawSoftbox = (x: number, y: number, w: number, h: number, core = '#ffffff', glow = 'rgba(224,242,254,0.35)') => {
    ctx.fillStyle = glow;
    ctx.fillRect(x - 14, y - 10, w + 28, h + 20);
    ctx.fillStyle = core;
    ctx.fillRect(x, y, w, h);
  };
  drawSoftbox(110, 42, 310, 36, '#ffffff', 'rgba(241,245,249,0.45)');
  drawSoftbox(600, 42, 310, 36, '#ffffff', 'rgba(241,245,249,0.45)');
  drawSoftbox(320, 112, 384, 22, '#f0f9ff', 'rgba(186,230,253,0.3)');

  // Architectural wall horizon LED ribbons
  drawSoftbox(36, 226, 220, 10, '#fff7ed', 'rgba(255,107,0,0.45)');
  drawSoftbox(768, 226, 220, 10, '#e0f2fe', 'rgba(56,189,248,0.45)');

  // Warm motorsport orange key rim accent on left
  const orangeGlow = ctx.createRadialGradient(140, 210, 8, 140, 210, 120);
  orangeGlow.addColorStop(0, 'rgba(255, 115, 25, 0.85)');
  orangeGlow.addColorStop(1, 'rgba(255, 115, 25, 0)');
  ctx.fillStyle = orangeGlow;
  ctx.fillRect(20, 90, 240, 240);

  // Cool architectural skylight accent on right
  const cyanGlow = ctx.createRadialGradient(880, 200, 8, 880, 200, 120);
  cyanGlow.addColorStop(0, 'rgba(125, 211, 252, 0.65)');
  cyanGlow.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = cyanGlow;
  ctx.fillRect(760, 80, 240, 240);

  const equirect = new THREE.CanvasTexture(c);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

/** Procedural soft backlit FBM cumulus cloud texture for overhead atmospheric cloud dome */
function makeVolumetricCloudTexture(): THREE.CanvasTexture {
  const S = 512;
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

  // Paint soft layered Mediterranean cumulus banks with sunlit warm edges
  for (let bank = 0; bank < 36; bank++) {
    const cx = rand() * S;
    const cy = 60 + rand() * (S - 120);
    const puffs = 5 + Math.floor(rand() * 6);
    for (let p = 0; p < puffs; p++) {
      const px = cx + (rand() - 0.5) * 95;
      const py = cy + (rand() - 0.5) * 28;
      const r = 18 + rand() * 38;
      const g = ctx.createRadialGradient(px - r * 0.2, py - r * 0.25, r * 0.1, px, py, r);
      g.addColorStop(0, 'rgba(255, 250, 240, 0.34)');
      g.addColorStop(0.5, 'rgba(248, 236, 220, 0.18)');
      g.addColorStop(1, 'rgba(240, 228, 214, 0.0)');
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
 * Physically-Based Preetham/Rayleigh/Mie Atmospheric Sky Shader (Golden Hour Mediterranean Sun!)
 * Generates TRUE HDR PMREM environment reflections directly from the physical Sky + Sun scene
 * so car clearcoat, glass windows, and asphalt tire tracks reflect authentic golden sunlight!
 */
export function createOutdoorEnvironment(
  renderer: THREE.WebGLRenderer,
  trackId: 'avsar' | 'ahirdagi' | 'menzelet'
): OutdoorAtmosphere {
  const sky = new Sky();
  sky.scale.setScalar(1600);

  const uniforms = sky.material.uniforms;
  // Golden late-afternoon Mediterranean sun (like Forza Horizon!)
  const elevationDeg = trackId === 'menzelet' ? 23 : trackId === 'ahirdagi' ? 18 : 20;
  const azimuthDeg = trackId === 'menzelet' ? 140 : 128;

  uniforms['turbidity'].value = trackId === 'ahirdagi' ? 3.8 : 4.8;
  uniforms['rayleigh'].value = trackId === 'menzelet' ? 1.6 : 1.95;
  uniforms['mieCoefficient'].value = 0.0055;
  uniforms['mieDirectionalG'].value = 0.86;

  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);
  const sunDirection = new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
  uniforms['sunPosition'].value.copy(sunDirection);

  // Bake real HDR IBL cubemap directly from the physical Sky shader + grounded lower hemisphere bounce!
  const iblScene = new THREE.Scene();
  const iblSky = new Sky();
  iblSky.scale.setScalar(100);
  iblSky.material.uniforms['turbidity'].value = uniforms['turbidity'].value;
  iblSky.material.uniforms['rayleigh'].value = uniforms['rayleigh'].value;
  iblSky.material.uniforms['mieCoefficient'].value = uniforms['mieCoefficient'].value;
  iblSky.material.uniforms['mieDirectionalG'].value = uniforms['mieDirectionalG'].value;
  iblSky.material.uniforms['sunPosition'].value.copy(sunDirection);
  iblScene.add(iblSky);

  const groundBounce = new THREE.Mesh(
    new THREE.CircleGeometry(95, 32),
    new THREE.MeshBasicMaterial({ color: trackId === 'menzelet' ? 0x3b5868 : 0x454c3b })
  );
  groundBounce.rotation.x = -Math.PI / 2;
  groundBounce.position.y = -2;
  iblScene.add(groundBounce);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(iblScene, 0.035);
  pmrem.dispose();

  // High-altitude sunlit cloud canopy dome
  const cloudTex = makeVolumetricCloudTexture();
  const cloudDome = new THREE.Mesh(
    new THREE.SphereGeometry(760, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.46),
    new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.85,
      side: THREE.BackSide,
      depthWrite: false,
      fog: true,
    })
  );

  return {
    envMap: envRT.texture,
    sky,
    cloudDome,
    sunDirection,
  };
}
