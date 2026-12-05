import React, { useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  Sprout,
  Upload,
  X,
} from 'lucide-react';
import {
  CROP_LABELS,
  SAMPLE_KENYAN_LAYOUT,
  SAMPLE_PLOT_IMAGE_URL,
  SLOPE_LABELS,
  SOIL_LABELS,
  type AnalyzedPlotResponse,
  type FarmLayout,
} from '../types/farm.ts';

interface PhotoUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyLayout: (layout: FarmLayout) => void;
}

function toFarmLayout(data: AnalyzedPlotResponse): FarmLayout {
  const byId = (id: 'zone_a' | 'zone_b' | 'zone_c', idx: number) =>
    data.zones.find((z) => z.id === id) ?? data.zones[idx];

  const zA = byId('zone_a', 0);
  const zB = byId('zone_b', 1);
  const zC = byId('zone_c', 2);

  return {
    terrainSlope: data.terrainSlope,
    soilCondition: data.soilCondition,
    plotSummary: data.plotSummary,
    zones: [
      { ...zA, id: 'zone_a', label: 'Zone A', valveActive: false, autoShutoffAt: null },
      { ...zB, id: 'zone_b', label: 'Zone B', valveActive: false, autoShutoffAt: null },
      { ...zC, id: 'zone_c', label: 'Zone C', valveActive: false, autoShutoffAt: null },
    ],
  };
}

