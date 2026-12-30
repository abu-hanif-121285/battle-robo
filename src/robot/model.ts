// Procedural hard-surface humanoid mecha generator.
// Every body part is built from custom lofts, bevelled extruded plates and parametric shells,
// then merged per-material into skinned BufferGeometry with creased normals.
import * as THREE from "three";
import { mergeGeometries, mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Raw, V2, V3, fr, plate, tube, cyl, ball, ring as torus, shell, toGeometry, smooth, Sec, TubeOpts, fromGeo } from "./geo";
import { boneDefs, Chassis, BONE_ORDER } from "./rig";
import { MAT_KEYS, MatKey } from "./materials";
import type { ClassDef } from "./classes";

type SkinFn = (x: number, y: number, z: number) => Array<[string, number]>;
export interface BuiltGeo {
  geos: Record<MatKey, THREE.BufferGeometry>;
  tris: number;
  verts: number;
  parts: number;
}
export const FEMALE_MAP: V3 = [0.88, 0.94, 0.92];

export function buildRobotGeometry(cls: ClassDef, ch: Chassis, detail: number): BuiltGeo {
  const male = boneDefs("male");
  const JP = new Map(male.map((b) => [b.name, b.pos]));
  const J = (n: string): V3 => JP.get(n)!;
  const idx = new Map(BONE_ORDER.map((n, i) => [n, i]));
  const fem = ch === "female";
  const hi = detail >= 1;
  const N = hi ? 20 : 10;
  const NF = hi ? 8 : 6;
  const parts: Record<MatKey, THREE.BufferGeometry[]> = { white: [], silver: [], blue: [], gold: [], black: [], glow: [] };
  let partCount = 0;

  const emit = (mat: MatKey, r: Raw, fn: SkinFn) => {
    const g = toGeometry(r, (x, y, z) => fn(x, y, z).map(([n, w]) => [idx.get(n)!, w] as [number, number]));
    if (fem) {
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * FEMALE_MAP[0], p.getY(i) * FEMALE_MAP[1], p.getZ(i) * FEMALE_MAP[2]);
    }
    parts[mat].push(g);
    partCount++;
  };
  const add = (mat: MatKey, raw: Raw, skin: string | SkinFn, sym = false) => {
    const fn: SkinFn = typeof skin === "string" ? () => [[skin, 1]] : skin;
    emit(mat, raw, fn);
    if (sym) emit(mat, raw.mirrorX(), (x, y, z) => fn(-x, y, z).map(([n, w]) => [n.replace("_L", "_R"), w] as [string, number]));
  };
  const tb = (mat: MatKey, p0: V3, p1: V3, secs: Sec[], skin: string | SkinFn, o: TubeOpts = {}, sym = false) =>
    add(mat, tube(p0, p1, secs, { N, bev: 0.008, ...o }), skin, sym);
  const pl = (mat: MatKey, o: V3, n: V3, up: V3, outline: V2[], t: number, bevel: number, bend: number, skin: string | SkinFn, sym = false) =>
    add(mat, plate(fr(o, n, up), outline, t, bevel, bend), skin, sym);
  const Y: V3 = [0, 1, 0];

  const chain3 = (a: string, b: string, c: string, y1: number, h1: number, y2: number, h2: number): SkinFn => (_x, y) => {
    const t1 = smooth(y1 + h1, y1 - h1, y), t2 = smooth(y2 + h2, y2 - h2, y);
    return [[a, 1 - t1], [b, Math.max(0, t1 - t2)], [c, t2]];
  };
  const waistSkin: SkinFn = (_x, y) => {
    const th = 1 - smooth(1.08, 1.2, y), tc = smooth(1.24, 1.38, y);
    return [["Hips", th], ["Spine", Math.max(0, 1 - th - tc)], ["Chest", tc]];
  };
  const neckSkin: SkinFn = (_x, y) => {
    const tc = 1 - smooth(1.76, 1.84, y), th = smooth(1.86, 1.95, y);
    return [["Chest", tc], ["Neck", Math.max(0, 1 - tc - th)], ["Head", th]];
  };
  const armSkin = chain3("UpperArm_L", "Forearm_L", "Hand_L", 1.27, 0.07, 0.945, 0.04);
  const legSkin = chain3("UpperLeg_L", "LowerLeg_L", "Foot_L", 0.58, 0.07, 0.17, 0.04);

  // =============================================================== PELVIS / WAIST
  tb("black", [0, 0.96, 0], [0, 1.14, 0], [{ t: 0, rx: 0.2, rz: 0.125, e: 2.6 }, { t: 1, rx: 0.215, rz: 0.135, e: 2.6 }], "Hips");
  tb("gold", [0, 1.1, 0], [0, 1.15, 0], [{ t: 0, rx: 0.228, rz: 0.152, e: 2.5 }, { t: 1, rx: 0.228, rz: 0.152, e: 2.5 }], "Hips", { bev: 0.005 });
  for (let k = 0; k < 4; k++) {
    const y = 1.15 + k * 0.058;
    tb("black", [0, y, 0], [0, y + 0.05, 0], [{ t: 0, rx: 0.15, rz: 0.105, e: 2.4 }, { t: 0.5, rx: 0.172, rz: 0.122, e: 2.4 }, { t: 1, rx: 0.15, rz: 0.105, e: 2.4 }], waistSkin, { bev: 0.004 });
  }
  add("silver", cyl([0.158, 1.12, 0.02], [0.158, 1.34, 0.02], 0.016, 0.016, 8), waistSkin, true);
  add("silver", cyl([0.158, 1.12, -0.02], [0.158, 1.34, -0.02], 0.014, 0.014, 8), waistSkin, true);
  pl("gold", [0, 1.125, 0.15], [0, 0, 1], Y, [[0, -0.05], [0.075, 0], [0, 0.05], [-0.075, 0]], 0.03, 0.008, 0, "Hips");
  pl("glow", [0, 1.125, 0.178], [0, 0, 1], Y, [[0, -0.03], [0.045, 0], [0, 0.03], [-0.045, 0]], 0.012, 0.004, 0, "Hips");
  pl("white", [0, 1.27, 0.115], [0, 0.05, 1], Y, [[-0.1, 0.05], [0.1, 0.05], [0.075, -0.05], [-0.075, -0.05]], 0.03, 0.01, 0.2, "Spine");
  add("black", ball([0.17, 1.0, 0], 0.1, hi ? 12 : 8), "Hips", true);
  add("silver", torus([0.17, 1.0, 0], [1, 0, 0], 0.098, 0.012, 16, 5).transform(new THREE.Matrix4().makeTranslation(0.08, 0, 0)), "Hips", true);
  if (!fem) {
    pl("white", [0, 0.985, 0.135], [0, -0.28, 1], Y, [[-0.1, 0.1], [0.1, 0.1], [0.085, -0.03], [0, -0.1], [-0.085, -0.03]], 0.04, 0.014, 0.25, "Hips");
    pl("gold", [0, 0.935, 0.16], [0, -0.5, 1], Y, [[-0.04, 0.02], [0.04, 0.02], [0, -0.03]], 0.02, 0.006, 0, "Hips");
    pl("white", [0.265, 1.0, 0.01], [1, -0.08, 0.08], Y, [[-0.12, 0.1], [0.1, 0.13], [0.12, -0.06], [0.02, -0.19], [-0.12, -0.08]], 0.04, 0.013, 0, "Hips", true);
    pl("blue", [0.285, 1.0, 0.01], [1, -0.08, 0.08], Y, [[-0.07, 0.06], [0.06, 0.08], [0.07, -0.04], [-0.05, -0.07]], 0.02, 0.007, 0, "Hips", true);
    pl("white", [0, 0.995, -0.145], [0, -0.1, -1], Y, [[-0.15, 0.1], [0.15, 0.1], [0.13, -0.08], [0, -0.12], [-0.13, -0.08]], 0.04, 0.012, 0.3, "Hips");
    // front thigh skirt plates (hip flaps) follow the thigh bone
    pl("white", [0.15, 0.86, 0.15], [0, -0.2, 1], Y, [[-0.07, 0.1], [0.07, 0.1], [0.06, -0.05], [0, -0.12], [-0.06, -0.05]], 0.035, 0.012, 0.18, "UpperLeg_L", true);
  }

  // =============================================================== CHEST
  if (!fem) {
    tb("black", [0, 1.3, 0], [0, 1.84, 0], [
      { t: 0, rx: 0.17, rz: 0.12 }, { t: 0.22, rx: 0.25, rz: 0.16 }, { t: 0.48, rx: 0.3, rz: 0.19, dz: 0.01 },
      { t: 0.74, rx: 0.32, rz: 0.19 }, { t: 0.93, rx: 0.24, rz: 0.15 }, { t: 1, rx: 0.12, rz: 0.1 },
    ], "Chest", { bev: 0.01 });
    // pectoral plates, sternum, abdomen
    pl("white", [0.15, 1.64, 0.15], [0.22, 0.14, 1], Y, [[-0.12, 0.13], [0.07, 0.15], [0.16, 0.07], [0.17, -0.04], [0.09, -0.13], [-0.12, -0.11], [-0.14, 0]], 0.05, 0.016, 0.32, "Chest", true);
    pl("gold", [0.14, 1.735, 0.17], [0.2, 0.3, 1], Y, [[-0.07, 0.0], [0.1, 0.04], [0.1, 0.062], [-0.07, 0.024]], 0.018, 0.005, 0.3, "Chest", true);
    pl("blue", [0, 1.6, 0.185], [0, 0.04, 1], Y, [[0, 0.16], [0.075, 0.02], [0, -0.15], [-0.075, 0.02]], 0.04, 0.012, 0, "Chest");
    pl("gold", [0, 1.6, 0.215], [0, 0.04, 1], Y, [[0, 0.115], [0.055, 0.015], [0, -0.1], [-0.055, 0.015]], 0.02, 0.006, 0, "Chest");
    pl("glow", [0, 1.6, 0.232], [0, 0.04, 1], Y, [[0, 0.085], [0.04, 0.012], [0, -0.07], [-0.04, 0.012]], 0.015, 0.005, 0, "Chest");
    pl("glow", [0.2, 1.7, 0.168], [0.5, 0.1, 1], Y, [[0, 0.04], [0.02, 0], [0, -0.04], [-0.02, 0]], 0.012, 0.004, 0, "Chest", true);
    pl("white", [0, 1.4, 0.13], [0, 0.1, 1], Y, [[-0.16, 0.075], [0.16, 0.075], [0.11, -0.075], [-0.11, -0.075]], 0.045, 0.014, 0.28, "Chest");
    pl("blue", [0, 1.4, 0.172], [0, 0.1, 1], Y, [[-0.07, 0.03], [0.07, 0.03], [0.05, -0.035], [-0.05, -0.035]], 0.02, 0.006, 0.2, "Chest");
    pl("white", [0.285, 1.55, 0.03], [1, 0.02, 0.1], Y, [[-0.12, 0.13], [0.1, 0.15], [0.12, -0.11], [-0.09, -0.15]], 0.04, 0.013, 0, "Chest", true);
    pl("blue", [0.315, 1.55, 0.03], [1, 0.02, 0.1], Y, [[-0.06, 0.08], [0.05, 0.09], [0.06, -0.07], [-0.04, -0.09]], 0.018, 0.006, 0, "Chest", true);
    // back plates + energy core + coolers
    pl("white", [0, 1.62, -0.188], [0, 0.05, -1], Y, [[-0.22, 0.17], [0.22, 0.17], [0.26, 0], [0.19, -0.17], [-0.19, -0.17], [-0.26, 0]], 0.05, 0.016, 0.3, "Chest");
    pl("blue", [0, 1.62, -0.232], [0, 0.05, -1], Y, [[-0.15, 0.1], [0.15, 0.1], [0.17, -0.02], [0.1, -0.11], [-0.1, -0.11], [-0.17, -0.02]], 0.025, 0.008, 0.3, "Chest");
  }
  if (fem) {
    tb("black", [0, 1.3, 0], [0, 1.84, 0], [
      { t: 0, rx: 0.16, rz: 0.12 }, { t: 0.3, rx: 0.22, rz: 0.16 }, { t: 0.7, rx: 0.25, rz: 0.17 }, { t: 1, rx: 0.12, rz: 0.1 },
    ], "Chest", { bev: 0.01 });
    // loose, boxy chest cuirass (not form-fitting)
    tb("white", [0, 1.4, 0], [0, 1.78, 0], [
      { t: 0, rx: 0.2, rz: 0.15, e: 2.6 }, { t: 0.5, rx: 0.27, rz: 0.2, e: 2.6, ridge: 0.03 }, { t: 1, rx: 0.25, rz: 0.17, e: 2.5 },
    ], "Chest", { bev: 0.012 });
    pl("blue", [0, 1.58, 0.205], [0, 0.04, 1], Y, [[0, 0.2], [0.11, 0.05], [0.07, -0.1], [0, -0.2], [-0.07, -0.1], [-0.11, 0.05]], 0.035, 0.012, 0, "Chest");
    pl("gold", [0, 1.7, 0.222], [0, 0.04, 1], Y, [[-0.16, 0.04], [0, -0.08], [0.16, 0.04], [0.16, 0.07], [0, -0.04], [-0.16, 0.07]], 0.02, 0.006, 0.0, "Chest");
    pl("glow", [0, 1.55, 0.235], [0, 0.04, 1], Y, [[0, 0.07], [0.036, 0.01], [0, -0.06], [-0.036, 0.01]], 0.015, 0.005, 0, "Chest");
    // wide covered mantle over shoulders / neck (hijab-like draped collar)
    tb("white", [0, 1.56, -0.01], [0, 1.95, -0.01], [
      { t: 0, rx: 0.43, rz: 0.3, e: 2.1 }, { t: 0.25, rx: 0.37, rz: 0.27, e: 2.2 }, { t: 0.6, rx: 0.24, rz: 0.2, e: 2.3 }, { t: 1, rx: 0.14, rz: 0.15, e: 2.3 },
    ], "Chest", { bev: 0.015 });
    tb("gold", [0, 1.545, -0.01], [0, 1.585, -0.01], [{ t: 0, rx: 0.44, rz: 0.31, e: 2.1 }, { t: 1, rx: 0.435, rz: 0.305, e: 2.1 }], "Chest", { bev: 0.006 });
    pl("blue", [0, 1.7, 0.255], [0, 0.4, 1], Y, [[-0.1, 0.05], [0, -0.1], [0.1, 0.05], [0, 0.1]], 0.025, 0.008, 0, "Chest");
  }

  // =============================================================== NECK
  tb("black", [0, 1.77, 0], [0, 1.95, 0], [
    { t: 0, rx: 0.07, rz: 0.07, e: 2 }, { t: 0.2, rx: 0.058, rz: 0.058, e: 2 }, { t: 0.4, rx: 0.07, rz: 0.07, e: 2 },
    { t: 0.6, rx: 0.058, rz: 0.058, e: 2 }, { t: 0.8, rx: 0.07, rz: 0.07, e: 2 }, { t: 1, rx: 0.062, rz: 0.062, e: 2 },
  ], neckSkin, { bev: 0.002 });
  if (!fem) {
    tb("white", [0, 1.74, -0.015], [0, 1.88, -0.015], [{ t: 0, rx: 0.21, rz: 0.15, e: 2.5 }, { t: 1, rx: 0.125, rz: 0.095, e: 2.5 }], "Chest", { bev: 0.01 });
    pl("gold", [0, 1.8, 0.1], [0, 0.4, 1], Y, [[-0.07, 0.02], [0, -0.03], [0.07, 0.02], [0.07, 0.035], [0, -0.005], [-0.07, 0.035]], 0.015, 0.005, 0, "Chest");
  }

  // =============================================================== HEAD
  if (!fem) {
    const st = cls.helmet;
    tb("black", [0, 1.9, 0.005], [0, 2.14, 0.005], [
      { t: 0, rx: 0.075, rz: 0.09 }, { t: 0.3, rx: 0.11, rz: 0.12 }, { t: 0.75, rx: 0.11, rz: 0.12 }, { t: 1, rx: 0.06, rz: 0.08 },
    ], "Head", { bev: 0.004 });
    tb("white", [0, 1.96, -0.01], [0, 2.17, -0.01], [
      { t: 0, rx: 0.1, rz: 0.115 }, { t: 0.25, rx: 0.128, rz: 0.145, dz: 0.005 }, { t: 0.7, rx: 0.13, rz: 0.145 }, { t: 1, rx: 0.075, rz: 0.095 },
    ], "Head", { bev: 0.01 });
    pl("black", [0, 2.05, 0.122], [0, 0.04, 1], Y, [[-0.115, -0.02], [-0.06, -0.035], [0, -0.025], [0.06, -0.035], [0.115, -0.02], [0.12, 0.03], [0.06, 0.042], [0, 0.03], [-0.06, 0.042], [-0.12, 0.03]], 0.03, 0.008, 0.13, "Head");
    const eye: V2[] = st === "stealth" ? [[-0.012, -0.004], [0.06, -0.012], [0.07, 0.008], [-0.01, 0.016]] : [[-0.01, -0.014], [0.058, -0.002], [0.066, 0.02], [-0.008, 0.013]];
    pl("glow", [0.02, 2.052, 0.15], [0, 0.04, 1], Y, eye, 0.02, 0.005, 0, "Head", true);
    pl("silver", [0, 1.975, 0.125], [0, -0.05, 1], Y, [[-0.07, 0.035], [0.07, 0.035], [0.052, -0.04], [0, -0.066], [-0.052, -0.04]], 0.035, 0.01, 0.12, "Head");
    if (hi) for (let k = 0; k < 3; k++) pl("black", [0, 1.985 - k * 0.018, 0.162], [0, -0.05, 1], Y, [[-0.04 + k * 0.006, -0.004], [0.04 - k * 0.006, -0.004], [0.04 - k * 0.006, 0.004], [-0.04 + k * 0.006, 0.004]], 0.008, 0.002, 0, "Head");
    pl("white", [0, 1.93, 0.115], [0, -0.5, 1], Y, [[-0.05, 0.035], [0.05, 0.035], [0, -0.055]], 0.025, 0.008, 0, "Head");
    pl("white", [0, 2.12, 0.105], [0, 0.55, 1], Y, [[-0.105, -0.035], [-0.03, -0.05], [0, -0.032], [0.03, -0.05], [0.105, -0.035], [0.09, 0.04], [-0.09, 0.04]], 0.035, 0.01, 0.12, "Head");
    pl("gold", [0, 2.118, 0.14], [0, 0.45, 1], Y, [[-0.1, 0.0], [0, -0.055], [0.1, 0], [0.1, 0.022], [0, -0.032], [-0.1, 0.022]], 0.018, 0.005, 0, "Head");
    pl("blue", [0, 2.15, 0.02], [0, 1, 0.2], [0, 0, 1], [[-0.025, -0.1], [0.025, -0.1], [0.03, 0.1], [-0.03, 0.1]], 0.03, 0.008, 0, "Head");
    if (st === "horns") {
      pl("gold", [0.03, 2.1, 0.085], [0, 0, 1], Y, [[0, -0.01], [0.045, 0], [0.13, 0.2], [0.105, 0.215], [0.02, 0.075]], 0.02, 0.006, 0, "Head", true);
      pl("white", [0.03, 2.095, 0.075], [0, 0, 1], Y, [[0, -0.012], [0.06, -0.005], [0.075, 0.04], [0.02, 0.05]], 0.02, 0.006, 0, "Head", true);
    } else if (st === "visor") {
      pl("gold", [0.12, 2.06, 0.0], [1, 0.1, 0], Y, [[-0.05, -0.02], [0.14, 0.02], [0.2, 0.1], [0.08, 0.05], [-0.06, 0.04]], 0.016, 0.005, 0, "Head", true);
      pl("silver", [0.03, 2.13, 0.02], [0, 0, 1], Y, [[0, 0], [0.04, 0.01], [0.09, 0.12], [0.07, 0.13], [0.01, 0.05]], 0.016, 0.005, 0, "Head", true);
    } else {
      pl("black", [0.1, 2.08, -0.05], [1, 0.2, 0], Y, [[0.02, -0.01], [-0.04, 0.0], [-0.22, 0.12], [-0.22, 0.14], [-0.02, 0.06]], 0.016, 0.005, 0, "Head", true);
      pl("blue", [0.02, 2.17, -0.03], [0, 1, 0.1], [0, 0, 1], [[-0.015, -0.1], [0.015, -0.1], [0.02, 0.12], [-0.02, 0.12]], 0.025, 0.007, 0, "Head");
    }
    pl("white", [0.12, 1.995, 0.05], [1, 0, 0.35], Y, [[-0.07, 0.05], [0.07, 0.07], [0.08, -0.04], [-0.06, -0.07]], 0.03, 0.01, 0, "Head", true);
    add("silver", cyl([0.122, 1.99, -0.03], [0.155, 1.99, -0.03], 0.048, 0.048, N), "Head", true);
    add("glow", torus([0.157, 1.99, -0.03], [1, 0, 0], 0.032, 0.008, 18, 5), "Head", true);
  } else {
    // modest hooded helmet: full-coverage hood + mask with glowing visor
    tb("black", [0, 1.9, 0.02], [0, 2.1, 0.02], [{ t: 0, rx: 0.07, rz: 0.085 }, { t: 0.3, rx: 0.095, rz: 0.11 }, { t: 0.75, rx: 0.095, rz: 0.11 }, { t: 1, rx: 0.055, rz: 0.075 }], "Head", { bev: 0.004 });
    pl("black", [0, 2.0, 0.095], [0, 0.02, 1], Y, [[-0.085, -0.1], [0.085, -0.1], [0.1, 0.0], [0.08, 0.1], [-0.08, 0.1], [-0.1, 0.0]], 0.03, 0.012, 0.12, "Head");
    pl("glow", [0.0, 2.015, 0.133], [0, 0.02, 1], Y, [[-0.082, -0.016], [0.082, -0.016], [0.092, 0.006], [0.082, 0.024], [-0.082, 0.024], [-0.092, 0.006]], 0.02, 0.006, 0.11, "Head");
    const hood = (u: number, v: number): V3 => {
      const open = 0.9 * (1 - smooth(0.55, 0.8, v));
      const phi = open + u * (Math.PI * 2 - 2 * open);
      const prof = [[0, 0.158, 0.172], [0.2, 0.163, 0.178], [0.45, 0.152, 0.168], [0.7, 0.12, 0.14], [0.88, 0.065, 0.08], [1, 0.004, 0.006]];
      let k = 0;
      while (k < prof.length - 2 && v > prof[k + 1][0]) k++;
      const a = prof[k], b = prof[k + 1], f = (v - a[0]) / (b[0] - a[0]);
      const rx = a[1] + (b[1] - a[1]) * f, rz = a[2] + (b[2] - a[2]) * f;
      const y = 1.83 + v * 0.4 + (v > 0.85 ? (v - 0.85) * 0.25 : 0);
      return [rx * Math.sin(phi), y, rz * Math.cos(phi) - 0.04 * v * v - 0.005];
    };
    add("white", shell(hood, hi ? 32 : 16, hi ? 18 : 10, 0.016), "Head");
    // gold face-frame ring (oval opening trim)
    const faceRing = torus([0, 0, 0], [0, 0, 1], 0.1, 0.01, 24, 5).transform(new THREE.Matrix4().compose(new THREE.Vector3(0, 2.0, 0.108), new THREE.Quaternion(), new THREE.Vector3(1, 1.25, 1)));
    add("gold", faceRing, "Head");
    pl("gold", [0, 2.172, 0.1], [0, 0.6, 1], Y, [[-0.05, 0.0], [0, -0.04], [0.05, 0.0], [0.05, 0.016], [0, -0.024], [-0.05, 0.016]], 0.014, 0.004, 0, "Head");
    if (cls.id === "mage") add("glow", torus([0, 2.02, -0.14], [0, 0.15, 1], 0.17, 0.008, 40, 5), "Chest");
    if (cls.id === "medic") {
      pl("glow", [0, 2.115, 0.125], [0, 0.5, 1], Y, [[-0.012, -0.04], [0.012, -0.04], [0.012, -0.012], [0.04, -0.012], [0.04, 0.012], [0.012, 0.012], [0.012, 0.04], [-0.012, 0.04], [-0.012, 0.012], [-0.04, 0.012], [-0.04, -0.012], [-0.012, -0.012]], 0.015, 0.004, 0, "Head");
    }
  }

  // =============================================================== SHOULDERS
  if (!fem) {
    const big = cls.shoulder === "heavy" ? 1 : cls.shoulder === "medium" ? 0.82 : 0.66;
    tb("white", [0.33, 1.77, 0], [0.64, 1.67, 0], [
      { t: 0, rx: 0.08 * big, rz: 0.13 * big, e: 2.8 }, { t: 0.35, rx: 0.125 * big, rz: 0.205 * big, dx: 0.02, e: 2.8 },
      { t: 0.75, rx: 0.12 * big, rz: 0.19 * big, e: 2.8 }, { t: 1, rx: 0.07 * big, rz: 0.14 * big, e: 2.8 },
    ], "Shoulder_L", { bev: 0.012 }, true);
    pl("blue", [0.52 + 0.0, 1.78 + 0.02 * big, 0], [0.28, 1, 0], [0, 0, 1], [[-0.13 * big, -0.12 * big], [0.13 * big, -0.12 * big], [0.17 * big, 0], [0.13 * big, 0.12 * big], [-0.13 * big, 0.12 * big], [-0.17 * big, 0]], 0.035, 0.012, 0, "Shoulder_L", true);
    pl("gold", [0.5, 1.7, 0.19 * big], [0, 0.25, 1], Y, [[-0.09 * big, -0.012], [0.09 * big, -0.012], [0.1 * big, 0.012], [-0.1 * big, 0.012]], 0.02, 0.006, 0.2, "Shoulder_L", true);
    tb("white", [0.43, 1.66, 0], [0.67, 1.52, 0], [
      { t: 0, rx: 0.04 * big, rz: 0.15 * big, e: 2.5 }, { t: 1, rx: 0.045 * big, rz: 0.165 * big, e: 2.5 },
    ], "Shoulder_L", { bev: 0.008, N: hi ? 16 : 8 }, true);
    pl("blue", [0.655, 1.66, 0], [1, 0.2, 0], Y, [[-0.1 * big, 0.06], [0.1 * big, 0.08], [0.12 * big, -0.04], [-0.06 * big, -0.07]], 0.03, 0.01, 0, "Shoulder_L", true);
    pl("glow", [0.685, 1.665, 0], [1, 0.2, 0], Y, [[-0.04, 0.0], [0.0, 0.03], [0.04, 0.0], [0.0, -0.03]], 0.012, 0.004, 0, "Shoulder_L", true);
    tb("black", [0.2, 1.7, 0], [0.42, 1.68, 0], [{ t: 0, rx: 0.06, rz: 0.06, e: 2 }, { t: 1, rx: 0.07, rz: 0.07, e: 2 }], "Shoulder_L", { bev: 0.004 }, true);
  } else {
    // rounded sleeve caps keep the shoulders fully covered
    tb("white", [0.3, 1.68, 0], [0.55, 1.6, 0], [
      { t: 0, rx: 0.1, rz: 0.14, e: 2.2 }, { t: 0.5, rx: 0.14, rz: 0.17, e: 2.2 }, { t: 1, rx: 0.1, rz: 0.14, e: 2.2 },
    ], "Shoulder_L", { bev: 0.012 }, true);
    pl("gold", [0.5, 1.66, 0.165], [0, 0.2, 1], Y, [[-0.08, -0.012], [0.08, -0.012], [0.09, 0.012], [-0.09, 0.012]], 0.018, 0.005, 0.2, "Shoulder_L", true);
  }

  // =============================================================== ARMS (left, mirrored)
  const upG = fem ? 1.12 : 1;
  tb("black", [0.47, 1.64, 0], [0.635, 0.95, 0], [
    { t: 0, rx: 0.065, rz: 0.065, e: 2 }, { t: 0.52, rx: 0.062, rz: 0.062, e: 2 }, { t: 0.55, rx: 0.075, rz: 0.075, e: 2 }, { t: 0.6, rx: 0.06, rz: 0.06, e: 2 }, { t: 1, rx: 0.052, rz: 0.052, e: 2 },
  ], armSkin, { bev: 0.003 }, true);
  tb("white", [0.485, 1.585, 0], [0.567, 1.33, 0], [
    { t: 0, rx: 0.088 * upG, rz: 0.1 * upG, e: 2.5 }, { t: 0.5, rx: 0.108 * upG, rz: 0.117 * upG, e: 2.5 }, { t: 1, rx: 0.092 * upG, rz: 0.105 * upG, e: 2.5 },
  ], "UpperArm_L", { bev: 0.01 }, true);
  tb("gold", [0.483, 1.595, 0], [0.49, 1.572, 0], [{ t: 0, rx: 0.095 * upG, rz: 0.108 * upG, e: 2.5 }, { t: 1, rx: 0.095 * upG, rz: 0.108 * upG, e: 2.5 }], "UpperArm_L", { bev: 0.004, N: hi ? 20 : 10 }, true);
  pl("blue", [0.6, 1.46, 0.0], [1, 0.1, 0], Y, [[-0.04, 0.09], [0.04, 0.1], [0.045, -0.085], [-0.04, -0.1]], 0.02, 0.007, 0, "UpperArm_L", true);
  pl("silver", [0.52, 1.46, 0.105], [0, 0.1, 1], Y, [[-0.04, 0.09], [0.04, 0.09], [0.03, -0.09], [-0.03, -0.09]], 0.015, 0.005, 0.1, "UpperArm_L", true);
  add("black", ball([0.57, 1.27, 0], 0.074, hi ? 12 : 8), "UpperArm_L", true);
  add("silver", torus([0.57, 1.27, 0], [1, 0, 0], 0.07, 0.01, 16, 5).transform(new THREE.Matrix4().makeTranslation(0.07, 0, 0)), "UpperArm_L", true);
  pl("white", [0.575, 1.27, -0.075], [0, 0.1, -1], Y, [[-0.05, 0.06], [0.05, 0.06], [0.055, -0.01], [0, -0.09], [-0.055, -0.01]], 0.05, 0.016, 0, "Forearm_L", true);
  pl("gold", [0.575, 1.27, -0.12], [0, 0.1, -1], Y, [[-0.02, 0.025], [0.02, 0.025], [0, -0.04]], 0.02, 0.006, 0, "Forearm_L", true);
  const flare = fem ? 1.35 : 1;
  tb("white", [0.575, 1.2, 0], [0.628, 0.99, 0], [
    { t: 0, rx: 0.078, rz: 0.082, e: 2.5 }, { t: 0.3, rx: 0.105 * flare, rz: 0.115 * flare, e: 2.5 }, { t: 0.75, rx: 0.092 * flare, rz: 0.098 * flare, e: 2.5 }, { t: 1, rx: 0.075 * (fem ? 1.4 : 1), rz: 0.078 * (fem ? 1.4 : 1), e: 2.5 },
  ], "Forearm_L", { bev: 0.009 }, true);
  tb("gold", [0.622, 1.03, 0], [0.628, 0.99, 0], [{ t: 0, rx: 0.088 * (fem ? 1.4 : 1), rz: 0.092 * (fem ? 1.4 : 1), e: 2.5 }, { t: 1, rx: 0.086 * (fem ? 1.4 : 1), rz: 0.09 * (fem ? 1.4 : 1), e: 2.5 }], "Forearm_L", { bev: 0.004 }, true);
  pl("blue", [0.68, 1.1, 0], [1, 0.13, 0], Y, [[-0.05, 0.1], [0.05, 0.1], [0.055, -0.04], [0, -0.1], [-0.055, -0.04]], 0.025, 0.008, 0, "Forearm_L", true);
  pl("glow", [0.7, 1.1, 0], [1, 0.13, 0], Y, [[-0.014, -0.04], [0, -0.065], [0.014, -0.04], [0.014, 0.05], [0, 0.07], [-0.014, 0.05]], 0.01, 0.003, 0, "Forearm_L", true);
  pl("silver", [0.585, 1.1, 0.1], [0, 0.1, 1], Y, [[-0.04, 0.08], [0.04, 0.08], [0.03, -0.08], [-0.03, -0.08]], 0.015, 0.005, 0.1, "Forearm_L", true);
  add("black", cyl([0.633, 0.992, 0], [0.636, 0.942, 0], 0.062, 0.058, N), "Forearm_L", true);

  // =============================================================== HANDS (palm + 5 mechanical fingers)
  tb("black", [0.635, 0.95, 0], [0.637, 0.84, 0], [
    { t: 0, rx: 0.04, rz: 0.058, e: 2.5 }, { t: 1, rx: 0.036, rz: 0.062, e: 2.5 },
  ], "Hand_L", { bev: 0.004, fwd: [0, 0, 1] }, true);
  pl("silver", [0.668, 0.895, 0], [1, 0, 0], Y, [[-0.045, 0.05], [0.045, 0.055], [0.05, -0.045], [-0.04, -0.055]], 0.016, 0.005, 0, "Hand_L", true);
  pl("gold", [0.683, 0.9, 0], [1, 0, 0], Y, [[-0.04, 0.0], [0.04, 0.0], [0.04, 0.012], [-0.04, 0.012]], 0.008, 0.003, 0, "Hand_L", true);
  for (const f of ["Index", "Middle", "Ring", "Pinky", "Thumb"]) {
    const bp = [1, 2, 3].map((i) => J(`${f}${i}_L`));
    const tip: V3 = [bp[2][0] + (bp[2][0] - bp[1][0]) * 0.85, bp[2][1] + (bp[2][1] - bp[1][1]) * 0.85, bp[2][2] + (bp[2][2] - bp[1][2]) * 0.85];
    const pts = [...bp, tip];
    const r0 = f === "Pinky" ? 0.0135 : f === "Thumb" ? 0.0175 : 0.016;
    for (let i = 0; i < 3; i++) {
      const rr = r0 * (1 - i * 0.1);
      add("black", tube(pts[i], pts[i + 1], [{ t: 0, rx: rr, rz: rr * 1.05, e: 2.6 }, { t: 1, rx: rr * 0.9, rz: rr * 0.95, e: 2.6 }], { N: NF, bev: 0.002 }), `${f}${i + 1}_L`, true);
      if (hi) add("silver", ball(pts[i], rr * 1.12, 6), `${f}${i + 1}_L`, true);
    }
  }

  // =============================================================== LEGS
  tb("black", [0.17, 1.0, 0], [0.19, 0.17, -0.01], [
    { t: 0, rx: 0.08, rz: 0.08, e: 2 }, { t: 0.45, rx: 0.075, rz: 0.075, e: 2 }, { t: 0.5, rx: 0.088, rz: 0.088, e: 2 }, { t: 0.56, rx: 0.074, rz: 0.074, e: 2 }, { t: 1, rx: 0.065, rz: 0.065, e: 2 },
  ], legSkin, { bev: 0.003 }, true);
  const th = fem ? 0.9 : 1;
  tb("white", [0.175, 0.95, 0.01], [0.19, 0.64, 0.02], [
    { t: 0, rx: 0.115 * th, rz: 0.13 * th, e: 2.6 }, { t: 0.4, rx: 0.15 * th, rz: 0.155 * th, e: 2.6 }, { t: 1, rx: 0.118 * th, rz: 0.125 * th, e: 2.6 },
  ], "UpperLeg_L", { bev: 0.012 }, true);
  pl("blue", [0.18, 0.82, 0.155 * th], [0, 0.1, 1], Y, [[-0.07, 0.1], [0.07, 0.1], [0.08, -0.02], [0, -0.14], [-0.08, -0.02]], 0.035, 0.012, 0.16, "UpperLeg_L", true);
  pl("gold", [0.18, 0.9, 0.17 * th], [0, 0.1, 1], Y, [[-0.075, 0.0], [0, -0.04], [0.075, 0], [0.075, 0.016], [0, -0.024], [-0.075, 0.016]], 0.015, 0.005, 0.16, "UpperLeg_L", true);
  pl("white", [0.325 * th + 0.005, 0.8, 0.02], [1, 0, 0.05], Y, [[-0.09, 0.13], [0.08, 0.15], [0.1, -0.1], [-0.08, -0.14]], 0.035, 0.012, 0, "UpperLeg_L", true);
  pl("glow", [0.355 * th, 0.8, 0.02], [1, 0, 0.05], Y, [[0, -0.05], [0.026, 0], [0, 0.05], [-0.026, 0]], 0.012, 0.004, 0, "UpperLeg_L", true);
  pl("gold", [0.325 * th, 0.66, 0.02], [1, 0, 0.05], Y, [[-0.09, -0.01], [0.09, -0.01], [0.09, 0.012], [-0.09, 0.012]], 0.015, 0.005, 0, "UpperLeg_L", true);
  add("black", ball([0.19, 0.58, 0.02], 0.085, hi ? 12 : 8), "UpperLeg_L", true);
  // knee guard (moves with shin)
  pl("white", [0.19, 0.58, 0.115], [0, 0.18, 1], Y, [[-0.08, 0.075], [0.08, 0.075], [0.09, -0.01], [0, -0.11], [-0.09, -0.01]], 0.07, 0.022, 0.12, "LowerLeg_L", true);
  pl("gold", [0.19, 0.58, 0.185], [0, 0.18, 1], Y, [[-0.045, 0.04], [0.045, 0.04], [0.05, -0.005], [0, -0.065], [-0.05, -0.005]], 0.022, 0.007, 0, "LowerLeg_L", true);
  add("silver", cyl([0.265, 0.58, 0.01], [0.3, 0.58, 0.01], 0.045, 0.045, N), "LowerLeg_L", true);
  add("glow", torus([0.302, 0.58, 0.01], [1, 0, 0], 0.028, 0.007, 16, 5), "LowerLeg_L", true);
  tb("white", [0.19, 0.51, 0.02], [0.19, 0.25, -0.01], [
    { t: 0, rx: 0.108 * th, rz: 0.115 * th, e: 2.5 }, { t: 0.3, rx: 0.118 * th, rz: 0.128 * th, dz: -0.012, e: 2.5 }, { t: 0.75, rx: 0.095 * th, rz: 0.1 * th, e: 2.5 }, { t: 1, rx: 0.078 * th, rz: 0.082 * th, e: 2.5 },
  ], "LowerLeg_L", { bev: 0.01 }, true);
  pl("blue", [0.19, 0.39, 0.12], [0, -0.02, 1], Y, [[-0.06, 0.14], [0.06, 0.14], [0.072, 0.0], [0.045, -0.15], [-0.045, -0.15], [-0.072, 0]], 0.03, 0.01, 0.14, "LowerLeg_L", true);
  pl("glow", [0.19, 0.4, 0.15], [0, -0.02, 1], Y, [[0, -0.06], [0.022, 0], [0, 0.06], [-0.022, 0]], 0.012, 0.004, 0, "LowerLeg_L", true);
  pl("gold", [0.19, 0.5, 0.14], [0, 0.05, 1], Y, [[-0.05, -0.01], [0, -0.04], [0.05, -0.01], [0.05, 0.01], [0, -0.02], [-0.05, 0.01]], 0.015, 0.005, 0.1, "LowerLeg_L", true);
  pl("silver", [0.19, 0.4, -0.13], [0, 0.08, -1], Y, [[-0.08, 0.1], [0.08, 0.1], [0.06, -0.12], [-0.06, -0.12]], 0.03, 0.01, 0.12, "LowerLeg_L", true);
  if (hi) for (let k = 0; k < 4; k++) pl("black", [0.19, 0.46 - k * 0.04, -0.158], [0, 0.08, -1], Y, [[-0.05, -0.006], [0.05, -0.006], [0.05, 0.006], [-0.05, 0.006]], 0.01, 0.003, 0.1, "LowerLeg_L", true);
  add("black", cyl([0.19, 0.205, -0.01], [0.19, 0.145, -0.01], 0.078, 0.074, N), legSkin, true);
  pl("white", [0.285 * th + 0.01, 0.21, -0.01], [1, 0, 0], Y, [[-0.06, 0.06], [0.06, 0.05], [0.055, -0.045], [-0.05, -0.05]], 0.025, 0.01, 0, "Foot_L", true);
  // boot
  tb("white", [0.19, 0.1, -0.1], [0.19, 0.06, 0.165], [
    { t: 0, rx: 0.08, rz: 0.062, e: 2.5 }, { t: 0.3, rx: 0.098, rz: 0.08, dz: 0.012, e: 2.5 }, { t: 0.7, rx: 0.108, rz: 0.062, dz: -0.002, e: 2.5 }, { t: 1, rx: 0.085, rz: 0.04, e: 2.5 },
  ], "Foot_L", { fwd: [0, 1, 0], bev: 0.01 }, true);
  tb("white", [0.19, 0.068, 0.15], [0.19, 0.048, 0.255], [{ t: 0, rx: 0.088, rz: 0.04, e: 2.5 }, { t: 0.5, rx: 0.098, rz: 0.036, e: 2.5 }, { t: 1, rx: 0.07, rz: 0.026, e: 2.5 }], "Toe_L", { fwd: [0, 1, 0], bev: 0.008 }, true);
  tb("black", [0.19, 0.022, -0.105], [0.19, 0.02, 0.15], [{ t: 0, rx: 0.088, rz: 0.022, e: 2.5 }, { t: 1, rx: 0.108, rz: 0.022, e: 2.5 }], "Foot_L", { fwd: [0, 1, 0], bev: 0.006 }, true);
  tb("black", [0.19, 0.02, 0.15], [0.19, 0.018, 0.26], [{ t: 0, rx: 0.108, rz: 0.02, e: 2.5 }, { t: 1, rx: 0.075, rz: 0.018, e: 2.5 }], "Toe_L", { fwd: [0, 1, 0], bev: 0.005 }, true);
  pl("silver", [0.19, 0.13, -0.098], [0, 0.1, -1], Y, [[-0.06, 0.04], [0.06, 0.04], [0.05, -0.05], [-0.05, -0.05]], 0.03, 0.01, 0, "Foot_L", true);
  pl("gold", [0.19, 0.118, 0.135], [0, 0.45, 1], Y, [[-0.07, 0.0], [0, -0.035], [0.07, 0], [0.07, 0.016], [0, -0.019], [-0.07, 0.016]], 0.016, 0.005, 0, "Foot_L", true);
  pl("blue", [0.19, 0.116, 0.06], [0, 1, 0.08], [0, 0, 1], [[-0.045, -0.06], [0.045, -0.06], [0.05, 0.08], [-0.05, 0.08]], 0.02, 0.007, 0, "Foot_L", true);

  // =============================================================== FEMALE ROBE / SKIRT (full coverage, loose A-line)
  if (fem) {
    const rTop = 0.27, rBot = 0.6, yTop = 1.2, yBot = 0.1, M = 14;
    const skirtSkin: SkinFn = (x, y) => {
      const tt = smooth(1.05, 0.45, y) * 0.62;
      const side = smooth(-0.07, 0.07, x);
      return [["Hips", 1 - tt], ["UpperLeg_L", tt * side], ["UpperLeg_R", tt * (1 - side)]];
    };
    tb("black", [0, yBot + 0.02, 0], [0, yTop, 0], [
      { t: 0, rx: rBot - 0.02, rz: rBot - 0.04, e: 2 }, { t: 1, rx: rTop - 0.02, rz: rTop - 0.03, e: 2 },
    ], skirtSkin, { N: 28, bev: 0.004, capA: false, capB: false });
    for (let k = 0; k < M; k++) {
      const th0 = (k / M) * Math.PI * 2, th1 = ((k + 1) / M) * Math.PI * 2;
      const pan = (u: number, v: number): V3 => {
        const th_ = th0 + u * (th1 - th0);
        const y = yBot + v * (yTop - yBot);
        const r = rBot + (rTop - rBot) * v + Math.sin(u * Math.PI) * (0.03 + 0.03 * (1 - v));
        return [r * Math.sin(th_), y, r * Math.cos(th_) * 0.92];
      };
      add(k % 2 ? "blue" : "white", shell(pan, hi ? 3 : 2, hi ? 5 : 3, 0.012), skirtSkin);
    }
    tb("gold", [0, yBot - 0.005, 0], [0, yBot + 0.035, 0], [{ t: 0, rx: rBot + 0.045, rz: (rBot + 0.045) * 0.92, e: 2 }, { t: 1, rx: rBot + 0.04, rz: (rBot + 0.04) * 0.92, e: 2 }], skirtSkin, { N: 28, bev: 0.004, capA: false, capB: false });
    pl("gold", [0, 0.45, 0.545], [0, 0.4, 1], Y, [[-0.16, 0.07], [0, -0.07], [0.16, 0.07], [0.16, 0.115], [0, -0.025], [-0.16, 0.115]], 0.016, 0.005, 0.5, skirtSkin);
    pl("gold", [0, 0.8, 0.43], [0, 0.35, 1], Y, [[-0.12, 0.05], [0, -0.05], [0.12, 0.05], [0.12, 0.085], [0, -0.015], [-0.12, 0.085]], 0.016, 0.005, 0.4, skirtSkin);
    tb("gold", [0, 1.17, 0], [0, 1.22, 0], [{ t: 0, rx: 0.285, rz: 0.2, e: 2.4 }, { t: 1, rx: 0.285, rz: 0.2, e: 2.4 }], "Hips", { bev: 0.006 });
    tb("blue", [0, 1.14, 0], [0, 1.18, 0], [{ t: 0, rx: 0.28, rz: 0.195, e: 2.4 }, { t: 1, rx: 0.28, rz: 0.195, e: 2.4 }], "Hips", { bev: 0.006 });
  }

  // =============================================================== CAPE / CLOAK (rigged to 3 cape bones)
  const capeKind = fem ? "long" : cls.cape;
  if (capeKind !== "none") {
    const long = capeKind === "long";
    const yB = long ? 0.1 : 0.62, yT = 1.74, WT = long ? 0.3 : 0.26, WB = long ? 0.78 : 0.34;
    const capeSkin: SkinFn = (_x, y) => {
      const c0 = 1 - smooth(1.42, 1.72, y);
      const t1 = smooth(1.3, 1.0, y), t2 = smooth(0.78, 0.46, y);
      return [["Chest", c0], ["Cape1", (1 - c0) * (1 - t1)], ["Cape2", (1 - c0) * Math.max(0, t1 - t2)], ["Cape3", (1 - c0) * t2]];
    };
    const cloak = (u: number, v: number): V3 => {
      const q = (u - 0.5) * 2;
      const W = WT + (WB - WT) * Math.pow(1 - v, 1.25);
      const y = yB + v * (yT - yB);
      const wrap = Math.pow(Math.abs(q), 2.2) * (0.2 + 0.08 * v);
      const fold = Math.sin(q * 7) * 0.018 * (1 - v);
      return [-q * W, y, -(0.215 + 0.09 * (1 - v)) + wrap * (0.6 + 0.4 * v) - fold];
    };
    add(fem ? "blue" : cls.id === "assassin" ? "black" : "blue", shell(cloak, hi ? 20 : 8, hi ? 14 : 6, 0.014), capeSkin);
    const trim = (u: number, v: number): V3 => cloak(u, v * 0.04);
    add("gold", shell(trim, hi ? 20 : 8, 2, 0.016), capeSkin);
  }

  // =============================================================== BACK MODULE (class specific)
  const bp = cls.backpack;
  if (!fem && bp === "core") {
    add("silver", cyl([0.12, 1.46, -0.27], [0.12, 1.82, -0.27], 0.045, 0.045, N), "Chest", true);
    for (let k = 0; k < 5; k++) add("black", cyl([0.12, 1.5 + k * 0.07, -0.27], [0.12, 1.52 + k * 0.07, -0.27], 0.05, 0.05, N), "Chest", true);
    add("black", cyl([0.12, 1.82, -0.27], [0.12, 1.92, -0.28], 0.04, 0.06, N), "Chest", true);
    add("glow", cyl([0, 1.62, -0.235], [0, 1.62, -0.262], 0.055, 0.055, N), "Chest");
    add("silver", torus([0, 1.62, -0.248], [0, 0, 1], 0.065, 0.012, 20, 5), "Chest");
    add("gold", ball([0, 1.62, -0.272], 0.02, 6), "Chest");
  } else if (!fem && bp === "quiver") {
    tb("silver", [0.08, 1.5, -0.25], [-0.1, 1.9, -0.3], [{ t: 0, rx: 0.07, rz: 0.06, e: 2.4 }, { t: 1, rx: 0.075, rz: 0.065, e: 2.4 }], "Chest", { bev: 0.008, fwd: [0, 0, 1] });
    for (let k = 0; k < 4; k++) add("glow", cyl([-0.1 + k * 0.025 - 0.04, 1.9, -0.3], [-0.14 + k * 0.025 - 0.04, 2.02, -0.32], 0.01, 0.01, 6), "Chest");
    add("gold", torus([0, 1.7, -0.27], [0.4, 1, 0], 0.075, 0.012, 16, 5), "Chest");
  } else if (!fem && bp === "blades") {
    for (const s of [1, -1]) add("black", tube([0.05 * s, 1.52, -0.26], [0.32 * s, 1.95, -0.26], [{ t: 0, rx: 0.025, rz: 0.012, e: 2.5 }, { t: 1, rx: 0.025, rz: 0.012, e: 2.5 }], { N: 8, bev: 0.004 }), "Chest");
    for (const s of [1, -1]) add("glow", tube([0.05 * s, 1.52, -0.275], [0.3 * s, 1.92, -0.275], [{ t: 0, rx: 0.008, rz: 0.004, e: 2.5 }, { t: 1, rx: 0.008, rz: 0.004, e: 2.5 }], { N: 6, bev: 0.002 }), "Chest");
    add("silver", cyl([0, 1.6, -0.24], [0, 1.6, -0.275], 0.05, 0.05, N), "Chest");
    add("glow", torus([0, 1.6, -0.278], [0, 0, 1], 0.035, 0.008, 16, 5), "Chest");
  } else if (bp === "medpack") {
    add("white", cyl([0, 1.5, -0.3], [0, 1.78, -0.3], 0.09, 0.09, N, 0.01), "Chest");
    add("silver", torus([0, 1.52, -0.3], [0, 1, 0], 0.09, 0.012, 20, 5), "Chest");
    add("silver", torus([0, 1.76, -0.3], [0, 1, 0], 0.09, 0.012, 20, 5), "Chest");
    pl("glow", [0, 1.64, -0.39], [0, 0, -1], Y, [[-0.015, -0.05], [0.015, -0.05], [0.015, -0.015], [0.05, -0.015], [0.05, 0.015], [0.015, 0.015], [0.015, 0.05], [-0.015, 0.05], [-0.015, 0.015], [-0.05, 0.015], [-0.05, -0.015], [-0.015, -0.015]], 0.015, 0.004, 0, "Chest");
  } else if (bp === "halo") {
    add("glow", torus([0, 1.98, -0.3], [0, 0.1, 1], 0.2, 0.012, 48, 5), "Chest");
    add("gold", torus([0, 1.98, -0.3], [0, 0.1, 1], 0.24, 0.01, 48, 5), "Chest");
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      add("silver", ball([Math.cos(a) * 0.24, 1.98 + Math.sin(a) * 0.24, -0.3], 0.018, 6), "Chest");
    }
  } else if (fem && bp === "core") {
    add("glow", cyl([0, 1.58, -0.22], [0, 1.58, -0.245], 0.05, 0.05, N), "Chest");
    add("gold", torus([0, 1.58, -0.235], [0, 0, 1], 0.062, 0.011, 20, 5), "Chest");
  }

  // =============================================================== FINALISE
  const geos = {} as Record<MatKey, THREE.BufferGeometry>;
  let tris = 0, verts = 0;
  for (const k of MAT_KEYS) {
    const list = parts[k];
    if (!list.length) {
      const e = new THREE.BufferGeometry();
      e.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
      e.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(12), 4));
      e.setAttribute("skinWeight", new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
      geos[k] = e;
      continue;
    }
    const merged = mergeGeometries(list, false)!;
    list.forEach((g) => g.dispose());
    const cre = toCreasedNormals(merged, 0.62);
    const g = mergeVertices(cre, 1e-4);
    g.computeBoundingBox();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.6);
    geos[k] = g;
    tris += g.index!.count / 3;
    verts += g.attributes.position.count;
  }
  return { geos, tris, verts, parts: partCount };
}

export { fromGeo };
