import { ControlInputs } from './physics';
import { BuiltTrack } from './trackBuilder';
import { RacerState } from './types';

export interface AiProfile {
  targetLaneOffset: number;
  laneTimer: number;
  skillPace: number;
  lookAheadSteps: number;
}

export function createAiProfile(index: number): AiProfile {
  return {
    targetLaneOffset: (index - 1) * 2.4,
    laneTimer: 2.0 + index * 1.1,
    skillPace: 0.87 + index * 0.045, // Varied competitive field around player
    lookAheadSteps: 8 + index,
  };
}

/**
 * Computes steering, throttle, brake, drift, and overtaking lane inputs for an AI opponent.
 */
export function computeAiInputs(
  racer: RacerState,
  profile: AiProfile,
  track: BuiltTrack,
  allRacers: RacerState[],
  dt: number
): ControlInputs {
  const n = track.samples.length;

  // Dynamic overtaking check: if another car is close ahead on same lane, shift lane smoothly
  profile.laneTimer -= dt;
  if (profile.laneTimer <= 0) {
    profile.laneTimer = 2.6 + Math.random() * 2.8;
    profile.targetLaneOffset = (Math.random() - 0.5) * (track.halfWidth * 1.05);
  }

  for (const other of allRacers) {
    if (other.id === racer.id) continue;
    const dx = other.x - racer.x;
    const dz = other.z - racer.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 9.5) {
      const fwdX = Math.sin(racer.heading);
      const fwdZ = Math.cos(racer.heading);
      const aheadDot = (dx * fwdX + dz * fwdZ) / Math.max(0.1, dist);
      if (aheadDot > 0.55) {
        const curSample = track.samples[racer.splineIndex];
        const sideDot = dx * curSample.right.x + dz * curSample.right.z;
        profile.targetLaneOffset = sideDot > 0 ? -track.halfWidth * 0.45 : track.halfWidth * 0.45;
      }
    }
  }

  const targetIdx = (racer.splineIndex + profile.lookAheadSteps) % n;
  const farIdx = (racer.splineIndex + profile.lookAheadSteps + 10) % n;
  const targetSample = track.samples[targetIdx];
  const farSample = track.samples[farIdx];

  const tx = targetSample.pos.x + targetSample.right.x * profile.targetLaneOffset;
  const tz = targetSample.pos.z + targetSample.right.z * profile.targetLaneOffset;

  const desiredHeading = Math.atan2(tx - racer.x, tz - racer.z);
  let angleDiff = desiredHeading - racer.heading;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  // Estimate upcoming corner sharpness from tangent dot product
  const cornerDot =
    targetSample.tangent.x * farSample.tangent.x + targetSample.tangent.z * farSample.tangent.z;
  const sharpTurn = cornerDot < 0.78;
  const mediumTurn = cornerDot < 0.91;

  const targetCornerSpeed = sharpTurn ? 22 : mediumTurn ? 34 : 58;
  const desiredMax = targetCornerSpeed * profile.skillPace;

  const steerLeft = angleDiff > 0.065;
  const steerRight = angleDiff < -0.065;
  const brake = racer.speed > desiredMax + 4;
  const throttle = !brake && racer.speed < desiredMax;
  const drift = sharpTurn && Math.abs(angleDiff) > 0.35 && racer.speed > 20;
  const ers = !mediumTurn && Math.abs(angleDiff) < 0.12 && racer.ersCharge > 65 && racer.speed > 24;

  return { throttle, brake, steerLeft, steerRight, drift, ers };
}