export const PhotoUploadModal: React.FC<PhotoUploadModalProps> = ({
  isOpen,
  onClose,
  onApplyLayout,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzedPlotResponse | null>(null);
  const [sampleImgFailed, setSampleImgFailed] = useState(false);

  const handleClose = () => {
    setError(null);
    onClose();
  };

  if (!isOpen) return null;

  const readFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Please upload a JPG, PNG, or WebP photo of a farm plot or terrain sketch.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image exceeds 10 MB limit. Please pick a smaller photo.');
      return;
    }
    setError(null);
    setResult(null);
    setMimeType(file.type || 'image/jpeg');

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setPreviewUrl(dataUrl);
      setImageBase64(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readFile(file);
  };

  const handleAnalyze = async (overrideBase64?: string, overrideMime?: string) => {
    const b64 = overrideBase64 ?? imageBase64;
    const mime = overrideMime ?? mimeType;
    if (!b64) return;

    setAnalyzing(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch('/api/analyze-plot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: b64, mimeType: mime }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Analysis failed (${res.status})`);
      }
      setResult(data as AnalyzedPlotResponse);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to analyze plot image.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleLoadSampleInstant = () => {
    onApplyLayout({
      ...SAMPLE_KENYAN_LAYOUT,
      zones: [
        { ...SAMPLE_KENYAN_LAYOUT.zones[0] },
        { ...SAMPLE_KENYAN_LAYOUT.zones[1] },
        { ...SAMPLE_KENYAN_LAYOUT.zones[2] },
      ],
    });
    onClose();
  };

  const handleAnalyzeSampleWithGemini = async () => {
    setError(null);
    setPreviewUrl(SAMPLE_PLOT_IMAGE_URL);
    setSampleImgFailed(false);
    setAnalyzing(true);
    try {
      const resp = await fetch(SAMPLE_PLOT_IMAGE_URL);
      if (!resp.ok) throw new Error('Could not load sample farm image.');
      const blob = await resp.blob();
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read sample image.'));
        reader.readAsDataURL(blob);
      });
      setImageBase64(dataUrl);
      setMimeType(blob.type || 'image/jpeg');
      await handleAnalyze(dataUrl, blob.type || 'image/jpeg');
    } catch (err: unknown) {
      setAnalyzing(false);
      setError(err instanceof Error ? err.message : 'Unable to load sample image.');
    }
  };

  const handleConfirmApply = () => {
    if (!result) return;
    onApplyLayout(toFarmLayout(result));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-modal-title"
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl bg-[#101814] border border-white/12 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2
              id="photo-modal-title"
              className="text-lg font-semibold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Photo-to-3D Plot Reconstruction
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload a farm photo, garden bed, or terrain sketch to extract slope, soil state, and 3 crop zones.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/8 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto shamba-scroll p-6 space-y-5">
          {/* Dropzone or preview */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => !analyzing && fileInputRef.current?.click()}
            className={`relative rounded-xl border border-dashed transition-colors cursor-pointer overflow-hidden ${
              dragging
                ? 'border-emerald-400 bg-emerald-950/35'
                : 'border-white/20 bg-[#15201a] hover:border-emerald-500/60'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readFile(file);
              }}
            />

            {previewUrl && !sampleImgFailed ? (
              <div className="relative h-60 w-full bg-[#0b110e]">
                <img
                  src={previewUrl}
                  alt="Uploaded farm plot preview"
                  referrerPolicy="no-referrer"
                  onError={() => setSampleImgFailed(true)}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent flex items-end justify-between p-4">
                  <span className="text-xs text-slate-200 font-medium">
                    Click or drop another image to replace
                  </span>
                  {analyzing && (
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing with Gemini...
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-12 px-6 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mb-3">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-sm font-medium text-white">
                  Drop a farm plot photo here, or click to browse
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Supports JPG, PNG, or WebP up to 10 MB · Works with drone photos, phone shots, or hand sketches
                </p>
              </div>
            )}
          </div>

          {/* Sample Kenyan Plot Instant Demo Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#15201a] border border-white/10">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-16 h-12 rounded-lg overflow-hidden shrink-0 bg-gradient-to-br from-emerald-950 to-amber-950 border border-white/10 flex items-center justify-center">
                {!sampleImgFailed ? (
                  <img
                    src={SAMPLE_PLOT_IMAGE_URL}
                    alt="Sample Kenyan highland maize, tomato, and kale plot"
                    referrerPolicy="no-referrer"
                    onError={() => setSampleImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Sprout className="w-5 h-5 text-emerald-400" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  Sample Kenyan Maize &amp; Tomato Plot
                </p>
                <p className="text-xs text-slate-400 truncate">
                  Gentle slope · Maize, stressed staked tomatoes &amp; sukuma wiki
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={analyzing}
                onClick={handleAnalyzeSampleWithGemini}
                className="px-3 py-2 text-xs font-medium text-slate-200 bg-white/8 hover:bg-white/14 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Analyze Sample
              </button>
              <button
                type="button"
                disabled={analyzing}
                onClick={handleLoadSampleInstant}
                className="px-3.5 py-2 text-xs font-semibold text-[#07140d] bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Load Sample Plot
              </button>
            </div>
          </div>

          {/* Error banner */}
          {error && (
            <div className="p-3.5 rounded-lg bg-red-950/60 border border-red-500/30 text-xs text-red-200">
              {error}
            </div>
          )}

          {/* Extracted 3D spatial layout preview */}
          {result && (
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white">
                  Extracted 3D Spatial Layout
                </h3>
                <div className="text-xs text-slate-300 flex items-center gap-2">
                  <span>{SLOPE_LABELS[result.terrainSlope]}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>{SOIL_LABELS[result.soilCondition]}</span>
                </div>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{result.plotSummary}</p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {result.zones.map((z) => {
                  const label =
                    z.id === 'zone_a' ? 'Zone A' : z.id === 'zone_b' ? 'Zone B' : 'Zone C';
                  return (
                    <div
                      key={z.id}
                      className="p-3.5 rounded-lg bg-[#15201a] border border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-white">{label}</span>
                        <span className="text-xs text-slate-300">{CROP_LABELS[z.cropType]}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-300">
                        <span>Moisture: {Math.round(z.moisturePercent)}%</span>
                        <span>Health: {Math.round(z.healthScore)}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            z.moisturePercent < 35
                              ? 'bg-amber-400'
                              : z.moisturePercent < 60
                                ? 'bg-emerald-400'
                                : 'bg-sky-400'
                          }`}
                          style={{ width: `${Math.min(100, Math.max(5, z.moisturePercent))}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        {z.aiRecommendation}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-white/10 bg-[#0d1411]">
          <span className="text-xs text-slate-400 hidden sm:inline">
            Powered by Gemini structured vision schema
          </span>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-white rounded-lg hover:bg-white/8 transition-colors"
            >
              Cancel
            </button>
            {previewUrl && !result && (
              <button
                type="button"
                disabled={analyzing || !imageBase64}
                onClick={() => handleAnalyze()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#07140d] bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors disabled:opacity-50"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Reconstructing...
                  </>
                ) : (
                  <>
                    <ImageIcon className="w-3.5 h-3.5" />
                    Analyze Photo
                  </>
                )}
              </button>
            )}
            {result && (
              <button
                type="button"
                onClick={handleConfirmApply}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#07140d] bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                Rebuild 3D Scene
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
