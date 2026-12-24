import type * as THREE from 'three';

export type VehicleId = 'ksu20' | 'aero28' | 'hand51' | 'navy_gt' | 'red46';

export type TrackId = 'avsar' | 'ahirdagi' | 'menzelet';

export type RaceMode = 'championship' | 'time_attack' | 'efficiency_drift';

export type GameScreen = 'garage' | 'racing' | 'paused' | 'finished';

export type CameraMode = 'chase' | 'front' | 'hood';

export type LightingMode = 'sunset' | 'night';

export interface VehicleStatsDisplay {
  speed: number; // 0-100
  accel: number; // 0-100
  handling: number; // 0-100
  battery: number; // 0-100
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  subtitle: string;
  badge: string;
  number: string;
  primaryColor: string;
  accentColor: string;
  nominalRangeKm: number;
  displayStats: VehicleStatsDisplay;
  // Physics tuning
  maxSpeedKmh: number;
  accelForce: number;
  brakeForce: number;
  turnRate: number;
  grip: number;
  driftFactor: number;
  batteryDrainRate: number; // % per second at full throttle
  regenRate: number; // % per second while braking/drifting
  ersPowerMult: number;
}

export interface TrackWaypoint {
  x: number;
  y: number;
  z: number;
}

export interface TrackSpec {
  id: TrackId;
  name: string;
  location: string;
  subtitle: string;
  difficulty: 'Dengeli' | 'Teknik / Drift' | 'Yüksek Hız';
  roadWidth: number;
  laps: number;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  groundColor: number;
  waypoints: TrackWaypoint[];
}

export interface CarVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontLeftWheel: THREE.Group;
  frontRightWheel: THREE.Group;
  rearLeftWheel: THREE.Group;
  rearRightWheel: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  brakeLights: THREE.MeshBasicMaterial[];
  ersGlow: THREE.Mesh[];
  headlightBeams?: THREE.SpotLight[];
  headlightEmitterMats?: THREE.MeshBasicMaterial[];
}

export interface RacerState {
  id: string;
  name: string;
  vehicleId: VehicleId;
  isPlayer: boolean;
  x: number;
  y: number;
  z: number;
  heading: number; // radians, 0 = +Z
  speed: number; // m/s
  lateralVel: number;
  steerAngle: number;
  drifting: boolean;
  driftAngle: number;
  ersActive: boolean;
  battery: number; // 0-100
  ersCharge: number; // 0-100
  // Lap & spline progress
  splineIndex: number;
  lap: number; // 1..totalLaps
  lapProgress: number; // 0..1
  totalProgress: number;
  lapStartTime: number;
  bestLapMs: number | null;
  lastSectorIdx: number;
  sectorTimesMs: [number | null, number | null, number | null];
  finished: boolean;
  finishTimeMs: number;
  // Drift & Efficiency scoring
  driftScore: number;
  currentDriftPoints: number;
  distanceMeters: number;
  // Visual sway
  bodyRoll: number;
  bodyPitch: number;
}

export interface MinimapDot {
  x: number;
  z: number;
  isPlayer: boolean;
  color: string;
}

export interface AdasTrafficSign {
  code: string;
  label: string;
  severity: 'info' | 'warn' | 'danger';
}

export interface AdasTelemetry {
  autoHeadlightsOn: boolean;
  lightingMode: LightingMode;
  blindSpotLeft: boolean;
  blindSpotRight: boolean;
  laneOffsetNorm: number; // -1..+1
  laneWarning: 'ok' | 'left' | 'right';
  trafficSign: AdasTrafficSign;
  rearCamEnabled: boolean;
  rangeKm: number;
  powerKw: number; // positive = motor draw, negative = regen charging
}

export interface HudSnapshot {
  screen: GameScreen;
  mode: RaceMode;
  trackId: TrackId;
  vehicleId: VehicleId;
  cameraMode: CameraMode;
  speedKmh: number;
  battery: number;
  ersCharge: number;
  ersActive: boolean;
  drifting: boolean;
  regenActive: boolean;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTimeMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  recordLapMs: number | null;
  sectorNotice: string | null;
  countdownText: string | null;
  driftScore: number;
  currentDriftPoints: number;
  distanceMeters: number;
  wrongWay: boolean;
  muted: boolean;
  isTouchDevice: boolean;
  adas: AdasTelemetry;
  minimapDots: MinimapDot[];
  standings: Array<{
    pos: number;
    name: string;
    vehicleName: string;
    isPlayer: boolean;
    timeMs: number;
    bestLapMs: number | null;
    finished: boolean;
  }>;
  finishSummary: {
    headline: string;
    subline: string;
    isNewRecord: boolean;
    totalTimeMs: number;
    bestLapMs: number | null;
    driftScore: number;
    distanceMeters: number;
    batteryLeft: number;
  } | null;
}

export interface StoredRecords {
  bestLaps: Partial<Record<TrackId, number>>;
  bestDriftScores: Partial<Record<TrackId, number>>;
  muted: boolean;
}
