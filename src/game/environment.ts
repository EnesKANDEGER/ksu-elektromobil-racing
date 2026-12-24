import * as THREE from 'three';

/**
 * Generates procedural HDR-like PMREM environment maps (IBL) so clearcoat black paint,
 * tinted glass, chrome intake trims, and silver alloy rims reflect real sky/studio lighting!
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Dark showroom studio gradient
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#1e293b');
  bg.addColorStop(0.42, '#0f172a');
  bg.addColorStop(0.55, '#090c12');
  bg.addColorStop(1, '#05070b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);

  // Overhead studio softbox light strips (create gorgeous crisp specular streaks on glossy black hood!)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(60, 22, 160, 24);
  ctx.fillRect(290, 22, 160, 24);
  ctx.fillStyle = '#e0f2fe';
  ctx.fillRect(140, 62, 232, 14);

  // Warm motorsport orange accent light strip on side
  const orangeGlow = ctx.createLinearGradient(0, 100, 120, 140);
  orangeGlow.addColorStop(0, 'rgba(255, 105, 20, 0.95)');
  orangeGlow.addColorStop(1, 'rgba(255, 105, 20, 0.0)');
  ctx.fillStyle = orangeGlow;
  ctx.fillRect(10, 96, 130, 32);

  // Cool cyan rim strip on opposite side
  const cyanGlow = ctx.createLinearGradient(502, 100, 380, 140);
  cyanGlow.addColorStop(0, 'rgba(56, 189, 248, 0.85)');
  cyanGlow.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
  ctx.fillStyle = cyanGlow;
  ctx.fillRect(372, 96, 130, 32);

  const equirect = new THREE.CanvasTexture(c);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;

  const envRT = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envRT.texture;
}

export function createOutdoorEnvironment(
  renderer: THREE.WebGLRenderer,
  zenithHex = '#2c6ec2',
  horizonHex = '#dbeafe',
  groundHex = '#52613f'
): { envMap: THREE.Texture; skyDome: THREE.Mesh } {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Realistic Mediterranean sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0.0, zenithHex);
  sky.addColorStop(0.32, '#6ca9e6');
  sky.addColorStop(0.48, horizonHex);
  sky.addColorStop(0.51, '#b8a98e');
  sky.addColorStop(0.65, groundHex);
  sky.addColorStop(1.0, '#273120');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft sunlit clouds in upper hemisphere
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  for (let i = 0; i < 24; i++) {
    const cx = (i * 137) % 1024;
    const cy = 62 + ((i * 53) % 130);
    const rw = 55 + (i % 4) * 28;
    const rh = 12 + (i % 3) * 7;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bright warm solar disc + atmospheric halo
  const sunX = 760;
  const sunY = 148;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 120);
  sunGrad.addColorStop(0, '#ffffff');
  sunGrad.addColorStop(0.18, '#fff7cc');
  sunGrad.addColorStop(0.45, 'rgba(255, 232, 160, 0.38)');
  sunGrad.addColorStop(1, 'rgba(255, 232, 160, 0)');
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 120, 0, Math.PI * 2);
  ctx.fill();

  const skyTex = new THREE.CanvasTexture(c);
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;

  const envRT = pmrem.fromEquirectangular(skyTex);
  pmrem.dispose();

  // Giant atmospheric Sky Dome using the same smooth sky texture
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(720, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false })
  );

  return { envMap: envRT.texture, skyDome };
}
