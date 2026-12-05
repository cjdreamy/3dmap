import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures.ts';
import { createZoneSignTexture } from './textures.ts';

export interface WaterTankHandle {
  group: THREE.Group;
  waterLevelMesh: THREE.Mesh;
  setLevel: (fraction: number) => void;
}

/**
 * Composite 10-part elevated Kenyan black HDPE water tank (Simtank-style)
 * pivoted at bottom-center (y = 0 sits flush on ground pad).
 */
export function createWaterTank(textures: ProceduralTextureSet): WaterTankHandle {
  const group = new THREE.Group();

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x9c9890,
    roughness: 0.92,
    metalness: 0.0,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b444b,
    roughness: 0.42,
    metalness: 0.78,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    color: 0x7a5738,
    roughness: 0.86,
    metalness: 0.0,
  });
  const tankMat = new THREE.MeshStandardMaterial({
    color: 0x1b2124,
    roughness: 0.48,
    metalness: 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xb89642,
    roughness: 0.28,
    metalness: 0.86,
  });

  // 1. Concrete foundation plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.18, 2.7), concreteMat);
  plinth.position.y = 0.09;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // 2. Four vertical corner steel legs + footing pads
  const legH = 1.65;
  const legOffset = 0.92;
  const legGeo = new THREE.CylinderGeometry(0.065, 0.075, legH, 10);
  const footGeo = new THREE.BoxGeometry(0.26, 0.08, 0.26);
  const corners = [
    [-legOffset, -legOffset],
    [legOffset, -legOffset],
    [legOffset, legOffset],
    [-legOffset, legOffset],
  ];
  for (const [cx, cz] of corners) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(cx, 0.18 + legH / 2, cz);
    leg.castShadow = true;
    group.add(leg);

    const foot = new THREE.Mesh(footGeo, concreteMat);
    foot.position.set(cx, 0.2, cz);
    group.add(foot);
  }

  // 3. Cross-bracing horizontal & diagonal struts
  const braceHGeo = new THREE.CylinderGeometry(0.032, 0.032, legOffset * 2, 8);
  const midY = 0.95;
  const bFront = new THREE.Mesh(braceHGeo, steelMat);
  bFront.rotation.z = Math.PI / 2;
  bFront.position.set(0, midY, legOffset);
  group.add(bFront);

  const bBack = bFront.clone();
  bBack.position.z = -legOffset;
  group.add(bBack);

  const bLeft = new THREE.Mesh(braceHGeo, steelMat);
  bLeft.rotation.x = Math.PI / 2;
  bLeft.position.set(-legOffset, midY, 0);
  group.add(bLeft);

  const bRight = bLeft.clone();
  bRight.position.x = legOffset;
  group.add(bRight);

  // Diagonal X-brace on front face
  const diagLen = Math.hypot(legOffset * 2, legH - 0.25);
  const diagGeo = new THREE.CylinderGeometry(0.022, 0.022, diagLen, 6);
  const d1 = new THREE.Mesh(diagGeo, steelMat);
  d1.position.set(0, 0.18 + legH / 2, legOffset);
  d1.rotation.z = Math.atan2(legOffset * 2, legH - 0.25);
  group.add(d1);

  const d2 = new THREE.Mesh(diagGeo, steelMat);
  d2.position.set(0, 0.18 + legH / 2, legOffset);
  d2.rotation.z = -Math.atan2(legOffset * 2, legH - 0.25);
  group.add(d2);

  // 4. Platform frame & slatted timber deck
  const deckY = 0.18 + legH;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.1, 2.35), steelMat);
  frame.position.y = deckY + 0.05;
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  for (let i = -3; i <= 3; i++) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.05, 0.24), timberMat);
    plank.position.set(0, deckY + 0.125, i * 0.31);
    plank.castShadow = true;
    plank.receiveShadow = true;
    group.add(plank);
  }

  // 5. Ribbed HDPE water tank via LatheGeometry
  const lathePts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.96, 0.0),
    new THREE.Vector2(0.99, 0.18),
    new THREE.Vector2(0.94, 0.28),
    new THREE.Vector2(1.01, 0.38),
    new THREE.Vector2(1.01, 0.68),
    new THREE.Vector2(0.95, 0.78),
    new THREE.Vector2(1.01, 0.88),
    new THREE.Vector2(1.01, 1.24),
    new THREE.Vector2(0.95, 1.34),
    new THREE.Vector2(1.01, 1.44),
    new THREE.Vector2(0.99, 1.72),
    new THREE.Vector2(0.84, 1.94),
    new THREE.Vector2(0.46, 2.04),
    new THREE.Vector2(0.0, 2.04),
  ];
  const tankGeo = new THREE.LatheGeometry(lathePts, 28);
  const tankMesh = new THREE.Mesh(tankGeo, tankMat);
  const tankBaseY = deckY + 0.15;
  tankMesh.position.y = tankBaseY;
  tankMesh.castShadow = true;
  tankMesh.receiveShadow = true;
  group.add(tankMesh);

  // 6. Top inspection hatch dome & collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.16, 16), tankMat);
  collar.position.set(0.24, tankBaseY + 2.07, 0.14);
  group.add(collar);

  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.08, 16),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.4, metalness: 0.1 })
  );
  lid.position.set(0.24, tankBaseY + 2.18, 0.14);
  lid.castShadow = true;
  group.add(lid);

  // 7. External water-level sight glass tube + dynamic water column
  const glassTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 1.52, 12),
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.36,
      roughness: 0.12,
      metalness: 0.1,
      depthWrite: false,
    })
  );
  glassTube.position.set(0.0, tankBaseY + 0.92, 1.08);
  glassTube.renderOrder = 3;
  group.add(glassTube);

  const waterLevelGeo = new THREE.CylinderGeometry(0.046, 0.046, 1.44, 10);
  waterLevelGeo.translate(0, 0.72, 0); // pivot at bottom of sight tube
  const waterLevelMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    metalness: 0.05,
  });
  const waterLevelMesh = new THREE.Mesh(waterLevelGeo, waterLevelMat);
  waterLevelMesh.position.set(0.0, tankBaseY + 0.2, 1.08);
  group.add(waterLevelMesh);

  // Brass end caps for sight glass
  const capGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.07, 10);
  const topCap = new THREE.Mesh(capGeo, brassMat);
  topCap.position.set(0, tankBaseY + 1.68, 1.08);
  group.add(topCap);
  const botCap = topCap.clone();
  botCap.position.y = tankBaseY + 0.16;
  group.add(botCap);

  // 8. Brand stripe decal band around middle of tank
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(1.018, 1.018, 0.14, 28, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      roughness: 0.45,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  band.position.y = tankBaseY + 1.06;
  group.add(band);

  // 9. Soft radial contact shadow directly on the plinth perimeter
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  group.add(shadowPlane);

  return {
    group,
    waterLevelMesh,
    setLevel: (fraction: number) => {
      const clamped = THREE.MathUtils.clamp(fraction, 0.06, 1);
      waterLevelMesh.scale.y = clamped;
    },
  };
}

