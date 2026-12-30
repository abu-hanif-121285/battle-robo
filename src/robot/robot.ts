// Robot instance: Bone hierarchy + Skeleton + SkinnedMeshes (one per PBR material) + LOD + weapon mounts.
import * as THREE from "three";
import { buildRobotGeometry, BuiltGeo } from "./model";
import { boneDefs, Chassis, FINGERS } from "./rig";
import { makeMaterials, MAT_KEYS, MatKey, MatSet, Palette, Quality, checkerTexture } from "./materials";
import { ClassDef, ENEMY_CLASS, CLASSES, ClassId, WeaponId, paletteFor } from "./classes";
import { buildWeapon, MountInfo, WEAPON_MOUNT } from "./weapons";

export type MatMode = "pbr" | "clay" | "normal" | "wire" | "uv" | "glow";
export interface RobotSpec {
  cls: ClassId | "enemy";
  chassis?: Chassis;
  variant?: string;
  quality: Quality;
  palette?: Palette;
  scale?: number;
}

const geoCache = new Map<string, BuiltGeo>();
export function getGeometry(def: ClassDef, ch: Chassis, detail: number) {
  const key = `${def.name}|${def.helmet}|${def.backpack}|${ch}|${detail}`;
  let g = geoCache.get(key);
  if (!g) {
    g = buildRobotGeometry(def, ch, detail);
    geoCache.set(key, g);
  }
  return g;
}

export class Robot {
  root = new THREE.Group();
  def: ClassDef;
  chassis: Chassis;
  bones = new Map<string, THREE.Bone>();
  boneList: THREE.Bone[] = [];
  skeleton!: THREE.Skeleton;
  mats: MatSet;
  levels: { group: THREE.Group; meshes: THREE.SkinnedMesh[]; geo: BuiltGeo }[] = [];
  mountR = new THREE.Object3D();
  mountL = new THREE.Object3D();
  mountShield = new THREE.Object3D();
  weapons: THREE.Object3D[] = [];
  weaponId: WeaponId | null = null;
  offhandId: WeaponId | null = null;
  grip = { L: 0.3, R: 0.3 };
  gripTarget = { L: 0.3, R: 0.3 };
  capeSwing = 0;
  capeVel = 0;
  mode: MatMode = "pbr";
  private overrides: Partial<Record<MatMode, THREE.Material>> = {};
  quality: Quality;
  lod = 0;
  forcedLod: number | null = null;
  palette: Palette;
  glowLights: THREE.Mesh[] = [];

