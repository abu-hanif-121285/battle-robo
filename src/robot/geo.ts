// Procedural hard-surface geometry toolkit (custom vertices + indexed triangles).
// No BoxGeometry anywhere: everything is lofted / extruded / bevelled / parametric.
import * as THREE from "three";

export type V2 = [number, number];
export type V3 = [number, number, number];

const _v = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);

/** Raw indexed triangle soup with UVs. */
export class Raw {
  p: number[] = [];
  uv: number[] = [];
  i: number[] = [];
  get count() {
    return this.p.length / 3;
  }
  get tris() {
    return this.i.length / 3;
  }
  v(x: number, y: number, z: number, u = 0, w = 0) {
    this.p.push(x, y, z);
    this.uv.push(u, w);
    return this.p.length / 3 - 1;
  }
  t(a: number, b: number, c: number) {
    this.i.push(a, b, c);
  }
  q(a: number, b: number, c: number, d: number) {
    this.i.push(a, b, c, a, c, d);
  }
  append(o: Raw) {
    const off = this.count;
    for (let k = 0; k < o.p.length; k++) this.p.push(o.p[k]);
    for (let k = 0; k < o.uv.length; k++) this.uv.push(o.uv[k]);
    for (let k = 0; k < o.i.length; k++) this.i.push(o.i[k] + off);
    return this;
  }
  /** Mirror across X=0 (flips winding so faces stay outward). */
  mirrorX(): Raw {
    const r = new Raw();
    for (let k = 0; k < this.p.length; k += 3) r.p.push(-this.p[k], this.p[k + 1], this.p[k + 2]);
    r.uv = this.uv.slice();
    for (let k = 0; k < this.i.length; k += 3) r.i.push(this.i[k], this.i[k + 2], this.i[k + 1]);
    return r;
  }
  transform(m: THREE.Matrix4) {
    const v = new THREE.Vector3();
    for (let k = 0; k < this.p.length; k += 3) {
      v.set(this.p[k], this.p[k + 1], this.p[k + 2]).applyMatrix4(m);
      this.p[k] = v.x;
      this.p[k + 1] = v.y;
      this.p[k + 2] = v.z;
    }
    return this;
  }
}

/** Local coordinate frame used to place plates in 3D. */
export class Fr {
  constructor(
    public o: THREE.Vector3,
    public x: THREE.Vector3,
    public y: THREE.Vector3,
    public z: THREE.Vector3,
  ) {}
  pt(x: number, y: number, z: number) {
    return new THREE.Vector3(
      this.o.x + this.x.x * x + this.y.x * y + this.z.x * z,
      this.o.y + this.x.y * x + this.y.y * y + this.z.y * z,
      this.o.z + this.x.z * x + this.y.z * y + this.z.z * z,
    );
  }
}

/** Frame at `o` whose local +Z is `n` (plate normal) and local +Y follows `up`. */
export function fr(o: V3, n: V3, up: V3 = [0, 1, 0]): Fr {
  const z = _v(n).normalize();
  let u = _v(up);
  let x = new THREE.Vector3().crossVectors(u, z);
  if (x.lengthSq() < 1e-6) {
    u = new THREE.Vector3(0, 0, 1);
    x = new THREE.Vector3().crossVectors(u, z);
  }
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  return new Fr(_v(o), x, y, z);
}

// ---------------------------------------------------------------- outlines
export const rectC = (w: number, h: number, c = 0.2): V2[] => {
  const a = w / 2, b = h / 2, k = Math.min(a, b) * c;
  return [[-a + k, -b], [a - k, -b], [a, -b + k], [a, b - k], [a - k, b], [-a + k, b], [-a, b - k], [-a, -b + k]];
};
export const scaleO = (o: V2[], sx: number, sy = sx): V2[] => o.map(([x, y]) => [x * sx, y * sy]);
export const moveO = (o: V2[], dx: number, dy: number): V2[] => o.map(([x, y]) => [x + dx, y + dy]);
export const mirrorO = (o: V2[]): V2[] => o.map(([x, y]) => [-x, y] as V2).reverse();
export const ngon = (n: number, r: number, rot = 0, sy = 1): V2[] =>
  Array.from({ length: n }, (_, i) => {
    const a = rot + (i / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r * sy] as V2;
  });
export const diamond = (w: number, h: number): V2[] => [[0, -h], [w, 0], [0, h], [-w, 0]];