export interface PumpHouseHandle {
  group: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  setPumpActive: (active: boolean) => void;
}

/**
 * Composite 11-part Solar Pump House with corrugated mabati walls/roof,
 * angled photovoltaic panel array, pressure manifold + gauge, and ESP32 LED beacon.
 */
export function createPumpHouse(textures: ProceduralTextureSet): PumpHouseHandle {
  const group = new THREE.Group();

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x949088,
    roughness: 0.92,
    metalness: 0.0,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xcbd2d6,
    map: textures.corrugatedAlbedo,
    bumpMap: textures.corrugatedBump,
    bumpScale: 0.035,
    roughness: 0.56,
    metalness: 0.58,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x5c6f7a,
    map: textures.corrugatedAlbedo,
    bumpMap: textures.corrugatedBump,
    bumpScale: 0.04,
    roughness: 0.46,
    metalness: 0.65,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x263238,
    roughness: 0.38,
    metalness: 0.78,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x1e4d3b,
    roughness: 0.52,
    metalness: 0.3,
  });

  // 1. Concrete foundation slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 2.5), concreteMat);
  slab.position.y = 0.11;
  slab.castShadow = true;
  slab.receiveShadow = true;
  group.add(slab);

  // 2. Main corrugated iron enclosure body
  const bodyW = 2.68;
  const bodyH = 1.92;
  const bodyD = 1.98;
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyD), wallMat);
  body.position.y = 0.22 + bodyH / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 3. Corner angle-iron structural trim posts
  const postGeo = new THREE.BoxGeometry(0.1, bodyH + 0.04, 0.1);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(sx * (bodyW / 2), 0.22 + bodyH / 2, sz * (bodyD / 2));
      group.add(post);
    }
  }

  // 4. Hinged service door + steel handle on front face
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.94, 1.54, 0.07), frameMat);
  doorFrame.position.set(-0.55, 0.22 + 0.77, bodyD / 2 + 0.01);
  group.add(doorFrame);

  const door = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.44, 0.05), doorMat);
  door.position.set(-0.55, 0.22 + 0.76, bodyD / 2 + 0.04);
  group.add(door);

  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.2, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.9 })
  );
  handle.position.set(-0.24, 0.95, bodyD / 2 + 0.08);
  group.add(handle);

  // 5. Louvered intake vent + ESP32 control box on front right
  const espBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.56, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x1f2933, roughness: 0.42, metalness: 0.25 })
  );
  espBox.position.set(0.66, 1.24, bodyD / 2 + 0.09);
  espBox.castShadow = true;
  group.add(espBox);

  // ESP32 Antenna mast
  const antenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.36, 6),
    frameMat
  );
  antenna.position.set(0.88, 1.68, bodyD / 2 + 0.09);
  group.add(antenna);

  // ESP32 Active Pump LED Beacon
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: 0x10b981,
    emissiveIntensity: 0.08,
    roughness: 0.18,
    metalness: 0.1,
  });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 14), ledMat);
  led.position.set(0.66, 1.32, bodyD / 2 + 0.19);
  group.add(led);

  // Vent louvers
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.045, 0.06), frameMat);
    slat.position.set(0.66, 0.48 + i * 0.09, bodyD / 2 + 0.03);
    slat.rotation.x = 0.45;
    group.add(slat);
  }

  // 6. Sloped corrugated overhang roof
  const roofPivot = new THREE.Group();
  roofPivot.position.set(0, 0.22 + bodyH + 0.12, 0);
  roofPivot.rotation.x = 0.2; // pitched forward toward sun/equator

  const roofSheet = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.09, 2.65), roofMat);
  roofSheet.castShadow = true;
  roofSheet.receiveShadow = true;
  roofPivot.add(roofSheet);

  // Roof fascia trim
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.11, 0.06), frameMat);
  fascia.position.set(0, -0.01, 1.33);
  roofPivot.add(fascia);

  // 7. Dual aluminum-framed solar PV panel array mounted on rails
  const pvMat = new THREE.MeshStandardMaterial({
    map: textures.solarPanelAlbedo,
    roughness: 0.16,
    metalness: 0.45,
  });
  const aluMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2e8,
    roughness: 0.28,
    metalness: 0.88,
  });

  for (const sx of [-0.72, 0.72]) {
    const panelGroup = new THREE.Group();
    panelGroup.position.set(sx, 0.22, 0.05);
    panelGroup.rotation.x = 0.08;

    const pFrame = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.06, 1.84), aluMat);
    pFrame.castShadow = true;
    panelGroup.add(pFrame);

    const pFace = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.068, 1.76), pvMat);
    panelGroup.add(pFace);

    // Mounting rail brackets
    for (const bz of [-0.55, 0.55]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.08), frameMat);
      bracket.position.set(0, -0.1, bz);
      panelGroup.add(bracket);
    }
    roofPivot.add(panelGroup);
  }
  group.add(roofPivot);

  // 8. External side solar pump motor housing + analog pressure gauge
  const pumpCyl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.62, 16),
    new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.35, metalness: 0.65 })
  );
  pumpCyl.rotation.z = Math.PI / 2;
  pumpCyl.position.set(-1.52, 0.54, 0.35);
  pumpCyl.castShadow = true;
  group.add(pumpCyl);

  const gaugeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), frameMat);
  gaugeStem.position.set(-1.52, 0.86, 0.35);
  group.add(gaugeStem);

  const gaugeCase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 16), aluMat);
  gaugeCase.rotation.x = Math.PI / 2;
  gaugeCase.position.set(-1.52, 1.02, 0.35);
  group.add(gaugeCase);

  const gaugeFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.125, 18),
    new THREE.MeshBasicMaterial({ map: textures.gaugeDial })
  );
  gaugeFace.position.set(-1.52, 1.02, 0.389);
  group.add(gaugeFace);

  // 9. Soft contact shadow
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(4.0, 3.2),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.02;
  group.add(shadowPlane);

  return {
    group,
    ledMat,
    setPumpActive: (active: boolean) => {
      if (active) {
        ledMat.color.setHex(0x34d399);
        ledMat.emissive.setHex(0x10b981);
        ledMat.emissiveIntensity = 1.9;
      } else {
        ledMat.color.setHex(0x334155);
        ledMat.emissive.setHex(0x10b981);
        ledMat.emissiveIntensity = 0.08;
      }
    },
  };
}

