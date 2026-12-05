import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraPreset,
  CropType,
  FarmLayout,
  SoilCondition,
  TerrainSlope,
  WeatherMode,
  ZoneId,
} from '../types/farm.ts';
import { CROP_LABELS } from '../types/farm.ts';
import { createProceduralTextures, type ProceduralTextureSet } from './textures.ts';
import {
  createDistantHighlandTrees,
  createPumpHouse,
  createValveAssembly,
  createWaterTank,
  createZoneMarker,
  type PumpHouseHandle,
  type ValveAssemblyHandle,
  type WaterTankHandle,
} from './structures.ts';
import { buildZoneCropCluster, type ZoneCropCluster } from './crops.ts';

const ZONE_IDS: ZoneId[] = ['zone_a', 'zone_b', 'zone_c'];
const ZONE_CENTERS_X: Record<ZoneId, number> = {
  zone_a: -4.95,
  zone_b: 0.0,
  zone_c: 4.95,
};
const ZONE_ACCENTS: Record<ZoneId, string> = {
  zone_a: '#10b981',
  zone_b: '#f59e0b',
  zone_c: '#06b6d4',
};
const DRIP_LINE_OFFSETS = [-1.52, -0.52, 0.52, 1.52];

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  overview: { pos: [14.8, 12.2, 17.6], target: [0.0, 0.45, 0.1] },
  zone_a: { pos: [-9.8, 6.2, 9.8], target: [-4.95, 0.65, 1.6] },
  zone_b: { pos: [0.4, 5.8, 10.6], target: [0.0, 0.55, 1.6] },
  zone_c: { pos: [10.0, 6.0, 9.8], target: [4.95, 0.45, 1.6] },
  pump_house: { pos: [5.4, 5.2, 2.6], target: [-0.8, 1.75, -4.4] },
};

// Scratch objects outside animation loop (zero GC)
const _scratchColor = new THREE.Color();
const _scratchColor2 = new THREE.Color();
const _targetSky = new THREE.Color();
const _targetKeyColor = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGround = new THREE.Color();
const _dummy = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

const DRY_SOIL_COLOR = new THREE.Color(0xc99c6d);
const MOD_SOIL_COLOR = new THREE.Color(0x824c2e);
const WET_SOIL_COLOR = new THREE.Color(0x3a2013);

const WEATHER_THEMES: Record<
  WeatherMode,
  {
    sky: number;
    fogDensity: number;
    keyColor: number;
    keyIntensity: number;
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    exposure: number;
  }
> = {
  sunny: {
    sky: 0xbfdcf0,
    fogDensity: 0.0115,
    keyColor: 0xfff0d4,
    keyIntensity: 2.35,
    hemiSky: 0x9bd2f5,
    hemiGround: 0x6b4b32,
    hemiIntensity: 0.92,
    exposure: 1.06,
  },
  heatwave: {
    sky: 0xe6cfa8,
    fogDensity: 0.0145,
    keyColor: 0xffc675,
    keyIntensity: 2.95,
    hemiSky: 0xf7d79c,
    hemiGround: 0x8a5229,
    hemiIntensity: 0.95,
    exposure: 1.14,
  },
  rainstorm: {
    sky: 0x566878,
    fogDensity: 0.0185,
    keyColor: 0xc2d5e6,
    keyIntensity: 1.05,
    hemiSky: 0x7c93a8,
    hemiGround: 0x2d322c,
    hemiIntensity: 0.85,
    exposure: 0.92,
  },
};

