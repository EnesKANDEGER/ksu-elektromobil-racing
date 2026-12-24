import './styles.css';

import { RacingEngine } from './game/engine';
import { UiController } from './ui/uiController';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root') as HTMLElement | null;

if (!canvas || !uiRoot) {
  throw new Error('KSÜ Elektromobil GP 3D mount points missing.');
}

let engine!: RacingEngine;

const ui = new UiController(uiRoot, {
  onSelectVehicle: (id) => engine.selectVehicle(id),
  onSelectTrack: (id) => engine.selectTrack(id),
  onSelectMode: (mode) => engine.selectMode(mode),
  onStartRace: () => engine.startRace(),
  onPause: () => engine.pauseRace(),
  onResume: () => engine.resumeRace(),
  onRestart: () => engine.startRace(),
  onGarage: () => engine.returnToGarage(),
  onToggleCamera: () => engine.toggleCamera(),
  onToggleLighting: () => engine.toggleLightingMode(),
  onToggleRearCam: () => engine.toggleRearCam(),
  onToggleMute: () => engine.toggleMute(),
  onRespawn: () => engine.respawnPlayerOnTrack(),
  onTouchInput: (key, active) => engine.setTouchInput(key, active),
  getMinimapData: () => ({
    points: engine.getTrackMinimapPoints(),
    bounds: engine.getTrackBounds(),
  }),
});

engine = new RacingEngine(canvas, (snap) => ui.render(snap));

// Lock iOS Safari rubber-band scrolling during racing while allowing Garage dock scroll on small screens
document.addEventListener(
  'touchmove',
  (e) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.garage-dock')) return;
    if (e.cancelable) e.preventDefault();
  },
  { passive: false }
);