export interface ValveAssemblyHandle {
  group: THREE.Group;
  leverPivot: THREE.Group;
  statusRingMat: THREE.MeshStandardMaterial;
  currentOpen: number;
}

export function createValveAssembly(): ValveAssemblyHandle {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x2a343d,
    roughness: 0.42,
    metalness: 0.72,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc29b45,
    roughness: 0.28,
    metalness: 0.85,
  });

  // T-junction collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.32, 12), brassMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.14;
  collar.castShadow = true;
  group.add(collar);

  // Vertical solenoid actuator housing
  const coil = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), bodyMat);
  coil.position.y = 0.3;
  coil.castShadow = true;
  group.add(coil);

  // Status indicator ring
  const statusRingMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.0,
    roughness: 0.3,
    metalness: 0.2,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 8, 18), statusRingMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.22;
  group.add(ring);

  // Rotating quarter-turn lever handle
  const leverPivot = new THREE.Group();
  leverPivot.position.y = 0.44;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), brassMat);
  leverPivot.add(stem);

  const leverMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.4,
    metalness: 0.15,
  });
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.07), leverMat);
  handle.position.set(0.1, 0.05, 0);
  handle.castShadow = true;
  leverPivot.add(handle);
  group.add(leverPivot);

  return {
    group,
    leverPivot,
    statusRingMat,
    currentOpen: 0,
  };
}

