import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Cpu,
  Droplets,
  Flame,
  MapPin,
  MessageSquare,
  Sun,
  Upload,
} from 'lucide-react';
import { FarmTwinEngine } from './scene/FarmTwinEngine.ts';
import {
  CROP_LABELS,
  DEFAULT_COORDINATES,
  SAMPLE_KENYAN_LAYOUT,
  SLOPE_LABELS,
  type CameraPreset,
  type CopilotAction,
  type CopilotMessage,
  type CropType,
  type Esp32LogEntry,
  type FarmCoordinates,
  type FarmLayout,
  type TerrainSlope,
  type WeatherMode,
  type ZoneId,
} from './types/farm.ts';
import { PhotoUploadModal } from './components/PhotoUploadModal.tsx';
import { CopilotSidebar } from './components/CopilotSidebar.tsx';
import { Esp32Drawer } from './components/Esp32Drawer.tsx';
import { FarmMapModal } from './components/FarmMapModal.tsx';

function nowStamp(): string {
  const d = new Date();
  return d.toLocaleTimeString('en-GB', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const CROP_OPTIONS: CropType[] = ['maize', 'tomatoes', 'kale_sukuma', 'coffee'];
const SLOPE_OPTIONS: TerrainSlope[] = ['flat', 'gentle_slope', 'terraced', 'hillside'];

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FarmTwinEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [layout, setLayout] = useState<FarmLayout>(() => ({
    ...SAMPLE_KENYAN_LAYOUT,
    zones: [
      { ...SAMPLE_KENYAN_LAYOUT.zones[0] },
      { ...SAMPLE_KENYAN_LAYOUT.zones[1] },
      { ...SAMPLE_KENYAN_LAYOUT.zones[2] },
    ],
  }));
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const [weather, setWeather] = useState<WeatherMode>('sunny');
  const weatherRef = useRef(weather);
  weatherRef.current = weather;

  const [activeCamera, setActiveCamera] = useState<CameraPreset>('overview');
  const [selectedZone, setSelectedZone] = useState<ZoneId | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Quantitative water & KES savings (starts with realistic morning drip cycle baseline)
  const [waterSavedLiters, setWaterSavedLiters] = useState<number>(184);
  const costSavedKes = useMemo(() => Math.round(waterSavedLiters * 0.45), [waterSavedLiters]);

  // Modals & drawers (closed on initial load so 3D viewport is 100% unobstructed)
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [esp32Open, setEsp32Open] = useState(false);

  // Satellite plot coordinates
  const [coordinates, setCoordinates] = useState<FarmCoordinates>(DEFAULT_COORDINATES);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  // Subtle temporary event toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // ESP32 Hardware Bridge state
  const [simulatedMode, setSimulatedMode] = useState(true);
  const [wsUrl, setWsUrl] = useState('ws://localhost:8080');
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [wsConnectNonce, setWsConnectNonce] = useState(0);
  const [espLogs, setEspLogs] = useState<Esp32LogEntry[]>([
    {
      id: 'init-1',
      direction: 'SYS',
      payload: 'ESP32 bridge ready in Simulated Hardware Mode (ws://localhost:8080)',
      timestamp: nowStamp(),
    },
  ]);

  const appendEspLog = useCallback((direction: 'TX' | 'RX' | 'SYS', payload: string) => {
    setEspLogs((prev) => [
      { id: makeId('esp'), direction, payload, timestamp: nowStamp() },
      ...prev.slice(0, 39),
    ]);
  }, []);

  // AI Agronomist Copilot chat state
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Welcome to ShambaTwin 3D. Zone B (Tomatoes) is currently at 27% soil moisture and showing early droop. Ask me to simulate a drought, pulse a drip valve, or test a crop swap.',
      timestamp: nowStamp(),
    },
  ]);

  // Listen for Google Maps Platform quota events (Tier 1 & Tier 2)
  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Keyboard shortcut 'H' to toggle bottom control dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const focusCamera = useCallback((preset: CameraPreset) => {
    setActiveCamera(preset);
    engineRef.current?.setCameraPreset(preset);
    if (preset === 'zone_a' || preset === 'zone_b' || preset === 'zone_c') {
      setSelectedZone(preset);
    } else if (preset === 'overview' || preset === 'pump_house') {
      setSelectedZone(null);
    }
  }, []);

  // Mount Three.js WebGL engine ONCE in isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new FarmTwinEngine(mount, layoutRef.current, {
      onZoneClick: (zid) => {
        setSelectedZone(zid);
        setActiveCamera(zid);
        engine.setCameraPreset(zid);
        setDockCollapsed(false);
      },
      onContextLost: () => setWebglLost(true),
      onContextRestored: () => setWebglLost(false),
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync layout & weather changes into Three.js engine without remounting
  useEffect(() => {
    engineRef.current?.syncLayout(layout, weather);
  }, [layout, weather]);

  // Emit outgoing ESP32 VALVE_STATE JSON
  const emitValveState = useCallback(
    (zone: ZoneId, active: boolean, pumpLed: boolean) => {
      const frame = JSON.stringify({
        type: 'VALVE_STATE',
        zone,
        active,
        pumpLed,
      });
      if (!simulatedMode && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(frame);
      }
      appendEspLog('TX', frame);
    },
    [simulatedMode, appendEspLog]
  );

  // Set or toggle a zone's irrigation valve
  const setZoneValve = useCallback(
    (zoneId: ZoneId, nextActive: boolean, durationSeconds?: number) => {
      const shutoffAt =
        nextActive && durationSeconds ? Date.now() + durationSeconds * 1000 : null;
      let pumpLed = false;

      setLayout((prev) => {
        const nextZones = prev.zones.map((z) =>
          z.id === zoneId
            ? { ...z, valveActive: nextActive, autoShutoffAt: shutoffAt }
            : z
        ) as FarmLayout['zones'];
        pumpLed = nextZones.some((z) => z.valveActive);
        return { ...prev, zones: nextZones };
      });

      // Compute accurate pumpLed based on current ref + requested change
      const othersActive = layoutRef.current.zones.some(
        (z) => z.id !== zoneId && z.valveActive
      );
      emitValveState(zoneId, nextActive, nextActive || othersActive || pumpLed);
    },
    [emitValveState]
  );

  const toggleZoneValve = useCallback(
    (zoneId: ZoneId) => {
      const current = layoutRef.current.zones.find((z) => z.id === zoneId);
      if (!current) return;
      setZoneValve(zoneId, !current.valveActive);
    },
    [setZoneValve]
  );

  // Handle incoming ESP32 TOUCH_EVENT (live WS or test buttons)
  const handleIncomingTouch = useCallback(
    (pin: 'T0' | 'T3' | 'T4') => {
      appendEspLog('RX', JSON.stringify({ type: 'TOUCH_EVENT', pin }));
      if (pin === 'T0') {
        toggleZoneValve('zone_a');
        focusCamera('zone_a');
        showToast('ESP32 Pin T0: Toggled Zone A irrigation valve');
      } else if (pin === 'T3') {
        toggleZoneValve('zone_b');
        focusCamera('zone_b');
        showToast('ESP32 Pin T3: Toggled Zone B irrigation valve');
      } else if (pin === 'T4') {
        setWeather('heatwave');
        showToast('ESP32 Pin T4: Heatwave simulation mode activated');
      }
    },
    [appendEspLog, toggleZoneValve, focusCamera, showToast]
  );

  const handleTouchRef = useRef(handleIncomingTouch);
  handleTouchRef.current = handleIncomingTouch;

  // Manage live WebSocket connection when Simulated Mode is OFF. URL edits are
  // applied only on Connect (wsConnectNonce), not on every keystroke.
  useEffect(() => {
    if (simulatedMode) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsStatus('disconnected');
      return;
    }

    let active = true;
    setWsStatus('connecting');
    appendEspLog('SYS', `Connecting to ${wsUrl}...`);

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!active) return;
        setWsStatus('connected');
        appendEspLog('SYS', `WebSocket connected (${wsUrl})`);
        showToast('ESP32 WebSocket bridge connected');
      };

      ws.onmessage = (evt) => {
        if (!active) return;
        try {
          const parsed = JSON.parse(String(evt.data));
          if (
            parsed?.type === 'TOUCH_EVENT' &&
            (parsed.pin === 'T0' || parsed.pin === 'T3' || parsed.pin === 'T4')
          ) {
            handleTouchRef.current(parsed.pin);
          } else {
            appendEspLog('RX', String(evt.data));
          }
        } catch {
          appendEspLog('RX', String(evt.data));
        }
      };

      ws.onerror = () => {
        if (!active) return;
        setWsStatus('disconnected');
        appendEspLog('SYS', `Could not reach ${wsUrl}. Toggle Simulated Mode to demo offline.`);
      };

      ws.onclose = () => {
        if (!active) return;
        setWsStatus('disconnected');
      };
    } catch {
      setWsStatus('disconnected');
      appendEspLog('SYS', 'Invalid WebSocket URL.');
    }

    return () => {
      active = false;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [simulatedMode, wsConnectNonce, appendEspLog, showToast]);

  // Continuous physics simulation loop (moisture recharge, evaporation, auto-shutoff, water savings)
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = Date.now();
      const dt = 0.5; // seconds
      const wMode = weatherRef.current;
      let activeValveCount = 0;
      const expiredValves: ZoneId[] = [];

      setLayout((prev) => {
        let changed = false;
        const nextZones = prev.zones.map((z) => {
          let valveActive = z.valveActive;
          let autoShutoffAt = z.autoShutoffAt ?? null;

          if (valveActive && autoShutoffAt && now >= autoShutoffAt) {
            valveActive = false;
            autoShutoffAt = null;
            expiredValves.push(z.id);
            changed = true;
          }

          if (valveActive) activeValveCount++;

          let delta = 0;
          if (valveActive) delta += 2.6 * dt;
          if (wMode === 'rainstorm') delta += 1.45 * dt;
          else if (wMode === 'heatwave') delta -= 0.9 * dt;
          else delta -= 0.08 * dt;

          const nextMoisture = Math.max(6, Math.min(98, z.moisturePercent + delta));
          if (Math.abs(nextMoisture - z.moisturePercent) > 0.001) {
            changed = true;
          }

          const targetHealth =
            nextMoisture < 20
              ? 34
              : nextMoisture < 35
                ? 52 + ((nextMoisture - 20) / 15) * 14
                : nextMoisture <= 85
                  ? 72 + ((Math.min(nextMoisture, 78) - 35) / 43) * 24
                  : 86;
          const nextHealth = z.healthScore + (targetHealth - z.healthScore) * 0.12;

          return {
            ...z,
            valveActive,
            autoShutoffAt,
            moisturePercent: nextMoisture,
            healthScore: nextHealth,
            irrigationNeeded: nextMoisture < 40,
          };
        }) as FarmLayout['zones'];

        return changed ? { ...prev, zones: nextZones } : prev;
      });

      if (activeValveCount > 0) {
        // Precision drip saves ~1.8L/s compared to furrow flood irrigation across a zone bed
        setWaterSavedLiters((w) => w + activeValveCount * 1.8 * dt);
      }

      for (const zid of expiredValves) {
        const anyRemaining = layoutRef.current.zones.some(
          (z) => z.id !== zid && !expiredValves.includes(z.id) && z.valveActive
        );
        emitValveState(zid, false, anyRemaining);
        showToast(
          `${zid === 'zone_a' ? 'Zone A' : zid === 'zone_b' ? 'Zone B' : 'Zone C'} timed drip cycle complete`
        );
      }
    }, 500);

    return () => window.clearInterval(interval);
  }, [emitValveState, showToast]);

  // Execute structured Gemini Copilot actions against the live 3D simulation
  const applyCopilotActions = useCallback(
    (actions: CopilotAction[]) => {
      for (const act of actions) {
        if (act.name === 'set_valve_state') {
          const zid = act.args.zoneId as ZoneId;
          const active = Boolean(act.args.active);
          const dur =
            act.args.durationSeconds != null ? Number(act.args.durationSeconds) : undefined;
          setZoneValve(zid, active, dur);
          if (active) focusCamera(zid);
        } else if (act.name === 'set_weather_mode') {
          setWeather(act.args.mode as WeatherMode);
        } else if (act.name === 'simulate_drought') {
          const hours = Number(act.args.hours) || 48;
          const drop = Math.min(48, Math.round(hours * 0.52));
          setWeather('heatwave');
          setLayout((prev) => ({
            ...prev,
            soilCondition: 'dry_cracked',
            zones: prev.zones.map((z) => {
              const factor =
                z.cropType === 'tomatoes' ? 1.15 : z.cropType === 'kale_sukuma' ? 1.05 : 0.9;
              const nextM = Math.max(8, Math.round(z.moisturePercent - drop * factor));
              return {
                ...z,
                moisturePercent: nextM,
                healthScore: Math.max(28, Math.round(z.healthScore - drop * 0.6)),
                irrigationNeeded: nextM < 45,
                valveActive: false,
                autoShutoffAt: null,
              };
            }) as FarmLayout['zones'],
          }));
          showToast(`Simulated ${hours}-hour drought · Weather set to Heatwave`);
        } else if (act.name === 'change_crop_type') {
          const zid = act.args.zoneId as ZoneId;
          const crop = act.args.cropType as CropType;
          setLayout((prev) => ({
            ...prev,
            zones: prev.zones.map((z) =>
              z.id === zid ? { ...z, cropType: crop } : z
            ) as FarmLayout['zones'],
          }));
          focusCamera(zid);
        } else if (act.name === 'focus_camera') {
          focusCamera(act.args.preset as CameraPreset);
        }
      }
    },
    [setZoneValve, focusCamera, showToast]
  );

  const handleSendCopilot = useCallback(
    async (text: string) => {
      const userMsg: CopilotMessage = {
        id: makeId('u'),
        role: 'user',
        text,
        timestamp: nowStamp(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setCopilotLoading(true);

      try {
        const current = layoutRef.current;
        const farmState = {
          terrainSlope: current.terrainSlope,
          soilCondition: current.soilCondition,
          weatherMode: weatherRef.current,
          coordinates: coordinates.label,
          waterSavedTodayLiters: Math.round(waterSavedLiters),
          estimatedCostSavedKes: costSavedKes,
          zones: current.zones.map((z) => ({
            id: z.id,
            label: z.label,
            cropType: z.cropType,
            moisturePercent: Math.round(z.moisturePercent),
            healthScore: Math.round(z.healthScore),
            valveActive: z.valveActive,
            irrigationNeeded: z.irrigationNeeded,
          })),
        };

        const res = await fetch('/api/copilot', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            farmState,
            history: messages.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Copilot error (${res.status})`);
        }

        const actions = (Array.isArray(data.actions) ? data.actions : []) as CopilotAction[];
        if (actions.length > 0) {
          applyCopilotActions(actions);
        }

        setMessages((prev) => [
          ...prev,
          {
            id: makeId('a'),
            role: 'assistant',
            text: String(data.reply || 'Simulation updated.'),
            actions,
            timestamp: nowStamp(),
          },
        ]);
      } catch (err: unknown) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeId('e'),
            role: 'assistant',
            text: err instanceof Error ? err.message : 'Unable to reach AI Agronomist Copilot.',
            timestamp: nowStamp(),
            isError: true,
          },
        ]);
      } finally {
        setCopilotLoading(false);
      }
    },
    [applyCopilotActions, coordinates.label, costSavedKes, messages, waterSavedLiters]
  );

  const handleApplyReconstructedLayout = useCallback(
    (nextLayout: FarmLayout) => {
      setLayout(nextLayout);
      focusCamera('overview');
      showToast(`3D plot rebuilt · ${SLOPE_LABELS[nextLayout.terrainSlope]}`);
    },
    [focusCamera, showToast]
  );

  const avgMoisture = useMemo(() => {
    const sum = layout.zones.reduce((acc, z) => acc + z.moisturePercent, 0);
    return Math.round(sum / layout.zones.length);
  }, [layout.zones]);

  const activeZoneObj = useMemo(
    () => layout.zones.find((z) => z.id === selectedZone) ?? null,
    [layout.zones, selectedZone]
  );

  const espStatusText = simulatedMode
    ? 'Simulated'
    : wsStatus === 'connected'
      ? 'Connected'
      : wsStatus === 'connecting'
        ? 'Connecting'
        : 'Offline';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b110e] select-none">
      {/* Isolated Full-Bleed Three.js Canvas Mount */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* WebGL Context Lost Fallback */}
      {webglLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b110e] p-6 text-center">
          <div className="max-w-md space-y-2">
            <h2 className="text-lg font-semibold text-white">3D Viewport Suspended</h2>
            <p className="text-xs text-slate-400">
              WebGL graphics context was interrupted. Reload the page or restore hardware acceleration to continue inspecting the 3D farm twin.
            </p>
          </div>
        </div>
      )}

      {/* Required Google Maps Platform Demo Quota Notice (Case A) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Top Agricultural Command Center HUD Bar (No backdrop-filter over WebGL) */}
      <header className="fixed top-0 left-0 right-0 z-20 h-14 px-4 lg:px-6 bg-[#0b110e]/92 border-b border-white/10 flex items-center justify-between gap-4">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center shrink-0">
          <span
            className="text-base lg:text-lg font-bold tracking-tight text-white whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            ShambaTwin <span className="text-emerald-400">3D</span>
          </span>
        </div>

        {/* Zone 2: Clean Unboxed KPI Telemetry Strip */}
        <div className="hidden md:flex items-center gap-5 lg:gap-7 text-xs whitespace-nowrap overflow-hidden">
          <div className="flex items-baseline gap-2">
            <span className="text-slate-400">Soil Moisture Avg</span>
            <span
              className={`font-mono font-semibold tabular-nums text-sm ${
                avgMoisture < 35
                  ? 'text-amber-300'
                  : avgMoisture > 65
                    ? 'text-sky-300'
                    : 'text-emerald-300'
              }`}
            >
              {avgMoisture}%
            </span>
          </div>

          <span className="h-4 w-px bg-white/12" aria-hidden="true" />

          <div className="flex items-baseline gap-2">
            <span className="text-slate-400">Water Saved Today</span>
            <span className="font-mono font-semibold tabular-nums text-sm text-white">
              {Math.round(waterSavedLiters)} L
            </span>
          </div>

          <span className="h-4 w-px bg-white/12" aria-hidden="true" />

          <div className="flex items-baseline gap-2">
            <span className="text-slate-400">Est. Cost Saved</span>
            <span className="font-mono font-semibold tabular-nums text-sm text-emerald-300">
              KES {costSavedKes}
            </span>
          </div>
        </div>

        {/* Zone 3: Action Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEsp32Open((v) => !v);
              setCopilotOpen(false);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              esp32Open
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                : 'bg-[#15201a] text-slate-200 border-white/10 hover:bg-[#1b2922]'
            }`}
            title="ESP32 Hardware Bridge"
          >
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden xl:inline">ESP32 ·</span>
            <span className="font-mono text-[11px]">{espStatusText}</span>
          </button>

          <button
            type="button"
            onClick={() => setMapModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-[#15201a] hover:bg-[#1b2922] border border-white/10 rounded-lg transition-colors whitespace-nowrap shrink-0"
            title={`Pinned plot: ${coordinates.label}`}
          >
            <MapPin className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">Plot Map</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setCopilotOpen((v) => !v);
              setEsp32Open(false);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              copilotOpen
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                : 'bg-[#15201a] text-slate-200 border-white/10 hover:bg-[#1b2922]'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">AI Copilot</span>
          </button>

          <button
            type="button"
            onClick={() => setPhotoModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#07140d] bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Photo</span>
          </button>
        </div>
      </header>

      {/* Transient Event Toast */}
      {toast && (
        <div className="fixed top-18 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-[#101914]/95 border border-emerald-500/35 text-xs font-medium text-emerald-100 shadow-lg pointer-events-none whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Occlusion) */}
      <div
        className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(980px,96vw)] flex flex-col items-center transition-transform duration-200 ease-out ${
          dockCollapsed ? 'translate-y-[calc(100%-30px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse / Expand Tab */}
        <button
          type="button"
          onClick={() => setDockCollapsed((c) => !c)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-t-lg bg-[#0d1411]/94 border border-b-0 border-white/12 text-[11px] font-medium text-slate-300 hover:text-white transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              Hide Controls
            </>
          )}
        </button>

        {/* Main Dock Container */}
        <div className="w-full rounded-xl bg-[#0d1411]/94 border border-white/12 shadow-2xl overflow-hidden">
          {/* Selected Zone Quick Inspector Row (only shown when inspecting a zone) */}
          {activeZoneObj && (
            <div className="px-4 py-2.5 bg-[#121c17] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <span className="font-semibold text-white">{activeZoneObj.label}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <select
                  aria-label={`${activeZoneObj.label} crop type`}
                  value={activeZoneObj.cropType}
                  onChange={(e) => {
                    const nextCrop = e.target.value as CropType;
                    setLayout((prev) => ({
                      ...prev,
                      zones: prev.zones.map((z) =>
                        z.id === activeZoneObj.id ? { ...z, cropType: nextCrop } : z
                      ) as FarmLayout['zones'],
                    }));
                  }}
                  className="bg-[#0b110e] text-slate-100 border border-white/14 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-emerald-400"
                >
                  {CROP_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {CROP_LABELS[c]}
                    </option>
                  ))}
                </select>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-slate-300">
                  Health {Math.round(activeZoneObj.healthScore)}/100
                </span>
                <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-slate-300 truncate max-w-md hidden sm:inline">
                  {activeZoneObj.aiRecommendation}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label className="text-[11px] text-slate-400" htmlFor="slope-select">
                  Slope
                </label>
                <select
                  id="slope-select"
                  value={layout.terrainSlope}
                  onChange={(e) =>
                    setLayout((prev) => ({
                      ...prev,
                      terrainSlope: e.target.value as TerrainSlope,
                    }))
                  }
                  className="bg-[#0b110e] text-slate-100 border border-white/14 rounded-md px-2 py-1 text-xs focus:outline-none focus:border-emerald-400"
                >
                  {SLOPE_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {SLOPE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Core Controls Row */}
          <div className="px-3.5 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
            {/* 1. Camera Presets */}
            <div className="flex items-center gap-1 overflow-x-auto">
              <Camera className="w-3.5 h-3.5 text-slate-500 mr-1 shrink-0" />
              {(
                [
                  ['overview', 'Overview'],
                  ['zone_a', 'Zone A'],
                  ['zone_b', 'Zone B'],
                  ['zone_c', 'Zone C'],
                  ['pump_house', 'Pump House'],
                ] as Array<[CameraPreset, string]>
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => focusCamera(preset)}
                  className={`px-2.5 py-1.5 text-[11.5px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    activeCamera === preset
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-white/6'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <span className="hidden lg:block h-6 w-px bg-white/10 shrink-0" aria-hidden="true" />

            {/* 2. Per-Zone Drip Valve Toggles */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {layout.zones.map((z) => {
                const moist = Math.round(z.moisturePercent);
                const dry = moist < 35;
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() => toggleZoneValve(z.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11.5px] font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      z.valveActive
                        ? 'bg-sky-500/22 text-sky-100 border-sky-400/50'
                        : dry
                          ? 'bg-amber-500/12 text-amber-200 border-amber-500/35 hover:bg-amber-500/20'
                          : 'bg-[#16201b] text-slate-200 border-white/10 hover:bg-[#1e2c25]'
                    }`}
                    title={`Toggle ${z.label} (${CROP_LABELS[z.cropType]}) irrigation valve`}
                  >
                    <Droplets
                      className={`w-3.5 h-3.5 ${
                        z.valveActive
                          ? 'text-sky-300'
                          : dry
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                      }`}
                    />
                    <span>{z.label}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-90">
                      {moist}%
                    </span>
                    <span className="text-[10px] font-mono uppercase opacity-75">
                      {z.valveActive ? 'ON' : 'OFF'}
                    </span>
                  </button>
                );
              })}
            </div>

            <span className="hidden lg:block h-6 w-px bg-white/10 shrink-0" aria-hidden="true" />

            {/* 3. Weather Simulation Controls */}
            <div className="flex items-center gap-1 bg-[#090e0c] p-0.5 rounded-lg border border-white/10 shrink-0">
              <button
                type="button"
                onClick={() => setWeather('sunny')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  weather === 'sunny'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Sunny (Normal evaporation)"
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Sunny</span>
              </button>
              <button
                type="button"
                onClick={() => setWeather('heatwave')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  weather === 'heatwave'
                    ? 'bg-amber-500/25 text-amber-200'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Heatwave (Rapid evaporation)"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Heat</span>
              </button>
              <button
                type="button"
                onClick={() => setWeather('rainstorm')}
                className={`inline-flex items-center gap-1 px-2 py-1 text-[11.5px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  weather === 'rainstorm'
                    ? 'bg-sky-500/25 text-sky-200'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Rainstorm (3D rain particles + natural moisture recharge)"
              >
                <CloudRain className="w-3.5 h-3.5" />
                <span>Rain</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Drawers & Modals */}
      <Esp32Drawer
        isOpen={esp32Open}
        onClose={() => setEsp32Open(false)}
        simulatedMode={simulatedMode}
        onToggleSimulatedMode={setSimulatedMode}
        wsStatus={wsStatus}
        wsUrl={wsUrl}
        onChangeWsUrl={setWsUrl}
        onReconnect={() => setWsConnectNonce((n) => n + 1)}
        onSimulateTouch={handleIncomingTouch}
        logs={espLogs}
        onClearLogs={() => setEspLogs([])}
      />

      <CopilotSidebar
        isOpen={copilotOpen}
        onClose={() => setCopilotOpen(false)}
        messages={messages}
        loading={copilotLoading}
        onSendMessage={handleSendCopilot}
      />

      <PhotoUploadModal
        isOpen={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        onApplyLayout={handleApplyReconstructedLayout}
      />

      <FarmMapModal
        isOpen={mapModalOpen}
        onClose={() => setMapModalOpen(false)}
        coordinates={coordinates}
        onUpdateCoordinates={(c) => {
          setCoordinates(c);
          showToast(`Plot anchored at ${c.label}`);
        }}
      />
    </div>
  );
}