  constructor(public spec: RobotSpec) {
    this.def = spec.cls === "enemy" ? ENEMY_CLASS : CLASSES[spec.cls];
    this.chassis = spec.chassis ?? this.def.gender;
    this.quality = spec.quality;
    this.palette = spec.palette ?? paletteFor(this.def, spec.variant ?? "default");
    this.mats = makeMaterials(this.palette, this.quality);
    this.root.name = `Robot_${this.def.name}`;
    // ---- skeleton
    const defs = boneDefs(this.chassis);
    const wp = new Map<string, THREE.Vector3>();
    for (const d of defs) {
      const b = new THREE.Bone();
      b.name = d.name;
      const pp = d.parent ? wp.get(d.parent)! : new THREE.Vector3();
      const p = new THREE.Vector3(...d.pos);
      wp.set(d.name, p);
      b.position.copy(p).sub(pp);
      this.bones.set(d.name, b);
      this.boneList.push(b);
      if (d.parent) this.bones.get(d.parent)!.add(b);
    }
    this.root.add(this.boneList[0]);
    this.root.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.boneList);
    // ---- meshes: LOD0 (high) + LOD1 (low)
    const details = this.quality === "low" ? [0.5] : [1, 0.5];
    details.forEach((d) => {
      const geo = getGeometry(this.def, this.chassis, d);
      const group = new THREE.Group();
      group.name = d >= 1 ? "LOD0" : "LOD1";
      const meshes: THREE.SkinnedMesh[] = [];
      for (const k of MAT_KEYS) {
        const m = new THREE.SkinnedMesh(geo.geos[k], this.mats[k]);
        m.name = `${this.def.name}_${k}_${group.name}`;
        m.frustumCulled = true;
        (m as unknown as { boundingSphere: THREE.Sphere }).boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.4);
        m.castShadow = true;
        m.receiveShadow = true;
        group.add(m);
        m.bind(this.skeleton, new THREE.Matrix4());
        meshes.push(m);
      }
      this.root.add(group);
      this.levels.push({ group, meshes, geo });
    });
    this.setLod(0);
    // ---- weapon mounts
    this.bones.get("Hand_R")!.add(this.mountR);
    this.bones.get("Hand_L")!.add(this.mountL);
    this.bones.get("Forearm_L")!.add(this.mountShield);
    this.mountR.position.set(0, -0.055, 0);
    this.mountL.position.set(0, -0.055, 0);
    this.mountShield.position.set(0.1, -0.15, 0.06);
    this.mountShield.name = "ShieldMount";
    if (spec.scale ?? this.def.scale) this.root.scale.setScalar((spec.scale ?? 1) * this.def.scale);
    this.equip(this.def.weapon, this.def.offhand ?? null);
  }

  get stats() {
    const g = this.levels[0].geo;
    return { tris: g.tris, verts: g.verts, parts: g.parts, bones: this.boneList.length, drawCalls: MAT_KEYS.length };
  }

  setLod(l: number) {
    const L = Math.min(l, this.levels.length - 1);
    this.levels.forEach((lv, i) => (lv.group.visible = i === L));
    this.lod = L;
  }
  currentTris() {
    return this.levels[this.lod].geo.tris;
  }

  /** Equip main (and optional off-hand/shield) weapon, attached to hand bones. */
  equip(main: WeaponId | null, off: WeaponId | null = null) {
    for (const w of this.weapons) w.parent?.remove(w);
    this.weapons = [];
    this.glowLights = [];
    this.weaponId = main;
    this.offhandId = off;
    this.gripTarget.L = 0.28;
    this.gripTarget.R = 0.28;
    const place = (id: WeaponId, hand: "R" | "L") => {
      const info: MountInfo = WEAPON_MOUNT[id];
      const w = buildWeapon(id, this.mats, this.palette.glow, this.quality);
      w.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
        }
      });
      if (id === "shield") {
        w.rotation.set(...info.rot);
        w.position.set(...info.pos);
        this.mountShield.add(w);
        this.gripTarget.L = 0.5;
      } else {
        w.rotation.set(...info.rot);
        w.position.set(...info.pos);
        (hand === "R" ? this.mountR : this.mountL).add(w);
        this.gripTarget[hand] = 0.95;
      }
      this.weapons.push(w);
      return w;
    };
    if (main) {
      const hands = WEAPON_MOUNT[main].hand;
      if (hands === "both") {
        place(main, "R");
        place(main, "L");
      } else place(main, hands);
    }
    if (off) place(off, off === "shield" ? "L" : "L");
    this.setMode(this.mode);
  }

  getWeaponTip(): THREE.Object3D | null {
    return this.weapons[0] ?? null;
  }

  setPalette(p: Palette) {
    this.palette = p;
    this.mats.white.color.setHex(p.white);
    this.mats.blue.color.setHex(p.blue);
    this.mats.gold.color.setHex(p.gold);
    this.mats.silver.color.setHex(p.silver);
    this.mats.black.color.setHex(p.black);
    this.mats.glow.emissive.setHex(p.glow);
    this.equip(this.weaponId, this.offhandId);
  }

  setMode(mode: MatMode) {
    this.mode = mode;
    for (const lv of this.levels) {
      for (const m of lv.meshes) {
        const key = m.name.split("_")[m.name.split("_").length - 2] as MatKey;
        let mat: THREE.Material = this.mats[key];
        if (mode !== "pbr") {
          if (!this.overrides[mode]) {
            if (mode === "clay") this.overrides[mode] = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.7, metalness: 0 });
            else if (mode === "normal") this.overrides[mode] = new THREE.MeshNormalMaterial();
            else if (mode === "wire") this.overrides[mode] = new THREE.MeshBasicMaterial({ color: 0x35d4ff, wireframe: true });
            else if (mode === "uv") this.overrides[mode] = new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.6, metalness: 0 });
            else this.overrides[mode] = new THREE.MeshBasicMaterial({ color: 0x050608 });
          }
          mat = mode === "glow" && key === "glow" ? this.mats.glow : this.overrides[mode]!;
        }
        m.material = mat;
      }
    }
  }

  /** procedural secondary motion applied AFTER AnimationMixer update */
  applySecondary(dt: number, speedFwd: number, t: number) {
    for (const s of ["L", "R"] as const) {
      this.grip[s] += (this.gripTarget[s] - this.grip[s]) * Math.min(1, dt * 10);
      const g = this.grip[s], sg = s === "L" ? -1 : 1;
      for (const f of FINGERS) {
        for (let i = 1; i <= 3; i++) {
          const b = this.bones.get(`${f}${i}_${s}`)!;
          const amt = f === "Thumb" ? [0.25, 0.5, 0.6][i - 1] : [1.1, 1.45, 0.95][i - 1];
          if (f === "Thumb") {
            b.rotation.set(0, sg * -0.35 * g, sg * -amt * g * 0.8);
          } else b.rotation.set(0, 0, sg * -amt * g);
        }
      }
    }
    // cape: trailing + gentle flutter
    const target = Math.min(0.9, speedFwd * 0.07);
    this.capeSwing += (target - this.capeSwing) * Math.min(1, dt * 4);
    const fl = Math.sin(t * 2.2) * 0.04 + Math.sin(t * 3.7) * 0.02;
    this.bones.get("Cape1")!.rotation.x = this.capeSwing * 0.5 + fl * 0.6;
    this.bones.get("Cape2")!.rotation.x = this.capeSwing * 0.55 + fl * 1.0 + 0.05 * Math.sin(t * 1.7 + 1);
    this.bones.get("Cape3")!.rotation.x = this.capeSwing * 0.5 + fl * 1.4 + 0.07 * Math.sin(t * 2.9 + 2);
    this.bones.get("Cape3")!.rotation.z = 0.05 * Math.sin(t * 1.9);
  }

  dispose() {
    for (const k of MAT_KEYS) this.mats[k].dispose();
    for (const k of Object.keys(this.overrides)) this.overrides[k as MatMode]!.dispose();
  }
}
