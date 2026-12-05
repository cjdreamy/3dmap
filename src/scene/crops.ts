import * as THREE from 'three';
import type { CropType } from '../types/farm.ts';

export interface PlantAnimationEntry {
  root: THREE.Group;
  leaves: THREE.Object3D[];
  baseRotations: number[];
  baseScaleY: number;
  phase: number;
  baseTiltX: number;
  baseTiltZ: number;
}

export interface ZoneCropCluster {
  group: THREE.Group;
  cropType: CropType;
  foliageMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  plants: PlantAnimationEntry[];
  healthyColor: THREE.Color;
  stressedColor: THREE.Color;
  dryColor: THREE.Color;
  dispose: () => void;
}

// Shared reusable curved blade/leaf geometries
function createArchedBladeGeo(length: number, width: number, arch: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 2, 5);
  geo.translate(0, length / 2, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.max(0, Math.min(1, y / length));
    // Taper width toward tip
    const taper = Math.sin(Math.min(1, t * 0.92 + 0.08) * Math.PI);
    pos.setX(i, pos.getX(i) * (0.28 + 0.72 * taper));
    // Arch outward along +Z
    pos.setZ(i, Math.pow(t, 1.65) * arch);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildZoneCropCluster(
  cropType: CropType,
  zoneCenterX: number,
  groundHeightAt: (x: number, z: number) => number,
  seedOffset: number
): ZoneCropCluster {
  const group = new THREE.Group();
  const plants: PlantAnimationEntry[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const rows = [-1.52, -0.52, 0.52, 1.52];
  const cols = cropType === 'coffee' ? 5 : 6;
  const zStart = -1.55;
  const zEnd = 4.9;

  // Deterministic pseudo-random helper
  let s = (seedOffset * 7919 + 1337) % 2147483647;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  let healthyColor = new THREE.Color(0x2f8f3b);
  let stressedColor = new THREE.Color(0x8fa336);
  let dryColor = new THREE.Color(0xb38a36);

  if (cropType === 'maize') {
    healthyColor = new THREE.Color(0x3a9b38);
    stressedColor = new THREE.Color(0x9ca638);
    dryColor = new THREE.Color(0xc29b42);
  } else if (cropType === 'tomatoes') {
    healthyColor = new THREE.Color(0x2e8234);
    stressedColor = new THREE.Color(0x8c9432);
    dryColor = new THREE.Color(0xa67c32);
  } else if (cropType === 'kale_sukuma') {
    healthyColor = new THREE.Color(0x1f6e43);
    stressedColor = new THREE.Color(0x6e8c3d);
    dryColor = new THREE.Color(0x9e8b3c);
  } else if (cropType === 'coffee') {
    healthyColor = new THREE.Color(0x1c5c2f);
    stressedColor = new THREE.Color(0x667f30);
    dryColor = new THREE.Color(0x8e7231);
  }

  const foliageMat = new THREE.MeshStandardMaterial({
    color: healthyColor.clone(),
    roughness: cropType === 'coffee' ? 0.36 : 0.68,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  disposableMats.push(foliageMat);

  let accentMat: THREE.MeshStandardMaterial;

  if (cropType === 'maize') {
    const stalkGeo = new THREE.CylinderGeometry(0.036, 0.056, 1.42, 6);
    stalkGeo.translate(0, 0.71, 0);
    const bladeGeo = createArchedBladeGeo(0.68, 0.14, 0.32);
    const tasselGeo = new THREE.ConeGeometry(0.075, 0.24, 5);
    const cobGeo = new THREE.CapsuleGeometry(0.052, 0.14, 4, 6);
    disposableGeos.push(stalkGeo, bladeGeo, tasselGeo, cobGeo);

    accentMat = new THREE.MeshStandardMaterial({
      color: 0xe3be59,
      roughness: 0.75,
      metalness: 0.0,
    });
    const stalkMat = new THREE.MeshStandardMaterial({
      color: 0x4b8a34,
      roughness: 0.78,
    });
    disposableMats.push(accentMat, stalkMat);

    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < cols; c++) {
        const px = zoneCenterX + rows[r] + (rand() - 0.5) * 0.14;
        const pz = zStart + (c / (cols - 1)) * (zEnd - zStart) + (rand() - 0.5) * 0.18;
        const py = groundHeightAt(px, pz);

        const plant = new THREE.Group();
        plant.position.set(px, py - 0.02, pz);
        plant.rotation.y = rand() * Math.PI * 2;
        const sc = 0.86 + rand() * 0.28;
        plant.scale.set(sc, sc, sc);

        const stalk = new THREE.Mesh(stalkGeo, stalkMat);
        stalk.castShadow = true;
        plant.add(stalk);

        const leaves: THREE.Object3D[] = [];
        const baseRotations: number[] = [];
        for (let l = 0; l < 6; l++) {
          const pivot = new THREE.Group();
          pivot.position.y = 0.34 + l * 0.16;
          pivot.rotation.y = l * 2.15 + (rand() - 0.5) * 0.3;
          const basePitch = 0.62 + (l % 2) * 0.18;
          pivot.rotation.x = basePitch;

          const blade = new THREE.Mesh(bladeGeo, foliageMat);
          pivot.add(blade);
          plant.add(pivot);
          leaves.push(pivot);
          baseRotations.push(basePitch);
        }

        const tassel = new THREE.Mesh(tasselGeo, accentMat);
        tassel.position.y = 1.5;
        plant.add(tassel);

        const cob = new THREE.Mesh(cobGeo, accentMat);
        cob.position.set(0.08, 0.76, 0.03);
        cob.rotation.z = -0.38;
        plant.add(cob);

        group.add(plant);
        plants.push({
          root: plant,
          leaves,
          baseRotations,
          baseScaleY: sc,
          phase: rand() * Math.PI * 2,
          baseTiltX: (rand() - 0.5) * 0.06,
          baseTiltZ: (rand() - 0.5) * 0.06,
        });
      }
    }
  } else if (cropType === 'tomatoes') {
    const stakeGeo = new THREE.CylinderGeometry(0.024, 0.028, 1.24, 5);
    stakeGeo.translate(0, 0.62, 0);
    const stemGeo = new THREE.CylinderGeometry(0.025, 0.035, 0.92, 5);
    stemGeo.translate(0, 0.46, 0);
    const clusterGeo = new THREE.DodecahedronGeometry(0.22, 0);
    clusterGeo.scale(1.15, 0.72, 1.05);
    const fruitGeo = new THREE.SphereGeometry(0.068, 8, 8);
    disposableGeos.push(stakeGeo, stemGeo, clusterGeo, fruitGeo);

    const stakeMat = new THREE.MeshStandardMaterial({ color: 0x7c5a3c, roughness: 0.9 });
    accentMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.22,
      metalness: 0.05,
    });
    disposableMats.push(stakeMat, accentMat);

    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < cols; c++) {
        const px = zoneCenterX + rows[r] + (rand() - 0.5) * 0.1;
        const pz = zStart + (c / (cols - 1)) * (zEnd - zStart) + (rand() - 0.5) * 0.12;
        const py = groundHeightAt(px, pz);

        const plant = new THREE.Group();
        plant.position.set(px, py - 0.02, pz);
        plant.rotation.y = rand() * Math.PI * 2;
        const sc = 0.88 + rand() * 0.24;
        plant.scale.set(sc, sc, sc);

        // Wooden support stake stays upright
        const stake = new THREE.Mesh(stakeGeo, stakeMat);
        stake.position.set(-0.07, 0, 0);
        stake.castShadow = true;
        group.add(
          (() => {
            const sg = new THREE.Group();
            sg.position.set(px - 0.06, py - 0.02, pz);
            sg.add(stake);
            return sg;
          })()
        );

        const stem = new THREE.Mesh(stemGeo, foliageMat);
        plant.add(stem);

        const leaves: THREE.Object3D[] = [];
        const baseRotations: number[] = [];
        for (let b = 0; b < 4; b++) {
          const branchPivot = new THREE.Group();
          branchPivot.position.y = 0.24 + b * 0.19;
          branchPivot.rotation.y = b * 1.65 + rand() * 0.4;
          const basePitch = 0.16;
          branchPivot.rotation.x = basePitch;

          const bush = new THREE.Mesh(clusterGeo, foliageMat);
          bush.position.set(0, 0, 0.15);
          bush.castShadow = true;
          branchPivot.add(bush);

          // Glossy red tomatoes hanging under branch
          if (b < 3) {
            const tomato = new THREE.Mesh(fruitGeo, accentMat);
            tomato.position.set((rand() - 0.5) * 0.12, -0.08, 0.22);
            branchPivot.add(tomato);
          }

          plant.add(branchPivot);
          leaves.push(branchPivot);
          baseRotations.push(basePitch);
        }

        group.add(plant);
        plants.push({
          root: plant,
          leaves,
          baseRotations,
          baseScaleY: sc,
          phase: rand() * Math.PI * 2,
          baseTiltX: (rand() - 0.5) * 0.06,
          baseTiltZ: (rand() - 0.5) * 0.06,
        });
      }
    }
  } else if (cropType === 'kale_sukuma') {
    const stemGeo = new THREE.CylinderGeometry(0.032, 0.042, 0.28, 6);
    stemGeo.translate(0, 0.14, 0);
    const leafGeo = createArchedBladeGeo(0.46, 0.3, 0.22);
    disposableGeos.push(stemGeo, leafGeo);

    accentMat = new THREE.MeshStandardMaterial({
      color: 0x86efac,
      roughness: 0.72,
    });
    disposableMats.push(accentMat);

    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < cols; c++) {
        const px = zoneCenterX + rows[r] + (rand() - 0.5) * 0.12;
        const pz = zStart + (c / (cols - 1)) * (zEnd - zStart) + (rand() - 0.5) * 0.14;
        const py = groundHeightAt(px, pz);

        const plant = new THREE.Group();
        plant.position.set(px, py - 0.02, pz);
        plant.rotation.y = rand() * Math.PI * 2;
        const sc = 0.88 + rand() * 0.26;
        plant.scale.set(sc, sc, sc);

        const stem = new THREE.Mesh(stemGeo, accentMat);
        plant.add(stem);

        const leaves: THREE.Object3D[] = [];
        const baseRotations: number[] = [];
        // Two-tier layered rosette of broad sukuma wiki leaves
        for (let l = 0; l < 7; l++) {
          const outer = l < 4;
          const pivot = new THREE.Group();
          pivot.position.y = outer ? 0.15 : 0.24;
          pivot.rotation.y = (l / (outer ? 4 : 3)) * Math.PI * 2 + (outer ? 0 : 0.55);
          const basePitch = outer ? 0.84 : 0.42;
          pivot.rotation.x = basePitch;

          const leaf = new THREE.Mesh(leafGeo, foliageMat);
          leaf.scale.setScalar(outer ? 1.05 : 0.78);
          leaf.castShadow = true;
          pivot.add(leaf);
          plant.add(pivot);
          leaves.push(pivot);
          baseRotations.push(basePitch);
        }

        group.add(plant);
        plants.push({
          root: plant,
          leaves,
          baseRotations,
          baseScaleY: sc,
          phase: rand() * Math.PI * 2,
          baseTiltX: (rand() - 0.5) * 0.04,
          baseTiltZ: (rand() - 0.5) * 0.04,
        });
      }
    }
  } else {
    // Coffee: woody shrub with glossy dark green paired foliage and crimson cherries
    const trunkGeo = new THREE.CylinderGeometry(0.04, 0.062, 0.85, 6);
    trunkGeo.translate(0, 0.425, 0);
    const crownGeo = new THREE.DodecahedronGeometry(0.28, 1);
    crownGeo.scale(1.18, 0.65, 1.15);
    const cherryGeo = new THREE.SphereGeometry(0.042, 6, 6);
    disposableGeos.push(trunkGeo, crownGeo, cherryGeo);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.9 });
    accentMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.24,
      metalness: 0.06,
    });
    disposableMats.push(woodMat, accentMat);

    const coffeeRows = [-1.4, -0.45, 0.45, 1.4];
    for (let r = 0; r < coffeeRows.length; r++) {
      for (let c = 0; c < cols; c++) {
        const px = zoneCenterX + coffeeRows[r] + (rand() - 0.5) * 0.1;
        const pz = zStart + (c / (cols - 1)) * (zEnd - zStart) + (rand() - 0.5) * 0.14;
        const py = groundHeightAt(px, pz);

        const plant = new THREE.Group();
        plant.position.set(px, py - 0.02, pz);
        plant.rotation.y = rand() * Math.PI * 2;
        const sc = 0.88 + rand() * 0.24;
        plant.scale.set(sc, sc, sc);

        const trunk = new THREE.Mesh(trunkGeo, woodMat);
        trunk.castShadow = true;
        plant.add(trunk);

        const leaves: THREE.Object3D[] = [];
        const baseRotations: number[] = [];
        for (let b = 0; b < 3; b++) {
          const tier = new THREE.Group();
          tier.position.y = 0.45 + b * 0.26;
          tier.rotation.y = b * 1.4;
          const basePitch = 0.06;
          tier.rotation.x = basePitch;

          const crown = new THREE.Mesh(crownGeo, foliageMat);
          crown.scale.setScalar(1.15 - b * 0.24);
          crown.castShadow = true;
          tier.add(crown);

          for (let ch = 0; ch < 3; ch++) {
            const ang = (ch / 3) * Math.PI * 2 + b;
            const cherry = new THREE.Mesh(cherryGeo, accentMat);
            const rad = 0.27 - b * 0.05;
            cherry.position.set(Math.cos(ang) * rad, -0.02, Math.sin(ang) * rad);
            tier.add(cherry);
          }

          plant.add(tier);
          leaves.push(tier);
          baseRotations.push(basePitch);
        }

        group.add(plant);
        plants.push({
          root: plant,
          leaves,
          baseRotations,
          baseScaleY: sc,
          phase: rand() * Math.PI * 2,
          baseTiltX: (rand() - 0.5) * 0.04,
          baseTiltZ: (rand() - 0.5) * 0.04,
        });
      }
    }
  }

  return {
    group,
    cropType,
    foliageMat,
    accentMat,
    plants,
    healthyColor,
    stressedColor,
    dryColor,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}
