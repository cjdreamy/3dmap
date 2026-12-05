import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface ProceduralTextureSet {
  soilAlbedo: THREE.CanvasTexture;
  soilBump: THREE.CanvasTexture;
  strataAlbedo: THREE.CanvasTexture;
  corrugatedAlbedo: THREE.CanvasTexture;
  corrugatedBump: THREE.CanvasTexture;
  solarPanelAlbedo: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  gaugeDial: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const created: THREE.CanvasTexture[] = [];

  const register = (
    canvas: HTMLCanvasElement,
    isColor: boolean,
    repeatX = 1,
    repeatY = 1,
    wrap = true
  ) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(maxAnisotropy, 8);
    if (wrap) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    }
    tex.needsUpdate = true;
    created.push(tex);
    return tex;
  };

  // 1. Soil Albedo (neutral-warm loam base that tints cleanly via material.color)
  const soilCanvas = document.createElement('canvas');
  soilCanvas.width = 512;
  soilCanvas.height = 512;
  const sctx = soilCanvas.getContext('2d')!;
  sctx.fillStyle = '#c8c0b6';
  sctx.fillRect(0, 0, 512, 512);

  // Subtle tilled furrow stripes along vertical (Z) axis
  for (let x = 0; x < 512; x++) {
    const wave = Math.sin((x / 512) * Math.PI * 2 * 4);
    const alpha = Math.abs(wave) * 0.14;
    sctx.fillStyle = wave > 0 ? `rgba(255,248,240,${alpha})` : `rgba(38,24,16,${alpha * 1.35})`;
    sctx.fillRect(x, 0, 1, 512);
  }

  const rand1 = seededRand(104729);
  for (let i = 0; i < 6500; i++) {
    const x = rand1() * 512;
    const y = rand1() * 512;
    const r = 0.8 + rand1() * 3.1;
    const bright = rand1() > 0.45;
    sctx.fillStyle = bright
      ? `rgba(242,232,218,${0.08 + rand1() * 0.12})`
      : `rgba(45,30,20,${0.1 + rand1() * 0.18})`;
    sctx.beginPath();
    sctx.arc(x, y, r, 0, Math.PI * 2);
    sctx.fill();
  }

  // Fine crack network for dry realism
  sctx.strokeStyle = 'rgba(42,26,18,0.16)';
  sctx.lineWidth = 1.1;
  for (let i = 0; i < 42; i++) {
    let cx = rand1() * 512;
    let cy = rand1() * 512;
    sctx.beginPath();
    sctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand1() - 0.5) * 34;
      cy += (rand1() - 0.5) * 34;
      sctx.lineTo(cx, cy);
    }
    sctx.stroke();
  }

  // 2. Soil Bump
  const soilBumpCanvas = document.createElement('canvas');
  soilBumpCanvas.width = 512;
  soilBumpCanvas.height = 512;
  const sbctx = soilBumpCanvas.getContext('2d')!;
  sbctx.fillStyle = '#808080';
  sbctx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x++) {
    const wave = Math.sin((x / 512) * Math.PI * 2 * 4);
    const v = Math.round(128 + wave * 42);
    sbctx.fillStyle = `rgb(${v},${v},${v})`;
    sbctx.fillRect(x, 0, 1, 512);
  }
  const rand2 = seededRand(224737);
  for (let i = 0; i < 4800; i++) {
    const v = rand2() > 0.5 ? 190 : 65;
    sbctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    sbctx.fillRect(rand2() * 512, rand2() * 512, 2 + rand2() * 3, 2 + rand2() * 3);
  }

  // 3. Cutaway Subsurface Earth Strata (Kenyan red highland murram & bedrock)
  const strataCanvas = document.createElement('canvas');
  strataCanvas.width = 512;
  strataCanvas.height = 256;
  const stctx = strataCanvas.getContext('2d')!;
  const grad = stctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4f3322'); // Topsoil
  grad.addColorStop(0.18, '#6e3a23'); // Rich red loam
  grad.addColorStop(0.45, '#8c4427'); // Kenyan murram clay
  grad.addColorStop(0.72, '#624839'); // Weathered laterite
  grad.addColorStop(1.0, '#3a3430'); // Basalt bedrock
  stctx.fillStyle = grad;
  stctx.fillRect(0, 0, 512, 256);

  const rand3 = seededRand(314159);
  // Wavy geological horizon lines
  const layers = [42, 92, 148, 198];
  layers.forEach((ly, idx) => {
    stctx.strokeStyle = idx % 2 === 0 ? 'rgba(30,18,12,0.28)' : 'rgba(220,165,125,0.16)';
    stctx.lineWidth = 4;
    stctx.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const y = ly + Math.sin(x * 0.025 + idx * 1.8) * 6 + Math.cos(x * 0.06) * 2.5;
      if (x === 0) stctx.moveTo(x, y);
      else stctx.lineTo(x, y);
    }
    stctx.stroke();
  });
  // Embedded pebbles & laterite flecks
  for (let i = 0; i < 1600; i++) {
    const x = rand3() * 512;
    const y = rand3() * 256;
    const r = 1 + rand3() * (y > 140 ? 4.5 : 2.2);
    stctx.fillStyle =
      y > 165
        ? `rgba(110,104,98,${0.18 + rand3() * 0.25})`
        : `rgba(42,20,12,${0.12 + rand3() * 0.2})`;
    stctx.beginPath();
    stctx.ellipse(x, y, r * 1.4, r * 0.85, rand3() * Math.PI, 0, Math.PI * 2);
    stctx.fill();
  }

  // 4. Corrugated Iron Sheet (Mabati roof & shed walls)
  const corrCanvas = document.createElement('canvas');
  corrCanvas.width = 256;
  corrCanvas.height = 256;
  const cctx = corrCanvas.getContext('2d')!;
  const corrBumpCanvas = document.createElement('canvas');
  corrBumpCanvas.width = 256;
  corrBumpCanvas.height = 256;
  const cbctx = corrBumpCanvas.getContext('2d')!;

  for (let x = 0; x < 256; x++) {
    const w = Math.sin((x / 256) * Math.PI * 2 * 16);
    const base = Math.round(182 + w * 28);
    cctx.fillStyle = `rgb(${base},${base + 3},${base + 6})`;
    cctx.fillRect(x, 0, 1, 256);

    const bv = Math.round(128 + w * 110);
    cbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    cbctx.fillRect(x, 0, 1, 256);
  }
  // Subtle weathering horizontal seam
  cctx.fillStyle = 'rgba(95,78,64,0.14)';
  cctx.fillRect(0, 126, 256, 4);

  // 5. Solar Photovoltaic Panel Texture
  const pvCanvas = document.createElement('canvas');
  pvCanvas.width = 512;
  pvCanvas.height = 256;
  const pctx = pvCanvas.getContext('2d')!;
  pctx.fillStyle = '#0d2240';
  pctx.fillRect(0, 0, 512, 256);

  const cols = 8;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 256 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = ((r + c) % 2 === 0 ? 1 : 0) * 8;
      pctx.fillStyle = `rgb(${15 + shade},${42 + shade},${82 + shade})`;
      pctx.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
      // Fine silver fingers
      pctx.strokeStyle = 'rgba(205,225,245,0.22)';
      pctx.lineWidth = 1;
      pctx.beginPath();
      pctx.moveTo(c * cw + cw * 0.33, r * ch + 3);
      pctx.lineTo(c * cw + cw * 0.33, (r + 1) * ch - 3);
      pctx.moveTo(c * cw + cw * 0.66, r * ch + 3);
      pctx.lineTo(c * cw + cw * 0.66, (r + 1) * ch - 3);
      pctx.stroke();
    }
  }
  // Bright white/silver cell grid seams
  pctx.strokeStyle = 'rgba(225,238,252,0.8)';
  pctx.lineWidth = 2.5;
  for (let c = 0; c <= cols; c++) {
    pctx.beginPath();
    pctx.moveTo(c * cw, 0);
    pctx.lineTo(c * cw, 256);
    pctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    pctx.beginPath();
    pctx.moveTo(0, r * ch);
    pctx.lineTo(512, r * ch);
    pctx.stroke();
  }

  // 6. Stone Border Texture
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 256;
  stoneCanvas.height = 256;
  const smctx = stoneCanvas.getContext('2d')!;
  const stoneBumpCanvas = document.createElement('canvas');
  stoneBumpCanvas.width = 256;
  stoneBumpCanvas.height = 256;
  const smbctx = stoneBumpCanvas.getContext('2d')!;
  smctx.fillStyle = '#8e857a';
  smctx.fillRect(0, 0, 256, 256);
  smbctx.fillStyle = '#808080';
  smbctx.fillRect(0, 0, 256, 256);

  const rand4 = seededRand(887123);
  for (let i = 0; i < 1200; i++) {
    const x = rand4() * 256;
    const y = rand4() * 256;
    const sz = 2 + rand4() * 8;
    const d = Math.round((rand4() - 0.5) * 52);
    smctx.fillStyle = `rgb(${140 + d},${131 + d},${120 + d})`;
    smctx.fillRect(x, y, sz, sz * 0.7);
    const bv = Math.round(128 + d * 1.6);
    smbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    smbctx.fillRect(x, y, sz, sz * 0.7);
  }

  // 7. Soft Radial Contact Shadow
  const shadCanvas = document.createElement('canvas');
  shadCanvas.width = 256;
  shadCanvas.height = 256;
  const shctx = shadCanvas.getContext('2d')!;
  const rgrad = shctx.createRadialGradient(128, 128, 22, 128, 128, 124);
  rgrad.addColorStop(0, 'rgba(10,14,10,0.62)');
  rgrad.addColorStop(0.55, 'rgba(10,14,10,0.28)');
  rgrad.addColorStop(1, 'rgba(10,14,10,0.0)');
  shctx.fillStyle = rgrad;
  shctx.fillRect(0, 0, 256, 256);

  // 8. Pressure Gauge Dial
  const dialCanvas = document.createElement('canvas');
  dialCanvas.width = 128;
  dialCanvas.height = 128;
  const dctx = dialCanvas.getContext('2d')!;
  dctx.fillStyle = '#f4f6f8';
  dctx.beginPath();
  dctx.arc(64, 64, 60, 0, Math.PI * 2);
  dctx.fill();
  dctx.strokeStyle = '#1f2937';
  dctx.lineWidth = 4;
  dctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const ang = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    dctx.strokeStyle = i >= 8 ? '#dc2626' : '#334155';
    dctx.lineWidth = i % 2 === 0 ? 3 : 1.5;
    dctx.beginPath();
    dctx.moveTo(64 + Math.cos(ang) * 42, 64 + Math.sin(ang) * 42);
    dctx.lineTo(64 + Math.cos(ang) * 53, 64 + Math.sin(ang) * 53);
    dctx.stroke();
  }
  dctx.fillStyle = '#10b981';
  dctx.beginPath();
  dctx.arc(64, 64, 6, 0, Math.PI * 2);
  dctx.fill();
  dctx.strokeStyle = '#ef4444';
  dctx.lineWidth = 3;
  dctx.beginPath();
  dctx.moveTo(64, 64);
  dctx.lineTo(88, 42);
  dctx.stroke();

  return {
    soilAlbedo: register(soilCanvas, true, 1.5, 2.2),
    soilBump: register(soilBumpCanvas, false, 1.5, 2.2),
    strataAlbedo: register(strataCanvas, true, 2, 1),
    corrugatedAlbedo: register(corrCanvas, true, 2, 1),
    corrugatedBump: register(corrBumpCanvas, false, 2, 1),
    solarPanelAlbedo: register(pvCanvas, true, 1, 1, false),
    stoneAlbedo: register(stoneCanvas, true, 3, 1),
    stoneBump: register(stoneBumpCanvas, false, 3, 1),
    contactShadow: register(shadCanvas, true, 1, 1, false),
    gaugeDial: register(dialCanvas, true, 1, 1, false),
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}

export function createZoneSignTexture(title: string, subtitle: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#141c18';
  ctx.fillRect(0, 0, 256, 112);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 256, 14);

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 108);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px "Outfit", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 128, 62);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(subtitle, 128, 94);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
