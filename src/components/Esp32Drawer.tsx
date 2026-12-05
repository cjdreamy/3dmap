import React from 'react';
import { Cpu, Flame, Radio, Trash2, Wifi, WifiOff, X } from 'lucide-react';
import type { Esp32LogEntry } from '../types/farm.ts';

interface Esp32DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  simulatedMode: boolean;
  onToggleSimulatedMode: (sim: boolean) => void;
  wsStatus: 'disconnected' | 'connecting' | 'connected';
  wsUrl: string;
  onChangeWsUrl: (url: string) => void;
  onReconnect: () => void;
  onSimulateTouch: (pin: 'T0' | 'T3' | 'T4') => void;
  logs: Esp32LogEntry[];
  onClearLogs: () => void;
}

export const Esp32Drawer: React.FC<Esp32DrawerProps> = ({
  isOpen,
  onClose,
  simulatedMode,
  onToggleSimulatedMode,
  wsStatus,
  wsUrl,
  onChangeWsUrl,
  onReconnect,
  onSimulateTouch,
  logs,
  onClearLogs,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed top-16 right-4 z-30 w-[calc(100vw-2rem)] max-w-[400px] rounded-xl bg-[#0f1713]/97 border border-white/12 shadow-2xl overflow-hidden"
      role="dialog"
      aria-label="ESP32 Edge Node Hardware Bridge"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <Cpu className="w-4 h-4 text-emerald-400" />
          <div>
            <h3
              className="text-sm font-semibold text-white leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              ESP32 Edge Node Bridge
            </h3>
            <p className="text-[11px] text-slate-400">
              {simulatedMode
                ? 'Simulated Hardware Mode'
                : wsStatus === 'connected'
                  ? `Connected · ${wsUrl}`
                  : wsStatus === 'connecting'
                    ? 'Connecting to local bridge...'
                    : 'Disconnected from bridge'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 transition-colors"
          aria-label="Close ESP32 drawer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switch */}
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#090e0c] border border-white/10">
          <button
            type="button"
            onClick={() => onToggleSimulatedMode(true)}
            className={`py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors ${
              simulatedMode
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Simulated Mode
          </button>
          <button
            type="button"
            onClick={() => onToggleSimulatedMode(false)}
            className={`py-1.5 px-2.5 text-xs font-medium rounded-md transition-colors inline-flex items-center justify-center gap-1.5 ${
              !simulatedMode
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {wsStatus === 'connected' ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" />
            )}
            Live WebSocket
          </button>
        </div>

        {/* WebSocket URL config */}
        {!simulatedMode && (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={wsUrl}
              onChange={(e) => onChangeWsUrl(e.target.value)}
              className="flex-1 bg-[#16201b] border border-white/12 rounded-lg px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-sky-400"
              placeholder="ws://localhost:8080"
            />
            <button
              type="button"
              onClick={onReconnect}
              className="px-3 py-1.5 text-xs font-medium bg-sky-500/20 text-sky-200 hover:bg-sky-500/30 rounded-lg border border-sky-500/30 transition-colors"
            >
              Connect
            </button>
          </div>
        )}

        {/* Test Capacitive Touch Pins */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Test Capacitive Touch Triggers
            </span>
            <span className="text-[10px] font-mono text-slate-500">TOUCH_EVENT</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onSimulateTouch('T0')}
              className="flex flex-col items-start gap-0.5 p-2.5 rounded-lg bg-[#16201b] hover:bg-[#1e2d25] border border-white/10 transition-colors text-left"
            >
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 font-mono">
                <Radio className="w-3 h-3" />
                Pin T0
              </span>
              <span className="text-[10.5px] text-slate-400">Zone A Valve</span>
            </button>
            <button
              type="button"
              onClick={() => onSimulateTouch('T3')}
              className="flex flex-col items-start gap-0.5 p-2.5 rounded-lg bg-[#16201b] hover:bg-[#1e2d25] border border-white/10 transition-colors text-left"
            >
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300 font-mono">
                <Radio className="w-3 h-3" />
                Pin T3
              </span>
              <span className="text-[10.5px] text-slate-400">Zone B Valve</span>
            </button>
            <button
              type="button"
              onClick={() => onSimulateTouch('T4')}
              className="flex flex-col items-start gap-0.5 p-2.5 rounded-lg bg-[#16201b] hover:bg-[#1e2d25] border border-white/10 transition-colors text-left"
            >
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 font-mono">
                <Flame className="w-3 h-3" />
                Pin T4
              </span>
              <span className="text-[10.5px] text-slate-400">Heatwave</span>
            </button>
          </div>
        </div>

        {/* TX / RX JSON Frame Stream */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">JSON Frame Inspector</span>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>
          <div className="h-40 overflow-y-auto shamba-scroll rounded-lg bg-[#090e0c] border border-white/10 p-2.5 space-y-1.5 font-mono text-[10.5px]">
            {logs.length === 0 ? (
              <p className="text-slate-500 text-center py-10">
                Toggle a valve or trigger a touch pin to inspect JSON frames.
              </p>
            ) : (
              logs.map((entry) => (
                <div key={entry.id} className="leading-snug break-all">
                  <span className="text-slate-500 mr-1.5">{entry.timestamp}</span>
                  <span
                    className={`font-semibold mr-1.5 ${
                      entry.direction === 'TX'
                        ? 'text-emerald-400'
                        : entry.direction === 'RX'
                          ? 'text-sky-400'
                          : 'text-amber-400'
                    }`}
                  >
                    [{entry.direction}]
                  </span>
                  <span className="text-slate-200">{entry.payload}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
