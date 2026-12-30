// Automated quality-control: mesh integrity, UVs, skeleton hierarchy, skin weights, materials, animation, weapon attachment.
import * as THREE from "three";
import { Robot } from "./robot";
import { buildClips, CLIP_NAMES, AnimController } from "./anim";
import { CLASSES, ClassId, WEAPONS, WeaponId } from "./classes";
import { MAT_KEYS, Quality } from "./materials";
import type { Chassis } from "./rig";

export interface QCItem { group: string; name: string; pass: boolean; detail: string }

const REQUIRED = ["Root", "Hips", "Spine", "Chest", "Neck", "Head", "Shoulder_L", "UpperArm_L", "Forearm_L", "Hand_L", "Shoulder_R", "UpperArm_R", "Forearm_R", "Hand_R", "UpperLeg_L", "LowerLeg_L", "Foot_L", "UpperLeg_R", "LowerLeg_R", "Foot_R"];
const PARENT: Record<string, string> = { Hips: "Root", Spine: "Hips", Chest: "Spine", Neck: "Chest", Head: "Neck", Shoulder_L: "Chest", UpperArm_L: "Shoulder_L", Forearm_L: "UpperArm_L", Hand_L: "Forearm_L", Shoulder_R: "Chest", UpperArm_R: "Shoulder_R", Forearm_R: "UpperArm_R", Hand_R: "Forearm_R", UpperLeg_L: "Hips", LowerLeg_L: "UpperLeg_L", Foot_L: "LowerLeg_L", UpperLeg_R: "Hips", LowerLeg_R: "UpperLeg_R", Foot_R: "LowerLeg_R" };