export function createZoneMarker(
  title: string,
  subtitle: string,
  accentHex: string
): { group: THREE.Group; updateSubtitle: (nextSub: string) => void; dispose: () => void } {
  const group = new THREE.Group();

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.044, 0.72, 8),
    new THREE.MeshStandardMaterial({ color: 0x3b4240, roughness: 0.55, metalness: 0.6 })
  );
  post.position.y = 0.36;
  post.castShadow = true;
  group.add(post);

  let currentTex = createZoneSignTexture(title, subtitle, accentHex);
  const faceMat = new THREE.MeshStandardMaterial({
    map: currentTex,
    roughness: 0.55,
    metalness: 0.08,
  });
  const boardBackMat = new THREE.MeshStandardMaterial({
    color: 0x1e2622,
    roughness: 0.65,
    metalness: 0.25,
  });

  const board = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.48, 0.05), [
    boardBackMat,
    boardBackMat,
    boardBackMat,
    boardBackMat,
    faceMat,
    boardBackMat,
  ]);
  board.position.set(0, 0.72, 0);
  board.rotation.x = -0.22;
  board.castShadow = true;
  group.add(board);

  return {
    group,
    updateSubtitle: (nextSub: string) => {
      const nextTex = createZoneSignTexture(title, nextSub, accentHex);
      faceMat.map = nextTex;
      faceMat.needsUpdate = true;
      currentTex.dispose();
      currentTex = nextTex;
    },
    dispose: () => {
      currentTex.dispose();
    },
  };
}

/**
 * Distant stylized Kenyan highland acacia / grevillea boundary trees
 * arranged outside the diorama plinth to frame the horizon naturally.
 */
export function createDistantHighlandTrees(): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4635, roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x3d6338, roughness: 0.85 });

  const placements: Array<[number, number, number, number]> = [
    [-22, -16, 1.35, 0.3],
    [-16, -24, 1.15, 1.2],
    [-6, -28, 1.45, 2.1],
    [8, -26, 1.25, 0.9],
    [19, -20, 1.5, 1.7],
    [25, -10, 1.2, 2.8],
    [-26, -4, 1.1, 0.6],
    [26, 8, 1.05, 2.2],
    [-25, 12, 1.2, 1.5],
    [18, -32, 1.6, 0.4],
    [-14, -34, 1.55, 2.5],
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.9, 7);
  const canopyGeo = new THREE.DodecahedronGeometry(2.2, 1);
  canopyGeo.scale(1.45, 0.42, 1.35);

  const subCanopyGeo = new THREE.DodecahedronGeometry(1.45, 1);
  subCanopyGeo.scale(1.3, 0.45, 1.2);

  for (const [x, z, scale, rot] of placements) {
    const t = new THREE.Group();
    t.position.set(x, -2.55, z);
    t.rotation.y = rot;
    t.scale.setScalar(scale);

    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 1.45;
    t.add(trunk);

    const mainC = new THREE.Mesh(canopyGeo, canopyMat);
    mainC.position.y = 3.1;
    t.add(mainC);

    const sideC = new THREE.Mesh(subCanopyGeo, canopyMat);
    sideC.position.set(1.3, 2.55, 0.45);
    t.add(sideC);

    group.add(t);
  }
  return group;
}
