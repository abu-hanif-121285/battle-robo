// Procedural 3D weapons (custom geometry, PBR + additive energy glow), mounted on hand / forearm bones.
import * as THREE from "three";
import { mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Raw, V2, V3, fr, plate, tube, cyl, ball, ring, shell } from "./geo";
import type { MatKey, MatSet, Quality } from "./materials";
import type { WeaponId } from "./classes";

export interface MountInfo {
  hand: "R" | "L" | "both";
  rot: V3;
  pos: V3;
  tip: V3;
}
const H = Math.PI / 2;
export const WEAPON_MOUNT: Record<WeaponId, MountInfo> = {
  sword: { hand: "R", rot: [H, 0, 0], pos: [0, 0, 0], tip: [0, 1.17, 0] },
  rifle: { hand: "R", rot: [0, 0, Math.PI], pos: [0, 0, 0], tip: [0, 0.98, 0.06] },
  bow: { hand: "L", rot: [H, 0, 0], pos: [0, 0, 0], tip: [0, 0, 0.14] },
  dual: { hand: "both", rot: [H, 0, 0], pos: [0, 0, 0], tip: [0, 0.65, 0] },
  cannon: { hand: "R", rot: [0, 0, Math.PI], pos: [0, 0, 0], tip: [0, 1.15, 0.06] },
  shield: { hand: "L", rot: [0, 0, 0], pos: [0.085, -0.12, 0.08], tip: [0, 0, 0.1] },
  staff: { hand: "R", rot: [H, 0, 0], pos: [0, 0, 0], tip: [0, 1.1, 0] },
};

function geoFrom(r: Raw): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(r.p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(r.uv, 2));
  g.setIndex(r.i);
  return mergeVertices(toCreasedNormals(g, 0.62), 1e-4);
}

class Builder {
  g = new THREE.Group();
  buckets = new Map<THREE.Material, Raw>();
  add(m: THREE.Material, r: Raw) {
    let b = this.buckets.get(m);
    if (!b) this.buckets.set(m, (b = new Raw()));
    b.append(r);
  }
  done() {
    for (const [m, r] of this.buckets) {
      const mesh = new THREE.Mesh(geoFrom(r), m);
      mesh.castShadow = true;
      this.g.add(mesh);
    }
    return this.g;
  }
}

const Z: V3 = [0, 0, 1];
const poly = (...p: V2[]): V2[] => p;