// ---------------------------------------------------------------- plate
/** Bevelled, extruded armour plate from any 2D outline. Optional bend wraps the plate around a convex body. */
export function plate(f: Fr, outline: V2[], t = 0.03, bevel = 0.01, bend = 0, uvk = 2.5): Raw {
  const pts = outline.map((p) => new THREE.Vector2(p[0], p[1]));
  if (THREE.ShapeUtils.area(pts) < 0) pts.reverse();
  const n = pts.length;
  let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9;
  for (const p of pts) {
    mnx = Math.min(mnx, p.x); mxx = Math.max(mxx, p.x);
    mny = Math.min(mny, p.y); mxy = Math.max(mxy, p.y);
  }
  const md = Math.min(mxx - mnx, mxy - mny);
  const b = Math.max(0.0005, Math.min(bevel, md * 0.28, t * 0.95));
  const bd = Math.min(b, t * 0.55);
  const ins = pts.map((p, i) => {
    const pr = pts[(i + n - 1) % n], nx = pts[(i + 1) % n];
    const e0 = p.clone().sub(pr).normalize(), e1 = nx.clone().sub(p).normalize();
    const n0 = new THREE.Vector2(-e0.y, e0.x), n1 = new THREE.Vector2(-e1.y, e1.x);
    const m = n0.clone().add(n1);
    if (m.lengthSq() < 1e-8) m.copy(n1);
    m.normalize();
    const k = b / Math.max(0.4, m.dot(n1));
    return p.clone().add(m.multiplyScalar(k));
  });
  const r = new Raw();
  const place = (x: number, y: number, z: number) => {
    let X = x, Z = z;
    if (bend) {
      const a = x / bend, rr = bend + z;
      X = rr * Math.sin(a);
      Z = rr * Math.cos(a) - bend;
    }
    const w = f.pt(X, y, Z);
    return r.v(w.x, w.y, w.z, x * uvk, y * uvk);
  };
  const r0 = pts.map((p) => place(p.x, p.y, 0));
  const r1 = pts.map((p) => place(p.x, p.y, t - bd));
  const r2 = ins.map((p) => place(p.x, p.y, t));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    r.q(r0[i], r0[j], r1[j], r1[i]);
    r.q(r1[i], r1[j], r2[j], r2[i]);
  }
  const tri = THREE.ShapeUtils.triangulateShape(ins, []);
  for (const [a, bb, c] of tri) {
    const ar = (ins[bb].x - ins[a].x) * (ins[c].y - ins[a].y) - (ins[bb].y - ins[a].y) * (ins[c].x - ins[a].x);
    if (ar > 0) {
      r.t(r2[a], r2[bb], r2[c]);
      r.t(r0[a], r0[c], r0[bb]);
    } else {
      r.t(r2[a], r2[c], r2[bb]);
      r.t(r0[a], r0[bb], r0[c]);
    }
  }
  return r;
}

// ---------------------------------------------------------------- tube / loft
export interface Sec {
  t: number; // 0..1 along p0->p1
  rx: number; // half-extent along "side"
  rz: number; // half-extent along "forward"
  e?: number; // super-ellipse exponent (2 = ellipse, 4 = rounded box)
  dx?: number; // lateral offset
  dz?: number; // forward offset
  ridge?: number; // V-keel on front face
  back?: number; // flatten / pinch rear (0..1)
}
export interface TubeOpts {
  N?: number;
  fwd?: V3;
  bev?: number;
  capA?: boolean;
  capB?: boolean;
  uvk?: number;
}

