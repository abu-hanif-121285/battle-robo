// PBR material system with procedurally generated textures
// (albedo, normal map, ORM = AO/Roughness/Metalness, emissive map). No external assets.
import * as THREE from "three";

export type Quality = "low" | "medium" | "high";
export const TEX_SIZE: Record<Quality, number> = { low: 128, medium: 256, high: 512 };
export type MatKey = "white" | "silver" | "blue" | "gold" | "black" | "glow";
export const MAT_KEYS: MatKey[] = ["white", "silver", "blue", "gold", "black", "glow"];

export interface Palette {
  white: number;
  blue: number;
  gold: number;
  silver: number;
  black: number;
  glow: number;
}

export const VARIANTS: Record<string, Partial<Palette> & { label: string }> = {
  blue: { label: "Electric Blue", blue: 0x1f56ff, glow: 0x35d4ff },
  red: { label: "Crimson", blue: 0xd8262b, glow: 0xff5a3a },
  green: { label: "Viridian", blue: 0x2fae3b, glow: 0x7dff4a },
  gold: { label: "Aurum", blue: 0xe0a920, glow: 0xffd45a },
};

export const BASE_PALETTE: Palette = {
  white: 0xeef1f6,
  blue: 0x1f56ff,
  gold: 0xf0be45,
  silver: 0xc9d0da,
  black: 0x14171d,
  glow: 0x35d4ff,
};

// ----------------------------------------------------------------- noise
function hash(x: number, y: number, s: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, px: number, py: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const w = (a: number, b: number) => hash(((a % px) + px) % px, ((b % py) + py) % py, seed);
  const a = w(xi, yi), b = w(xi + 1, yi), c = w(xi, yi + 1), d = w(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

type Kind = "armor" | "brushed" | "carbon" | "gold" | "glow";
interface Spec {
  rough: number;
  metal: number;
  nstr: number;
  seed: number;
}
const SPEC: Record<Kind, Spec> = {
  armor: { rough: 0.34, metal: 0.55, nstr: 1.5, seed: 11 },
  brushed: { rough: 0.38, metal: 1, nstr: 1.0, seed: 23 },
  carbon: { rough: 0.5, metal: 0.75, nstr: 2.6, seed: 37 },
  gold: { rough: 0.24, metal: 1, nstr: 1.0, seed: 41 },
  glow: { rough: 0.35, metal: 0.2, nstr: 0.8, seed: 53 },
};

export interface TexSet {
  map: THREE.DataTexture;
  normal: THREE.DataTexture;
  orm: THREE.DataTexture;
  emissive: THREE.DataTexture;
}
const texCache = new Map<string, TexSet>();

function mkTex(data: Uint8Array, S: number, srgb: boolean) {
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

export function getTextures(kind: Kind, size: number): TexSet {
  const key = kind + size;
  const hit = texCache.get(key);
  if (hit) return hit;
  const S = size, sp = SPEC[kind], sc = S / 256;
  const H = new Float32Array(S * S);
  const alb = new Uint8Array(S * S * 4), orm = new Uint8Array(S * S * 4), emi = new Uint8Array(S * S * 4);
  const groove = new Float32Array(S * S), rivet = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, k = y * S + x;
      let h = 0, g = 0, rv = 0, em = 0.6;
      const fine = vnoise(u * 64, v * 64, 64, 64, sp.seed) * 0.6 + vnoise(u * 16, v * 16, 16, 16, sp.seed + 3) * 0.4;
      if (kind === "armor") {
        const cu = (u * 2) % 1, cv = (v * 2) % 1;
        const dl = Math.min(cu, 1 - cu, cv, 1 - cv) / 2;
        g = 1 - sstep(0.004, 0.012 + 0.002 * (1 / sc), dl);
        // rivets near cell corners
        const ru = Math.abs(((u * 2) % 1) - 0.5), rvv = Math.abs(((v * 2) % 1) - 0.5);
        const dr = Math.hypot(0.5 - 0.09 - ru, 0.5 - 0.09 - rvv) / 2;
        rv = 1 - sstep(0.012, 0.02, dr);
        // diagonal etched line
        const dg = Math.abs(((u + v) * 2) % 1 - 0.5);
        const etch = 1 - sstep(0.002, 0.007, Math.abs(dg - 0.25) / 2);
        h = -g * 0.8 + rv * 0.6 - etch * 0.0 + fine * 0.05;
      } else if (kind === "brushed") {
        const streak = vnoise(u * 4, v * 192, 4, 192, sp.seed) * 0.6 + vnoise(u * 8, v * 384, 8, 384, sp.seed + 1) * 0.4;
        const dl = Math.min(v % 0.5, 0.5 - (v % 0.5)) / 2;
        g = 1 - sstep(0.002, 0.007, dl);
        h = streak * 0.5 - g * 0.8;
        rv = 0;
      } else if (kind === "carbon") {
        const rib = Math.abs(Math.sin(v * Math.PI * 24));
        const weave = Math.sin(u * Math.PI * 24) * Math.sin(v * Math.PI * 24);
        g = 1 - sstep(0.1, 0.55, rib);
        h = -g * 0.8 + weave * 0.15 + fine * 0.1;
      } else if (kind === "gold") {
        const dl = Math.abs((v % 0.5) - 0.25) / 2;
        g = 1 - sstep(0.002, 0.006, Math.abs(dl - 0.04));
        h = fine * 0.15 - g * 0.5;
      } else {
        const lu = Math.abs(((u * 6) % 1) - 0.5), lv = Math.abs(((v * 6) % 1) - 0.5);
        const hexl = Math.min(Math.abs(lu - 0.5 + 0.06), Math.abs(lv - 0.5 + 0.06));
        g = 1 - sstep(0.0, 0.03, hexl);
        em = 0.62 + g * 0.38 + fine * 0.1;
        h = g * 0.2;
      }
      H[k] = h;
      groove[k] = g;
      rivet[k] = rv;
      const o = k * 4;
      const shade = Math.max(0, Math.min(1, 0.99 - g * 0.3 - (1 - fine) * 0.025 + rv * 0.04));
      alb[o] = alb[o + 1] = alb[o + 2] = (shade * 255) | 0;
      alb[o + 3] = 255;
      orm[o] = ((1 - g * 0.55 - rv * 0.1) * 255) | 0;
      orm[o + 1] = Math.min(255, (sp.rough + g * 0.3 + (fine - 0.5) * 0.14 - rv * 0.08) * 255) | 0;
      orm[o + 2] = Math.min(255, (sp.metal * (1 - g * 0.35) * 255)) | 0;
      orm[o + 3] = 255;
      const e = Math.min(1, em);
      emi[o] = emi[o + 1] = emi[o + 2] = (e * 255) | 0;
      emi[o + 3] = 255;
    }
  }
  const nor = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const xl = (x + S - 1) % S, xr = (x + 1) % S, yd = (y + S - 1) % S, yu = (y + 1) % S;
      const dx = (H[y * S + xr] - H[y * S + xl]) * sp.nstr * sc * 1.4;
      const dy = (H[yu * S + x] - H[yd * S + x]) * sp.nstr * sc * 1.4;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * S + x) * 4;
      nor[o] = ((-dx / l) * 0.5 + 0.5) * 255;
      nor[o + 1] = ((-dy / l) * 0.5 + 0.5) * 255;
      nor[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      nor[o + 3] = 255;
    }
  }
  const set: TexSet = { map: mkTex(alb, S, true), normal: mkTex(nor, S, false), orm: mkTex(orm, S, false), emissive: mkTex(emi, S, true) };
  texCache.set(key, set);
  return set;
}

