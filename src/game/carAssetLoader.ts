import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

import { VEHICLES } from '../data/vehicles';
import { makeContactShadowTexture } from './textures';
import { CarVisualRig, VehicleId } from './types';

export interface ExternalCadModelOptions {
  modelUrl: string;
  format?: 'glb' | 'gltf' | 'stl';
  targetLengthMeters?: number;
}

/**
 * Studio KSÜ Vehicle Foundry Asset Loader (`CarAssetLoader`):
 * - Loads our genuine high-polygon Blender 5.3 Catmull-Clark subdivided `.glb` models
 *   from `./models/<vehicleId>.glb` (caching the parsed GLTF scene in memory so spawning
 *   all 5 vehicles on the starting grid or cloning a Time Attack Ghost Car is instantaneous!).
 * - Binds the articulated named glTF nodes (`Body_Root`, `Wheel_FL_Pivot`, `Wheel_FL`,
 *   `Wheel_FR_Pivot`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR`, `ERS_Bar`, `Mat_BrakeLight`,
 *   `Mat_HeadlightLED`) + dynamic ADAS `SpotLight` headlight beams + soft contact shadow!
 * - Also supports importing user-supplied SolidWorks/Blender `.glb`/`.gltf`/`.stl` CAD files.
 */
export class CarAssetLoader {
  private readonly gltfLoader = new GLTFLoader();
  private readonly stlLoader = new STLLoader();
  private readonly glbCache = new Map<string, Promise<THREE.Group>>();
  private contactShadowTex: THREE.CanvasTexture | null = null;

  private getContactShadowTexture(): THREE.CanvasTexture {
    if (!this.contactShadowTex) {
      this.contactShadowTex = makeContactShadowTexture();
    }
    return this.contactShadowTex;
  }

  private loadGlbTemplate(url: string): Promise<THREE.Group> {
    let cached = this.glbCache.get(url);
    if (!cached) {
      cached = this.gltfLoader.loadAsync(url).then((gltf) => gltf.scene);
      this.glbCache.set(url, cached);
    }
    return cached;
  }

