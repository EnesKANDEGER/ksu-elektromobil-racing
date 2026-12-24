import { TRACK_LIST, TRACKS } from '../data/tracks';
import { VEHICLE_LIST, VEHICLES } from '../data/vehicles';
import { ControlInputs } from '../game/physics';
import { GameScreen, HudSnapshot, RaceMode, TrackId, VehicleId } from '../game/types';

export interface UiHandlers {
  onSelectVehicle: (id: VehicleId) => void;
  onSelectTrack: (id: TrackId) => void;
  onSelectMode: (mode: RaceMode) => void;
  onStartRace: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onGarage: () => void;
  onToggleCamera: () => void;
  onToggleLighting: () => void;
  onToggleRearCam: () => void;
  onToggleMute: () => void;
  onRespawn: () => void;
  onTouchInput: (key: keyof ControlInputs, active: boolean) => void;
  getMinimapData: () => {
    points: Array<{ x: number; z: number }>;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number } | null;
  };
}

function formatMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.--';
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export class UiController {
  private readonly root: HTMLElement;
  private readonly handlers: UiHandlers;

  private garageOverlay!: HTMLElement;
  private hudOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private finishOverlay!: HTMLElement;

  // Garage refs
  private carNameEl!: HTMLElement;
  private carSubEl!: HTMLElement;
  private carBadgeEl!: HTMLElement;
  private statSpeedBar!: HTMLElement;
  private statAccelBar!: HTMLElement;
  private statHandleBar!: HTMLElement;
  private statBattBar!: HTMLElement;
  private garageRecordEl!: HTMLElement;

  // HUD refs
  private posEl!: HTMLElement;
  private lapEl!: HTMLElement;
  private timeEl!: HTMLElement;
  private bestEl!: HTMLElement;
  private speedEl!: HTMLElement;
  private battValEl!: HTMLElement;
  private battBarEl!: HTMLElement;
  private ersBarEl!: HTMLElement;
  private regenBadgeEl!: HTMLElement;
  private driftBannerEl!: HTMLElement;
  private sectorBannerEl!: HTMLElement;
  private countdownEl!: HTMLElement;
  private wrongWayEl!: HTMLElement;
  private muteBtn!: HTMLButtonElement;
  private camBtn!: HTMLButtonElement;
  private lightBtn!: HTMLButtonElement;
  private rearCamBtn!: HTMLButtonElement;
  private rearCamFrameEl!: HTMLElement;
  private adasHeadlightEl!: HTMLElement;
  private adasBsmLeftEl!: HTMLElement;
  private adasBsmRightEl!: HTMLElement;
  private adasLaneDotEl!: HTMLElement;
  private adasLaneBoxEl!: HTMLElement;
  private adasSignCodeEl!: HTMLElement;
  private adasSignLabelEl!: HTMLElement;
  private adasSignBoxEl!: HTMLElement;
  private adasRangeEl!: HTMLElement;
  private adasPowerEl!: HTMLElement;
  private touchControlsEl!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;

  // Finish refs
  private finHeadlineEl!: HTMLElement;
  private finSubEl!: HTMLElement;
  private finRecordEl!: HTMLElement;
  private finStatsEl!: HTMLElement;
  private finStandingsEl!: HTMLElement;

  private lastRenderedScreen: GameScreen | null = null;

  constructor(root: HTMLElement, handlers: UiHandlers) {
    this.root = root;
    this.handlers = handlers;
    this.buildDom();
    this.bindTouchPedals();
  }

  private buildDom(): void {
    const carButtons = VEHICLE_LIST.map(
      (v) => `
        <button class="car-pill" data-vehicle="${v.id}" type="button">
          <span class="car-swatch" style="background:${v.accentColor}"></span>
          <span class="car-pill-text">
            <strong>${v.name}</strong>
            <small>${v.badge}</small>
          </span>
        </button>
      `
    ).join('');

    const trackButtons = TRACK_LIST.map(
      (t) => `
        <button class="track-pill" data-track="${t.id}" type="button">
          <div class="track-top">
            <strong>${t.name}</strong>
            <span class="diff-tag">${t.difficulty}</span>
          </div>
          <small>${t.location}</small>
        </button>
      `
    ).join('');

    this.root.innerHTML = `
      <!-- 3D Turntable Garage & Setup Overlay -->
      <div class="garage-overlay" id="garage-overlay">
        <div class="garage-top">
          <div class="brand-wrap">
            <span class="gp-tag">KSÜ • TEKNOFEST ELEKTROMOBİL</span>
            <h1 class="gp-title">KSÜ <span>ELEKTROMOBİL</span> GP 3D</h1>
          </div>
          <button class="glass-btn" id="btn-garage-mute" type="button">🔊</button>
        </div>

        <!-- Floating Vehicle Showcase Info over live 3D Turntable -->
        <div class="car-showcase-info">
          <span class="hero-badge" id="car-badge">HERO #20</span>
          <h2 id="car-name">KSÜ Elektromobil #20</h2>
          <p id="car-sub"></p>
          <div class="stats-bars">
            <div class="sbar"><span>HIZ</span><div class="strack"><i id="st-speed"></i></div></div>
            <div class="sbar"><span>İVME</span><div class="strack"><i id="st-accel"></i></div></div>
            <div class="sbar"><span>TUTUŞ</span><div class="strack"><i id="st-handle"></i></div></div>
            <div class="sbar"><span>BATARYA</span><div class="strack"><i id="st-batt"></i></div></div>
          </div>
          <div class="orbit-tip">🖱 Fare/Parmakla 360° çevir • Tekerlekle yakınlaş</div>
        </div>

        <!-- Bottom Garage Dock (Vehicles + Tracks + Modes + Play CTA) -->
        <div class="garage-dock">
          <div class="dock-section">
            <div class="dock-lbl">1. ARAÇ SEÇ (5 GERÇEK KSÜ ELEKTROMOBİL)</div>
            <div class="car-row">${carButtons}</div>
          </div>

          <div class="dock-grid">
            <div class="dock-section">
              <div class="dock-lbl">2. KAHRAMANMARAŞ PİSTİ <span id="garage-rec" class="rec-mini"></span></div>
              <div class="track-row">${trackButtons}</div>
            </div>

            <div class="dock-section">
              <div class="dock-lbl">3. YARIŞ MODU</div>
              <div class="mode-row">
                <button class="mode-pill active" data-mode="championship" type="button">
                  <strong>🏆 Şampiyona</strong>
                  <small>3 Tur • 4 KSÜ Rakip</small>
                </button>
                <button class="mode-pill" data-mode="time_attack" type="button">
                  <strong>⏱ Zamana Karşı</strong>
                  <small>Tur & Sektör Rekoru</small>
                </button>
                <button class="mode-pill" data-mode="efficiency_drift" type="button">
                  <strong>⚡ Verimlilik & Drift</strong>
                  <small>Rejeneratif Fren + Skor</small>
                </button>
              </div>
              <button class="start-cta" id="btn-start-race" type="button">▶ YARIŞI BAŞLAT</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Live Racing HUD -->
      <div class="hud-overlay hidden" id="hud-overlay">
        <!-- Top Left: Position, Lap & Timers -->
        <div class="hud-top-left">
          <div class="pos-box" id="hud-pos">1/4</div>
          <div class="lap-card">
            <div class="lap-line" id="hud-lap">TUR 1/3</div>
            <div class="time-line" id="hud-time">00:00.00</div>
            <div class="best-line" id="hud-best">EN İYİ: --:--.--</div>
          </div>
        </div>

        <!-- Top Center: Controls & Live Rear-View Camera Mirror Bezel -->
        <div class="hud-top-center">
          <button class="hud-mini-btn" id="btn-hud-pause" title="Duraklat (P)" type="button">⏸</button>
          <button class="hud-mini-btn wide" id="btn-hud-cam" title="Kamera Değiştir (C): Takip / Ön Bakış / Kaput" type="button">🎥 Takip</button>
          <button class="hud-mini-btn wide" id="btn-hud-light" title="Gündüz / Gece & Otomatik Far (L)" type="button">☀ Gün</button>
          <button class="hud-mini-btn" id="btn-hud-rearcam" title="Geri Görüş Kamerası (M)" type="button">📷</button>
          <button class="hud-mini-btn" id="btn-hud-respawn" title="Pistte Doğ (R)" type="button">↻</button>
          <button class="hud-mini-btn" id="btn-hud-mute" title="Ses" type="button">🔊</button>
        </div>

        <!-- Live KSÜ ADAS Rear-View Mirror Frame (overlays the live WebGL secondary camera viewport!) -->
        <div class="rear-cam-frame" id="rear-cam-frame">
          <span class="rear-cam-tag">● GERİ GÖRÜŞ KAMERASI</span>
          <div class="rear-cam-guides"></div>
        </div>

        <!-- Top Right: Live 2D Track Minimap -->
        <div class="minimap-box">
          <canvas id="minimap-canvas" width="132" height="104"></canvas>
        </div>

        <!-- Center Event Banners -->
        <div class="countdown-big hidden" id="hud-countdown">3</div>
        <div class="sector-banner hidden" id="hud-sector"></div>
        <div class="drift-banner hidden" id="hud-drift"></div>
        <div class="wrong-way hidden" id="hud-wrong-way">⚠ TERS YÖN!</div>

        <!-- Bottom Center Telemetry + KSÜ ADAS Panel -->
        <div class="bottom-cluster">
          <div class="adas-panel" id="adas-panel">
            <div class="adas-head">KSÜ ADAS</div>
            <div class="adas-grid">
              <div class="adas-chip" id="adas-bsm-l" title="Sol Kör Nokta">◀ BSM</div>
              <div class="adas-lane" id="adas-lane-box" title="Şerit Takip (LKA)">
                <span class="lane-rail"></span>
                <span class="lane-dot" id="adas-lane-dot"></span>
                <span class="lane-rail"></span>
              </div>
              <div class="adas-chip" id="adas-bsm-r" title="Sağ Kör Nokta">BSM ▶</div>
            </div>
            <div class="adas-foot">
              <span class="adas-far" id="adas-far" title="Otomatik Far">💡 FAR: OTO</span>
              <span class="adas-sign" id="adas-sign-box">
                <b id="adas-sign-code">120</b>
                <small id="adas-sign-label">AÇIK</small>
              </span>
            </div>
          </div>

          <div class="telemetry-pod">
            <div class="speed-readout">
              <span class="speed-num" id="hud-speed">0</span>
              <span class="speed-unit">KM/S</span>
              <span class="power-unit" id="adas-power">0 kW</span>
            </div>
            <div class="energy-bars">
              <div class="ebar-row">
                <span>BAT <strong id="hud-batt-val">100%</strong> • <strong id="adas-range">100.0 km</strong></span>
                <span class="regen-tag hidden" id="hud-regen">⚡ REGEN</span>
              </div>
              <div class="etrack"><div class="efill batt" id="hud-batt-bar"></div></div>
              <div class="ebar-row"><span>ERS BOOST</span></div>
              <div class="etrack"><div class="efill ers" id="hud-ers-bar"></div></div>
            </div>
          </div>
        </div>

        <!-- Touch Controls (iPhone/Mobile Ergonomic Layout) -->
        <div class="touch-controls hidden" id="touch-controls">
          <div class="touch-left">
            <button class="steer-btn" id="t-left" type="button">◀</button>
            <button class="steer-btn" id="t-right" type="button">▶</button>
          </div>
          <div class="touch-right">
            <div class="touch-right-top">
              <button class="aux-btn ers-btn" id="t-ers" type="button">⚡ ERS</button>
              <button class="aux-btn drift-btn" id="t-drift" type="button">DRIFT</button>
            </div>
            <div class="touch-right-bot">
              <button class="pedal-btn brake-btn" id="t-brake" type="button">FREN</button>
              <button class="pedal-btn gas-btn" id="t-gas" type="button">GAZ</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Pause Modal -->
      <div class="modal-overlay hidden" id="pause-overlay">
        <div class="modal-box">
          <h2>Yarış Duraklatıldı</h2>
          <p class="pc-hint">PC: WASD/Oklar • Fare 360° • B Ön Bakış • C Kamera • L Gece/Otomatik Far • M Geri Görüş • Space Drift • Shift ERS</p>
          <button class="start-cta" id="btn-resume" type="button">▶ Devam Et</button>
          <button class="sec-btn" id="btn-pause-restart" type="button">↻ Yeniden Başlat</button>
          <button class="ghost-btn" id="btn-pause-garage" type="button">Garaja Dön</button>
        </div>
      </div>

      <!-- Race Finish Modal -->
      <div class="modal-overlay hidden" id="finish-overlay">
        <div class="modal-box wide">
          <span class="record-pill hidden" id="fin-record">🏆 YENİ PİST REKORU!</span>
          <h2 id="fin-headline">YARIŞ TAMAMLANDI</h2>
          <p id="fin-sub" class="fin-sub"></p>
          <div class="fin-stats" id="fin-stats"></div>
          <div class="fin-standings" id="fin-standings"></div>
          <div class="fin-actions">
            <button class="start-cta" id="btn-fin-retry" type="button">↻ Tekrar Yarış</button>
            <button class="ghost-btn" id="btn-fin-garage" type="button">Garaja Dön</button>
          </div>
        </div>
      </div>
    `;

    this.garageOverlay = this.root.querySelector('#garage-overlay')!;
    this.hudOverlay = this.root.querySelector('#hud-overlay')!;
    this.pauseOverlay = this.root.querySelector('#pause-overlay')!;
    this.finishOverlay = this.root.querySelector('#finish-overlay')!;

    this.carNameEl = this.root.querySelector('#car-name')!;
    this.carSubEl = this.root.querySelector('#car-sub')!;
    this.carBadgeEl = this.root.querySelector('#car-badge')!;
    this.statSpeedBar = this.root.querySelector('#st-speed')!;
    this.statAccelBar = this.root.querySelector('#st-accel')!;
    this.statHandleBar = this.root.querySelector('#st-handle')!;
    this.statBattBar = this.root.querySelector('#st-batt')!;
    this.garageRecordEl = this.root.querySelector('#garage-rec')!;

    this.posEl = this.root.querySelector('#hud-pos')!;
    this.lapEl = this.root.querySelector('#hud-lap')!;
    this.timeEl = this.root.querySelector('#hud-time')!;
    this.bestEl = this.root.querySelector('#hud-best')!;
    this.speedEl = this.root.querySelector('#hud-speed')!;
    this.battValEl = this.root.querySelector('#hud-batt-val')!;
    this.battBarEl = this.root.querySelector('#hud-batt-bar')!;
    this.ersBarEl = this.root.querySelector('#hud-ers-bar')!;
    this.regenBadgeEl = this.root.querySelector('#hud-regen')!;
    this.driftBannerEl = this.root.querySelector('#hud-drift')!;
    this.sectorBannerEl = this.root.querySelector('#hud-sector')!;
    this.countdownEl = this.root.querySelector('#hud-countdown')!;
    this.wrongWayEl = this.root.querySelector('#hud-wrong-way')!;
    this.muteBtn = this.root.querySelector('#btn-hud-mute')!;
    this.camBtn = this.root.querySelector('#btn-hud-cam')!;
    this.lightBtn = this.root.querySelector('#btn-hud-light')!;
    this.rearCamBtn = this.root.querySelector('#btn-hud-rearcam')!;
    this.rearCamFrameEl = this.root.querySelector('#rear-cam-frame')!;
    this.adasHeadlightEl = this.root.querySelector('#adas-far')!;
    this.adasBsmLeftEl = this.root.querySelector('#adas-bsm-l')!;
    this.adasBsmRightEl = this.root.querySelector('#adas-bsm-r')!;
    this.adasLaneDotEl = this.root.querySelector('#adas-lane-dot')!;
    this.adasLaneBoxEl = this.root.querySelector('#adas-lane-box')!;
    this.adasSignCodeEl = this.root.querySelector('#adas-sign-code')!;
    this.adasSignLabelEl = this.root.querySelector('#adas-sign-label')!;
    this.adasSignBoxEl = this.root.querySelector('#adas-sign-box')!;
    this.adasRangeEl = this.root.querySelector('#adas-range')!;
    this.adasPowerEl = this.root.querySelector('#adas-power')!;
    this.touchControlsEl = this.root.querySelector('#touch-controls')!;
    this.minimapCanvas = this.root.querySelector('#minimap-canvas')!;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;

    this.finHeadlineEl = this.root.querySelector('#fin-headline')!;
    this.finSubEl = this.root.querySelector('#fin-sub')!;
    this.finRecordEl = this.root.querySelector('#fin-record')!;
    this.finStatsEl = this.root.querySelector('#fin-stats')!;
    this.finStandingsEl = this.root.querySelector('#fin-standings')!;

    // Wire Garage selectors
    this.root.querySelectorAll<HTMLButtonElement>('.car-pill').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectVehicle(btn.dataset.vehicle as VehicleId));
    });
    this.root.querySelectorAll<HTMLButtonElement>('.track-pill').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectTrack(btn.dataset.track as TrackId));
    });
    this.root.querySelectorAll<HTMLButtonElement>('.mode-pill').forEach((btn) => {
      btn.addEventListener('click', () => this.handlers.onSelectMode(btn.dataset.mode as RaceMode));
    });

    this.root.querySelector('#btn-start-race')?.addEventListener('click', () => this.handlers.onStartRace());
    this.root.querySelector('#btn-garage-mute')?.addEventListener('click', () => this.handlers.onToggleMute());
    this.root.querySelector('#btn-hud-pause')?.addEventListener('click', () => this.handlers.onPause());
    this.root.querySelector('#btn-hud-cam')?.addEventListener('click', () => this.handlers.onToggleCamera());
    this.root.querySelector('#btn-hud-light')?.addEventListener('click', () => this.handlers.onToggleLighting());
    this.root.querySelector('#btn-hud-rearcam')?.addEventListener('click', () => this.handlers.onToggleRearCam());
    this.root.querySelector('#btn-hud-respawn')?.addEventListener('click', () => this.handlers.onRespawn());
    this.root.querySelector('#btn-hud-mute')?.addEventListener('click', () => this.handlers.onToggleMute());
    this.root.querySelector('#btn-resume')?.addEventListener('click', () => this.handlers.onResume());
    this.root.querySelector('#btn-pause-restart')?.addEventListener('click', () => this.handlers.onRestart());
    this.root.querySelector('#btn-pause-garage')?.addEventListener('click', () => this.handlers.onGarage());
    this.root.querySelector('#btn-fin-retry')?.addEventListener('click', () => this.handlers.onRestart());
    this.root.querySelector('#btn-fin-garage')?.addEventListener('click', () => this.handlers.onGarage());
  }

  private bindTouchPedals(): void {
    const bindHold = (selector: string, key: keyof ControlInputs) => {
      const btn = this.root.querySelector<HTMLButtonElement>(selector);
      if (!btn) return;
      const onDown = (e: Event) => {
        if ('cancelable' in e && e.cancelable) e.preventDefault();
        btn.classList.add('pressed');
        this.handlers.onTouchInput(key, true);
      };
      const onUp = (e: Event) => {
        if ('cancelable' in e && e.cancelable) e.preventDefault();
        btn.classList.remove('pressed');
        this.handlers.onTouchInput(key, false);
      };
      btn.addEventListener('touchstart', onDown, { passive: false });
      btn.addEventListener('touchend', onUp, { passive: false });
      btn.addEventListener('touchcancel', onUp, { passive: false });
      btn.addEventListener('mousedown', onDown);
      btn.addEventListener('mouseup', onUp);
      btn.addEventListener('mouseleave', onUp);
    };

    bindHold('#t-left', 'steerLeft');
    bindHold('#t-right', 'steerRight');
    bindHold('#t-gas', 'throttle');
    bindHold('#t-brake', 'brake');
    bindHold('#t-drift', 'drift');
    bindHold('#t-ers', 'ers');
  }

  private drawMinimap(snap: HudSnapshot): void {
    const { points, bounds } = this.handlers.getMinimapData();
    if (!bounds || points.length === 0) return;

    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const pad = 12;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offX = (w - spanX * scale) * 0.5 - bounds.minX * scale;
    const offZ = (h - spanZ * scale) * 0.5 - bounds.minZ * scale;

    // Closed track outline
    ctx.beginPath();
    points.forEach((p, idx) => {
      const mx = p.x * scale + offX;
      const my = p.z * scale + offZ;
      if (idx === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Start line marker
    const s0 = points[0];
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(s0.x * scale + offX - 3, s0.z * scale + offZ - 3, 6, 6);

    // Racer dots (player drawn on top)
    for (const dot of snap.minimapDots) {
      if (dot.isPlayer) continue;
      ctx.beginPath();
      ctx.arc(dot.x * scale + offX, dot.z * scale + offZ, 3.3, 0, Math.PI * 2);
      ctx.fillStyle = dot.color;
      ctx.fill();
    }
    for (const dot of snap.minimapDots) {
      if (!dot.isPlayer) continue;
      ctx.beginPath();
      ctx.arc(dot.x * scale + offX, dot.z * scale + offZ, 4.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ff5a00';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }

  public render(snap: HudSnapshot): void {
    const inRace = snap.screen === 'racing' || snap.screen === 'paused';
    this.garageOverlay.classList.toggle('hidden', snap.screen !== 'garage');
    this.hudOverlay.classList.toggle('hidden', !inRace);
    this.pauseOverlay.classList.toggle('hidden', snap.screen !== 'paused');
    this.finishOverlay.classList.toggle('hidden', snap.screen !== 'finished');

    const muteIcon = snap.muted ? '🔇' : '🔊';
    this.muteBtn.textContent = muteIcon;
    const gMute = this.root.querySelector<HTMLButtonElement>('#btn-garage-mute');
    if (gMute) gMute.textContent = muteIcon;

    if (snap.screen === 'garage') {
      const car = VEHICLES[snap.vehicleId];
      this.carBadgeEl.textContent = car.badge;
      this.carBadgeEl.style.borderColor = car.accentColor;
      this.carNameEl.textContent = car.name;
      this.carSubEl.textContent = car.subtitle;
      this.statSpeedBar.style.width = `${car.displayStats.speed}%`;
      this.statAccelBar.style.width = `${car.displayStats.accel}%`;
      this.statHandleBar.style.width = `${car.displayStats.handling}%`;
      this.statBattBar.style.width = `${car.displayStats.battery}%`;

      this.garageRecordEl.textContent = snap.recordLapMs
        ? `• Rekor: ${formatMs(snap.recordLapMs)}`
        : `• ${TRACKS[snap.trackId].laps} Tur`;

      this.root.querySelectorAll<HTMLButtonElement>('.car-pill').forEach((b) => {
        b.classList.toggle('active', b.dataset.vehicle === snap.vehicleId);
      });
      this.root.querySelectorAll<HTMLButtonElement>('.track-pill').forEach((b) => {
        b.classList.toggle('active', b.dataset.track === snap.trackId);
      });
      this.root.querySelectorAll<HTMLButtonElement>('.mode-pill').forEach((b) => {
        b.classList.toggle('active', b.dataset.mode === snap.mode);
      });
    }

    if (inRace) {
      this.touchControlsEl.classList.toggle('hidden', !snap.isTouchDevice);
      this.camBtn.textContent =
        snap.cameraMode === 'chase'
          ? '🎥 Takip'
          : snap.cameraMode === 'front'
          ? '🔄 Ön Bakış'
          : '👁 Kaput';

      // KSÜ ADAS Telemetry & Controls Update
      const adas = snap.adas;
      this.lightBtn.textContent = adas.lightingMode === 'night' ? '🌙 Gece' : '☀ Gün';
      this.rearCamBtn.classList.toggle('active-toggle', adas.rearCamEnabled);
      this.rearCamFrameEl.classList.toggle('hidden', !adas.rearCamEnabled);

      this.adasHeadlightEl.textContent = adas.autoHeadlightsOn ? '💡 FAR: AÇIK' : '💡 FAR: OTO';
      this.adasHeadlightEl.classList.toggle('on', adas.autoHeadlightsOn);

      this.adasBsmLeftEl.classList.toggle('alert', adas.blindSpotLeft);
      this.adasBsmRightEl.classList.toggle('alert', adas.blindSpotRight);

      const dotPct = 50 + adas.laneOffsetNorm * 38;
      this.adasLaneDotEl.style.left = `${Math.max(10, Math.min(90, dotPct))}%`;
      this.adasLaneBoxEl.classList.toggle('warn', adas.laneWarning !== 'ok');

      this.adasSignCodeEl.textContent = adas.trafficSign.code;
      this.adasSignLabelEl.textContent = adas.trafficSign.label;
      this.adasSignBoxEl.dataset.severity = adas.trafficSign.severity;

      this.adasRangeEl.textContent = `${adas.rangeKm.toFixed(1)} km`;
      this.adasPowerEl.textContent =
        adas.powerKw < 0 ? `${adas.powerKw} kW ⚡` : `+${adas.powerKw} kW`;
      this.adasPowerEl.classList.toggle('regen', adas.powerKw < 0);

      if (snap.mode === 'championship') {
        this.posEl.textContent = `${snap.position}/${snap.totalRacers}`;
        this.lapEl.textContent = `TUR ${snap.lap}/${snap.totalLaps}`;
      } else if (snap.mode === 'time_attack') {
        this.posEl.textContent = 'TT';
        this.lapEl.textContent = `TUR ${snap.lap}`;
      } else {
        this.posEl.textContent = `${snap.distanceMeters}m`;
        this.lapEl.textContent = `DRİFT ${snap.driftScore}`;
      }

      this.timeEl.textContent = formatMs(snap.currentLapMs);
      this.bestEl.textContent = `EN İYİ: ${formatMs(snap.bestLapMs ?? snap.recordLapMs)}`;

      this.speedEl.textContent = String(snap.speedKmh);
      this.battValEl.textContent = `${snap.battery}%`;
      this.battBarEl.style.width = `${snap.battery}%`;
      this.battBarEl.style.background =
        snap.battery < 22 ? '#ef4444' : snap.regenActive ? '#22c55e' : '#38bdf8';
      this.ersBarEl.style.width = `${snap.ersCharge}%`;
      this.regenBadgeEl.classList.toggle('hidden', !snap.regenActive);

      if (snap.countdownText) {
        this.countdownEl.textContent = snap.countdownText;
        this.countdownEl.classList.remove('hidden');
      } else {
        this.countdownEl.classList.add('hidden');
      }

      if (snap.sectorNotice) {
        this.sectorBannerEl.textContent = snap.sectorNotice;
        this.sectorBannerEl.classList.remove('hidden');
      } else {
        this.sectorBannerEl.classList.add('hidden');
      }

      if (snap.currentDriftPoints > 0) {
        this.driftBannerEl.textContent = `DRİFT +${snap.currentDriftPoints}`;
        this.driftBannerEl.classList.remove('hidden');
      } else {
        this.driftBannerEl.classList.add('hidden');
      }

      this.wrongWayEl.classList.toggle('hidden', !snap.wrongWay);
      this.drawMinimap(snap);
    }

    if (snap.screen === 'finished' && snap.finishSummary && this.lastRenderedScreen !== 'finished') {
      const s = snap.finishSummary;
      this.finRecordEl.classList.toggle('hidden', !s.isNewRecord);
      this.finHeadlineEl.textContent = s.headline;
      this.finSubEl.textContent = s.subline;
      this.finStatsEl.innerHTML = `
        <div class="fstat"><span>TOPLAM SÜRE</span><strong>${formatMs(s.totalTimeMs)}</strong></div>
        <div class="fstat"><span>EN İYİ TUR</span><strong>${formatMs(s.bestLapMs)}</strong></div>
        <div class="fstat"><span>DRİFT SKORU</span><strong>${s.driftScore}</strong></div>
        <div class="fstat"><span>KALAN BATARYA</span><strong>%${s.batteryLeft}</strong></div>
      `;
      this.finStandingsEl.innerHTML = snap.standings
        .map(
          (st) => `
          <div class="stand-row ${st.isPlayer ? 'me' : ''}">
            <span class="stand-pos">#${st.pos}</span>
            <span class="stand-name">${st.name} <small>(${st.vehicleName})</small></span>
            <span class="stand-time">${st.finished ? formatMs(st.timeMs) : 'Yarışıyor'}</span>
          </div>
        `
        )
        .join('');
    }

    this.lastRenderedScreen = snap.screen;
  }
}