/** Super-elliptic loft between two points. Produces rounded hard-surface limbs / armour shells. */
export function tube(p0: V3, p1: V3, secsIn: Sec[], o: TubeOpts = {}): Raw {
  const N = o.N ?? 20, uvk = o.uvk ?? 2.5;
  const P0 = _v(p0), P1 = _v(p1);
  const a = P1.clone().sub(P0);
  const L = a.length();
  a.normalize();
  const f = _v(o.fwd ?? [0, 0, 1]);
  const fwd = f.clone().sub(a.clone().multiplyScalar(f.dot(a)));
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 1, 0).sub(a.clone().multiplyScalar(a.y));
  fwd.normalize();
  const side = new THREE.Vector3().crossVectors(fwd, a).normalize();
  if (side.x < -1e-4) side.negate();
  const std = new THREE.Vector3().crossVectors(side, a).dot(fwd) > 0;

  let S = secsIn.slice().sort((x, y) => x.t - y.t);
  if (o.bev && o.bev > 0) {
    const bt = o.bev / L, first = S[0], last = S[S.length - 1];
    const mk = (s: Sec, t: number, k: number): Sec => ({ ...s, t, rx: s.rx * k, rz: s.rz * k, ridge: (s.ridge ?? 0) * k });
    S = [mk(first, first.t, 0.8), mk(first, first.t + bt, 1), ...S.slice(1, -1), mk(last, last.t - bt, 1), mk(last, last.t, 0.8)];
  }
  const r = new Raw();
  const ring: number[][] = [];
  let vAcc = 0, prevC: THREE.Vector3 | null = null;
  for (const s of S) {
    const c = P0.clone().add(a.clone().multiplyScalar(s.t * L)).add(side.clone().multiplyScalar(s.dx ?? 0)).add(fwd.clone().multiplyScalar(s.dz ?? 0));
    if (prevC) vAcc += c.distanceTo(prevC);
    prevC = c;
    const e = 2 / (s.e ?? 2.4);
    const circ = 2 * Math.PI * Math.sqrt((s.rx * s.rx + s.rz * s.rz) / 2);
    const row: number[] = [];
    for (let i = 0; i <= N; i++) {
      const th = (i / N) * Math.PI * 2;
      const cs = Math.cos(th), sn = Math.sin(th);
      let x = s.rx * Math.sign(cs) * Math.pow(Math.abs(cs), e);
      let z = s.rz * Math.sign(sn) * Math.pow(Math.abs(sn), e);
      if (s.ridge && z > 0) z += s.ridge * Math.max(0, 1 - Math.abs(x) / Math.max(1e-5, s.rx));
      if (s.back && z < 0) z *= 1 - s.back;
      const w = c.clone().add(side.clone().multiplyScalar(x)).add(fwd.clone().multiplyScalar(z));
      row.push(r.v(w.x, w.y, w.z, (i / N) * circ * uvk, vAcc * uvk));
    }
    ring.push(row);
  }
  for (let j = 0; j < ring.length - 1; j++) {
    for (let i = 0; i < N; i++) {
      const A = ring[j][i], B = ring[j][i + 1], C = ring[j + 1][i + 1], D = ring[j + 1][i];
      if (std) { r.t(A, C, B); r.t(A, D, C); } else { r.t(A, B, C); r.t(A, C, D); }
    }
  }
  const cap = (rowIdx: number, atEnd: boolean) => {
    const row = ring[rowIdx];
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < N; i++) { cx += r.p[row[i] * 3]; cy += r.p[row[i] * 3 + 1]; cz += r.p[row[i] * 3 + 2]; }
    const ci = r.v(cx / N, cy / N, cz / N, 0, 0);
    for (let i = 0; i < N; i++) {
      const cwA = !atEnd; // standard orientation: capA uses (c,i,i+1)
      if (cwA === std) r.t(ci, row[i], row[i + 1]); else r.t(ci, row[i + 1], row[i]);
    }
  };
  if (o.capA !== false) cap(0, false);
  if (o.capB !== false) cap(ring.length - 1, true);
  return r;
}

export const cyl = (p0: V3, p1: V3, r0: number, r1 = r0, N = 10, bev = 0): Raw =>
  tube(p0, p1, [{ t: 0, rx: r0, rz: r0, e: 2 }, { t: 1, rx: r1, rz: r1, e: 2 }], { N, bev, fwd: Math.abs(p1[1] - p0[1]) > Math.abs(p1[2] - p0[2]) ? [0, 0, 1] : [0, 1, 0] });