export type MatSet = Record<MatKey, THREE.MeshStandardMaterial>;

/** Build the 6 PBR materials for a palette. */
export function makeMaterials(p: Palette, q: Quality): MatSet {
  const size = TEX_SIZE[q];
  const phys = q !== "low";
  const mk = (kind: Kind, color: number, o: { cc?: number; env?: number; emissive?: number } = {}) => {
    const t = getTextures(kind, size);
    const params: THREE.MeshPhysicalMaterialParameters = {
      color,
      map: t.map,
      normalMap: t.normal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      aoMap: t.orm,
      aoMapIntensity: 1,
      roughnessMap: t.orm,
      metalnessMap: t.orm,
      roughness: 1,
      metalness: 1,
      envMapIntensity: o.env ?? 1.15,
    };
    if (phys && o.cc) {
      params.clearcoat = o.cc;
      params.clearcoatRoughness = 0.18;
    }
    const m = phys ? new THREE.MeshPhysicalMaterial(params) : new THREE.MeshStandardMaterial(params);
    return m;
  };
  const glowT = getTextures("glow", size);
  const glow = new THREE.MeshStandardMaterial({
    color: 0x061218,
    emissive: p.glow,
    emissiveMap: glowT.emissive,
    emissiveIntensity: 1.9,
    roughness: 0.3,
    metalness: 0.1,
  });
  const set: MatSet = {
    white: mk("armor", p.white, { cc: 0.7 }),
    silver: mk("brushed", p.silver),
    blue: mk("armor", p.blue, { cc: 0.9 }),
    gold: mk("gold", p.gold, { env: 1.4 }),
    black: mk("carbon", p.black, { env: 0.9 }),
    glow,
  };
  for (const k of MAT_KEYS) set[k].name = k;
  return set;
}

export function applyPalette(set: MatSet, p: Palette) {
  set.white.color.setHex(p.white);
  set.blue.color.setHex(p.blue);
  set.gold.color.setHex(p.gold);
  set.silver.color.setHex(p.silver);
  set.black.color.setHex(p.black);
  set.glow.emissive.setHex(p.glow);
}

let _checker: THREE.DataTexture | null = null;
export function checkerTexture() {
  if (_checker) return _checker;
  const S = 128, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const c = ((x >> 4) + (y >> 4)) & 1;
      const o = (y * S + x) * 4;
      d[o] = c ? 240 : 40; d[o + 1] = c ? 240 : 90; d[o + 2] = c ? 240 : 200; d[o + 3] = 255;
    }
  _checker = mkTex(d, S, true);
  return _checker;
}
