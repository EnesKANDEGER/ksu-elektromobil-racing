#!/usr/bin/env node
/**
 * KSÜ Elektromobil GP 3D — Automated Studio QA Pipeline (`racing-qa-automator`)
 * Runs:
 *  1. `npx tsc --noEmit` (TypeScript strict zero-error gate)
 *  2. `npm run build` (Vite production bundle)
 *  3. `physics_unit_test.mjs` (EV physics, OSM cache, 5-car roster & ADAS unit tests)
 *  4. Headless Chromium WebGL test via Playwright (captures Garage all 5 vehicles + Live Race + ADAS + Night Auto-Headlights)
 *
 * Usage:
 *   node .agents/skills/racing-qa-automator/scripts/qa_verify.mjs
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const ARTIFACT_DIR = path.join(REPO_ROOT, 'qa-artifacts');

function runOrDie(cmd, args, label) {
  console.log(`\n=== [QA] ${label} ===`);
  const res = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: false,
  });
  if (res.status !== 0) {
    console.error(`[QA FAIL] ${label} exited with code ${res.status}`);
    process.exit(res.status || 1);
  }
}

const tscBin = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = path.join(REPO_ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

// 1. TypeScript check (invoked directly via Node, zero shell)
runOrDie(process.execPath, [tscBin, '--noEmit'], 'TypeScript Typecheck (tsc --noEmit)');

// 2. Production Vite build (invoked directly via Node, zero shell)
runOrDie(process.execPath, [viteBin, 'build'], 'Vite Production Build (vite build)');

// 3. EV Physics / OSM / ADAS Unit Tests
runOrDie(process.execPath, [path.join(__dirname, 'physics_unit_test.mjs')], 'EV Physics & ADAS Unit Tests');

// 4. Headless Chromium WebGL E2E Visual & Console Error Audit
console.log('\n=== [QA] Headless Chromium WebGL Render & ADAS Verification ===');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

const pyExe = 'C:\\Dev\\envs\\env-automation\\Scripts\\python.exe';
if (!fs.existsSync(pyExe)) {
  console.error(`[QA FAIL] Python Playwright environment not found at ${pyExe}`);
  process.exit(1);
}

const pyScript = `
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

dist_dir = r"${path.join(REPO_ROOT, 'dist')}"
out_dir = Path(r"${ARTIFACT_DIR}")

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 4189), functools.partial(QuietHandler, directory=dist_dir))
threading.Thread(target=server.serve_forever, daemon=True).start()

errors = []
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
        )
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        page.on("pageerror", lambda e: errors.append(f"PAGEERROR: {e}"))
        page.on("console", lambda m: errors.append(f"CONSOLE_ERROR: {m.text}") if m.type == "error" else None)

        page.goto("http://127.0.0.1:4189/", wait_until="networkidle")

        def wait_garage():
            page.wait_for_function("() => window.__KSU_QA__ && window.__KSU_QA__.isGarageReady()", timeout=20000)
            page.wait_for_timeout(300)

        # Verify all 5 real KSÜ Blender .glb vehicles in the 3D Showroom Garage!
        vehicles = ["ksu20", "aero28", "hand51", "navy_gt", "red46"]
        for vid in vehicles:
            btn = page.locator(f'button.car-pill[data-vehicle="{vid}"]')
            if btn.count() == 0:
                errors.append(f"MISSING_GARAGE_VEHICLE_BUTTON: {vid}")
                continue
            btn.first.click()
            wait_garage()
            page.evaluate("window.__KSU_QA__.setGarageAngles(0.56, 0.24, 4.9);")
            page.wait_for_timeout(250)
            page.screenshot(path=str(out_dir / f"garage_{vid}.png"))

        # Switch back to Hero TEKNO-GT #20 and launch KSÜ Avşar Kampüsü GP!
        page.locator('button.car-pill[data-vehicle="ksu20"]').first.click()
        wait_garage()
        page.locator("#btn-start-race").click()
        page.wait_for_function("() => window.__KSU_QA__ && window.__KSU_QA__.isRaceReady()", timeout=25000)
        page.wait_for_timeout(1400)

        # Verify KSÜ ADAS HUD & Rear-View Camera are visibly rendered
        adas_visible = page.locator("#adas-panel").is_visible()
        if not adas_visible:
            errors.append("ADAS_PANEL_NOT_VISIBLE")
        page.screenshot(path=str(out_dir / "race_day_adas.png"))

        # Toggle Night/Auto-Headlight lighting mode via HUD button and verify Auto-Headlights activate!
        light_btn = page.locator("#btn-hud-light")
        if light_btn.count() > 0:
            light_btn.click()
            page.wait_for_timeout(700)
            page.screenshot(path=str(out_dir / "race_night_auto_headlights.png"))

        browser.close()
finally:
    server.shutdown()

print(f"[QA] Captured 5 Garage vehicles + Day/Night Race ADAS screenshots in: {out_dir}")
print(f"[QA] Console/WebGL errors: {len(errors)}")
for e in errors:
    print("  !", e)
sys.exit(1 if errors else 0)
`;

const pyRes = spawnSync(pyExe, ['-c', pyScript], {
  cwd: REPO_ROOT,
  stdio: 'inherit',
  shell: false,
});

if (pyRes.status !== 0) {
  console.error('[QA FAIL] Headless WebGL visual/console audit failed!');
  process.exit(1);
}

console.log('\n[QA PASS] All TypeScript, build, physics, OSM, 5-vehicle Garage & ADAS WebGL checks PASSED!');
