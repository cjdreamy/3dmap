export type TerrainSlope = 'flat' | 'gentle_slope' | 'terraced' | 'hillside';
export type SoilCondition = 'dry_cracked' | 'moderate' | 'moist_dark';
export type CropType = 'maize' | 'tomatoes' | 'kale_sukuma' | 'coffee';
export type WeatherMode = 'sunny' | 'heatwave' | 'rainstorm';
export type CameraPreset = 'overview' | 'zone_a' | 'zone_b' | 'zone_c' | 'pump_house';
export type ZoneId = 'zone_a' | 'zone_b' | 'zone_c';

export interface FarmZone {
  id: ZoneId;
  label: string;
  cropType: CropType;
  moisturePercent: number;
  healthScore: number;
  irrigationNeeded: boolean;
  aiRecommendation: string;
  valveActive: boolean;
  autoShutoffAt?: number | null;
}

export interface FarmLayout {
  terrainSlope: TerrainSlope;
  soilCondition: SoilCondition;
  plotSummary: string;
  zones: [FarmZone, FarmZone, FarmZone];
}

export interface AnalyzedPlotResponse {
  terrainSlope: TerrainSlope;
  soilCondition: SoilCondition;
  plotSummary: string;
  zones: Array<{
    id: ZoneId;
    cropType: CropType;
    moisturePercent: number;
    healthScore: number;
    irrigationNeeded: boolean;
    aiRecommendation: string;
  }>;
}

export interface CopilotAction {
  name:
    | 'set_valve_state'
    | 'set_weather_mode'
    | 'simulate_drought'
    | 'change_crop_type'
    | 'focus_camera';
  args: Record<string, unknown>;
}

export interface CopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  actions?: CopilotAction[];
  timestamp: string;
  isError?: boolean;
}

export interface Esp32LogEntry {
  id: string;
  direction: 'TX' | 'RX' | 'SYS';
  payload: string;
  timestamp: string;
}

export interface FarmCoordinates {
  lat: number;
  lng: number;
  label: string;
}

export const SAMPLE_PLOT_IMAGE_URL =
  '/src/assets/images/sample_kenyan_farm_plot_1796459538917.jpg';

export const CROP_LABELS: Record<CropType, string> = {
  maize: 'Maize',
  tomatoes: 'Tomatoes',
  kale_sukuma: 'Kale (Sukuma)',
  coffee: 'Coffee',
};

export const SLOPE_LABELS: Record<TerrainSlope, string> = {
  flat: 'Flat Bed',
  gentle_slope: 'Gentle Slope',
  terraced: 'Terraced',
  hillside: 'Hillside',
};

export const SOIL_LABELS: Record<SoilCondition, string> = {
  dry_cracked: 'Dry / Cracked',
  moderate: 'Moderate Loam',
  moist_dark: 'Moist Dark Loam',
};

export const DEFAULT_COORDINATES: FarmCoordinates = {
  lat: -1.1714,
  lng: 36.8356,
  label: '1.17°S, 36.84°E',
};

export const SAMPLE_KENYAN_LAYOUT: FarmLayout = {
  terrainSlope: 'gentle_slope',
  soilCondition: 'moderate',
  plotSummary:
    'Gentle-slope Kenyan highland smallholder plot with healthy maize (Zone A), moisture-stressed staked tomatoes (Zone B), and lush sukuma wiki kale (Zone C).',
  zones: [
    {
      id: 'zone_a',
      label: 'Zone A',
      cropType: 'maize',
      moisturePercent: 64,
      healthScore: 88,
      irrigationNeeded: false,
      aiRecommendation:
        'Optimal root moisture for vegetative growth; next 8-min drip pulse due tomorrow dawn.',
      valveActive: false,
      autoShutoffAt: null,
    },
    {
      id: 'zone_b',
      label: 'Zone B',
      cropType: 'tomatoes',
      moisturePercent: 27,
      healthScore: 54,
      irrigationNeeded: true,
      aiRecommendation:
        'Foliage shows early wilting. Open drip valve immediately for 12–15 min to prevent blossom-end rot.',
      valveActive: false,
      autoShutoffAt: null,
    },
    {
      id: 'zone_c',
      label: 'Zone C',
      cropType: 'kale_sukuma',
      moisturePercent: 74,
      healthScore: 93,
      irrigationNeeded: false,
      aiRecommendation:
        'Canopy vigor is strong and soil retains cool moisture; hold irrigation to save water.',
      valveActive: false,
      autoShutoffAt: null,
    },
  ],
};

export function formatActionBadge(action: CopilotAction): string {
  const zoneLabel = (id: unknown) =>
    id === 'zone_a' ? 'Zone A' : id === 'zone_b' ? 'Zone B' : id === 'zone_c' ? 'Zone C' : String(id);

  switch (action.name) {
    case 'set_valve_state': {
      const state = action.args.active ? 'ON' : 'OFF';
      const dur = action.args.durationSeconds ? ` (${action.args.durationSeconds}s)` : '';
      return `${zoneLabel(action.args.zoneId)} Valve ${state}${dur}`;
    }
    case 'set_weather_mode':
      return `Weather: ${String(action.args.mode)}`;
    case 'simulate_drought':
      return `Drought +${String(action.args.hours)}h`;
    case 'change_crop_type':
      return `${zoneLabel(action.args.zoneId)} -> ${
        CROP_LABELS[action.args.cropType as CropType] ?? String(action.args.cropType)
      }`;
    case 'focus_camera':
      return `Camera: ${String(action.args.preset).replace('_', ' ')}`;
    default:
      return action.name;
  }
}