  /**
   * Loads a genuine Blender `.glb` KSÜ vehicle model and wires up every dynamic rig hook
   * (spinning wheels, steering front pivots, dynamic brake lights, ERS neon bar, Auto-Headlights!).
   */
  public async loadVehicleRig(
    vehicleId: VehicleId,
    cadOptions?: ExternalCadModelOptions
  ): Promise<CarVisualRig> {
    const modelUrl = cadOptions?.modelUrl ?? `./models/${vehicleId}.glb`;
    const ext = cadOptions?.format ?? (modelUrl.toLowerCase().endsWith('.stl') ? 'stl' : 'glb');

    if (ext === 'stl') {
      return this.loadRawStlRig(vehicleId, modelUrl, cadOptions?.targetLengthMeters ?? 4.25);
    }

    const template = await this.loadGlbTemplate(modelUrl);
    const clone = template.clone(true);

    const root = new THREE.Group();
    root.add(clone);

    // Clone dynamic materials per instance so Player & AI brake/ERS states remain independent!
    const brakeLights: THREE.MeshBasicMaterial[] = [];
    const ersGlow: THREE.Mesh[] = [];
    const brakeStandardMats: THREE.MeshStandardMaterial[] = [];
    const headlightEmitterMats: THREE.MeshBasicMaterial[] = [];

    clone.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      child.receiveShadow = true;

      const mats = Array.isArray(child.material) ? child.material : [child.material];
      const clonedMats = mats.map((m) => {
        if (!m) return m;
        const c = m.clone();
        if (c instanceof THREE.MeshStandardMaterial || c instanceof THREE.MeshPhysicalMaterial) {
          c.envMapIntensity = c.name.includes('Glass') ? 2.5 : c.name.includes('Chrome') || c.name.includes('Silver') ? 2.1 : 1.95;
          if (c.name === 'Mat_BrakeLight') {
            brakeStandardMats.push(c);
          }
          if (c.name === 'Mat_HeadlightLED' || c.name === 'Mat_DRLWarm') {
            c.emissiveIntensity = 2.4;
          }
        }
        return c;
      });
      child.material = Array.isArray(child.material) ? clonedMats : clonedMats[0];

      if (child.name === 'ERS_Bar' || child.name.startsWith('ERS_Bar')) {
        child.visible = false;
        ersGlow.push(child);
      }
    });

    // Bridge Blender MeshStandardMaterial `Mat_BrakeLight` into CarVisualRig.brakeLights proxy
    for (const bMat of brakeStandardMats) {
      const proxy = new THREE.MeshBasicMaterial({ color: 0xaa1111 });
      const origSetRGB = proxy.color.setRGB.bind(proxy.color);
      proxy.color.setRGB = (r: number, g: number, b: number) => {
        bMat.emissive.setRGB(r, g, b);
        bMat.emissiveIntensity = r > 1.5 ? 2.6 : 0.7;
        return origSetRGB(r, g, b);
      };
      brakeLights.push(proxy);
    }

    // Locate articulated named nodes exported from Blender 5.3!
    const bodyGroup = (clone.getObjectByName('Body_Root') as THREE.Group) ?? clone;
    const frontLeftPivot = (clone.getObjectByName('Wheel_FL_Pivot') as THREE.Group) ?? new THREE.Group();
    const frontRightPivot = (clone.getObjectByName('Wheel_FR_Pivot') as THREE.Group) ?? new THREE.Group();
    const frontLeftWheel = (clone.getObjectByName('Wheel_FL') as THREE.Group) ?? new THREE.Group();
    const frontRightWheel = (clone.getObjectByName('Wheel_FR') as THREE.Group) ?? new THREE.Group();
    const rearLeftWheel = (clone.getObjectByName('Wheel_RL') as THREE.Group) ?? new THREE.Group();
    const rearRightWheel = (clone.getObjectByName('Wheel_RR') as THREE.Group) ?? new THREE.Group();

    // Soft grounded ambient occlusion contact shadow plane beneath the tires
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 4.65),
      new THREE.MeshBasicMaterial({
        map: this.getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.9,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    root.add(shadow);

    // Dual physical KSÜ ADAS Automatic Headlight SpotLights!
    const headlightBeams: THREE.SpotLight[] = [];
    for (const s of [-1, 1]) {
      const spot = new THREE.SpotLight(0xfff4dd, 0, 58, Math.PI * 0.24, 0.55, 1.3);
      spot.position.set(s * 0.48, 0.62, 1.96);
      const target = new THREE.Object3D();
      target.position.set(s * 1.6, 0.05, 28);
      bodyGroup.add(spot, target);
      spot.target = target;
      headlightBeams.push(spot);
    }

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
      headlightBeams,
      headlightEmitterMats,
    };
  }

  /** Creates a translucent cyan holographic Ghost Car from the real `.glb` for Time Attack! */
  public async loadGhostCar(vehicleId: VehicleId): Promise<THREE.Group> {
    const template = await this.loadGlbTemplate(`./models/${vehicleId}.glb`);
    const ghost = template.clone(true);
    const ghostMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    ghost.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.material = ghostMat;
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
    return ghost;
  }

  private async loadRawStlRig(
    vehicleId: VehicleId,
    modelUrl: string,
    targetLen: number
  ): Promise<CarVisualRig> {
    const geometry = await this.stlLoader.loadAsync(modelUrl);
    geometry.computeVertexNormals();
    const spec = VEHICLES[vehicleId];
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(spec.primaryColor),
      roughness: 0.14,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.0,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const box = new THREE.Box3().setFromObject(mesh);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = targetLen / Math.max(0.001, size.x, size.y, size.z);
    mesh.scale.setScalar(scale);

    const scaledBox = new THREE.Box3().setFromObject(mesh);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    mesh.position.set(-center.x, -scaledBox.min.y, -center.z);

    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    bodyGroup.add(mesh);
    root.add(bodyGroup);

    const mk = () => new THREE.Group();
    const frontLeftPivot = mk();
    const frontRightPivot = mk();
    const frontLeftWheel = mk();
    const frontRightWheel = mk();
    const rearLeftWheel = mk();
    const rearRightWheel = mk();
    frontLeftPivot.add(frontLeftWheel);
    frontRightPivot.add(frontRightWheel);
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
      brakeLights: [],
      ersGlow: [],
      headlightBeams: [],
      headlightEmitterMats: [],
    };
  }
}

export const carAssetLoader = new CarAssetLoader();