// ---------------------------------------------------------------- parametric shell
/** Thick parametric surface (cloaks, skirt gores, hood shells). */
export function shell(fn: (u: number, v: number) => V3, nu: number, nv: number, th: number, o: { wrapU?: boolean; uvk?: number } = {}): Raw {
  const r = new Raw(), uvk = o.uvk ?? 2.5;
  const P: THREE.Vector3[][] = [];
  for (let i = 0; i <= nu; i++) {
    const row: THREE.Vector3[] = [];
    for (let j = 0; j <= nv; j++) row.push(_v(fn(i / nu, j / nv)));
    P.push(row);
  }
  const lenU = P[0].length ? P.reduce((s, _row, i) => (i ? s + P[i][Math.floor(nv / 2)].distanceTo(P[i - 1][Math.floor(nv / 2)]) : 0), 0) : 1;
  const lenV = P[0].reduce((s, p, j) => (j ? s + p.distanceTo(P[0][j - 1]) : 0), 0);
  const oid: number[][] = [], iid: number[][] = [];
  for (let i = 0; i <= nu; i++) {
    const ro: number[] = [], ri: number[] = [];
    for (let j = 0; j <= nv; j++) {
      const du = P[Math.min(i + 1, nu)][j].clone().sub(P[Math.max(i - 1, 0)][j]);
      const dv = P[i][Math.min(j + 1, nv)].clone().sub(P[i][Math.max(j - 1, 0)]);
      const N = new THREE.Vector3().crossVectors(du, dv).normalize();
      const p = P[i][j], q = p.clone().sub(N.multiplyScalar(th));
      ro.push(r.v(p.x, p.y, p.z, (i / nu) * lenU * uvk, (j / nv) * lenV * uvk));
      ri.push(r.v(q.x, q.y, q.z, (i / nu) * lenU * uvk, (j / nv) * lenV * uvk));
    }
    oid.push(ro); iid.push(ri);
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      r.q(oid[i][j], oid[i + 1][j], oid[i + 1][j + 1], oid[i][j + 1]);
      r.q(iid[i][j], iid[i][j + 1], iid[i + 1][j + 1], iid[i + 1][j]);
    }
  }
  const wall = (a0: number, a1: number, b0: number, b1: number) => {
    r.q(a0, a1, b1, b0);
    r.q(a0, b0, b1, a1);
  };
  for (let i = 0; i < nu; i++) {
    wall(oid[i][0], oid[i + 1][0], iid[i][0], iid[i + 1][0]);
    wall(oid[i][nv], oid[i + 1][nv], iid[i][nv], iid[i + 1][nv]);
  }
  if (!o.wrapU) {
    for (let j = 0; j < nv; j++) {
      wall(oid[0][j], oid[0][j + 1], iid[0][j], iid[0][j + 1]);
      wall(oid[nu][j], oid[nu][j + 1], iid[nu][j], iid[nu][j + 1]);
    }
  }
  return r;
}

/** Small primitives (bolts, joint bushings, orbs) converted into Raw. */
export function fromGeo(g: THREE.BufferGeometry, m: THREE.Matrix4): Raw {
  const r = new Raw();
  const pos = g.attributes.position, uv = g.attributes.uv;
  const v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k).applyMatrix4(m);
    r.v(v.x, v.y, v.z, uv ? uv.getX(k) : 0, uv ? uv.getY(k) : 0);
  }
  if (g.index) for (let k = 0; k < g.index.count; k++) r.i.push(g.index.getX(k));
  else for (let k = 0; k < pos.count; k++) r.i.push(k);
  g.dispose();
  return r;
}
export const ball = (c: V3, r: number, seg = 10, sy = 1): Raw => {
  const m = new THREE.Matrix4().compose(_v(c), new THREE.Quaternion(), new THREE.Vector3(1, sy, 1));
  return fromGeo(new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.7))), m);
};
/** Torus ring oriented so its axis points along `axis`. */
export const ring = (c: V3, axis: V3, R: number, r: number, seg = 18, tube_ = 6): Raw => {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), _v(axis).normalize());
  return fromGeo(new THREE.TorusGeometry(R, r, tube_, seg), new THREE.Matrix4().compose(_v(c), q, new THREE.Vector3(1, 1, 1)));
};

// ---------------------------------------------------------------- finalise
export interface SkinPart {
  raw: Raw;
  /** returns [[boneIndex, weight], ...] for a vertex */
  skin: (x: number, y: number, z: number) => Array<[number, number]>;
}

/** Converts Raw -> BufferGeometry with skinIndex / skinWeight attributes. */
export function toGeometry(raw: Raw, skin: SkinPart["skin"]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const n = raw.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    let w = skin(raw.p[k * 3], raw.p[k * 3 + 1], raw.p[k * 3 + 2]);
    if (w.length > 4) w = w.sort((a, b) => b[1] - a[1]).slice(0, 4);
    let s = 0;
    for (const e of w) s += e[1];
    if (s <= 0) { w = [[0, 1]]; s = 1; }
    for (let q = 0; q < w.length; q++) {
      si[k * 4 + q] = w[q][0];
      sw[k * 4 + q] = w[q][1] / s;
    }
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(raw.p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(raw.uv, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(raw.i);
  return g;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
