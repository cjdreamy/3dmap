import React, { useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  type MapMouseEvent,
} from '@vis.gl/react-google-maps';
import { Crosshair, Layers, MapPin, X } from 'lucide-react';
import type { FarmCoordinates } from '../types/farm.ts';

interface FarmMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  coordinates: FarmCoordinates;
  onUpdateCoordinates: (coords: FarmCoordinates) => void;
}

function formatCoordLabel(lat: number, lng: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}°${ns}, ${Math.abs(lng).toFixed(4)}°${ew}`;
}

export const FarmMapModal: React.FC<FarmMapModalProps> = ({
  isOpen,
  onClose,
  coordinates,
  onUpdateCoordinates,
}) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [mapType, setMapType] = useState<'hybrid' | 'terrain'>('hybrid');
  const [draft, setDraft] = useState<FarmCoordinates>(coordinates);
  const [locError, setLocError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  if (!isOpen) return null;

  const handleMapClick = (e: MapMouseEvent) => {
    const ll = e.detail.latLng;
    if (!ll) return;
    setLocError(null);
    setDraft({
      lat: ll.lat,
      lng: ll.lng,
      label: formatCoordLabel(ll.lat, ll.lng),
    });
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setLocError('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setDraft({ lat, lng, label: formatCoordLabel(lat, lng) });
        setLocating(false);
      },
      () => {
        setLocError('Location permission denied or unavailable. Click directly on the map to pin your plot.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSave = () => {
    onUpdateCoordinates(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-modal-title"
    >
      <div className="w-full max-w-3xl rounded-xl bg-[#101814] border border-white/12 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2
              id="map-modal-title"
              className="text-lg font-semibold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Satellite Plot Locator
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Click anywhere on the satellite map to anchor your 3D farm digital twin coordinates.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 transition-colors"
            aria-label="Close map modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 bg-[#141e19] border-b border-white/10">
          <div className="flex items-center gap-2 text-xs text-slate-200 font-mono tabular-nums">
            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
            <span>{draft.label}</span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center bg-[#0d1411] p-0.5 rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setMapType('hybrid')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  mapType === 'hybrid'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="w-3 h-3" />
                  Satellite
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMapType('terrain')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                  mapType === 'terrain'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Terrain
              </button>
            </div>

            <button
              type="button"
              onClick={handleUseMyLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/14 rounded-lg transition-colors disabled:opacity-50"
            >
              <Crosshair className="w-3.5 h-3.5" />
              {locating ? 'Locating...' : 'Use My GPS'}
            </button>
          </div>
        </div>

        {/* Explicit height container for Google Maps (prevents 0x0 collapse) */}
        <div className="relative w-full h-[400px] bg-[#0b110e]">
          {apiKey ? (
            <APIProvider apiKey={apiKey} language="en" region="KE">
              <GoogleMap
                style={{ width: '100%', height: '100%' }}
                center={{ lat: draft.lat, lng: draft.lng }}
                defaultZoom={15}
                mapId="DEMO_MAP_ID"
                mapTypeId={mapType}
                gestureHandling="greedy"
                disableDefaultUI={false}
                streetViewControl={false}
                mapTypeControl={false}
                onClick={handleMapClick}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              >
                <AdvancedMarker position={{ lat: draft.lat, lng: draft.lng }} title="ShambaTwin Plot">
                  <Pin
                    background="#10b981"
                    borderColor="#064e3b"
                    glyphColor="#ffffff"
                    glyphText="S"
                  />
                </AdvancedMarker>
              </GoogleMap>
            </APIProvider>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
              <MapPin className="w-8 h-8 text-slate-500 mb-2" />
              <p className="text-sm font-medium text-slate-200">
                Google Maps API key is not configured
              </p>
              <p className="text-xs text-slate-400 mt-1 max-w-md">
                Enable Google Maps Platform in the settings panel to browse live satellite imagery and pin your farm plot coordinates.
              </p>
            </div>
          )}
        </div>

        {locError && (
          <div className="px-6 py-2.5 bg-amber-950/60 border-t border-amber-500/30 text-xs text-amber-200">
            {locError}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-3.5 border-t border-white/10 bg-[#0d1411]">
          <span className="text-[11px] text-slate-400">
            Coordinates are shared with your AI Agronomist Copilot for local context.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white rounded-lg hover:bg-white/8 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-2 text-xs font-semibold text-[#07140d] bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors"
            >
              Pin Plot Location
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
