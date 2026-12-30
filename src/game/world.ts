// Open world: biome terrain with procedural detail textures + normal map, instanced scenery,
// swaying grass, craters, battlefield debris, reflective pond, sky with FBM clouds, distant mountains, circle colliders.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Quality } from "../robot/materials";
import { groundTextures, grassTexture, scorchTexture, smokeTexture } from "./textures";

export type ZoneId = "city" | "grass" | "forest" | "desert" | "frozen" | "mountain" | "abyss";
export interface Zone { id: ZoneId; name: string; cx: number; cz: number; r: number; color: number; col2: number }
export const HALF = 190;
export const ZONES: Zone[] = [
  { id: "city", name: "Eternal City", cx: 0, cz: 0, r: 52, color: 0x56698a, col2: 0x6a7ea0 },
  { id: "forest", name: "Shadow Forest", cx: -95, cz: 85, r: 80, color: 0x1f4a3e, col2: 0x2a5d4a },
  { id: "desert", name: "Crystal Desert", cx: 115, cz: 30, r: 80, color: 0xd2a670, col2: 0xe0b98a },
  { id: "frozen", name: "Frozen Kingdom", cx: -100, cz: -100, r: 80, color: 0xdde9f5, col2: 0xb9d4ee },
  { id: "mountain", name: "Dragon Mountain", cx: 100, cz: -105, r: 80, color: 0x5d4a48, col2: 0x7a5a50 },
  { id: "abyss", name: "Dark Abyss", cx: 15, cz: 140, r: 70, color: 0x3d2c52, col2: 0x4d3a66 },
];
const GRASS: Zone = { id: "grass", name: "Aether Plains", cx: 0, cz: 0, r: 0, color: 0x4d8a3c, col2: 0x6aa04a };

export function zoneAt(x: number, z: number): Zone {
  if (Math.hypot(x, z) < 52) return ZONES[0];
  let best: Zone | null = null, bd = 1e9;
  for (let i = 1; i < ZONES.length; i++) {
    const d = Math.hypot(x - ZONES[i].cx, z - ZONES[i].cz);
    if (d < ZONES[i].r && d < bd) { bd = d; best = ZONES[i]; }
  }
  return best ?? GRASS;
}

// ---- deterministic noise
function hash2(x: number, z: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function heightAt(x: number, z: number): number {
  let h = (noise(x * 0.018, z * 0.018) - 0.5) * 9 + (noise(x * 0.06, z * 0.06) - 0.5) * 2.2 + (noise(x * 0.17, z * 0.17) - 0.5) * 0.5;
  const mt = ZONES[4], dm = Math.hypot(x - mt.cx, z - mt.cz);
  h += (1 - sm(10, 85, dm)) * 26 * (0.6 + noise(x * 0.04, z * 0.04));
  const fr = ZONES[3], df = Math.hypot(x - fr.cx, z - fr.cz);
  h += (1 - sm(20, 85, df)) * 7 * noise(x * 0.03, z * 0.03);
  const ds = ZONES[2], dd = Math.hypot(x - ds.cx, z - ds.cz);
  h += (1 - sm(10, 80, dd)) * Math.sin(x * 0.09 + z * 0.05) * 2.2;
  const ab = ZONES[5], da = Math.hypot(x - ab.cx, z - ab.cz);
  h -= (1 - sm(0, 60, da)) * 6;
  const r = Math.hypot(x, z);
  const flat = sm(46, 72, r);
  return h * flat + 1.2 * (1 - flat);
}

// ---- colliders
export interface Col { x: number; z: number; r: number }
const CELL = 12;
let grid = new Map<number, Col[]>();
export const colliders: Col[] = [];
const gk = (cx: number, cz: number) => cx * 4096 + cz;
export function addCollider(c: Col) {
  colliders.push(c);
  const x0 = Math.floor((c.x - c.r) / CELL), x1 = Math.floor((c.x + c.r) / CELL), z0 = Math.floor((c.z - c.r) / CELL), z1 = Math.floor((c.z + c.r) / CELL);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const k = gk(i + 100, j + 100); const l = grid.get(k); if (l) l.push(c); else grid.set(k, [c]); }
}
/** push a circle out of every overlapping collider; returns true if it collided */
export function resolveCollision(p: { x: number; z: number }, rad: number): boolean {
  let hit = false;
  const cx = Math.floor(p.x / CELL) + 100, cz = Math.floor(p.z / CELL) + 100;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const l = grid.get(gk(cx + i, cz + j));
    if (!l) continue;
    for (const c of l) {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad;
      if (d < m) { const k = d < 1e-4 ? 1 : (m - d) / d; p.x += (d < 1e-4 ? 1 : dx) * k; p.z += (d < 1e-4 ? 0 : dz) * k; hit = true; }
    }
  }
  p.x = Math.max(-HALF, Math.min(HALF, p.x));
  p.z = Math.max(-HALF, Math.min(HALF, p.z));
  return hit;
}

