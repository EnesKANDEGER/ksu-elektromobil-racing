import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import { TRACKS } from '../data/tracks';
import { VEHICLES } from '../data/vehicles';
import { computeAdasTelemetry } from './adas';
import { AiProfile, computeAiInputs, createAiProfile } from './aiRacers';
import { EvAudioSynth } from './audio';
import { carAssetLoader } from './carAssetLoader';
import { createOutdoorEnvironment, createStudioEnvironment } from './environment';
import { ControlInputs, stepRacerPhysics } from './physics';
import { makeShowroomFloorPbr, makeSoftSmokeTexture } from './textures';
import { BuiltTrack, buildTrackWorld } from './trackBuilder';
import {
  AdasTelemetry,
  CameraMode,
  CarVisualRig,
  GameScreen,
  HudSnapshot,
  LightingMode,
  RaceMode,
  RacerState,
  StoredRecords,
  TrackId,
  VehicleId,
} from './types';

interface SmokeParticle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface SkidMark {
  mesh: THREE.Mesh;
  life: number;
}

interface GhostFrame {
  tMs: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  driftAngle: number;
}

const RECORDS_KEY = 'ksu_elektromobil_gp_records_v1';

function loadRecords(): StoredRecords {
  try {
    const raw = window.localStorage.getItem(RECORDS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<StoredRecords>;
      return {
        bestLaps: p.bestLaps ?? {},
        bestDriftScores: p.bestDriftScores ?? {},
        muted: Boolean(p.muted),
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { bestLaps: {}, bestDriftScores: {}, muted: false };
}

function saveRecords(rec: StoredRecords): void {
  try {
    window.localStorage.setItem(RECORDS_KEY, JSON.stringify(rec));
  } catch {
    // Ignore
  }
}

export class RacingEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly rearCamera: THREE.PerspectiveCamera;
  private readonly audio: EvAudioSynth;
  private readonly onHud: (snap: HudSnapshot) => void;
  private readonly isTouchDevice: boolean;

  // Dual scenes: Studio Garage Turntable vs Live Track World
  private readonly canvas: HTMLCanvasElement;
  private readonly garageScene = new THREE.Scene();
  private readonly garageTurntable = new THREE.Group();
  private garageCarRig: CarVisualRig | null = null;
  private garageLoadSeq = 0;
  private garageReady = false;
  private studioEnvMap: THREE.Texture | null = null;
  private outdoorEnvMap: THREE.Texture | null = null;
  private raceSun: THREE.DirectionalLight | null = null;
  private raceHemi: THREE.HemisphereLight | null = null;
  private raceSkyMesh: THREE.Mesh | null = null;
  private raceSunDir = new THREE.Vector3(0.5, 0.4, 0.5).normalize();
  private raceCloudDome: THREE.Mesh | null = null;
  private lightingMode: LightingMode = 'sunset';
  private rearCamEnabled = true;
  private latestAdas: AdasTelemetry = {
    autoHeadlightsOn: false,
    lightingMode: 'sunset',
    blindSpotLeft: false,
    blindSpotRight: false,
    laneOffsetNorm: 0,
    laneWarning: 'ok',
    trafficSign: { code: '120', label: 'AÇIK DÜZLÜK', severity: 'info' },
    rearCamEnabled: true,
    rangeKm: 100,
    powerKw: 0,
  };

  // Interactive 360° Mouse & Touch Orbit Camera State (Garage + Live Race!)
  private garageYaw = 0.65;
  private garagePitch = 0.28;
  private garageDist = 5.4;
  private garageAutoSpinPause = 0;

  private raceOrbitYaw = 0; // 0 = behind car, Math.PI = directly in front looking at car's nose!
  private raceOrbitPitch = 0.34;
  private raceOrbitDist = 7.0;
  private topDownAerialActive = false;
  private isDraggingOrbit = false;
  private dragLastX = 0;
  private dragLastY = 0;
  private dragTouchId: number | null = null;

  private raceScene = new THREE.Scene();
  private activeTrack: BuiltTrack | null = null;

  // Selection & state
  private records: StoredRecords;
  private screen: GameScreen = 'garage';
  private vehicleId: VehicleId = 'ksu20';
  private trackId: TrackId = 'avsar';
  private mode: RaceMode = 'championship';
  private cameraMode: CameraMode = 'chase';

  // Racers, AI & Time Attack Ghost Car
  private racers: RacerState[] = [];
  private racerRigs = new Map<string, CarVisualRig>();
  private aiProfiles = new Map<string, AiProfile>();
  private ghostBestFrames: GhostFrame[] = [];
  private ghostCurrentFrames: GhostFrame[] = [];
  private ghostSampleAccum = 0;
  private ghostMesh: THREE.Group | null = null;
  private raceLoadSeq = 0;
  private raceTimeMs = 0;
  private countdownTimer = 0;
  private lastBeepSecond = 4;
  private sectorNotice: string | null = null;
  private sectorNoticeTimer = 0;
  private lastRegenActive = false;
  private lastWrongWay = false;
  private finishSummary: HudSnapshot['finishSummary'] = null;

  // Inputs (Keyboard + Touch merged)
  private keys = new Set<string>();
  private touchInputs: ControlInputs = {
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    drift: false,
    ers: false,
  };

  // Drift Smoke Billboards & Skid Marks
  private smokes: SmokeParticle[] = [];
  private skids: SkidMark[] = [];
  private fxSpawnAccum = 0;
  private readonly smokeTex = makeSoftSmokeTexture();
  private readonly skidGeo = new THREE.PlaneGeometry(0.28, 1.0);
  private readonly skidMat = new THREE.MeshBasicMaterial({
    color: 0x0b0d12,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  // Camera smoothing
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private shakeTimer = 0;

  private rafId = 0;
  private lastTs = 0;
  private hudEmitAccum = 0;

  constructor(canvas: HTMLCanvasElement, onHud: (snap: HudSnapshot) => void) {
    this.canvas = canvas;
    this.onHud = onHud;
    this.records = loadRecords();
    this.audio = new EvAudioSynth(this.records.muted);
    this.isTouchDevice =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      2000
    );
    this.rearCamera = new THREE.PerspectiveCamera(68, 2.35, 0.2, 420);

    // HDR Selective Bloom Post-Processing Pipeline (subtle silky halos on HDR LEDs & sun glints)
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.renderPass = new RenderPass(this.garageScene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.28,
      0.4,
      0.94
    );
    const outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);

    this.studioEnvMap = createStudioEnvironment(this.renderer);
    this.garageScene.environment = this.studioEnvMap;

    this.setupGarageStudio();
    this.loadGarageVehicle(this.vehicleId);
    this.bindKeyboardAndResize();
    this.bindOrbitCameraInput();

    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
    this.emitHud();

    // Expose deterministic QA camera hook for automated Playwright visual inspection (top-down & multi-angle Garage!)
    (window as unknown as Record<string, unknown>).__KSU_QA__ = {
      setGarageAngles: (yaw: number, pitch: number, dist: number) => {
        this.garageYaw = yaw;
        this.garagePitch = pitch;
        this.garageDist = dist;
        this.garageAutoSpinPause = 999;
      },
      setTopDownAerial: (enabled: boolean) => {
        this.topDownAerialActive = enabled;
      },
      isGarageReady: () => this.garageReady,
      isRaceReady: () => this.screen === 'racing' && this.racerRigs.size === this.racers.length && this.racers.length > 0,
    };
  }

  private setupGarageStudio(): void {
    this.garageScene.background = new THREE.Color(0x090c12);
    this.garageScene.fog = new THREE.FogExp2(0x090c12, 0.036);

    const hemi = new THREE.HemisphereLight(0xf1f5f9, 0x111827, 0.85);
    this.garageScene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 2.05);
    keyLight.position.set(5.5, 9.2, 6.0);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -5;
    keyLight.shadow.camera.right = 5;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -5;
    keyLight.shadow.bias = -0.0004;
    this.garageScene.add(keyLight);

    const orangeRim = new THREE.PointLight(0xff6200, 5.2, 16);
    orangeRim.position.set(-4.8, 3.0, -3.4);
    this.garageScene.add(orangeRim);

    const coolFill = new THREE.PointLight(0x7dd3fc, 3.2, 16);
    coolFill.position.set(4.8, 2.8, -4.2);
    this.garageScene.add(coolFill);

    // Gran Turismo 7 Polished Architectural Epoxy Concrete Showroom Floor (with normal & roughness joints!)
    const floorPbr = makeShowroomFloorPbr();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(20, 64),
      new THREE.MeshPhysicalMaterial({
        map: floorPbr.map,
        normalMap: floorPbr.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: floorPbr.roughnessMap,
        roughness: 1.0,
        metalness: 0.25,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.35,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.garageScene.add(floor);

    // Curved Architectural Cyclorama Studio Wall + Glowing Vertical LED Accent Columns
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(14.5, 14.5, 8.5, 48, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x10151f,
        roughness: 0.75,
        metalness: 0.2,
        side: THREE.BackSide,
      })
    );
    wall.position.y = 4.2;
    this.garageScene.add(wall);

    const ledPillarOrange = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(1.8, 0.62, 0.08),
    });
    const ledPillarIce = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(0.65, 1.35, 1.85),
    });
    const pillarHousingMat = new THREE.MeshStandardMaterial({
      color: 0x181f2c,
      roughness: 0.35,
      metalness: 0.8,
    });
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.35;
      const px = Math.cos(ang) * 13.6;
      const pz = Math.sin(ang) * 13.6;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 6.2, 0.26), pillarHousingMat);
      housing.position.set(px, 3.1, pz);
      housing.lookAt(0, 3.1, 0);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 5.2, 0.06),
        i % 2 === 0 ? ledPillarOrange : ledPillarIce
      );
      strip.position.set(Math.cos(ang) * 13.42, 3.1, Math.sin(ang) * 13.42);
      strip.lookAt(0, 3.1, 0);
      this.garageScene.add(housing, strip);
    }

    // Recessed Precision Brushed-Steel Motorsport Turntable Podium + Dual Halo Rings
    const podium = new THREE.Mesh(
      new THREE.CylinderGeometry(3.25, 3.5, 0.2, 64),
      new THREE.MeshPhysicalMaterial({
        color: 0x161b26,
        roughness: 0.22,
        metalness: 0.72,
        clearcoat: 0.6,
        clearcoatRoughness: 0.16,
      })
    );
    podium.position.y = 0.1;
    podium.receiveShadow = true;
    this.garageTurntable.add(podium);

    const outerGlowRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.32, 0.038, 12, 72),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.0, 0.7, 0.06) })
    );
    outerGlowRing.rotation.x = Math.PI / 2;
    outerGlowRing.position.y = 0.2;
    this.garageTurntable.add(outerGlowRing);

    const innerRimRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.85, 0.016, 10, 64),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.92, roughness: 0.18 })
    );
    innerRimRing.rotation.x = Math.PI / 2;
    innerRimRing.position.y = 0.205;
    this.garageTurntable.add(innerRimRing);

    // Overhead Suspended Studio Softbox Light Truss & Diffuser Panels
    const softboxMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(1.48, 1.54, 1.68),
    });
    const softboxFrameMat = new THREE.MeshStandardMaterial({
      color: 0x141922,
      roughness: 0.38,
      metalness: 0.85,
    });
    for (const xPos of [-2.35, 2.35]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.05, 5.8), softboxMat);
      panel.position.set(xPos, 4.4, 0);
      panel.rotation.z = xPos < 0 ? -0.22 : 0.22;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.1, 5.95), softboxFrameMat);
      frame.position.set(xPos, 4.46, 0);
      frame.rotation.z = xPos < 0 ? -0.22 : 0.22;
      this.garageScene.add(panel, frame);
    }

    this.garageScene.add(this.garageTurntable);
  }

  private loadGarageVehicle(id: VehicleId): void {
    const seq = ++this.garageLoadSeq;
    this.garageReady = false;
    void carAssetLoader.loadVehicleRig(id).then((rig) => {
      if (seq !== this.garageLoadSeq) return;
      if (this.garageCarRig) {
        this.garageTurntable.remove(this.garageCarRig.root);
      }
      rig.root.position.set(0, 0.2, 0);
      this.garageCarRig = rig;
      this.garageTurntable.add(rig.root);
      this.garageReady = true;
    });
  }

  private bindKeyboardAndResize(): void {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w, h, false);
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (this.screen === 'racing') {
        if (e.code === 'KeyC') this.toggleCamera();
        else if (e.code === 'KeyV') this.resetOrbitCamera();
        else if (e.code === 'KeyL') this.toggleLightingMode();
        else if (e.code === 'KeyM') this.toggleRearCam();
        else if (e.code === 'KeyR') this.respawnPlayerOnTrack();
        else if (e.code === 'Escape' || e.code === 'KeyP') this.pauseRace();
        else if (e.code === 'Space') e.preventDefault();
      } else if (this.screen === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) {
        this.resumeRace();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  private bindOrbitCameraInput(): void {
    const applyOrbitDelta = (dx: number, dy: number) => {
      if (this.screen === 'garage') {
        this.garageYaw -= dx * 0.0075;
        this.garagePitch = Math.max(0.06, Math.min(1.15, this.garagePitch + dy * 0.0055));
        this.garageAutoSpinPause = 5.0;
      } else if (this.screen === 'racing' || this.screen === 'paused') {
        if (this.cameraMode === 'hood') {
          this.cameraMode = 'chase';
        }
        this.raceOrbitYaw -= dx * 0.0075;
        this.raceOrbitPitch = Math.max(0.05, Math.min(1.1, this.raceOrbitPitch + dy * 0.0055));
      }
    };

    // Mouse Drag 360° Orbit on Canvas
    this.canvas.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.isDraggingOrbit = true;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;
    });

    window.addEventListener('mousemove', (e: MouseEvent) => {
      if (!this.isDraggingOrbit) return;
      const dx = e.clientX - this.dragLastX;
      const dy = e.clientY - this.dragLastY;
      this.dragLastX = e.clientX;
      this.dragLastY = e.clientY;
      applyOrbitDelta(dx, dy);
    });

    window.addEventListener('mouseup', () => {
      this.isDraggingOrbit = false;
    });

    // Double-click canvas to snap camera smoothly back behind car (or reset garage angle)
    this.canvas.addEventListener('dblclick', () => {
      if (this.screen === 'racing') {
        this.resetOrbitCamera();
      } else if (this.screen === 'garage') {
        this.garageYaw = 0.65;
        this.garagePitch = 0.28;
        this.garageDist = 5.4;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Mouse Wheel Zoom (Garage + Race)
    this.canvas.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        if (this.screen === 'garage') {
          e.preventDefault();
          this.garageDist = Math.max(3.2, Math.min(8.8, this.garageDist + e.deltaY * 0.004));
        } else if (this.screen === 'racing' || this.screen === 'paused') {
          e.preventDefault();
          this.raceOrbitDist = Math.max(4.2, Math.min(12.5, this.raceOrbitDist + e.deltaY * 0.005));
        }
      },
      { passive: false }
    );

    // Touch 1-Finger Drag 360° Orbit on Canvas (iPhone / Tablet)
    this.canvas.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        if (this.dragTouchId !== null || e.changedTouches.length === 0) return;
        const t = e.changedTouches[0];
        this.dragTouchId = t.identifier;
        this.dragLastX = t.clientX;
        this.dragLastY = t.clientY;
      },
      { passive: true }
    );

    this.canvas.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (this.dragTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.dragTouchId) {
            if (e.cancelable) e.preventDefault();
            const dx = t.clientX - this.dragLastX;
            const dy = t.clientY - this.dragLastY;
            this.dragLastX = t.clientX;
            this.dragLastY = t.clientY;
            applyOrbitDelta(dx, dy);
          }
        }
      },
      { passive: false }
    );

    const endTouch = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.dragTouchId) {
          this.dragTouchId = null;
        }
      }
    };
    this.canvas.addEventListener('touchend', endTouch);
    this.canvas.addEventListener('touchcancel', endTouch);
  }

  public resetOrbitCamera(): void {
    this.raceOrbitYaw = 0;
    this.raceOrbitPitch = 0.34;
    this.raceOrbitDist = 7.0;
    if (this.cameraMode === 'front') {
      this.cameraMode = 'chase';
      this.emitHud();
    }
  }

  // --- Public UI Controls ---
  public selectVehicle(id: VehicleId): void {
    this.vehicleId = id;
    this.loadGarageVehicle(id);
    this.emitHud();
  }

  public selectTrack(id: TrackId): void {
    this.trackId = id;
    this.emitHud();
  }

  public selectMode(mode: RaceMode): void {
    this.mode = mode;
    this.emitHud();
  }

  public toggleMute(): void {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.records.muted = next;
    saveRecords(this.records);
    this.emitHud();
  }

  public toggleCamera(): void {
    if (this.cameraMode === 'chase') {
      this.cameraMode = 'front';
      this.raceOrbitYaw = Math.PI;
      this.raceOrbitPitch = 0.24;
    } else if (this.cameraMode === 'front') {
      this.cameraMode = 'hood';
    } else {
      this.cameraMode = 'chase';
      this.raceOrbitYaw = 0;
      this.raceOrbitPitch = 0.34;
    }
    this.emitHud();
  }

  public toggleLightingMode(): void {
    this.lightingMode = this.lightingMode === 'sunset' ? 'night' : 'sunset';
    this.latestAdas.lightingMode = this.lightingMode;
    this.latestAdas.autoHeadlightsOn = this.lightingMode === 'night';
    if (this.screen === 'racing' || this.screen === 'paused') {
      this.applyRaceAtmosphere();
      this.syncHeadlightBeams();
    }
    this.emitHud();
  }

  private syncHeadlightBeams(): void {
    for (const racer of this.racers) {
      const rig = this.racerRigs.get(racer.id);
      if (!rig?.headlightBeams) continue;
      const beamOn = racer.isPlayer ? this.latestAdas.autoHeadlightsOn : this.lightingMode === 'night';
      const intensity = beamOn ? (racer.isPlayer ? 48 : 22) : 0;
      for (const beam of rig.headlightBeams) {
        beam.intensity = intensity;
      }
    }
  }

  public toggleRearCam(): void {
    this.rearCamEnabled = !this.rearCamEnabled;
    this.latestAdas.rearCamEnabled = this.rearCamEnabled;
    this.emitHud();
  }

  private applyRaceAtmosphere(): void {
    if (this.raceSkyMesh) this.raceScene.remove(this.raceSkyMesh);
    if (this.raceCloudDome) this.raceScene.remove(this.raceCloudDome);
    if (this.outdoorEnvMap) this.outdoorEnvMap.dispose();

    const isNight = this.lightingMode === 'night';
    const atmo = createOutdoorEnvironment(this.renderer, this.trackId, this.lightingMode);
    this.outdoorEnvMap = atmo.envMap;
    this.raceSunDir.copy(atmo.sunDirection);
    this.raceSkyMesh = atmo.sky;
    this.raceCloudDome = atmo.cloudDome;
    this.raceScene.environment = atmo.envMap;
    this.raceScene.add(atmo.sky);
    this.raceScene.add(atmo.cloudDome);

    if (this.raceHemi) {
      this.raceHemi.color.setHex(isNight ? 0x2a4570 : 0xb8d8ff);
      this.raceHemi.groundColor.setHex(isNight ? 0x0c111a : 0x4b4437);
      this.raceHemi.intensity = isNight ? 0.38 : 0.92;
    }
    if (this.raceSun) {
      this.raceSun.color.setHex(isNight ? 0x6b90c8 : 0xffe1b5);
      this.raceSun.intensity = isNight ? 0.52 : 2.25;
    }
    const fogCol = isNight
      ? 0x0b1426
      : this.trackId === 'menzelet'
      ? 0xc8d8e6
      : this.trackId === 'ahirdagi'
      ? 0xc9d0d8
      : 0xd8cbb8;
    const spec = TRACKS[this.trackId];
    this.raceScene.fog = new THREE.FogExp2(fogCol, spec.fogDensity * (isNight ? 1.05 : 0.68));
  }

  public setTouchInput(key: keyof ControlInputs, value: boolean): void {
    this.touchInputs[key] = value;
    if (value) this.audio.unlock();
  }

  public getTrackMinimapPoints(): Array<{ x: number; z: number }> {
    if (!this.activeTrack) return [];
    return this.activeTrack.samples
      .filter((_, idx) => idx % 3 === 0)
      .map((s) => ({ x: s.pos.x, z: s.pos.z }));
  }

  public getTrackBounds(): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
    return this.activeTrack?.bounds ?? null;
  }

  public startRace(): void {
    this.audio.unlock();
    this.raceScene = new THREE.Scene();
    this.smokes = [];
    this.skids = [];
    this.racerRigs.clear();
    this.aiProfiles.clear();
    this.finishSummary = null;
    this.sectorNotice = null;
    this.sectorNoticeTimer = 0;

    // Physical Atmospheric Sky + True HDR PMREM IBL + Volumetric Cloud Dome (Sunset / Night)!
    const hemi = new THREE.HemisphereLight(0xb8d8ff, 0x4b4437, 0.92);
    this.raceScene.add(hemi);
    this.raceHemi = hemi;

    const sun = new THREE.DirectionalLight(0xffe1b5, 2.25);
    sun.castShadow = true;
    const shadowRes = this.isTouchDevice ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowRes, shadowRes);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 230;
    sun.shadow.camera.left = -58;
    sun.shadow.camera.right = 58;
    sun.shadow.camera.top = 58;
    sun.shadow.camera.bottom = -58;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.03;
    this.raceScene.add(sun);
    this.raceScene.add(sun.target);
    this.raceSun = sun;

    this.applyRaceAtmosphere();

    this.raceOrbitYaw = 0;
    this.raceOrbitPitch = 0.34;
    this.raceOrbitDist = 7.0;
    this.cameraMode = 'chase';

    const spec = TRACKS[this.trackId];
    this.activeTrack = buildTrackWorld(this.raceScene, spec);
    // Re-apply fog color to respect night mode if user toggled night before restart
    if (this.lightingMode === 'night') {
      this.raceScene.fog = new THREE.FogExp2(0x0b1426, spec.fogDensity * 1.05);
    }

    // Spawn player + 4 AI KSÜ opponents (all 5 real KSÜ vehicles on track in Championship!)
    this.racers = [];
    const roster: Array<{ id: string; name: string; vehicleId: VehicleId; isPlayer: boolean }> = [
      { id: 'player', name: 'SEN', vehicleId: this.vehicleId, isPlayer: true },
    ];

    if (this.mode === 'championship') {
      const otherIds: VehicleId[] = (['ksu20', 'aero28', 'hand51', 'navy_gt', 'red46'] as VehicleId[]).filter(
        (v) => v !== this.vehicleId
      );
      const aiNames = ['A. Yılmaz', 'E. Kaya', 'M. Demir', 'Z. Arslan'];
      otherIds.forEach((vid, i) => {
        roster.push({ id: `ai_${i + 1}`, name: aiNames[i] ?? `KSÜ AI ${i + 1}`, vehicleId: vid, isPlayer: false });
      });
    }

    const loadSeq = ++this.raceLoadSeq;
    this.ghostCurrentFrames = [];
    this.ghostSampleAccum = 0;
    this.ghostMesh = null;

    const n = this.activeTrack.samples.length;
    roster.forEach((entry, gridIdx) => {
      // Staggered 2x2 F1 starting grid just behind Start/Finish arch
      const backSamples = 2 + Math.floor(gridIdx / 2) * 3;
      const sampleIdx = (n - backSamples) % n;
      const s = this.activeTrack!.samples[sampleIdx];
      const lateral = (gridIdx % 2 === 0 ? -1 : 1) * 2.5;
      const heading = Math.atan2(s.tangent.x, s.tangent.z);

      const racer: RacerState = {
        id: entry.id,
        name: entry.name,
        vehicleId: entry.vehicleId,
        isPlayer: entry.isPlayer,
        x: s.pos.x + s.right.x * lateral,
        y: s.pos.y,
        z: s.pos.z + s.right.z * lateral,
        heading,
        speed: 0,
        lateralVel: 0,
        steerAngle: 0,
        drifting: false,
        driftAngle: 0,
        ersActive: false,
        battery: 100,
        ersCharge: 100,
        splineIndex: sampleIdx,
        lap: 1,
        lapProgress: 0,
        totalProgress: -0.02 * (gridIdx + 1),
        lapStartTime: 0,
        bestLapMs: null,
        lastSectorIdx: 0,
        sectorTimesMs: [null, null, null],
        finished: false,
        finishTimeMs: 0,
        driftScore: 0,
        currentDriftPoints: 0,
        distanceMeters: 0,
        bodyRoll: 0,
        bodyPitch: 0,
      };
      this.racers.push(racer);

      if (!entry.isPlayer) {
        this.aiProfiles.set(racer.id, createAiProfile(gridIdx - 1));
      }

      // Async-load real Blender `.glb` model for every racer on the grid!
      void carAssetLoader.loadVehicleRig(entry.vehicleId).then((rig) => {
        if (loadSeq !== this.raceLoadSeq) return;
        rig.root.position.set(racer.x, racer.y, racer.z);
        rig.root.rotation.y = racer.heading;
        this.raceScene.add(rig.root);
        this.racerRigs.set(racer.id, rig);
        this.syncHeadlightBeams();
      });
    });

    // In Time Attack mode, prepare the translucent cyan holographic Ghost Car from the real `.glb`!
    if (this.mode === 'time_attack') {
      void carAssetLoader.loadGhostCar(this.vehicleId).then((ghost) => {
        if (loadSeq !== this.raceLoadSeq) return;
        ghost.visible = this.ghostBestFrames.length > 1;
        this.ghostMesh = ghost;
        this.raceScene.add(ghost);
      });
    }

    // Snap chase camera behind player immediately
    const player = this.racers[0];
    this.camPos.set(
      player.x - Math.sin(player.heading) * 7.8,
      player.y + 3.4,
      player.z - Math.cos(player.heading) * 7.8
    );
    this.camLook.set(player.x, player.y + 1.2, player.z);
    this.camera.fov = 64;
    this.camera.updateProjectionMatrix();

    this.raceTimeMs = 0;
    this.countdownTimer = 3.2;
    this.lastBeepSecond = 4;
    this.screen = 'racing';
    this.emitHud();
  }

  public pauseRace(): void {
    if (this.screen !== 'racing') return;
    this.screen = 'paused';
    this.audio.silenceDriving();
    this.emitHud();
  }

  public resumeRace(): void {
    if (this.screen !== 'paused') return;
    this.screen = 'racing';
    this.lastTs = performance.now();
    this.emitHud();
  }

  public returnToGarage(): void {
    this.screen = 'garage';
    this.audio.silenceDriving();
    this.camera.fov = 52;
    this.camera.updateProjectionMatrix();
    this.emitHud();
  }

  public respawnPlayerOnTrack(): void {
    const player = this.racers[0];
    if (!player || !this.activeTrack) return;
    const s = this.activeTrack.samples[player.splineIndex];
    player.x = s.pos.x;
    player.y = s.pos.y;
    player.z = s.pos.z;
    player.heading = Math.atan2(s.tangent.x, s.tangent.z);
    player.speed = 0;
    player.lateralVel = 0;
    player.driftAngle = 0;
  }

  private getPlayerInputs(): ControlInputs {
    return {
      throttle:
        this.touchInputs.throttle || this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      brake:
        this.touchInputs.brake || this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      steerLeft:
        this.touchInputs.steerLeft || this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      steerRight:
        this.touchInputs.steerRight || this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      drift:
        this.touchInputs.drift || this.keys.has('Space'),
      ers:
        this.touchInputs.ers || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };
  }

  private readonly loop = (ts: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (this.screen === 'garage') {
      if (this.garageAutoSpinPause > 0) {
        this.garageAutoSpinPause = Math.max(0, this.garageAutoSpinPause - dt);
      } else {
        this.garageYaw += dt * 0.35;
      }
      const horiz = Math.cos(this.garagePitch) * this.garageDist;
      const camY = 0.95 + Math.sin(this.garagePitch) * this.garageDist;
      this.camera.position.set(
        Math.sin(this.garageYaw) * horiz,
        camY,
        Math.cos(this.garageYaw) * horiz
      );
      this.camera.lookAt(0, 0.82, 0);
      this.renderPass.scene = this.garageScene;
      this.composer.render();
    } else if (this.activeTrack) {
      if (this.topDownAerialActive) {
        this.camera.fov = 48;
        this.camera.updateProjectionMatrix();
        this.camera.position.set(0, 425, 0.1);
        this.camera.lookAt(0, 0, 0);
      } else if (this.screen === 'racing') {
        this.updateRace(dt);
      } else {
        this.updateEffects(dt);
        if (this.racers[0]) {
          this.updateCamera(this.racers[0], dt);
        }
      }
      if (this.raceCloudDome) {
        this.raceCloudDome.rotation.y += dt * 0.0028;
      }
      if (this.raceSun && this.racers[0]) {
        const p = this.racers[0];
        this.raceSun.target.position.set(p.x, p.y, p.z);
        this.raceSun.position.set(
          p.x + this.raceSunDir.x * 92,
          p.y + this.raceSunDir.y * 92,
          p.z + this.raceSunDir.z * 92
        );
      }
      this.renderPass.scene = this.raceScene;
      this.composer.render();

      // Render Live KSÜ ADAS Rear-View Camera Picture-in-Picture Mirror!
      if (!this.topDownAerialActive && this.rearCamEnabled && (this.screen === 'racing' || this.screen === 'paused') && this.racers[0]) {
        this.renderRearViewMirror(this.racers[0]);
      }
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private updateRace(dt: number): void {
    const track = this.activeTrack!;
    const player = this.racers[0];

    if (this.sectorNoticeTimer > 0) {
      this.sectorNoticeTimer = Math.max(0, this.sectorNoticeTimer - dt);
      if (this.sectorNoticeTimer === 0) this.sectorNotice = null;
    }

    // 3-2-1-GO! Start Countdown
    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      const sec = Math.ceil(this.countdownTimer);
      if (sec < this.lastBeepSecond && sec >= 1) {
        this.lastBeepSecond = sec;
        this.audio.playCountdownBeep(false);
      } else if (this.countdownTimer === 0 && this.lastBeepSecond !== 0) {
        this.lastBeepSecond = 0;
        this.audio.playCountdownBeep(true);
      }
      this.updateCamera(player, dt);
      this.latestAdas = computeAdasTelemetry(
        player,
        this.racers,
        VEHICLES[player.vehicleId],
        track,
        this.getPlayerInputs(),
        this.lightingMode,
        this.rearCamEnabled,
        false
      );
      this.syncHeadlightBeams();
      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.06) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      return;
    }

    this.raceTimeMs += dt * 1000;
    const totalLaps = this.mode === 'championship' ? track.spec.laps : 99;
    const playerInputs = this.getPlayerInputs();

    // Update every racer
    for (const racer of this.racers) {
      const spec = VEHICLES[racer.vehicleId];
      const inputs = racer.isPlayer
        ? playerInputs
        : computeAiInputs(racer, this.aiProfiles.get(racer.id)!, track, this.racers, dt);

      const res = stepRacerPhysics(racer, spec, track, inputs, this.mode, this.raceTimeMs, dt);

      if (racer.isPlayer) {
        this.lastRegenActive = res.regenActive;
        this.lastWrongWay = res.wrongWay;
        if (res.collidedWall) {
          this.shakeTimer = 0.2;
          this.audio.playCrash(res.wallImpactStrength);
        }
        if (res.completedSector) {
          this.sectorNotice = `SEKTÖR ${res.completedSector.index}: ${(res.completedSector.timeMs / 1000).toFixed(2)}s`;
          this.sectorNoticeTimer = 2.0;
        }
        if (res.crossedLap) {
          this.audio.playLapChime();
          if (this.mode === 'time_attack' && this.ghostCurrentFrames.length > 8) {
            // Save best lap telemetry for the live cyan Ghost Car!
            if (
              this.ghostBestFrames.length === 0 ||
              (racer.bestLapMs !== null &&
                this.ghostCurrentFrames[this.ghostCurrentFrames.length - 1].tMs <= racer.bestLapMs + 120)
            ) {
              this.ghostBestFrames = [...this.ghostCurrentFrames];
              if (this.ghostMesh) this.ghostMesh.visible = true;
            }
            this.ghostCurrentFrames = [];
          }
          if (racer.bestLapMs !== null) {
            const prevRec = this.records.bestLaps[this.trackId];
            if (prevRec === undefined || racer.bestLapMs < prevRec) {
              this.records.bestLaps[this.trackId] = racer.bestLapMs;
              saveRecords(this.records);
              this.sectorNotice = `YENİ TUR REKORU! ${(racer.bestLapMs / 1000).toFixed(2)}s`;
              this.sectorNoticeTimer = 2.6;
            }
          }
          if (this.mode === 'championship' && racer.lap > totalLaps && !racer.finished) {
            racer.finished = true;
            racer.finishTimeMs = this.raceTimeMs;
            this.completeRace();
            return;
          }
        }
        // Efficiency & Drift mode finishes when battery depletes completely
        if (this.mode === 'efficiency_drift' && racer.battery <= 0.1 && racer.speed < 2) {
          racer.finished = true;
          racer.finishTimeMs = this.raceTimeMs;
          this.completeRace();
          return;
        }
      } else if (this.mode === 'championship' && racer.lap > totalLaps && !racer.finished) {
        racer.finished = true;
        racer.finishTimeMs = this.raceTimeMs;
      }
    }

    // Soft car-vs-car separation collision
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minSep = 2.5;
        if (dist > 0.001 && dist < minSep) {
          const push = (minSep - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
          if (a.isPlayer || b.isPlayer) {
            this.shakeTimer = 0.14;
            this.audio.playCrash(0.5);
          }
        }
      }
    }

    // Sync 3D visual car rigs, wheels, steering pivots, brake lights & drift smoke/skidmarks
    this.fxSpawnAccum += dt;
    const emitFx = this.fxSpawnAccum >= 0.045;
    if (emitFx) this.fxSpawnAccum = 0;

    for (const racer of this.racers) {
      const rig = this.racerRigs.get(racer.id);
      if (!rig) continue;

      rig.root.position.set(racer.x, racer.y, racer.z);
      rig.root.rotation.y = racer.heading + racer.driftAngle;
      rig.bodyGroup.rotation.z = racer.bodyRoll;
      rig.bodyGroup.rotation.x = racer.bodyPitch;

      // Wheel rotation & front wheel steering pivot
      const wheelSpin = (racer.speed / 0.35) * dt;
      rig.frontLeftWheel.rotation.x += wheelSpin;
      rig.frontRightWheel.rotation.x += wheelSpin;
      rig.rearLeftWheel.rotation.x += wheelSpin;
      rig.rearRightWheel.rotation.x += wheelSpin;
      rig.frontLeftPivot.rotation.y = racer.steerAngle;
      rig.frontRightPivot.rotation.y = racer.steerAngle;

      // HDR Brake light, ERS strip & KSÜ ADAS Auto-Headlight Beam control!
      const braking = racer.isPlayer ? playerInputs.brake : racer.speed < 18;
      for (const bl of rig.brakeLights) {
        if (braking) {
          bl.color.setRGB(2.8, 0.14, 0.1);
        } else {
          bl.color.setRGB(0.75, 0.06, 0.05);
        }
      }
      for (const glow of rig.ersGlow) {
        glow.visible = racer.ersActive;
      }
      if (rig.headlightBeams) {
        const beamOn = racer.isPlayer ? this.latestAdas.autoHeadlightsOn : this.lightingMode === 'night';
        const intensity = beamOn ? (racer.isPlayer ? 36 : 16) : 0;
        for (const beam of rig.headlightBeams) {
          beam.intensity = intensity;
        }
      }

      // Rear tire drift smoke & asphalt skid marks
      if (emitFx && racer.drifting && Math.abs(racer.speed) > 12) {
        const yaw = racer.heading + racer.driftAngle;
        const backX = -Math.sin(yaw) * 1.25;
        const backZ = -Math.cos(yaw) * 1.25;
        const sideX = Math.cos(yaw) * 0.78;
        const sideZ = -Math.sin(yaw) * 0.78;

        for (const s of [-1, 1]) {
          const wx = racer.x + backX + sideX * s;
          const wz = racer.z + backZ + sideZ * s;
          this.spawnSmoke(wx, racer.y + 0.18, wz);
          this.spawnSkid(wx, racer.y + 0.075, wz, yaw);
        }
      }
    }

    // Compute KSÜ ADAS Real-Time Sensor Fusion (Auto Headlights, Blind Spot, Lane Assist, Traffic Sign, 100 km Range!)
    const playerSpec = VEHICLES[player.vehicleId];
    this.latestAdas = computeAdasTelemetry(
      player,
      this.racers,
      playerSpec,
      track,
      playerInputs,
      this.lightingMode,
      this.rearCamEnabled,
      this.lastRegenActive
    );

    // Time Attack Ghost Car recording & smooth playback along best lap!
    if (this.mode === 'time_attack') {
      const lapElapsed = Math.max(0, this.raceTimeMs - player.lapStartTime);
      this.ghostSampleAccum += dt;
      if (this.ghostSampleAccum >= 0.065) {
        this.ghostSampleAccum = 0;
        this.ghostCurrentFrames.push({
          tMs: lapElapsed,
          x: player.x,
          y: player.y,
          z: player.z,
          heading: player.heading,
          driftAngle: player.driftAngle,
        });
      }
      if (this.ghostMesh && this.ghostBestFrames.length > 1) {
        this.ghostMesh.visible = true;
        const frames = this.ghostBestFrames;
        const maxT = frames[frames.length - 1].tMs;
        const tQuery = maxT > 100 ? lapElapsed % maxT : 0;
        let idx = 0;
        while (idx < frames.length - 2 && frames[idx + 1].tMs < tQuery) idx++;
        const a = frames[idx];
        const b = frames[idx + 1];
        const f = Math.max(0, Math.min(1, (tQuery - a.tMs) / Math.max(1, b.tMs - a.tMs)));
        this.ghostMesh.position.set(
          a.x + (b.x - a.x) * f,
          a.y + (b.y - a.y) * f,
          a.z + (b.z - a.z) * f
        );
        let dH = b.heading + b.driftAngle - (a.heading + a.driftAngle);
        while (dH > Math.PI) dH -= Math.PI * 2;
        while (dH < -Math.PI) dH += Math.PI * 2;
        this.ghostMesh.rotation.y = a.heading + a.driftAngle + dH * f;
      }
    }

    // Update EV Motor & Tire Drift Audio
    this.audio.updateTelemetry(
      Math.abs(player.speed) / (playerSpec.maxSpeedKmh / 3.6),
      playerInputs.throttle,
      player.drifting,
      player.ersActive
    );

    this.updateEffects(dt);
    this.updateCamera(player, dt);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.055) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private spawnSmoke(x: number, y: number, z: number): void {
    if (this.smokes.length > 75) return;
    const mat = new THREE.SpriteMaterial({
      map: this.smokeTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y + 0.12, z);
    sprite.scale.set(0.65, 0.65, 1);
    this.raceScene.add(sprite);
    this.smokes.push({
      sprite,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 0.9 + Math.random() * 1.1,
      vz: (Math.random() - 0.5) * 1.4,
      life: 0,
      maxLife: 0.62,
    });
  }

  private spawnSkid(x: number, y: number, z: number, yaw: number): void {
    if (this.skids.length > 150) {
      const oldest = this.skids.shift()!;
      this.raceScene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(this.skidGeo, this.skidMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -yaw;
    mesh.position.set(x, y, z);
    this.raceScene.add(mesh);
    this.skids.push({ mesh, life: 5.5 });
  }

  private updateEffects(dt: number): void {
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.raceScene.remove(s.sprite);
        s.sprite.material.dispose();
        this.smokes.splice(i, 1);
      } else {
        s.sprite.position.x += s.vx * dt;
        s.sprite.position.y += s.vy * dt;
        s.sprite.position.z += s.vz * dt;
        const t = s.life / s.maxLife;
        const sc = 0.65 + t * 2.5;
        s.sprite.scale.set(sc, sc, 1);
        s.sprite.material.opacity = 0.52 * (1 - t);
      }
    }

    for (let i = this.skids.length - 1; i >= 0; i--) {
      this.skids[i].life -= dt;
      if (this.skids[i].life <= 0) {
        this.raceScene.remove(this.skids[i].mesh);
        this.skids.splice(i, 1);
      }
    }
  }

  private updateCamera(player: RacerState, dt: number): void {
    const spec = VEHICLES[player.vehicleId];
    const speedRatio = Math.min(1.2, Math.abs(player.speed) / (spec.maxSpeedKmh / 3.6));

    // Dynamic FOV speed sensation
    const baseFov = this.cameraMode === 'chase' ? 62 : 70;
    const targetFov = baseFov + speedRatio * 14 + (player.ersActive ? 7 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
    this.camera.updateProjectionMatrix();

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      shakeX = (Math.random() - 0.5) * 0.35;
      shakeY = (Math.random() - 0.5) * 0.25;
    }

    const rig = this.racerRigs.get(player.id);
    const lookBackHeld = this.keys.has('KeyB');
    if (this.cameraMode === 'hood' && !lookBackHeld) {
      if (rig) rig.bodyGroup.visible = true;
      const yaw = player.heading + player.driftAngle;
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      this.camera.position.set(
        player.x + fx * 0.48 + shakeX,
        player.y + 1.35 + shakeY,
        player.z + fz * 0.48
      );
      this.camera.lookAt(player.x + fx * 22, player.y + 1.05, player.z + fz * 22);
    } else {
      if (rig) rig.bodyGroup.visible = true;
      // Full 360° spherical orbit around the car!
      // orbitYaw = 0 => behind car, orbitYaw = PI (or hold B / 'front' mode) => directly in front viewing car's nose!
      const effectiveOrbitYaw = lookBackHeld
        ? Math.PI
        : this.cameraMode === 'front' && !this.isDraggingOrbit && Math.abs(this.raceOrbitYaw - Math.PI) < 0.05
        ? Math.PI
        : this.raceOrbitYaw;

      const worldOrbitAngle = player.heading + effectiveOrbitYaw;
      const dist = this.raceOrbitDist + speedRatio * 0.85;
      const horiz = Math.cos(this.raceOrbitPitch) * dist;
      const heightOff = 1.05 + Math.sin(this.raceOrbitPitch) * dist;

      // Behind car is (-sin(heading), -cos(heading)); adding orbitYaw rotates full 360° cleanly
      const targetPos = new THREE.Vector3(
        player.x - Math.sin(worldOrbitAngle) * horiz,
        player.y + heightOff,
        player.z - Math.cos(worldOrbitAngle) * horiz
      );

      // Look slightly ahead when behind car, or directly at car center when orbiting/looking at front
      const frontLookWeight = Math.max(0, Math.cos(effectiveOrbitYaw));
      const targetLook = new THREE.Vector3(
        player.x + Math.sin(player.heading) * (5.2 * frontLookWeight),
        player.y + 0.95,
        player.z + Math.cos(player.heading) * (5.2 * frontLookWeight)
      );

      const lerpSpeed = this.isDraggingOrbit || lookBackHeld ? 20 : 10.5;
      this.camPos.lerp(targetPos, Math.min(1, dt * lerpSpeed));
      this.camLook.lerp(targetLook, Math.min(1, dt * 14));
      this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
      this.camera.lookAt(this.camLook);
    }
  }

  private completeRace(): void {
    const player = this.racers[0];
    this.audio.silenceDriving();
    this.audio.playLapChime();

    const sorted = this.getSortedRacers();
    const playerPos = sorted.findIndex((r) => r.isPlayer) + 1;

    let isNewRecord = false;
    if (this.mode === 'efficiency_drift') {
      const totalDrift = player.driftScore + player.currentDriftPoints + Math.round(player.distanceMeters * 0.5);
      const prev = this.records.bestDriftScores[this.trackId] ?? 0;
      if (totalDrift > prev) {
        this.records.bestDriftScores[this.trackId] = totalDrift;
        saveRecords(this.records);
        isNewRecord = true;
      }
      this.finishSummary = {
        headline: `VERİMLİLİK SKORU: ${totalDrift.toLocaleString('tr-TR')}`,
        subline: `${Math.round(player.distanceMeters)}m mesafe • Drift Puanı: ${player.driftScore}`,
        isNewRecord,
        totalTimeMs: this.raceTimeMs,
        bestLapMs: player.bestLapMs,
        driftScore: totalDrift,
        distanceMeters: Math.round(player.distanceMeters),
        batteryLeft: Math.round(player.battery),
      };
    } else {
      const prevBest = this.records.bestLaps[this.trackId];
      if (player.bestLapMs !== null && (prevBest === undefined || player.bestLapMs <= prevBest)) {
        isNewRecord = true;
      }
      this.finishSummary = {
        headline:
          playerPos === 1
            ? '🏆 ŞAMPİYON! 1. SIRADA BİTİRDİN!'
            : `YARIŞ TAMAMLANDI — ${playerPos}. SIRA`,
        subline: `${TRACKS[this.trackId].name} • ${VEHICLES[this.vehicleId].name}`,
        isNewRecord,
        totalTimeMs: this.raceTimeMs,
        bestLapMs: player.bestLapMs,
        driftScore: player.driftScore,
        distanceMeters: Math.round(player.distanceMeters),
        batteryLeft: Math.round(player.battery),
      };
    }

    this.screen = 'finished';
    this.emitHud();
  }

  private getSortedRacers(): RacerState[] {
    return [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
  }

  /**
   * Renders live Rear-View Camera PiP directly into the top-center glassmorphic mirror frame
   * using WebGL setViewport + setScissor (zero extra post-processing overhead -> stays 60 FPS on iPhone!)
   */
  private renderRearViewMirror(player: RacerState): void {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const pipW = Math.min(232, Math.max(142, Math.round(w * 0.2)));
    const pipH = Math.round(pipW * 0.36);
    const pipX = Math.round((w - pipW) * 0.5);
    const topOffset = 54;
    const pipY = Math.max(8, h - topOffset - pipH);

    const yaw = player.heading + player.driftAngle;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);

    this.rearCamera.aspect = pipW / Math.max(1, pipH);
    this.rearCamera.updateProjectionMatrix();
    this.rearCamera.position.set(player.x - fx * 2.15, player.y + 1.18, player.z - fz * 2.15);
    this.rearCamera.lookAt(player.x - fx * 34, player.y + 0.95, player.z - fz * 34);

    const prevAutoClear = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.setScissorTest(true);
    this.renderer.setViewport(pipX, pipY, pipW, pipH);
    this.renderer.setScissor(pipX, pipY, pipW, pipH);
    this.renderer.clearDepth();
    this.renderer.render(this.raceScene, this.rearCamera);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.autoClear = prevAutoClear;
  }

  private emitHud(): void {
    const player = this.racers[0];
    const sorted = this.getSortedRacers();
    const pos = player ? Math.max(1, sorted.findIndex((r) => r.isPlayer) + 1) : 1;
    const track = TRACKS[this.trackId];

    let countdownText: string | null = null;
    if (this.screen === 'racing' && this.countdownTimer > 0) {
      countdownText = String(Math.ceil(this.countdownTimer));
    } else if (this.screen === 'racing' && this.raceTimeMs > 0 && this.raceTimeMs < 750) {
      countdownText = 'BAŞLA!';
    }

    this.onHud({
      screen: this.screen,
      mode: this.mode,
      trackId: this.trackId,
      vehicleId: this.vehicleId,
      cameraMode: this.cameraMode,
      speedKmh: player ? Math.round(Math.abs(player.speed) * 3.6) : 0,
      battery: player ? Math.round(player.battery) : 100,
      ersCharge: player ? Math.round(player.ersCharge) : 100,
      ersActive: Boolean(player?.ersActive),
      drifting: Boolean(player?.drifting),
      regenActive: this.lastRegenActive,
      position: pos,
      totalRacers: Math.max(1, this.racers.length),
      lap: player ? Math.min(track.laps, player.lap) : 1,
      totalLaps: this.mode === 'championship' ? track.laps : 0,
      raceTimeMs: this.raceTimeMs,
      currentLapMs: player ? Math.max(0, this.raceTimeMs - player.lapStartTime) : 0,
      bestLapMs: player?.bestLapMs ?? null,
      recordLapMs: this.records.bestLaps[this.trackId] ?? null,
      sectorNotice: this.sectorNotice,
      countdownText,
      driftScore: player?.driftScore ?? 0,
      currentDriftPoints: player?.currentDriftPoints ?? 0,
      distanceMeters: player ? Math.round(player.distanceMeters) : 0,
      wrongWay: this.lastWrongWay,
      muted: this.audio.isMuted(),
      isTouchDevice: this.isTouchDevice,
      adas: this.latestAdas,
      minimapDots: this.racers.map((r) => ({
        x: r.x,
        z: r.z,
        isPlayer: r.isPlayer,
        color: r.isPlayer ? '#ff5a00' : VEHICLES[r.vehicleId].accentColor,
      })),
      standings: sorted.map((r, i) => ({
        pos: i + 1,
        name: r.name,
        vehicleName: VEHICLES[r.vehicleId].name,
        isPlayer: r.isPlayer,
        timeMs: r.finished ? r.finishTimeMs : this.raceTimeMs,
        bestLapMs: r.bestLapMs,
        finished: r.finished,
      })),
      finishSummary: this.finishSummary,
    });
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.audio.silenceDriving();
    this.renderer.dispose();
  }
}
