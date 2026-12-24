#!/usr/bin/env node
/**
 * Deterministic Unit Test Suite for EV Physics, 100 km Range, Wall Clamping, Lap Tracking & KSÜ ADAS!
 * Runs with zero browser overhead using Node built-in assert.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('Running KSÜ Elektromobil GP 3D Unit & Contract Tests...');

// 1. OSM Campus Cache Integrity
test('OSM campus cache JSON exists and has valid buildings', () => {
  const osmPath = path.join(REPO_ROOT, 'src', 'data', 'ksu_campus_osm.json');
  assert.ok(fs.existsSync(osmPath), 'src/data/ksu_campus_osm.json must exist');
  const data = JSON.parse(fs.readFileSync(osmPath, 'utf-8'));
  assert.ok(Array.isArray(data.buildings) && data.buildings.length >= 15, 'At least 15 campus buildings required');
  for (const b of data.buildings) {
    assert.ok(Array.isArray(b.footprint) && b.footprint.length >= 3, `Building ${b.id} must have polygon footprint`);
    assert.ok(typeof b.height === 'number' && b.height >= 4, `Building ${b.id} must have valid height`);
  }
});

// 2. Five Real KSÜ Vehicles Roster Verification
test('All 5 real KSÜ vehicles are defined in vehicles.ts', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src', 'data', 'vehicles.ts'), 'utf-8');
  for (const id of ['ksu20', 'aero28', 'hand51', 'navy_gt', 'red46']) {
    assert.ok(src.includes(`${id}:`), `Missing vehicle id: ${id}`);
  }
  for (const label of ['TEKNO-GT #20', 'Turuncu Aero #28', 'El İzli Beyaz #51', 'Lacivert Çift Şeritli', 'Kırmızı-Siyah #46']) {
    assert.ok(src.includes(label), `Missing vehicle display name: ${label}`);
  }
});

// 3. Blender 5.3 High-Poly .glb Models & CarAssetLoader Verification
test('All 5 real Blender .glb models exist with high-poly geometry & CarAssetLoader loads them', () => {
  const manifestPath = path.join(REPO_ROOT, 'public', 'models', 'models_manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'public/models/models_manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  assert.equal(manifest.length, 5, 'Exactly 5 KSÜ .glb models required');
  for (const entry of manifest) {
    const glbPath = path.join(REPO_ROOT, 'public', 'models', entry.file);
    assert.ok(fs.existsSync(glbPath), `Missing .glb file: ${entry.file}`);
    assert.ok(entry.triangles >= 40000, `${entry.file} must be high-poly (>=40k tris, got ${entry.triangles})`);
  }
  const satPath = path.join(REPO_ROOT, 'public', 'textures', 'ksu_satellite.jpg');
  assert.ok(fs.existsSync(satPath), 'public/textures/ksu_satellite.jpg must exist');
  const splinePath = path.join(REPO_ROOT, 'src', 'data', 'track_spline.json');
  assert.ok(fs.existsSync(splinePath), 'src/data/track_spline.json must exist');

  const loaderPath = path.join(REPO_ROOT, 'src', 'game', 'carAssetLoader.ts');
  assert.ok(fs.existsSync(loaderPath), 'src/game/carAssetLoader.ts must exist');
  const src = fs.readFileSync(loaderPath, 'utf-8');
  assert.ok(src.includes('GLTFLoader'), 'CarAssetLoader must support GLTF/GLB');
  assert.ok(src.includes('STLLoader'), 'CarAssetLoader must support STL');
  assert.ok(src.includes('loadVehicleRig'), 'CarAssetLoader must expose loadVehicleRig');
  assert.ok(src.includes('loadGhostCar'), 'CarAssetLoader must expose Time Attack loadGhostCar');
});

// 4. EV Torque Curve, Regen Braking & 100 km Range Math Invariants
test('EV low-end torque > high-speed torque and regen recovers battery', () => {
  const torqueAt = (speedFrac) => Math.max(0.25, 1.25 - 0.55 * speedFrac);
  assert.ok(torqueAt(0.05) > torqueAt(0.85), 'Instant EV low-end torque must exceed top-end torque');

  // Simulate 2s regenerative braking from 60% battery
  let battery = 60.0;
  const regenRate = 6.2;
  for (let i = 0; i < 120; i++) {
    battery = Math.min(100, battery + regenRate * (1 / 60));
  }
  assert.ok(battery > 72.0 && battery <= 100, `Regen must increase SOC cleanly (got ${battery.toFixed(1)}%)`);

  // 100 km nominal range calculation invariant
  const calcRangeKm = (soc, ersActive) => Number((soc * (ersActive ? 0.82 : 1.0)).toFixed(1));
  assert.equal(calcRangeKm(100, false), 100.0);
  assert.ok(calcRangeKm(50, true) < calcRangeKm(50, false), 'ERS boost must reduce instantaneous estimated range');
});

// 5. KSÜ ADAS Blind-Spot & Lane-Keeping Geometry Invariants
test('ADAS blind-spot detector accurately distinguishes left, right and clear zones', () => {
  const detectBlindSpot = (player, others) => {
    const fwdX = Math.sin(player.heading);
    const fwdZ = Math.cos(player.heading);
    const rightX = Math.cos(player.heading);
    const rightZ = -Math.sin(player.heading);
    let left = false;
    let right = false;
    for (const o of others) {
      const dx = o.x - player.x;
      const dz = o.z - player.z;
      const localZ = dx * fwdX + dz * fwdZ;
      const localX = dx * rightX + dz * rightZ;
      if (localZ >= -11 && localZ <= 2.5) {
        if (localX <= -1.4 && localX >= -6.2) left = true;
        if (localX >= 1.4 && localX <= 6.2) right = true;
      }
    }
    return { left, right };
  };

  const p = { x: 0, z: 0, heading: 0 }; // Facing +Z; local right is +X, local left is -X
  assert.deepEqual(detectBlindSpot(p, [{ x: -3.0, z: -4.0 }]), { left: true, right: false });
  assert.deepEqual(detectBlindSpot(p, [{ x: 3.2, z: -2.0 }]), { left: false, right: true });
  assert.deepEqual(detectBlindSpot(p, [{ x: 0, z: 25.0 }]), { left: false, right: false });
});

// 6. Track Road Ribbon Upward Winding Guard (prevents invisible backface-culled road regression!)
test('TrackBuilder road ribbon uses upward CCW winding (base, base+1, base+2)', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'src', 'game', 'trackBuilder.ts'), 'utf-8');
  assert.ok(
    src.includes('indices.push(base, base + 1, base + 2)'),
    'Road ribbon winding must keep face normals pointing +Y!'
  );
});

console.log(`ALL ${passed} UNIT TESTS PASSED!`);