export interface Camp { x: number; z: number; zone: ZoneId; level: number }
export interface World {
  group: THREE.Group;
  camps: Camp[];
  sky: THREE.Mesh;
  beacon: THREE.Mesh;
  update(t: number): void;
}

type Pl = { x: number; y: number; z: number; sx: number; sy: number; ry: number; color: number };

/** Noise-displaced faceted geometry (rocks, canopies) for a less primitive look. */
function displaced(geo: THREE.BufferGeometry, seed: number, amt: number, flatY: number) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.cos(v.y * 2.7 + seed * 1.3) * Math.sin(v.z * 3.7 + seed * 0.7);
    const s = 1 + n * amt;
    pos.setXYZ(i, v.x * s, v.y * s * flatY, v.z * s);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createWorld(q: Quality): World {
  grid = new Map();
  colliders.length = 0;
  const group = new THREE.Group();
  const uTime = { value: 0 };
  const rnd = (() => { let s = 1337; return () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967295; })();
  const dens = q === "low" ? 0.45 : q === "medium" ? 0.75 : 1;
  const dummy = new THREE.Object3D();

  // ---- terrain with procedural detail + normal map
  const seg = q === "low" ? 110 : q === "medium" ? 160 : 210;
  const geo = new THREE.PlaneGeometry(HALF * 2 + 20, HALF * 2 + 20, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), c2 = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const zn = zoneAt(x, z);
    c.setHex(zn.color);
    c2.setHex(zn.col2);
    const n = noise(x * 0.1, z * 0.1);
    c.lerp(c2, n);
    const zb = zoneAt(x + 14, z + 9);
    if (zb.id !== zn.id) c.lerp(new THREE.Color(zb.color), 0.35);
    const hh = Math.max(0, h) / 30;
    if (zn.id === "mountain") c.lerp(new THREE.Color(0xe8ecf2), Math.max(0, hh - 0.55) * 2);
    c.multiplyScalar(0.88 + 0.24 * noise(x * 0.4, z * 0.4));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const gt = groundTextures(512, 7);
  gt.map.repeat.set(56, 56);
  gt.normal.repeat.set(56, 56);
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: gt.map, normalMap: gt.normal, normalScale: new THREE.Vector2(0.5, 0.5), vertexColors: true, roughness: 0.95, metalness: 0 }));
  ground.receiveShadow = true;
  group.add(ground);

  // ---- sky with FBM clouds + sun
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: new THREE.Vector3(-0.5, 0.65, 0.45).normalize() }, uTime },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: `
      varying vec3 vP; uniform vec3 sun; uniform float uTime;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
      void main(){
        vec3 d = normalize(vP);
        float h = max(d.y, 0.0);
        vec3 top = vec3(0.13,0.38,0.82);
        vec3 hor = vec3(0.78,0.88,0.99);
        vec3 col = mix(hor, top, pow(h, 0.5));
        float s = max(dot(d, sun), 0.0);
        col += vec3(1.0,0.85,0.55)*pow(s, 350.0)*4.0 + vec3(1.0,0.8,0.5)*pow(s, 10.0)*0.22;
        if (d.y > 0.01) {
          vec2 uv = d.xz / (d.y + 0.18);
          float cl = fbm(uv*1.4 + vec2(uTime*0.008, 0.0));
          float cov = smoothstep(0.52, 0.78, cl);
          float shade = smoothstep(0.35, 0.75, fbm(uv*1.4 + 0.35 + vec2(uTime*0.008, 0.0)));
          vec3 cloudCol = mix(vec3(0.92,0.95,1.0), vec3(0.55,0.62,0.75), shade*0.6);
          col = mix(col, cloudCol, cov * smoothstep(0.0, 0.12, d.y) * 0.9);
        }
        if (d.y < 0.0) col = mix(hor, vec3(0.45,0.55,0.5), min(1.0,-d.y*4.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 12), skyMat);
  group.add(sky);

  // ---- distant mountain silhouettes
  const mountains = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshStandardMaterial({ color: 0x5f7592, roughness: 1, flatShading: true }), 18);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rnd() * 0.25, r = 252 + rnd() * 48, h = 70 + rnd() * 110, w = 55 + rnd() * 75;
    dummy.position.set(Math.cos(a) * r, h / 2 - 10, Math.sin(a) * r);
    dummy.scale.set(w, h, w);
    dummy.rotation.set(0, rnd() * 6.28, 0);
    dummy.updateMatrix();
    mountains.setMatrixAt(i, dummy.matrix);
  }
  mountains.instanceMatrix.needsUpdate = true;
  group.add(mountains);

  // ---- drifting cloud sprites (parallax)
  const clouds: { s: THREE.Sprite; bx: number; sp: number }[] = [];
  const ct = smokeTexture();
  for (let i = 0; i < 7; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, color: 0xffffff, transparent: true, opacity: 0.13 + rnd() * 0.1, depthWrite: false, fog: false }));
    const sc = 90 + rnd() * 110;
    s.scale.set(sc, sc * 0.4, 1);
    const bx = (rnd() * 2 - 1) * 280;
    s.position.set(bx, 95 + rnd() * 55, (rnd() * 2 - 1) * 280);
    group.add(s);
    clouds.push({ s, bx, sp: 1 + rnd() * 1.5 });
  }

  // ---- scenery helpers
  const place = (mesh: THREE.InstancedMesh, list: Pl[]) => {
    mesh.count = list.length;
    const cc = new THREE.Color();
    list.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z);
      dummy.scale.set(o.sx, o.sy, o.sx);
      dummy.rotation.set(0, o.ry, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, cc.setHex(o.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = q !== "low";
    mesh.receiveShadow = false;
    group.add(mesh);
  };
  const mk = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => new THREE.InstancedMesh(g, m, n);
  const stdMat = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });

  const trunks: Pl[] = [], canopies: Pl[] = [], rocks: Pl[] = [], crystals: Pl[] = [], spikes: Pl[] = [], lava: Pl[] = [], spires: Pl[] = [], grass: Pl[] = [];
  const tries = 3200;
  for (let i = 0; i < tries; i++) {
    const x = (rnd() * 2 - 1) * (HALF - 6), z = (rnd() * 2 - 1) * (HALF - 6);
    const zn = zoneAt(x, z);
    if (zn.id === "city" || Math.hypot(x, z) < 60) continue;
    const y = heightAt(x, z), p = rnd(), ry = rnd() * 6.28;
    if (zn.id === "forest" && p < 0.5 * dens + 0.05) { const s = 0.8 + rnd() * 1.1; trunks.push({ x, y, z, sx: s, sy: s, ry, color: 0x4a3426 }); canopies.push({ x, y: y + 2.6 * s, z, sx: s * 1.25, sy: s * 1.35, ry, color: rnd() < 0.5 ? 0x1c5a4a : 0x2a3f7a }); addCollider({ x, z, r: 0.5 * s }); }
    else if (zn.id === "grass" && p < 0.08 * dens) { const s = 0.8 + rnd() * 0.9; trunks.push({ x, y, z, sx: s, sy: s, ry, color: 0x5a4030 }); canopies.push({ x, y: y + 2.6 * s, z, sx: s * 1.25, sy: s * 1.35, ry, color: 0x3f8a3a }); addCollider({ x, z, r: 0.5 * s }); }
    else if (zn.id === "frozen" && p < 0.16 * dens) { if (rnd() < 0.5) { const s = 0.7 + rnd() * 0.8; spikes.push({ x, y: y - 0.3, z, sx: s, sy: s * (1 + rnd()), ry, color: 0xbfe2ff }); addCollider({ x, z, r: 0.8 * s }); } else { const s = 0.8 + rnd(); trunks.push({ x, y, z, sx: s, sy: s, ry, color: 0x594a3e }); canopies.push({ x, y: y + 2.6 * s, z, sx: s * 1.25, sy: s * 1.35, ry, color: 0xe8f2ff }); addCollider({ x, z, r: 0.5 * s }); } }
    else if (zn.id === "desert" && p < 0.1 * dens) { const s = 0.7 + rnd() * 1.3; crystals.push({ x, y: y + 0.6 * s, z, sx: s, sy: s, ry, color: [0xff7a3a, 0xc050ff, 0x40d8ff, 0xff4a8a][Math.floor(rnd() * 4)] }); addCollider({ x, z, r: 0.9 * s }); }
    else if (zn.id === "mountain" && p < 0.16 * dens) { const s = 0.8 + rnd() * 1.8; if (rnd() < 0.25) lava.push({ x, y: y + 0.3 * s, z, sx: s, sy: s * 0.9, ry, color: 0x3a1a16 }); else rocks.push({ x, y: y + 0.3 * s, z, sx: s, sy: s * 0.8, ry, color: 0x6a5d58 }); addCollider({ x, z, r: 1.1 * s }); }
    else if (zn.id === "abyss" && p < 0.07 * dens) { const s = 0.8 + rnd() * 1.2; spires.push({ x, y, z, sx: s, sy: s * (1 + rnd()), ry, color: 0x15101e }); addCollider({ x, z, r: 0.9 * s }); }
    else if (p > 0.9) { const s = 0.5 + rnd(); rocks.push({ x, y: y + 0.2 * s, z, sx: s, sy: s * 0.7, ry, color: 0x7d8480 }); addCollider({ x, z, r: 0.8 * s }); }
  }
  // grass tufts (wind sway via shader)
  const gTries = Math.round(5200 * dens);
  for (let i = 0; i < gTries; i++) {
    const x = (rnd() * 2 - 1) * (HALF - 4), z = (rnd() * 2 - 1) * (HALF - 4);
    const zn = zoneAt(x, z);
    if (zn.id === "city" || zn.id === "desert" || zn.id === "abyss" || zn.id === "mountain") continue;
    const s = 0.7 + rnd() * 0.9;
    grass.push({ x, y: heightAt(x, z), z, sx: s, sy: s * (0.8 + rnd() * 0.5), ry: rnd() * 6.28, color: zn.id === "forest" ? 0x2a5a34 : zn.id === "frozen" ? 0x9fc4d8 : 0x4d8a3c });
  }
  place(mk(new THREE.CylinderGeometry(0.14, 0.24, 2.6, 6), stdMat({}), trunks.length), trunks);
  place(mk(displaced(new THREE.IcosahedronGeometry(1, 1), 3.7, 0.3, 1.1), stdMat({ flatShading: true }), canopies.length), canopies);
  place(mk(displaced(new THREE.IcosahedronGeometry(1, 1), 9.1, 0.42, 0.7), stdMat({ flatShading: true }), rocks.length), rocks);
  const crystalMesh = mk(new THREE.OctahedronGeometry(1, 0), stdMat({ roughness: 0.15, metalness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.8 }), crystals.length);
  crystals.forEach((o) => { o.sy *= 2.6; });
  place(crystalMesh, crystals);
  place(mk(new THREE.ConeGeometry(0.8, 4.2, 5), stdMat({ roughness: 0.2, metalness: 0.1, flatShading: true, emissive: 0x2a5a8a, emissiveIntensity: 0.4 }), spikes.length), spikes);
  place(mk(displaced(new THREE.DodecahedronGeometry(1, 0), 5.3, 0.3, 0.8), stdMat({ flatShading: true }), lava.length), lava);
  place(mk(new THREE.ConeGeometry(1.1, 9, 5), stdMat({ flatShading: true, metalness: 0.5, emissive: 0x5a0a18, emissiveIntensity: 0.35 }), spires.length), spires.map((s) => ({ ...s, y: s.y + 4 * s.sy })));
  const gp1 = new THREE.PlaneGeometry(0.55, 0.6);
  gp1.translate(0, 0.3, 0);
  const gp2 = gp1.clone();
  gp2.rotateY(Math.PI / 2);
  const gGeo = mergeGeometries([gp1, gp2])!;
  const gMat = new THREE.MeshStandardMaterial({ map: grassTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
  gMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 ipos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float swy = sin(uTime * 1.7 + ipos.x * 0.35 + ipos.z * 0.27) * 0.09 * position.y;
          transformed.x += swy; transformed.z += swy * 0.6;
        #endif
      `);
  };
  gMat.customProgramCacheKey = () => "grass";
  const grassMesh = mk(gGeo, gMat, grass.length);
  place(grassMesh, grass);
  grassMesh.castShadow = false;

  // ---- enemy camps
  const camps: Camp[] = [];
  for (let i = 1; i < ZONES.length; i++) {
    const z = ZONES[i];
    const n = i === 5 ? 3 : 4;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + i, rr = 25 + rnd() * 32;
      const x = z.cx + Math.cos(a) * rr, zz = z.cz + Math.sin(a) * rr;
      const dist = Math.hypot(x, zz);
      camps.push({ x, z: zz, zone: z.id, level: Math.max(1, Math.min(18, Math.round(1 + (dist - 55) / 11))) });
    }
  }
  camps.unshift({ x: 20, z: 78, zone: "grass", level: 1 }, { x: -62, z: -30, zone: "grass", level: 2 }, { x: 72, z: -40, zone: "grass", level: 3 });

  // ---- battle scars: craters near camps + scattered
  const craterList: Pl[] = [];
  for (const cp of camps) for (let k = 0; k < 2; k++) { const x = cp.x + (rnd() * 2 - 1) * 14, z = cp.z + (rnd() * 2 - 1) * 14; craterList.push({ x, y: heightAt(x, z) + 0.04, z, sx: 1.4 + rnd() * 1.8, sy: 1.4 + rnd() * 1.8, ry: rnd() * 6.28, color: 0xffffff }); }
  for (let i = 0; i < 26; i++) { const x = (rnd() * 2 - 1) * (HALF - 10), z = (rnd() * 2 - 1) * (HALF - 10); if (Math.hypot(x, z) < 58) continue; craterList.push({ x, y: heightAt(x, z) + 0.04, z, sx: 1.2 + rnd() * 2, sy: 1.2 + rnd() * 2, ry: rnd() * 6.28, color: 0xffffff }); }
  const craterMesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), craterList.length);
  craterList.forEach((o, i) => { dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(-Math.PI / 2, 0, o.ry); dummy.scale.set(o.sx, o.sy, 1); dummy.updateMatrix(); craterMesh.setMatrixAt(i, dummy.matrix); });
  craterMesh.instanceMatrix.needsUpdate = true;
  craterMesh.renderOrder = 1;
  group.add(craterMesh);

  // ---- battlefield debris: broken plates, barrels, energy pylons
  const plates: Pl[] = [];
  for (let i = 0; i < 90 * dens; i++) { const x = (rnd() * 2 - 1) * (HALF - 8), z = (rnd() * 2 - 1) * (HALF - 8); if (Math.hypot(x, z) < 56) continue; plates.push({ x, y: heightAt(x, z) + 0.08, z, sx: 0.7 + rnd() * 1.2, sy: 1, ry: rnd() * 6.28, color: [0x2e333a, 0x3a3f46, 0x4a4238][Math.floor(rnd() * 3)] }); }
  const plateMesh = mk(new THREE.BoxGeometry(0.9, 0.05, 0.6), stdMat({ metalness: 0.8, roughness: 0.5 }), plates.length);
  const pcol = new THREE.Color();
  plates.forEach((o, i) => { dummy.position.set(o.x, o.y, o.z); dummy.rotation.set((rnd() - 0.5) * 0.5, o.ry, (rnd() - 0.5) * 0.5); dummy.scale.set(o.sx, 1, o.sx); dummy.updateMatrix(); plateMesh.setMatrixAt(i, dummy.matrix); plateMesh.setColorAt(i, pcol.setHex(o.color)); });
  plateMesh.instanceMatrix.needsUpdate = true;
  if (plateMesh.instanceColor) plateMesh.instanceColor.needsUpdate = true;
  plateMesh.castShadow = q !== "low";
  group.add(plateMesh);
  const barrels: Pl[] = [];
  for (let i = 0; i < 45 * dens; i++) { const x = (rnd() * 2 - 1) * (HALF - 8), z = (rnd() * 2 - 1) * (HALF - 8); if (Math.hypot(x, z) < 56) continue; barrels.push({ x, y: heightAt(x, z) + 0.38, z, sx: 1, sy: 1, ry: rnd() * 6.28, color: [0x8a4a28, 0x5a6a72, 0x3a4a5a][Math.floor(rnd() * 3)] }); }
  place(mk(new THREE.CylinderGeometry(0.28, 0.28, 0.75, 10), stdMat({ metalness: 0.7, roughness: 0.45 }), barrels.length), barrels);
  const pylons: Pl[] = [];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.3; const x = Math.cos(a) * 44, z = Math.sin(a) * 44; pylons.push({ x, y: heightAt(x, z), z, sx: 1, sy: 1, ry: 0, color: 0xffffff }); }
  for (const cp of camps) for (let k = 0; k < 2; k++) { const x = cp.x + (rnd() * 2 - 1) * 10, z = cp.z + (rnd() * 2 - 1) * 10; pylons.push({ x, y: heightAt(x, z), z, sx: 0.8 + rnd() * 0.4, sy: 0.8 + rnd() * 0.4, ry: rnd() * 6.28, color: 0xffffff }); }
  place(mk(new THREE.CylinderGeometry(0.16, 0.24, 3.2, 6), stdMat({ color: 0x2a3038, metalness: 0.85, roughness: 0.4 }), pylons.length), pylons);
  place(mk(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: 0x4cd2ff }), pylons.length), pylons.map((p) => ({ ...p, y: p.y + 3.3 * p.sy })));

  // ---- reflective pond in the forest
  const pondC = { x: -72, z: 58 };
  const pondGeo = new THREE.CircleGeometry(9, 28);
  pondGeo.rotateX(-Math.PI / 2);
  const pp = pondGeo.attributes.position;
  for (let i = 0; i < pp.count; i++) pp.setY(i, heightAt(pondC.x + pp.getX(i), pondC.z + pp.getZ(i)) + 0.12);
  pondGeo.computeVertexNormals();
  const pond = new THREE.Mesh(pondGeo, new THREE.MeshStandardMaterial({ color: 0x0a2a44, metalness: 0.85, roughness: 0.08, envMapIntensity: 1.1 }));
  pond.position.set(pondC.x, 0, pondC.z);
  group.add(pond);

  // ---- Eternal City: plaza, towers, banners, sky beam
  const cityMat = stdMat({ color: 0xdfe7f2, metalness: 0.6, roughness: 0.3 });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x4cd2ff });
  const goldMat = stdMat({ color: 0xe6b650, metalness: 1, roughness: 0.25 });
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 17, 0.5, 64), stdMat({ color: 0x1c2638, metalness: 0.8, roughness: 0.35 }));
  plaza.position.set(0, 0.9, 0);
  plaza.receiveShadow = true;
  group.add(plaza);
  for (const r of [14, 11, 8]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.12, 6, 96), glowMat); ring.rotation.x = Math.PI / 2; ring.position.y = 1.2; group.add(ring); }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 80, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x4cd2ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.set(0, 40, 0);
  group.add(beam);
  const beam2 = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 80, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xbdf3ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam2.position.set(0, 40, 0);
  group.add(beam2);
  const towers = q === "low" ? 8 : 14;
  for (let i = 0; i < towers; i++) {
    const a = (i / towers) * Math.PI * 2 + 0.2, r = 34 + (i % 3) * 7;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, h = 14 + ((i * 7) % 5) * 5, rad = 2.4 + (i % 2);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.7, rad, h, 8), cityMat);
    t.position.set(x, heightAt(x, z) + h / 2, z);
    t.castShadow = q !== "low";
    t.receiveShadow = true;
    group.add(t);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.75, 4, 8), goldMat);
    cap.position.set(x, heightAt(x, z) + h + 2, z);
    group.add(cap);
    for (let k = 1; k < 4; k++) { const b = new THREE.Mesh(new THREE.TorusGeometry(rad * (1 - k * 0.06), 0.07, 5, 24), glowMat); b.rotation.x = Math.PI / 2; b.position.set(x, heightAt(x, z) + (h * k) / 4, z); group.add(b); }
    addCollider({ x, z, r: rad + 0.4 });
  }
  const archL = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 16, 8), cityMat);
  archL.position.set(-9, 8, 44);
  group.add(archL);
  const archR = archL.clone();
  archR.position.x = 9;
  group.add(archR);
  const lintel = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 22, 8), goldMat);
  lintel.rotation.z = Math.PI / 2;
  lintel.position.set(0, 16, 44);
  group.add(lintel);
  addCollider({ x: -9, z: 44, r: 1.8 });
  addCollider({ x: 9, z: 44, r: 1.8 });
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 0.8, 8), goldMat);
  pedestal.position.set(0, 1.5, 15);
  group.add(pedestal);

  // quest beacon
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 70, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x4cd2ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beacon.visible = false;
  group.add(beacon);

  return {
    group, camps, sky, beacon,
    update(t: number) {
      uTime.value = t;
      for (const cl of clouds) cl.s.position.x = ((cl.bx + t * cl.sp + 300) % 600) - 300;
      (crystalMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.7 + 0.25 * Math.sin(t * 2);
    },
  };
}
