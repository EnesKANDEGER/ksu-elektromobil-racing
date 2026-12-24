import { ControlInputs } from './physics';
import { BuiltTrack } from './trackBuilder';
import { AdasTelemetry, AdasTrafficSign, LightingMode, RacerState, VehicleSpec } from './types';

/**
 * KSÜ ADAS Real-Time Sensor Fusion & EV Telemetry Module:
 * Computes all 6 TEKNO-GT ADAS functions every frame:
 *  1. Otomatik Far (Auto Headlights — Night mode OR inside KSÜ Solar Tunnel!)
 *  2. Kör Nokta Algılama (Left/Right Blind-Spot Radar against live opponents)
 *  3. Şerit Takip (Lane Centering & Curb Departure Warning)
 *  4. Trafik İşaret Algılayıcı (Lookahead curvature sign classifier: 120 / 80 / 50 / Keskin Viraj)
 *  5. 100 km EV Range & Instantaneous kW Power / Regen Calculation
 *  6. Geri Görüş Kamerası status flag
 */
export function computeAdasTelemetry(
  player: RacerState,
  allRacers: RacerState[],
  spec: VehicleSpec,
  track: BuiltTrack,
  inputs: ControlInputs,
  lightingMode: LightingMode,
  rearCamEnabled: boolean,
  regenActive: boolean
): AdasTelemetry {
  const n = track.samples.length;
  const curSample = track.samples[player.splineIndex % n];

  // 1. Auto Headlights: ON in Night mode OR inside shaded Avşar Solar Tunnel (lapProgress 0.415..0.48)
  const inSolarTunnel =
    track.spec.id === 'avsar' && player.lapProgress >= 0.415 && player.lapProgress <= 0.482;
  const autoHeadlightsOn = lightingMode === 'night' || inSolarTunnel;

  // 2. Blind Spot Detection (local car frame: forward = (sin h, cos h), right = (cos h, -sin h))
  const fwdX = Math.sin(player.heading);
  const fwdZ = Math.cos(player.heading);
  const rightX = Math.cos(player.heading);
  const rightZ = -Math.sin(player.heading);

  let blindSpotLeft = false;
  let blindSpotRight = false;

  for (const other of allRacers) {
    if (other.id === player.id) continue;
    const dx = other.x - player.x;
    const dz = other.z - player.z;
    const localZ = dx * fwdX + dz * fwdZ;
    const localX = dx * rightX + dz * rightZ;

    // Blind spot envelope: 11m behind rear bumper up to +2.8m beside doors
    if (localZ >= -11.5 && localZ <= 2.8) {
      if (localX <= -1.35 && localX >= -6.4) blindSpotLeft = true;
      if (localX >= 1.35 && localX <= 6.4) blindSpotRight = true;
    }
  }

  // 3. Lane Keeping Assist (normalized lateral offset from track centerline: -1 left edge .. +1 right edge)
  const relX = player.x - curSample.pos.x;
  const relZ = player.z - curSample.pos.z;
  const lateralOffset = relX * curSample.right.x + relZ * curSample.right.z;
  const laneOffsetNorm = Math.max(-1, Math.min(1, lateralOffset / Math.max(1, track.halfWidth)));
  const laneWarning: 'ok' | 'left' | 'right' =
    laneOffsetNorm < -0.68 ? 'left' : laneOffsetNorm > 0.68 ? 'right' : 'ok';

  // 4. Traffic Sign Recognition via spline lookahead curvature (12..26 samples ahead ~ 40m..90m)
  const sAhead1 = track.samples[(player.splineIndex + 10) % n];
  const sAhead2 = track.samples[(player.splineIndex + 22) % n];
  const dot = Math.max(-1, Math.min(1, sAhead1.tangent.x * sAhead2.tangent.x + sAhead1.tangent.z * sAhead2.tangent.z));
  const crossY = sAhead1.tangent.x * sAhead2.tangent.z - sAhead1.tangent.z * sAhead2.tangent.x;

  let trafficSign: AdasTrafficSign;
  if (inSolarTunnel) {
    trafficSign = { code: '☀', label: 'TÜNEL • FAR AÇIK', severity: 'info' };
  } else if (dot < 0.55) {
    trafficSign = {
      code: crossY > 0 ? '↱' : '↰',
      label: track.spec.id === 'avsar' && player.lapProgress > 0.3 && player.lapProgress < 0.45 ? 'DÖNER KAVŞAK' : 'KESKİN VİRAJ 50',
      severity: 'danger',
    };
  } else if (dot < 0.84) {
    trafficSign = {
      code: '70',
      label: crossY > 0 ? 'SAĞ VİRAJ' : 'SOL VİRAJ',
      severity: 'warn',
    };
  } else {
    trafficSign = {
      code: '120',
      label: 'AÇIK DÜZLÜK',
      severity: 'info',
    };
  }

  // 5. EV 100 km Nominal Range & Live kW Power / Regen Telemetry
  const speedRatio = Math.min(1.2, Math.abs(player.speed) / (spec.maxSpeedKmh / 3.6));
  let powerKw = 0;
  if (player.ersActive) {
    powerKw = Math.round(32 + speedRatio * 24);
  } else if (regenActive) {
    powerKw = -Math.round(6 + speedRatio * 14);
  } else if (inputs.throttle) {
    powerKw = Math.round(8 + speedRatio * 22);
  }

  const efficiencyFactor = player.ersActive ? 0.82 : regenActive ? 1.08 : 1.0;
  const rangeKm = Number(((player.battery / 100) * spec.nominalRangeKm * efficiencyFactor).toFixed(1));

  return {
    autoHeadlightsOn,
    lightingMode,
    blindSpotLeft,
    blindSpotRight,
    laneOffsetNorm: Number(laneOffsetNorm.toFixed(2)),
    laneWarning,
    trafficSign,
    rearCamEnabled,
    rangeKm,
    powerKw,
  };
}
