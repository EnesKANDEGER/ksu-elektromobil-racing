import { BuiltTrack } from './trackBuilder';
import { RaceMode, RacerState, VehicleSpec } from './types';

export interface ControlInputs {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  drift: boolean;
  ers: boolean;
}

export interface PhysicsStepResult {
  collidedWall: boolean;
  wallImpactStrength: number;
  crossedLap: boolean;
  completedSector: { index: number; timeMs: number } | null;
  regenActive: boolean;
  wrongWay: boolean;
}

export function findNearestSplineIndex(track: BuiltTrack, x: number, z: number, hintIdx: number): number {
  const n = track.samples.length;
  let bestIdx = hintIdx % n;
  let bestDistSq = Infinity;

  // Fast local window search around previous spline index
  const windowSize = 24;
  for (let offset = -windowSize; offset <= windowSize; offset++) {
    const idx = (hintIdx + offset + n) % n;
    const p = track.samples[idx].pos;
    const dx = x - p.x;
    const dz = z - p.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = idx;
    }
  }

  // Global fallback if car somehow teleported or strayed far
  if (bestDistSq > 45 * 45) {
    for (let i = 0; i < n; i++) {
      const p = track.samples[i].pos;
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
  }

  return bestIdx;
}

export function stepRacerPhysics(
  racer: RacerState,
  spec: VehicleSpec,
  track: BuiltTrack,
  inputs: ControlInputs,
  mode: RaceMode,
  raceTimeMs: number,
  dt: number
): PhysicsStepResult {
  const maxSpeedMs = spec.maxSpeedKmh / 3.6;

  // Battery & ERS management
  const canDriveFull = mode !== 'efficiency_drift' || racer.battery > 0.5;
  const ersActive =
    inputs.ers && racer.ersCharge > 4 && inputs.throttle && canDriveFull && racer.speed > 4;
  racer.ersActive = ersActive;

  const effectiveMaxSpeed = maxSpeedMs * (ersActive ? spec.ersPowerMult : 1.0) * (canDriveFull ? 1 : 0.35);
  const effectiveAccel = spec.accelForce * (ersActive ? 1.45 : 1.0) * (canDriveFull ? 1 : 0.3);

  // Longitudinal acceleration / braking / aerodynamic drag
  let accel = 0;
  if (inputs.throttle) {
    // Smooth EV instant low-end torque curve
    const speedFrac = Math.max(0, racer.speed / Math.max(1, effectiveMaxSpeed));
    const torqueCurve = 1.25 - 0.55 * speedFrac;
    accel += effectiveAccel * Math.max(0.25, torqueCurve);
  }

  if (inputs.brake) {
    if (racer.speed > 1.2) {
      accel -= spec.brakeForce;
    } else {
      // Reverse gear
      accel -= spec.accelForce * 0.45;
    }
  }

  // Rolling resistance + aerodynamic drag
  const drag = 0.0042 * racer.speed * Math.abs(racer.speed) + 0.45 * racer.speed;
  racer.speed += (accel - drag) * dt;
  racer.speed = Math.max(-14, Math.min(effectiveMaxSpeed, racer.speed));
  if (!inputs.throttle && !inputs.brake && Math.abs(racer.speed) < 0.25) {
    racer.speed = 0;
  }

  // Steering & Drift slip dynamics
  const rawSteer = (inputs.steerLeft ? 1 : 0) - (inputs.steerRight ? 1 : 0);
  racer.steerAngle += (rawSteer * 0.52 - racer.steerAngle) * Math.min(1, dt * 12);

  const speedFactor = Math.min(1, Math.abs(racer.speed) / 8.5);
  const highSpeedSteerDamp = 1 - Math.min(0.32, (Math.abs(racer.speed) / maxSpeedMs) * 0.32);
  const wantDrift = inputs.drift && Math.abs(racer.speed) > 13 && Math.abs(rawSteer) > 0.1;
  racer.drifting = wantDrift;

  const turnBoost = wantDrift ? 1.38 : 1.0;
  const dirSign = racer.speed >= -0.1 ? 1 : -1;
  racer.heading += rawSteer * spec.turnRate * turnBoost * speedFactor * highSpeedSteerDamp * dirSign * dt;

  // Drift lateral velocity + body yaw slip angle
  const targetDriftAngle = wantDrift ? rawSteer * 0.36 : 0;
  racer.driftAngle += (targetDriftAngle - racer.driftAngle) * Math.min(1, dt * 8);

  if (wantDrift) {
    racer.lateralVel += rawSteer * Math.abs(racer.speed) * 0.32 * dt;
    racer.lateralVel *= Math.pow(spec.driftFactor, dt * 60);
    // Slight drift speed bleed for authentic cornering
    racer.speed *= Math.max(0.92, 1 - 0.16 * dt);
  } else {
    racer.lateralVel *= Math.exp(-spec.grip * dt);
  }

  // World-space displacement
  const fwdX = Math.sin(racer.heading);
  const fwdZ = Math.cos(racer.heading);
  const rightX = Math.cos(racer.heading);
  const rightZ = -Math.sin(racer.heading);

  const vx = fwdX * racer.speed + rightX * racer.lateralVel;
  const vz = fwdZ * racer.speed + rightZ * racer.lateralVel;

  racer.x += vx * dt;
  racer.z += vz * dt;
  racer.distanceMeters += Math.hypot(vx, vz) * dt;

  // Suspension body roll & acceleration pitch
  const targetRoll = -rawSteer * Math.min(0.11, (Math.abs(racer.speed) / maxSpeedMs) * 0.1) * (wantDrift ? 1.4 : 1);
  const targetPitch = (inputs.brake ? 0.045 : 0) - (inputs.throttle ? (ersActive ? 0.055 : 0.025) : 0);
  racer.bodyRoll += (targetRoll - racer.bodyRoll) * Math.min(1, dt * 10);
  racer.bodyPitch += (targetPitch - racer.bodyPitch) * Math.min(1, dt * 10);

  // Battery & Regenerative Braking / Drift Energy Recovery
  const regenActive = (inputs.brake && racer.speed > 4) || wantDrift;
  if (ersActive) {
    racer.ersCharge = Math.max(0, racer.ersCharge - 26 * dt);
    racer.battery = Math.max(0, racer.battery - spec.batteryDrainRate * 1.9 * dt);
  } else if (regenActive) {
    racer.battery = Math.min(100, racer.battery + spec.regenRate * dt);
    racer.ersCharge = Math.min(100, racer.ersCharge + (wantDrift ? 18 : 11) * dt);
  } else if (inputs.throttle) {
    const drainScale = mode === 'efficiency_drift' ? 1.35 : 0.45;
    racer.battery = Math.max(0, racer.battery - spec.batteryDrainRate * drainScale * dt);
    racer.ersCharge = Math.min(100, racer.ersCharge + 3.2 * dt);
  } else {
    racer.ersCharge = Math.min(100, racer.ersCharge + 2.5 * dt);
  }

  // Drift score accumulation
  if (wantDrift && Math.abs(racer.speed) > 14) {
    const pts = Math.round((Math.abs(racer.speed) * 3.4 + Math.abs(racer.lateralVel) * 6) * dt);
    racer.currentDriftPoints += pts;
  } else if (racer.currentDriftPoints > 0) {
    racer.driftScore += racer.currentDriftPoints;
    racer.currentDriftPoints = 0;
  }

  // Track spline projection, elevation Y, and guardrail boundary containment
  const prevIdx = racer.splineIndex;
  const newIdx = findNearestSplineIndex(track, racer.x, racer.z, prevIdx);
  racer.splineIndex = newIdx;

  const sample = track.samples[newIdx];
  const relX = racer.x - sample.pos.x;
  const relZ = racer.z - sample.pos.z;
  const lateralOffset = relX * sample.right.x + relZ * sample.right.z;

  // Smooth elevation follow
  racer.y += (sample.pos.y - racer.y) * Math.min(1, dt * 18);

  const maxLateral = track.halfWidth + 0.55;
  let collidedWall = false;
  let wallImpactStrength = 0;

  if (Math.abs(lateralOffset) > maxLateral) {
    const clamped = Math.sign(lateralOffset) * maxLateral;
    const correction = clamped - lateralOffset;
    racer.x += sample.right.x * correction;
    racer.z += sample.right.z * correction;

    wallImpactStrength = Math.min(1, Math.abs(racer.speed) / 35);
    if (wallImpactStrength > 0.22) {
      collidedWall = true;
    }
    racer.speed *= 0.78;
    racer.lateralVel *= -0.25;
    if (racer.currentDriftPoints > 0) {
      // Wall hit banks half points so it still feels rewarding without abuse
      racer.driftScore += Math.floor(racer.currentDriftPoints * 0.5);
      racer.currentDriftPoints = 0;
    }
  }

  // Wrong-way check (dot product of car forward vs track tangent)
  const forwardDot = fwdX * sample.tangent.x + fwdZ * sample.tangent.z;
  const wrongWay = forwardDot < -0.35 && racer.speed > 3;

  // Lap & 3-sector progress tracking
  const n = track.samples.length;
  const prevProg = prevIdx / n;
  const newProg = newIdx / n;
  let crossedLap = false;
  let completedSector: { index: number; timeMs: number } | null = null;

  if (prevProg > 0.82 && newProg < 0.18) {
    const lapTime = raceTimeMs - racer.lapStartTime;
    if (lapTime > 4000) {
      crossedLap = true;
      if (racer.bestLapMs === null || lapTime < racer.bestLapMs) {
        racer.bestLapMs = lapTime;
      }
      racer.lap += 1;
      racer.lapStartTime = raceTimeMs;
      racer.lastSectorIdx = 0;
      racer.sectorTimesMs = [null, null, null];
    }
  }

  const sectorIdx = newProg < 0.333 ? 0 : newProg < 0.666 ? 1 : 2;
  if (sectorIdx > racer.lastSectorIdx && !crossedLap) {
    const secTime = raceTimeMs - racer.lapStartTime;
    racer.sectorTimesMs[racer.lastSectorIdx] = secTime;
    completedSector = { index: racer.lastSectorIdx + 1, timeMs: secTime };
    racer.lastSectorIdx = sectorIdx;
  }

  racer.lapProgress = newProg;
  racer.totalProgress = (racer.lap - 1) + newProg;

  return {
    collidedWall,
    wallImpactStrength,
    crossedLap,
    completedSector,
    regenActive,
    wrongWay,
  };
}