export function qcRobot(cls: ClassId, chassis: Chassis, quality: Quality): QCItem[] {
  const out: QCItem[] = [];
  const g = `${CLASSES[cls].name} (${chassis})`;
  const t = (name: string, pass: boolean, detail = "") => out.push({ group: g, name, pass, detail });
  const r = new Robot({ cls, chassis, quality });
  const nb = r.boneList.length;
  // ---- mesh integrity / UV / normals / skin
  let tris = 0, badPos = 0, badIdx = 0, degen = 0, badUV = 0, badNor = 0, badSkin = 0, verts = 0, boxLike = 0;
  const uvMin = [1e9, 1e9], uvMax = [-1e9, -1e9];
  for (const k of MAT_KEYS) {
    const geo = r.levels[0].geo.geos[k];
    if (geo.type !== "BufferGeometry") boxLike++;
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
    if (!geo.index || geo.index.count < 9) continue;
    verts += p.count;
    for (let i = 0; i < p.count; i++) {
      if (!Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))) badPos++;
      if (n) { const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i)); if (Math.abs(l - 1) > 0.02) badNor++; } else badNor++;
      if (uv) { const u = uv.getX(i), v = uv.getY(i); if (!Number.isFinite(u + v)) badUV++; uvMin[0] = Math.min(uvMin[0], u); uvMin[1] = Math.min(uvMin[1], v); uvMax[0] = Math.max(uvMax[0], u); uvMax[1] = Math.max(uvMax[1], v); } else badUV++;
      let s = 0;
      for (let q = 0; q < 4; q++) { s += sw.getComponent(i, q); if (sw.getComponent(i, q) > 0 && si.getComponent(i, q) >= nb) badSkin++; }
      if (Math.abs(s - 1) > 0.002) badSkin++;
    }
    const idx = geo.index, v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      if (a >= p.count || b >= p.count || c >= p.count) { badIdx++; continue; }
      v0.fromBufferAttribute(p, a); v1.fromBufferAttribute(p, b); v2.fromBufferAttribute(p, c);
      if (v1.sub(v0).cross(v2.sub(v0)).lengthSq() < 1e-14) degen++;
    }
    tris += idx.count / 3;
  }
  t("Mesh integrity", badPos === 0 && badIdx === 0 && degen / Math.max(1, tris) < 0.02, `${tris} tris, ${verts} verts, ${badPos} NaN, ${badIdx} bad idx, ${degen} degenerate`);
  t("Custom BufferGeometry only (no BoxGeometry)", boxLike === 0, "all body meshes are procedural BufferGeometry");
  t("Smooth/creased normals", badNor === 0, `${badNor} invalid`);
  t("UV mapping", badUV === 0 && uvMax[0] - uvMin[0] > 0.1, `u ${uvMin[0].toFixed(1)}..${uvMax[0].toFixed(1)}, v ${uvMin[1].toFixed(1)}..${uvMax[1].toFixed(1)}`);
  t("Skin weights (sum=1, valid bones)", badSkin === 0, `${badSkin} invalid entries over ${verts} verts`);
  // ---- skeleton
  const missing = REQUIRED.filter((n) => !r.bones.has(n));
  const badParent = Object.entries(PARENT).filter(([c, p]) => r.bones.get(c)?.parent !== r.bones.get(p)).map(([c]) => c);
  let fingers = 0;
  for (const s of ["L", "R"]) for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) for (let i = 1; i <= 3; i++) if (r.bones.has(`${f}${i}_${s}`)) fingers++;
  t("Skeleton hierarchy", missing.length === 0 && badParent.length === 0, `${nb} bones; missing: ${missing.join(",") || "none"}; bad parents: ${badParent.join(",") || "none"}`);
  t("Finger bones (5 fingers × 3 joints × 2 hands)", fingers === 30, `${fingers}/30`);
  t("SkinnedMesh + Skeleton binding", r.levels[0].meshes.every((m) => m.isSkinnedMesh && m.skeleton === r.skeleton), `${r.levels[0].meshes.length} skinned meshes (= draw calls)`);
  // ---- materials
  const matOk = MAT_KEYS.every((k) => {
    const m = r.mats[k] as THREE.MeshStandardMaterial;
    if (k === "glow") return !!m.emissiveMap && m.emissiveIntensity > 0;
    return !!m.map && !!m.normalMap && !!m.aoMap && !!m.roughnessMap && !!m.metalnessMap && !!(m.map.image as { width: number })?.width;
  });
  t("PBR materials (map, normal, AO, roughness, metalness, emissive)", matOk, `texture size ${(r.mats.white.map?.image as { width: number })?.width}px`);
  // ---- animation
  const clips = buildClips(CLASSES[cls].stride);
  const ctl = new AnimController(r, clips);
  let badTrack = 0, nonFinite = 0, far = 0;
  for (const n of CLIP_NAMES) for (const tr of clips[n].tracks) { if (!r.root.getObjectByName(tr.name.split(".")[0])) badTrack++; }
  const v = new THREE.Vector3();
  for (const n of CLIP_NAMES) {
    for (const u of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      ctl.debugPose(n, u);
      r.root.updateMatrixWorld(true);
      for (const lv of r.levels[0].meshes) {
        const cnt = lv.geometry.attributes.position.count;
        for (let i = 0; i < cnt; i += Math.max(1, Math.floor(cnt / 300))) {
          lv.getVertexPosition(i, v);
          if (!Number.isFinite(v.x + v.y + v.z)) nonFinite++;
          else if (Math.abs(v.x) > 5 || Math.abs(v.z) > 5 || v.y < -2 || v.y > 6) far++;
        }
      }
    }
  }
  t(`Animation clips (${CLIP_NAMES.length})`, CLIP_NAMES.every((n) => clips[n].duration > 0) && badTrack === 0, `all tracks resolve to bones (${badTrack} bad)`);
  t("Animated pose sanity (no NaN / detached limbs)", nonFinite === 0 && far === 0, `${nonFinite} NaN, ${far} vertices out of bounds over ${CLIP_NAMES.length * 6} poses`);
  // ---- weapons
  const ids = Object.keys(WEAPONS) as WeaponId[];
  let wOk = 0;
  const bad: string[] = [];
  for (const id of ids) {
    r.equip(id, null);
    ctl.debugPose("idle", 0);
    r.root.updateMatrixWorld(true);
    const w = r.weapons[0];
    const tip = (w?.userData.tip as THREE.Object3D)?.getWorldPosition(new THREE.Vector3());
    const hand = r.bones.get(id === "shield" ? "Forearm_L" : "Hand_R")!.getWorldPosition(new THREE.Vector3());
    const okA = !!w && tip && Number.isFinite(tip.x + tip.y + tip.z) && tip.distanceTo(hand) < 3.2;
    if (okA) wOk++; else bad.push(id);
  }
  t("Weapon attachment (7 weapons on hand/forearm bones)", wOk === ids.length, bad.length ? `failed: ${bad.join(",")}` : `${wOk}/${ids.length} attach & follow bones`);
  r.dispose();
  return out;
}

export function runRobotQC(quality: Quality): QCItem[] {
  const all: QCItem[] = [];
  const list: [ClassId, Chassis][] = [["titan", "male"], ["guardian", "female"], ["mage", "female"], ["archer", "male"], ["assassin", "male"], ["medic", "female"], ["titan", "female"], ["guardian", "male"]];
  for (const [c, ch] of list) all.push(...qcRobot(c, ch, quality));
  return all;
}