export function buildWeapon(id: WeaponId, mats: MatSet, glowHex: number, quality: Quality): THREE.Group {
  const B = new Builder();
  const N = quality === "low" ? 8 : 14;
  const M = (k: MatKey) => mats[k];
  const halo = (op: number) => new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const haloA = halo(0.35), haloB = halo(0.16);
  const pl = (m: THREE.Material, o: V3, n: V3, up: V3, out: V2[], t: number, b: number, bend = 0) => B.add(m, plate(fr(o, n, up), out, t, b, bend));
  const blade = (len: number, w: number, y0: number, tipLen: number, zc = 0) => {
    const o = poly([-w, 0], [w, 0], [w * 1.12, len], [0, len + tipLen], [-w * 1.12, len]);
    pl(M("glow"), [0, y0, zc - 0.007], Z, [0, 1, 0], o, 0.014, 0.004);
    const wide = (k: number) => poly([-w * k, -0.01], [w * k, -0.01], [w * k * 1.1, len + 0.01], [0, len + tipLen + 0.04 * k], [-w * k * 1.1, len + 0.01]);
    pl(haloA, [0, y0, zc - 0.02], Z, [0, 1, 0], wide(1.9), 0.04, 0.012);
    pl(haloB, [0, y0, zc - 0.03], Z, [0, 1, 0], wide(3), 0.06, 0.02);
  };

  if (id === "sword") {
    B.add(M("black"), tube([0, -0.12, 0], [0, 0.1, 0], [{ t: 0, rx: 0.022, rz: 0.022, e: 2 }, { t: 0.5, rx: 0.026, rz: 0.026, e: 2 }, { t: 1, rx: 0.022, rz: 0.022, e: 2 }], { N, bev: 0.004 }));
    for (let k = 0; k < 4; k++) B.add(M("silver"), ring([0, -0.09 + k * 0.045, 0], [0, 1, 0], 0.026, 0.004, 12, 4));
    B.add(M("gold"), ball([0, -0.14, 0], 0.034, N));
    pl(M("gold"), [0, 0.1, -0.015], Z, [0, 1, 0], poly([-0.2, 0.05], [-0.13, -0.012], [-0.03, -0.028], [0.03, -0.028], [0.13, -0.012], [0.2, 0.05], [0.12, 0.016], [0.045, 0.034], [-0.045, 0.034], [-0.12, 0.016]), 0.03, 0.008);
    pl(M("white"), [0, 0.112, -0.02], Z, [0, 1, 0], poly([-0.05, -0.02], [0.05, -0.02], [0.04, 0.05], [-0.04, 0.05]), 0.04, 0.01);
    pl(M("blue"), [0, 0.125, 0.0], Z, [0, 1, 0], poly([-0.02, 0], [0.02, 0], [0, 0.03]), 0.03, 0.005);
    B.add(M("silver"), tube([0, 0.115, 0], [0, 0.26, 0], [{ t: 0, rx: 0.042, rz: 0.018, e: 3 }, { t: 1, rx: 0.036, rz: 0.012, e: 3 }], { N: 10, bev: 0.004 }));
    blade(1.0, 0.034, 0.16, 0.06);
  } else if (id === "dual") {
    B.add(M("black"), tube([0, -0.1, 0], [0, 0.08, 0], [{ t: 0, rx: 0.02, rz: 0.02, e: 2 }, { t: 1, rx: 0.02, rz: 0.02, e: 2 }], { N, bev: 0.004 }));
    B.add(M("silver"), ball([0, -0.115, 0], 0.028, 10));
    pl(M("gold"), [0, 0.085, -0.012], Z, [0, 1, 0], poly([-0.1, 0.0], [-0.04, -0.022], [0.04, -0.022], [0.1, 0.0], [0.04, 0.014], [-0.04, 0.014]), 0.024, 0.006);
    const o = poly([-0.03, 0], [0.03, 0], [0.04, 0.35], [0.012, 0.6], [-0.01, 0.55], [-0.04, 0.3]);
    pl(M("glow"), [0, 0.1, -0.007], Z, [0, 1, 0], o, 0.014, 0.004);
    pl(haloA, [0, 0.095, -0.02], Z, [0, 1, 0], poly([-0.06, 0], [0.06, 0], [0.075, 0.37], [0.02, 0.66], [-0.02, 0.58], [-0.08, 0.3]), 0.04, 0.012);
    pl(haloB, [0, 0.09, -0.03], Z, [0, 1, 0], poly([-0.1, 0], [0.1, 0], [0.12, 0.4], [0.03, 0.72], [-0.03, 0.62], [-0.13, 0.3]), 0.06, 0.02);
  } else if (id === "rifle" || id === "cannon") {
    const big = id === "cannon";
    const k = big ? 1.5 : 1;
    B.add(M("white"), tube([0, -0.13, 0.05], [0, 0.4, 0.05], [{ t: 0, rx: 0.036 * k, rz: 0.05 * k, e: 3 }, { t: 0.5, rx: 0.044 * k, rz: 0.06 * k, e: 3 }, { t: 1, rx: 0.036 * k, rz: 0.05 * k, e: 3 }], { N, bev: 0.01, fwd: Z }));
    B.add(M("silver"), tube([0, 0.4, 0.06], [0, big ? 1.0 : 0.85, 0.06], [{ t: 0, rx: 0.026 * k, rz: 0.026 * k, e: 2 }, { t: 1, rx: 0.02 * k, rz: 0.02 * k, e: 2 }], { N, bev: 0.004, fwd: Z }));
    for (let i = 0; i < 3; i++) B.add(M("gold"), ring([0, 0.5 + i * (big ? 0.15 : 0.1), 0.06], [0, 1, 0], 0.03 * k, 0.007, 14, 4));
    const mz = big ? 1.04 : 0.88;
    B.add(M("black"), tube([0, mz - 0.04, 0.06], [0, mz + (big ? 0.1 : 0.06), 0.06], [{ t: 0, rx: 0.034 * k, rz: 0.034 * k, e: 2 }, { t: 1, rx: 0.04 * k, rz: 0.04 * k, e: 2 }], { N, bev: 0.004, fwd: Z }));
    B.add(M("glow"), ring([0, mz + 0.005, 0.06], [0, 1, 0], 0.036 * k, 0.008, 14, 4));
    B.add(M("black"), tube([0, 0.02, 0.0], [0, -0.04, -0.14], [{ t: 0, rx: 0.026, rz: 0.03, e: 3 }, { t: 1, rx: 0.028, rz: 0.03, e: 3 }], { N: 10, bev: 0.004, fwd: [0, 1, 0] }));
    B.add(M("gold"), tube([0, -0.13, 0.04], [0, -0.33, 0.0], [{ t: 0, rx: 0.03, rz: 0.04, e: 3 }, { t: 1, rx: 0.03, rz: 0.06, e: 3 }], { N: 10, bev: 0.006, fwd: Z }));
    B.add(M("glow"), tube([0.047 * k, 0.1, 0.05], [0.047 * k, 0.34, 0.05], [{ t: 0, rx: 0.01, rz: 0.03, e: 3 }, { t: 1, rx: 0.01, rz: 0.03, e: 3 }], { N: 8, bev: 0.003, fwd: Z }));
    B.add(M("glow"), tube([-0.047 * k, 0.1, 0.05], [-0.047 * k, 0.34, 0.05], [{ t: 0, rx: 0.01, rz: 0.03, e: 3 }, { t: 1, rx: 0.01, rz: 0.03, e: 3 }], { N: 8, bev: 0.003, fwd: Z }));
    pl(M("blue"), [0, 0.14, 0.108 * k], Z, [0, 1, 0], poly([-0.025, -0.2], [0.025, -0.2], [0.028, 0.2], [-0.028, 0.2]), 0.02, 0.006);
    if (!big) {
      B.add(M("black"), cyl([0, 0.08, 0.13], [0, 0.3, 0.13], 0.02, 0.02, N));
      B.add(M("glow"), cyl([0, 0.3, 0.13], [0, 0.31, 0.13], 0.017, 0.017, N));
    } else {
      B.add(M("black"), cyl([-0.09, 0.12, 0.0], [0.09, 0.12, 0.0], 0.06, 0.06, N, 0.008));
      B.add(M("glow"), cyl([-0.092, 0.12, 0.0], [0.092, 0.12, 0.0], 0.04, 0.04, N));
      for (let i = 0; i < 3; i++) pl(M("black"), [0.05, 0.48 + i * 0.07, 0.06], [1, 0, 0], [0, 1, 0], poly([-0.02, -0.012], [0.02, -0.012], [0.02, 0.012], [-0.02, 0.012]), 0.03, 0.006);
    }
  } else if (id === "bow") {
    const pts: V3[] = [];
    const S = 14;
    for (let i = 0; i <= S; i++) {
      const s = (i / S) * 2 - 1;
      pts.push([0, s * 0.66, 0.15 * (1 - s * s) - 0.02 * Math.abs(s)]);
    }
    for (let i = 0; i < S; i++) {
      const s0 = Math.abs((i / S) * 2 - 1), s1 = Math.abs(((i + 1) / S) * 2 - 1);
      const r0 = 0.03 * (1 - 0.6 * s0) + 0.004, r1 = 0.03 * (1 - 0.6 * s1) + 0.004;
      const mat = Math.abs(((i + 0.5) / S) * 2 - 1) > 0.78 ? M("gold") : Math.abs(((i + 0.5) / S) * 2 - 1) < 0.14 ? M("black") : i % 3 === 0 ? M("blue") : M("white");
      B.add(mat, tube(pts[i], pts[i + 1], [{ t: 0, rx: r0, rz: r0 * 1.25, e: 2.4 }, { t: 1, rx: r1, rz: r1 * 1.25, e: 2.4 }], { N: 8, bev: 0, fwd: Z }));
    }
    B.add(M("glow"), tube(pts[0], pts[S], [{ t: 0, rx: 0.004, rz: 0.004, e: 2 }, { t: 1, rx: 0.004, rz: 0.004, e: 2 }], { N: 6, bev: 0, fwd: [1, 0, 0] }));
    B.add(haloA, tube(pts[0], pts[S], [{ t: 0, rx: 0.012, rz: 0.012, e: 2 }, { t: 1, rx: 0.012, rz: 0.012, e: 2 }], { N: 6, bev: 0, fwd: [1, 0, 0] }));
    B.add(M("gold"), tube([0, -0.07, 0.14], [0, 0.07, 0.14], [{ t: 0, rx: 0.026, rz: 0.03, e: 2.4 }, { t: 1, rx: 0.026, rz: 0.03, e: 2.4 }], { N: 10, bev: 0.004, fwd: Z }));
    B.add(M("glow"), ball([0, 0.1, 0.145], 0.014, 8));
  } else if (id === "shield") {
    const out: V2[] = poly([0, 0.34], [0.17, 0.26], [0.22, 0.02], [0.15, -0.2], [0, -0.36], [-0.15, -0.2], [-0.22, 0.02], [-0.17, 0.26]);
    const sc = (k: number) => out.map(([x, y]) => [x * k, y * k] as V2);
    pl(M("gold"), [0, 0, 0.0], Z, [0, 1, 0], sc(1.08), 0.03, 0.01, 0.55);
    pl(M("white"), [0, 0, 0.02], Z, [0, 1, 0], sc(0.97), 0.045, 0.016, 0.55);
    pl(M("blue"), [0, 0, 0.055], Z, [0, 1, 0], sc(0.74), 0.03, 0.012, 0.55);
    pl(M("gold"), [0, 0, 0.082], Z, [0, 1, 0], sc(0.5), 0.016, 0.006, 0.55);
    pl(M("glow"), [0, 0, 0.095], Z, [0, 1, 0], poly([-0.02, -0.12], [0.02, -0.12], [0.02, -0.02], [0.08, -0.02], [0.08, 0.02], [0.02, 0.02], [0.02, 0.13], [-0.02, 0.13], [-0.02, 0.02], [-0.08, 0.02], [-0.08, -0.02], [-0.02, -0.02]), 0.016, 0.005, 0.5);
    pl(haloA, [0, 0, 0.1], Z, [0, 1, 0], sc(1.18), 0.006, 0.002, 0.55);
    B.add(M("silver"), cyl([0.0, -0.04, -0.04], [0.0, 0.1, -0.04], 0.02, 0.02, 10));
    B.add(M("black"), tube([0, 0.2, -0.01], [0, -0.2, -0.01], [{ t: 0, rx: 0.03, rz: 0.03 }, { t: 1, rx: 0.03, rz: 0.03 }], { N: 8, bev: 0.004 }));
  } else {
    // arcane staff
    B.add(M("black"), tube([0, -0.62, 0], [0, 0.95, 0], [{ t: 0, rx: 0.018, rz: 0.018, e: 2 }, { t: 1, rx: 0.02, rz: 0.02, e: 2 }], { N: 10, bev: 0.004 }));
    for (const y of [-0.5, -0.1, 0.16, 0.6]) B.add(M("gold"), ring([0, y, 0], [0, 1, 0], 0.024, 0.007, 12, 4));
    B.add(M("silver"), tube([0, 0.9, 0], [0, 1.0, 0], [{ t: 0, rx: 0.03, rz: 0.03, e: 2 }, { t: 1, rx: 0.05, rz: 0.05, e: 2 }], { N: 10, bev: 0.004 }));
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const p = (r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
      B.add(M("gold"), tube(p(0.05, 1.0), p(0.075, 1.2), [{ t: 0, rx: 0.014, rz: 0.01, e: 2.4 }, { t: 1, rx: 0.004, rz: 0.004, e: 2 }], { N: 6, bev: 0, fwd: [0, 1, 0] }));
    }
    B.add(M("glow"), ball([0, 1.12, 0], 0.075, 14));
    B.add(haloA, ball([0, 1.12, 0], 0.11, 12));
    B.add(M("glow"), ring([0, 1.12, 0], [0.4, 1, 0.2], 0.13, 0.006, 32, 4));
    B.add(M("silver"), tube([0, -0.62, 0], [0, -0.7, 0], [{ t: 0, rx: 0.018, rz: 0.018, e: 2 }, { t: 1, rx: 0.002, rz: 0.002, e: 2 }], { N: 8, bev: 0 }));
    void shell;
  }
  const g = B.done();
  const tipInfo = WEAPON_MOUNT[id].tip;
  const tip = new THREE.Object3D();
  tip.name = "tip";
  tip.position.set(...tipInfo);
  g.add(tip);
  g.userData.tip = tip;
  g.name = `Weapon_${id}`;
  return g;
}