export function groundHeightAt(x: number, z: number, slope: TerrainSlope): number {
  const micro = Math.sin(x * 0.55) * Math.cos(z * 0.48) * 0.025;
  switch (slope) {
    case 'flat':
      return 0.18 + micro;
    case 'gentle_slope': {
      // Descends gently from rear (z = -6.3) to front (z = +6.3)
      const t = THREE.MathUtils.clamp((z + 6.3) / 12.6, 0, 1);
      const cross = THREE.MathUtils.clamp((x + 8.1) / 16.2, 0, 1);
      return 1.05 - t * 0.92 + (1 - cross) * 0.18 + micro;
    }
    case 'terraced': {
      if (z < -2.35) return 1.28;
      if (x < -2.475) return 1.02 + micro * 0.5;
      if (x < 2.475) return 0.54 + micro * 0.5;
      return 0.08 + micro * 0.5;
    }
    case 'hillside': {
      const t = THREE.MathUtils.clamp((z + 6.3) / 12.6, 0, 1);
      const cross = THREE.MathUtils.clamp((x + 8.1) / 16.2, 0, 1);
      return 1.88 - t * 1.92 + (1 - cross) * 0.34 + micro;
    }
  }
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface EngineCallbacks {
  onZoneClick?: (zoneId: ZoneId) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

interface ZoneRuntime {
  soilMat: THREE.MeshStandardMaterial;
  moisture: number;
  valveActive: boolean;
  cropType: CropType;
  cluster: ZoneCropCluster | null;
  valve: ValveAssemblyHandle | null;
  marker: { group: THREE.Group; updateSubtitle: (s: string) => void; dispose: () => void } | null;
  pulseMesh: THREE.InstancedMesh | null;
  sprayMesh: THREE.InstancedMesh | null;
  hitProxy: THREE.Mesh | null;
}

export class FarmTwinEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private textures: ProceduralTextureSet;
  private envTex: THREE.Texture;
  private isSoftwareGl: boolean;

  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;

  private dynamicWorld = new THREE.Group();
  private waterTank: WaterTankHandle;
  private pumpHouse: PumpHouseHandle;

  private rainMesh: THREE.InstancedMesh;
  private rainPositions: Float32Array;
  private rainSpeeds: Float32Array;
  private rainCount = 720;

  private currentSlope: TerrainSlope = 'gentle_slope';
  private currentSoilCondition: SoilCondition = 'moderate';
  private currentWeather: WeatherMode = 'sunny';
  private tankLevel = 0.84;

  private zones: Record<ZoneId, ZoneRuntime>;
  private disposableWorldGeos: THREE.BufferGeometry[] = [];
  private disposableWorldMats: THREE.Material[] = [];

  private camTransition: {
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
  } = {
    active: false,
    targetPos: new THREE.Vector3(),
    targetLook: new THREE.Vector3(),
  };

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private elapsed = 0;
  private callbacks: EngineCallbacks;
  private pointerDownPos = { x: 0, y: 0 };

  constructor(container: HTMLElement, initialLayout: FarmLayout, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = WEATHER_THEMES.sunny.exposure;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WEATHER_THEMES.sunny.sky);
    this.fog = new THREE.FogExp2(WEATHER_THEMES.sunny.sky, WEATHER_THEMES.sunny.fogDensity);
    this.scene.fog = this.fog;

    // Mandatory studio environment map for realistic PBR reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.2, 220);
    this.camera.position.set(...CAMERA_PRESETS.overview.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...CAMERA_PRESETS.overview.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.maxPolarAngle = Math.PI * 0.465;
    this.controls.minDistance = 5.5;
    this.controls.maxDistance = 42;
    this.controls.addEventListener('start', () => {
      this.camTransition.active = false;
    });
    this.controls.update();

    // Warm key sun + cool hemisphere sky fill + subtle rim backlight
    this.hemiLight = new THREE.HemisphereLight(
      WEATHER_THEMES.sunny.hemiSky,
      WEATHER_THEMES.sunny.hemiGround,
      WEATHER_THEMES.sunny.hemiIntensity
    );
    this.hemiLight.position.set(0, 36, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(
      WEATHER_THEMES.sunny.keyColor,
      WEATHER_THEMES.sunny.keyIntensity
    );
    this.keyLight.position.set(16, 22, 13);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 58;
    const d = 14.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xcbe8ff, 0.55);
    this.rimLight.position.set(-16, 12, -14);
    this.scene.add(this.rimLight);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Surrounding sunlit highland apron (blends seamlessly into horizon fog)
    this.buildSurroundingTerrain();
    this.scene.add(createDistantHighlandTrees());

    // Persistent composite hero structures repositioned whenever slope changes
    this.waterTank = createWaterTank(this.textures);
    this.pumpHouse = createPumpHouse(this.textures);
    this.scene.add(this.waterTank.group);
    this.scene.add(this.pumpHouse.group);
    this.scene.add(this.dynamicWorld);

    // Initialize zone runtimes
    this.zones = {} as Record<ZoneId, ZoneRuntime>;
    for (const z of initialLayout.zones) {
      const soilMat = new THREE.MeshStandardMaterial({
        color: MOD_SOIL_COLOR.clone(),
        map: this.textures.soilAlbedo,
        bumpMap: this.textures.soilBump,
        bumpScale: 0.08,
        roughness: 0.85,
        metalness: 0.0,
      });
      this.zones[z.id] = {
        soilMat,
        moisture: z.moisturePercent,
        valveActive: z.valveActive,
        cropType: z.cropType,
        cluster: null,
        valve: null,
        marker: null,
        pulseMesh: null,
        sprayMesh: null,
        hitProxy: null,
      };
    }

    // Rainstorm particle system
    const rainGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.72, 4);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xd8ecff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainPositions = new Float32Array(this.rainCount * 3);
    this.rainSpeeds = new Float32Array(this.rainCount);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 28;
      this.rainPositions[i * 3 + 1] = Math.random() * 18;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 24;
      this.rainSpeeds[i] = 14 + Math.random() * 7;
    }
    this.scene.add(this.rainMesh);

    this.currentSlope = initialLayout.terrainSlope;
    this.currentSoilCondition = initialLayout.soilCondition;
    this.rebuildTerrainAndPipes();
    this.rebuildAllCrops();

    // Events
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.tick();
  }

  private buildSurroundingTerrain() {
    const groundGeo = new THREE.CircleGeometry(105, 48);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dist = Math.hypot(x, z);
      const hill =
        dist > 15
          ? (Math.sin(x * 0.065) * Math.cos(z * 0.055) * 2.8 +
              Math.sin(dist * 0.05) * 1.4) *
            Math.min(1, (dist - 15) / 28)
          : 0;
      pos.setY(i, -2.62 + hill);
    }
    groundGeo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x6f7d58,
      roughness: 0.96,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Subtle soft radial contact shadow directly beneath the cutaway farm plinth
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(24.5, 20.5),
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -2.59;
    this.scene.add(shadow);
  }

  private clearDynamicWorld() {
    while (this.dynamicWorld.children.length > 0) {
      this.dynamicWorld.remove(this.dynamicWorld.children[0]);
    }
    this.disposableWorldGeos.forEach((g) => g.dispose());
    this.disposableWorldMats.forEach((m) => m.dispose());
    this.disposableWorldGeos = [];
    this.disposableWorldMats = [];

    for (const zid of ZONE_IDS) {
      this.zones[zid].marker?.dispose();
      this.zones[zid].marker = null;
      this.zones[zid].valve = null;
      this.zones[zid].pulseMesh = null;
      this.zones[zid].sprayMesh = null;
      this.zones[zid].hitProxy = null;
    }
  }

  private buildCutawaySkirt(
    width: number,
    depth: number,
    baseY: number,
    slope: TerrainSlope,
    mat: THREE.Material
  ): THREE.Mesh {
    const segX = 32;
    const segZ = 24;
    const positions: number[] = [];
    const uvs: number[] = [];
    const hw = width / 2;
    const hd = depth / 2;

    const pushWall = (
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      u0: number,
      u1: number
    ) => {
      const y0 = groundHeightAt(x0, z0, slope);
      const y1 = groundHeightAt(x1, z1, slope);
      // Two triangles forming quad facing outward
      positions.push(
        x0, baseY, z0,
        x1, baseY, z1,
        x1, y1, z1,
        x0, baseY, z0,
        x1, y1, z1,
        x0, y0, z0
      );
      uvs.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    };

    // Front (+Z)
    for (let i = 0; i < segX; i++) {
      const t0 = i / segX;
      const t1 = (i + 1) / segX;
      pushWall(-hw + t0 * width, hd, -hw + t1 * width, hd, t0, t1);
    }
    // Back (-Z)
    for (let i = 0; i < segX; i++) {
      const t0 = i / segX;
      const t1 = (i + 1) / segX;
      pushWall(hw - t0 * width, -hd, hw - t1 * width, -hd, t0, t1);
    }
    // Right (+X)
    for (let i = 0; i < segZ; i++) {
      const t0 = i / segZ;
      const t1 = (i + 1) / segZ;
      pushWall(hw, hd - t0 * depth, hw, hd - t1 * depth, t0, t1);
    }
    // Left (-X)
    for (let i = 0; i < segZ; i++) {
      const t0 = i / segZ;
      const t1 = (i + 1) / segZ;
      pushWall(-hw, -hd + t0 * depth, -hw, -hd + t1 * depth, t0, t1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    this.disposableWorldGeos.push(geo);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private rebuildTerrainAndPipes() {
    this.clearDynamicWorld();
    const slope = this.currentSlope;
    const blockW = 16.2;
    const blockD = 12.6;
    const baseY = -2.42;

    // 1. Top base earth/pathway surface of the cutaway block
    const topGeo = new THREE.PlaneGeometry(blockW, blockD, 36, 28);
    topGeo.rotateX(-Math.PI / 2);
    const tPos = topGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const z = tPos.getZ(i);
      tPos.setY(i, groundHeightAt(x, z, slope));
    }
    topGeo.computeVertexNormals();
    this.disposableWorldGeos.push(topGeo);

    const pathMat = new THREE.MeshStandardMaterial({
      color: 0x8c6d52,
      map: this.textures.soilAlbedo,
      bumpMap: this.textures.soilBump,
      bumpScale: 0.04,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.disposableWorldMats.push(pathMat);
    const topMesh = new THREE.Mesh(topGeo, pathMat);
    topMesh.receiveShadow = true;
    this.dynamicWorld.add(topMesh);

    // 2. Cutaway geological strata skirt + solid dark base trim
    const strataMat = new THREE.MeshStandardMaterial({
      map: this.textures.strataAlbedo,
      roughness: 0.94,
      metalness: 0.0,
    });
    this.disposableWorldMats.push(strataMat);
    this.dynamicWorld.add(this.buildCutawaySkirt(blockW, blockD, baseY, slope, strataMat));

    const rimTrimGeo = new THREE.BoxGeometry(blockW + 0.14, 0.22, blockD + 0.14);
    const rimTrimMat = new THREE.MeshStandardMaterial({
      color: 0x202724,
      roughness: 0.65,
      metalness: 0.2,
    });
    this.disposableWorldGeos.push(rimTrimGeo);
    this.disposableWorldMats.push(rimTrimMat);
    const rimTrim = new THREE.Mesh(rimTrimGeo, rimTrimMat);
    rimTrim.position.y = baseY - 0.08;
    rimTrim.receiveShadow = true;
    this.dynamicWorld.add(rimTrim);

    // 3. Gravel utility terrace pad for water tank & pump house (rear z = -6.0..-2.85)
    const padGeo = new THREE.PlaneGeometry(14.8, 3.05, 18, 6);
    padGeo.rotateX(-Math.PI / 2);
    const pPos = padGeo.attributes.position;
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i);
      const z = pPos.getZ(i) - 4.45;
      pPos.setZ(i, z);
      pPos.setY(i, groundHeightAt(x, z, slope) + 0.03);
    }
    padGeo.computeVertexNormals();
    this.disposableWorldGeos.push(padGeo);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x9b958b,
      map: this.textures.stoneAlbedo,
      roughness: 0.94,
    });
    this.disposableWorldMats.push(padMat);
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.receiveShadow = true;
    this.dynamicWorld.add(padMesh);

    // Position Water Tank and Solar Pump House flush on rear terrace
    const tankX = -4.25;
    const tankZ = -4.45;
    const tankY = groundHeightAt(tankX, tankZ, slope);
    this.waterTank.group.position.set(tankX, tankY, tankZ);

    const pumpX = 2.35;
    const pumpZ = -4.45;
    const pumpY = groundHeightAt(pumpX, pumpZ, slope);
    this.pumpHouse.group.position.set(pumpX, pumpY, pumpZ);

    // 4. Three individual raised crop zone soil beds + clickable proxy volumes
    const bedW = 4.48;
    const bedD = 7.45;
    const bedCenterZ = 1.72;
    for (const zid of ZONE_IDS) {
      const cx = ZONE_CENTERS_X[zid];
      const bedGeo = new THREE.PlaneGeometry(bedW, bedD, 14, 20);
      bedGeo.rotateX(-Math.PI / 2);
      const bPos = bedGeo.attributes.position;
      for (let i = 0; i < bPos.count; i++) {
        const lx = bPos.getX(i);
        const lz = bPos.getZ(i);
        const wx = cx + lx;
        const wz = bedCenterZ + lz;
        bPos.setX(i, wx);
        bPos.setZ(i, wz);
        // Slightly raised tilled mound (+0.045) to prevent Z-fighting
        bPos.setY(i, groundHeightAt(wx, wz, slope) + 0.045);
      }
      bedGeo.computeVertexNormals();
      this.disposableWorldGeos.push(bedGeo);

      const bedMesh = new THREE.Mesh(bedGeo, this.zones[zid].soilMat);
      bedMesh.receiveShadow = true;
      bedMesh.userData.zoneId = zid;
      this.dynamicWorld.add(bedMesh);
      this.zones[zid].hitProxy = bedMesh;

      // Zone signpost at front-left corner of each bed
      const signX = cx - 1.55;
      const signZ = 5.72;
      const marker = createZoneMarker(
        zid === 'zone_a' ? 'ZONE A' : zid === 'zone_b' ? 'ZONE B' : 'ZONE C',
        CROP_LABELS[this.zones[zid].cropType],
        ZONE_ACCENTS[zid]
      );
      marker.group.position.set(signX, groundHeightAt(signX, signZ, slope), signZ);
      this.dynamicWorld.add(marker.group);
      this.zones[zid].marker = marker;
    }

    // 5. Stone / earth border walls dividing Zone A, Zone B, Zone C
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x998f82,
      map: this.textures.stoneAlbedo,
      bumpMap: this.textures.stoneBump,
      bumpScale: 0.06,
      roughness: 0.9,
      metalness: 0.02,
    });
    this.disposableWorldMats.push(stoneMat);

    const addStoneWallAlongZ = (wx: number, z0: number, z1: number, segs: number) => {
      const segLen = (z1 - z0) / segs;
      for (let i = 0; i < segs; i++) {
        const cz = z0 + (i + 0.5) * segLen;
        const yLeft = groundHeightAt(wx - 0.25, cz, slope);
        const yRight = groundHeightAt(wx + 0.25, cz, slope);
        const topY = Math.max(yLeft, yRight) + 0.22;
        const botY = Math.min(yLeft, yRight) - 0.14;
        const h = Math.max(0.32, topY - botY);
        const geo = new THREE.BoxGeometry(0.32, h, segLen - 0.025);
        this.disposableWorldGeos.push(geo);
        const block = new THREE.Mesh(geo, stoneMat);
        block.position.set(wx, botY + h / 2, cz);
        block.castShadow = true;
        block.receiveShadow = true;
        this.dynamicWorld.add(block);
      }
    };

    const addStoneWallAlongX = (wz: number, x0: number, x1: number, segs: number) => {
      const segLen = (x1 - x0) / segs;
      for (let i = 0; i < segs; i++) {
        const cx = x0 + (i + 0.5) * segLen;
        const y = groundHeightAt(cx, wz, slope);
        const h = slope === 'terraced' ? 0.42 : 0.26;
        const geo = new THREE.BoxGeometry(segLen - 0.025, h, 0.3);
        this.disposableWorldGeos.push(geo);
        const block = new THREE.Mesh(geo, stoneMat);
        block.position.set(cx, y + h / 2 - 0.06, wz);
        block.castShadow = true;
        block.receiveShadow = true;
        this.dynamicWorld.add(block);
      }
    };

    // Vertical dividers
    for (const bx of [-7.38, -2.475, 2.475, 7.38]) {
      addStoneWallAlongZ(bx, -2.18, 5.62, 10);
    }
    // Horizontal top & bottom borders
    addStoneWallAlongX(-2.18, -7.5, 7.5, 16);
    addStoneWallAlongX(5.62, -7.5, 7.5, 16);

    // 6. Main irrigation supply piping (Tank -> Solar Pump -> Header Manifold)
    const steelPipeMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d59,
      roughness: 0.36,
      metalness: 0.72,
    });
    const dripPipeMat = new THREE.MeshStandardMaterial({
      color: 0x1a2024,
      roughness: 0.52,
      metalness: 0.14,
    });
    this.disposableWorldMats.push(steelPipeMat, dripPipeMat);

    const addTube = (pts: THREE.Vector3[], radius: number, mat: THREE.Material) => {
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.18);
      const geo = new THREE.TubeGeometry(curve, Math.max(12, pts.length * 6), radius, 8, false);
      this.disposableWorldGeos.push(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.dynamicWorld.add(mesh);
    };

    // Tank outlet to Pump House intake
    addTube(
      [
        new THREE.Vector3(tankX + 0.92, tankY + 2.15, tankZ + 0.35),
        new THREE.Vector3(tankX + 1.45, tankY + 2.15, tankZ + 0.35),
        new THREE.Vector3(tankX + 1.45, groundHeightAt(tankX + 1.45, tankZ + 0.35, slope) + 0.22, tankZ + 0.35),
        new THREE.Vector3(pumpX - 1.52, pumpY + 0.54, pumpZ + 0.35),
      ],
      0.075,
      steelPipeMat
    );

    // Pump House output down to central header bar at z = -2.62
    const headerZ = -2.62;
    addTube(
      [
        new THREE.Vector3(pumpX - 1.52, pumpY + 0.48, pumpZ + 0.65),
        new THREE.Vector3(pumpX - 1.52, groundHeightAt(pumpX - 1.52, headerZ, slope) + 0.18, headerZ),
        new THREE.Vector3(0, groundHeightAt(0, headerZ, slope) + 0.18, headerZ),
      ],
      0.075,
      steelPipeMat
    );

    // Main horizontal header spanning all 3 zone valve intakes
    const headerPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) {
      const hx = -5.1 + (i / 10) * 10.2;
      headerPts.push(new THREE.Vector3(hx, groundHeightAt(hx, headerZ, slope) + 0.18, headerZ));
    }
    addTube(headerPts, 0.068, steelPipeMat);

    // 7. Per-zone solenoid valve, sub-manifold, 4 drip laterals, water pulse & spray InstancedMeshes
    const pulseGeo = new THREE.SphereGeometry(0.062, 8, 8);
    pulseGeo.scale(0.85, 0.72, 1.85);
    const pulseMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.4,
      roughness: 0.12,
      metalness: 0.05,
    });
    const sprayGeo = new THREE.SphereGeometry(0.032, 6, 6);
    const sprayMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.85,
    });
    this.disposableWorldGeos.push(pulseGeo, sprayGeo);
    this.disposableWorldMats.push(pulseMat, sprayMat);

    for (const zid of ZONE_IDS) {
      const cx = ZONE_CENTERS_X[zid];
      const valve = createValveAssembly();
      valve.group.position.set(cx, groundHeightAt(cx, headerZ, slope) + 0.04, headerZ + 0.06);
      valve.currentOpen = this.zones[zid].valveActive ? 1 : 0;
      this.dynamicWorld.add(valve.group);
      this.zones[zid].valve = valve;

      // Sub-header across the top of the zone bed (z = -1.92)
      const subZ = -1.92;
      addTube(
        [
          new THREE.Vector3(cx, groundHeightAt(cx, headerZ, slope) + 0.16, headerZ + 0.12),
          new THREE.Vector3(cx, groundHeightAt(cx, subZ, slope) + 0.1, subZ),
        ],
        0.048,
        dripPipeMat
      );
      addTube(
        [
          new THREE.Vector3(cx - 1.56, groundHeightAt(cx - 1.56, subZ, slope) + 0.09, subZ),
          new THREE.Vector3(cx, groundHeightAt(cx, subZ, slope) + 0.09, subZ),
          new THREE.Vector3(cx + 1.56, groundHeightAt(cx + 1.56, subZ, slope) + 0.09, subZ),
        ],
        0.044,
        dripPipeMat
      );

      // 4 black lateral drip pipes running down the crop rows
      for (const offset of DRIP_LINE_OFFSETS) {
        const lx = cx + offset;
        const pts: THREE.Vector3[] = [];
        for (let s = 0; s <= 7; s++) {
          const lz = subZ + (s / 7) * 7.05;
          pts.push(new THREE.Vector3(lx, groundHeightAt(lx, lz, slope) + 0.075, lz));
        }
        addTube(pts, 0.028, dripPipeMat);
      }

      // Water pulse beads (6 per line * 4 lines = 24)
      const pulseMesh = new THREE.InstancedMesh(pulseGeo, pulseMat, 24);
      pulseMesh.frustumCulled = false;
      pulseMesh.visible = this.zones[zid].valveActive;
      this.dynamicWorld.add(pulseMesh);
      this.zones[zid].pulseMesh = pulseMesh;

      // Emitter spray droplets (12 per line * 4 lines = 48)
      const sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, 48);
      sprayMesh.frustumCulled = false;
      sprayMesh.visible = this.zones[zid].valveActive;
      this.dynamicWorld.add(sprayMesh);
      this.zones[zid].sprayMesh = sprayMesh;
    }

    // Re-attach existing crop clusters if we only rebuilt terrain
    for (const zid of ZONE_IDS) {
      if (this.zones[zid].cluster) {
        this.zones[zid].cluster!.dispose();
        this.zones[zid].cluster = null;
      }
    }
  }

  private rebuildZoneCrops(zid: ZoneId) {
    const rt = this.zones[zid];
    if (rt.cluster) {
      this.dynamicWorld.remove(rt.cluster.group);
      rt.cluster.dispose();
      rt.cluster = null;
    }
    const seed = zid === 'zone_a' ? 11 : zid === 'zone_b' ? 29 : 47;
    const cluster = buildZoneCropCluster(
      rt.cropType,
      ZONE_CENTERS_X[zid],
      (x, z) => groundHeightAt(x, z, this.currentSlope) + 0.045,
      seed
    );
    rt.cluster = cluster;
    this.dynamicWorld.add(cluster.group);
    rt.marker?.updateSubtitle(CROP_LABELS[rt.cropType]);
  }

  private rebuildAllCrops() {
    for (const zid of ZONE_IDS) {
      this.rebuildZoneCrops(zid);
    }
  }

  public syncLayout(layout: FarmLayout, weather: WeatherMode) {
    this.currentWeather = weather;
    const slopeChanged = layout.terrainSlope !== this.currentSlope;
    this.currentSoilCondition = layout.soilCondition;

    if (slopeChanged) {
      this.currentSlope = layout.terrainSlope;
      for (const z of layout.zones) {
        this.zones[z.id].cropType = z.cropType;
        this.zones[z.id].moisture = z.moisturePercent;
        this.zones[z.id].valveActive = z.valveActive;
      }
      this.rebuildTerrainAndPipes();
      this.rebuildAllCrops();
      return;
    }

    for (const z of layout.zones) {
      const rt = this.zones[z.id];
      rt.moisture = z.moisturePercent;
      rt.valveActive = z.valveActive;
      if (rt.cropType !== z.cropType) {
        rt.cropType = z.cropType;
        this.rebuildZoneCrops(z.id);
      }
    }
  }

  public setCameraPreset(preset: CameraPreset) {
    const cfg = CAMERA_PRESETS[preset];
    this.camTransition.targetPos.set(...cfg.pos);
    this.camTransition.targetLook.set(...cfg.target);
    this.camTransition.active = true;
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (dist > 6) return; // ignore orbit drags

    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointer, this.camera);

    const proxies: THREE.Object3D[] = [];
    for (const zid of ZONE_IDS) {
      const p = this.zones[zid].hitProxy;
      if (p) proxies.push(p);
    }
    const hits = _raycaster.intersectObjects(proxies, false);
    if (hits.length > 0) {
      const zid = hits[0].object.userData.zoneId as ZoneId | undefined;
      if (zid && this.callbacks.onZoneClick) {
        this.callbacks.onZoneClick(zid);
      }
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = () => {
    this.callbacks.onContextRestored?.();
  };

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    this.elapsed += dt;

    const dampK = 1 - Math.exp(-3.5 * dt);

    // 1. Smooth weather lighting & sky/fog transitions
    const theme = WEATHER_THEMES[this.currentWeather];
    _targetSky.setHex(theme.sky);
    (this.scene.background as THREE.Color).lerp(_targetSky, dampK);
    this.fog.color.lerp(_targetSky, dampK);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, theme.fogDensity, dampK);

    _targetKeyColor.setHex(theme.keyColor);
    this.keyLight.color.lerp(_targetKeyColor, dampK);
    this.keyLight.intensity = THREE.MathUtils.lerp(
      this.keyLight.intensity,
      theme.keyIntensity,
      dampK
    );

    _targetHemiSky.setHex(theme.hemiSky);
    _targetHemiGround.setHex(theme.hemiGround);
    this.hemiLight.color.lerp(_targetHemiSky, dampK);
    this.hemiLight.groundColor.lerp(_targetHemiGround, dampK);
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      this.hemiLight.intensity,
      theme.hemiIntensity,
      dampK
    );
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      theme.exposure,
      dampK
    );

    // 2. Smooth camera preset damping
    if (this.camTransition.active) {
      const camAlpha = 1 - Math.exp(-5.2 * dt);
      this.camera.position.lerp(this.camTransition.targetPos, camAlpha);
      this.controls.target.lerp(this.camTransition.targetLook, camAlpha);
      if (
        this.camera.position.distanceToSquared(this.camTransition.targetPos) < 0.004 &&
        this.controls.target.distanceToSquared(this.camTransition.targetLook) < 0.004
      ) {
        this.camTransition.active = false;
      }
    }
    this.controls.update();

    // 3. Per-zone soil moisture, crop droop/sway/tint, solenoid valves & drip irrigation particles
    let anyValveActive = false;
    const windStrength =
      this.currentWeather === 'rainstorm'
        ? 0.068
        : this.currentWeather === 'heatwave'
          ? 0.02
          : 0.032;

    const soilBias =
      this.currentSoilCondition === 'dry_cracked'
        ? -0.08
        : this.currentSoilCondition === 'moist_dark'
          ? 0.08
          : 0;

    for (const zid of ZONE_IDS) {
      const rt = this.zones[zid];
      if (rt.valveActive) anyValveActive = true;

      const mNorm = THREE.MathUtils.clamp(rt.moisture / 100 + soilBias, 0, 1);

      // Soil material transition: dry ochre -> red-brown loam -> glistening dark wet earth
      if (mNorm < 0.45) {
        _scratchColor.copy(DRY_SOIL_COLOR).lerp(MOD_SOIL_COLOR, mNorm / 0.45);
      } else {
        _scratchColor.copy(MOD_SOIL_COLOR).lerp(WET_SOIL_COLOR, (mNorm - 0.45) / 0.55);
      }
      if (this.currentWeather === 'rainstorm') {
        _scratchColor.lerp(WET_SOIL_COLOR, 0.25);
      }
      rt.soilMat.color.lerp(_scratchColor, dampK);
      const targetRough =
        this.currentWeather === 'rainstorm'
          ? 0.42
          : THREE.MathUtils.lerp(0.96, 0.46, mNorm);
      rt.soilMat.roughness = THREE.MathUtils.lerp(rt.soilMat.roughness, targetRough, dampK);

      // Crop color & droop animation (< 35% visibly droops and shifts toward yellow-brown)
      if (rt.cluster) {
        const cl = rt.cluster;
        const rawM = rt.moisture;
        if (rawM < 35) {
          const t = THREE.MathUtils.clamp(rawM / 35, 0, 1);
          _scratchColor2.copy(cl.dryColor).lerp(cl.stressedColor, t);
        } else {
          const t = THREE.MathUtils.clamp((rawM - 35) / 38, 0, 1);
          _scratchColor2.copy(cl.stressedColor).lerp(cl.healthyColor, t);
        }
        cl.foliageMat.color.lerp(_scratchColor2, dampK);

        const droop = THREE.MathUtils.clamp((42 - rawM) / 34, 0, 1); // 0 = upright, 1 = wilted
        for (let i = 0; i < cl.plants.length; i++) {
          const p = cl.plants[i];
          const sway = Math.sin(this.elapsed * 2.1 + p.phase) * windStrength;
          p.root.rotation.x = p.baseTiltX + sway + droop * 0.14;
          p.root.rotation.z = p.baseTiltZ + Math.cos(this.elapsed * 1.65 + p.phase) * windStrength * 0.7;
          p.root.scale.y = p.baseScaleY * (1 - droop * 0.24);
          for (let l = 0; l < p.leaves.length; l++) {
            p.leaves[l].rotation.x = p.baseRotations[l] + droop * 0.52 + sway * 0.6;
          }
        }
      }

      // Solenoid valve lever rotation & glow ring
      if (rt.valve) {
        const targetOpen = rt.valveActive ? 1 : 0;
        rt.valve.currentOpen = THREE.MathUtils.lerp(rt.valve.currentOpen, targetOpen, 1 - Math.exp(-9 * dt));
        rt.valve.leverPivot.rotation.y = rt.valve.currentOpen * (Math.PI / 2);
        rt.valve.statusRingMat.emissiveIntensity = rt.valve.currentOpen * 1.4;
        rt.valve.statusRingMat.color.setHex(rt.valveActive ? 0x38bdf8 : 0x64748b);
      }

      // Animated water pulse beads along drip lines
      if (rt.pulseMesh) {
        rt.pulseMesh.visible = rt.valveActive;
        if (rt.valveActive) {
          const cx = ZONE_CENTERS_X[zid];
          let idx = 0;
          for (let l = 0; l < 4; l++) {
            const lx = cx + DRIP_LINE_OFFSETS[l];
            for (let b = 0; b < 6; b++) {
              const frac = ((this.elapsed * 0.55 + b / 6 + l * 0.09) % 1 + 1) % 1;
              const lz = -1.88 + frac * 7.0;
              const ly = groundHeightAt(lx, lz, this.currentSlope) + 0.09;
              _dummy.position.set(lx, ly, lz);
              _dummy.rotation.set(0, 0, 0);
              const pulseScale = 0.8 + Math.sin(frac * Math.PI) * 0.45;
              _dummy.scale.setScalar(pulseScale);
              _dummy.updateMatrix();
              rt.pulseMesh.setMatrixAt(idx++, _dummy.matrix);
            }
          }
          rt.pulseMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Animated emitter water spray droplets
      if (rt.sprayMesh) {
        rt.sprayMesh.visible = rt.valveActive;
        if (rt.valveActive) {
          const cx = ZONE_CENTERS_X[zid];
          let idx = 0;
          for (let l = 0; l < 4; l++) {
            const lx = cx + DRIP_LINE_OFFSETS[l];
            for (let e = 0; e < 6; e++) {
              const ez = -1.45 + (e / 5) * 6.2;
              const baseY = groundHeightAt(lx, ez, this.currentSlope) + 0.1;
              for (const side of [-1, 1]) {
                const phase = ((this.elapsed * 2.8 + e * 0.21 + l * 0.37 + (side > 0 ? 0.5 : 0)) % 1 + 1) % 1;
                const arcX = lx + side * phase * 0.26;
                const arcY = baseY + Math.sin(phase * Math.PI) * 0.22 - phase * 0.06;
                const arcZ = ez + (Math.sin(e * 3.1 + side) * 0.08) * phase;
                _dummy.position.set(arcX, arcY, arcZ);
                _dummy.scale.setScalar(1.0 - phase * 0.45);
                _dummy.updateMatrix();
                rt.sprayMesh.setMatrixAt(idx++, _dummy.matrix);
              }
            }
          }
          rt.sprayMesh.instanceMatrix.needsUpdate = true;
        }
      }
    }

    // Pump house LED & sight-glass tank level
    this.pumpHouse.setPumpActive(anyValveActive);
    if (anyValveActive) {
      this.tankLevel = Math.max(0.18, this.tankLevel - dt * 0.012);
    } else if (this.currentWeather === 'rainstorm') {
      this.tankLevel = Math.min(0.98, this.tankLevel + dt * 0.028);
    } else {
      this.tankLevel = Math.min(0.9, this.tankLevel + dt * 0.004);
    }
    this.waterTank.setLevel(this.tankLevel);

    // 4. Rainstorm 3D streak particles
    const isRain = this.currentWeather === 'rainstorm';
    this.rainMesh.visible = isRain;
    if (isRain) {
      for (let i = 0; i < this.rainCount; i++) {
        let rx = this.rainPositions[i * 3];
        let ry = this.rainPositions[i * 3 + 1];
        let rz = this.rainPositions[i * 3 + 2];
        ry -= this.rainSpeeds[i] * dt;
        rx -= 1.8 * dt;
        if (ry < -1.2) {
          ry = 14 + Math.random() * 6;
          rx = (Math.random() - 0.5) * 28;
          rz = (Math.random() - 0.5) * 24;
        }
        this.rainPositions[i * 3] = rx;
        this.rainPositions[i * 3 + 1] = ry;
        this.rainPositions[i * 3 + 2] = rz;

        _dummy.position.set(rx, ry, rz);
        _dummy.rotation.set(0, 0, -0.11);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.clearDynamicWorld();
    for (const zid of ZONE_IDS) {
      this.zones[zid].cluster?.dispose();
      this.zones[zid].soilMat.dispose();
    }
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
    this.textures.dispose();
    this.envTex.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
