// Procedural canvas textures for environment + FX (no external assets).
import * as THREE from "three";

function cnv(size: number) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return c;
}
function toTex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
export function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967295;
  };
}

/** White-hot fireball (tinted at runtime via sprite colour). */
export function fireTexture(): THREE.CanvasTexture {
  const S = 128, c = cnv(S), x = c.getContext("2d")!;
  const rnd = mulberry(99);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.95)");
  g.addColorStop(0.65, "rgba(255,255,255,0.6)");
  g.addColorStop(0.85, "rgba(255,255,255,0.25)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = "lighter";
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2, r = rnd() * S * 0.4;
    const px = S / 2 + Math.cos(a) * r, py = S / 2 + Math.sin(a) * r * 0.92;
    const rad = 4 + rnd() * 15;
    const gg = x.createRadialGradient(px, py, 0, px, py, rad);
    gg.addColorStop(0, "rgba(255,255,255,0.5)");
    gg.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gg;
    x.beginPath();
    x.arc(px, py, rad, 0, 7);
    x.fill();
  }
  return toTex(c);
}

/** Soft irregular smoke blob (tinted at runtime). */
export function smokeTexture(): THREE.CanvasTexture {
  const S = 128, c = cnv(S), x = c.getContext("2d")!;
  const rnd = mulberry(77);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,0.55)");
  g.addColorStop(0.5, "rgba(255,255,255,0.28)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, r = rnd() * S * 0.34;
    const px = S / 2 + Math.cos(a) * r, py = S / 2 + Math.sin(a) * r;
    const rad = 10 + rnd() * 26;
    const gg = x.createRadialGradient(px, py, 0, px, py, rad);
    gg.addColorStop(0, "rgba(255,255,255,0.16)");
    gg.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gg;
    x.beginPath();
    x.arc(px, py, rad, 0, 7);
    x.fill();
  }
  return toTex(c);
}

export function sparkTexture(): THREE.CanvasTexture {
  const S = 32, c = cnv(S), x = c.getContext("2d")!;
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.4, "rgba(255,255,255,0.7)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  return toTex(c);
}

/** Soft shockwave ring band. */
export function ringTexture(): THREE.CanvasTexture {
  const S = 128, c = cnv(S), x = c.getContext("2d")!;
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.58, "rgba(255,255,255,0)");
  g.addColorStop(0.74, "rgba(255,255,255,0.9)");
  g.addColorStop(0.88, "rgba(255,255,255,0.25)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  return toTex(c);
}

/** Dark scorch / crater decal with irregular edge. */
export function scorchTexture(): THREE.CanvasTexture {
  const S = 128, c = cnv(S), x = c.getContext("2d")!;
  const rnd = mulberry(55);
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(8,6,5,0.9)");
  g.addColorStop(0.55, "rgba(10,8,6,0.55)");
  g.addColorStop(0.85, "rgba(12,10,8,0.18)");
  g.addColorStop(1, "rgba(12,10,8,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, r = rnd() * S * 0.36;
    const px = S / 2 + Math.cos(a) * r, py = S / 2 + Math.sin(a) * r;
    const rad = 6 + rnd() * 18;
    const gg = x.createRadialGradient(px, py, 0, px, py, rad);
    gg.addColorStop(0, "rgba(5,4,3,0.35)");
    gg.addColorStop(1, "rgba(5,4,3,0)");
    x.fillStyle = gg;
    x.beginPath();
    x.arc(px, py, rad, 0, 7);
    x.fill();
  }
  return toTex(c);
}

/** Grass blades (near-white so instance colour tints them). */
export function grassTexture(): THREE.CanvasTexture {
  const S = 64, c = cnv(S), x = c.getContext("2d")!;
  const rnd = mulberry(31);
  x.clearRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) {
    const bx = rnd() * S, hgt = 26 + rnd() * 36, lean = (rnd() - 0.5) * 22;
    const l = 0.72 + rnd() * 0.28;
    x.strokeStyle = `rgba(${Math.round(235 * l)},${Math.round(240 * l)},${Math.round(225 * l)},0.95)`;
    x.lineWidth = 1.6 + rnd() * 1.6;
    x.beginPath();
    x.moveTo(bx, S);
    x.quadraticCurveTo(bx + lean * 0.3, S - hgt * 0.6, bx + lean, S - hgt);
    x.stroke();
  }
  return toTex(c);
}

/** Tileable ground detail: albedo (light grey, multiplies biome colour) + normal map from periodic value noise. */
export function groundTextures(size = 512, seed = 7): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const rnd = mulberry(seed);
  const octaves = [3, 6, 12, 24, 48, 96];
  const grids = octaves.map((f) => {
    const g = new Float32Array(f * f);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    return { f, g };
  });
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0, amp = 0.55, tot = 0;
      for (const { f, g } of grids) {
        const fx = (x / size) * f, fy = (y / size) * f;
        const x0 = Math.floor(fx) % f, y0 = Math.floor(fy) % f, x1 = (x0 + 1) % f, y1 = (y0 + 1) % f;
        const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
        const u = tx * tx * (3 - 2 * tx), w = ty * ty * (3 - 2 * ty);
        const a = g[y0 * f + x0], b = g[y0 * f + x1], cc = g[y1 * f + x0], d = g[y1 * f + x1];
        v += amp * (a + (b - a) * u + (cc - a) * w + (a - b - cc + d) * u * w);
        tot += amp;
        amp *= 0.5;
      }
      h[y * size + x] = v / tot;
    }
  }
  const mc = cnv(size), mx = mc.getContext("2d")!;
  const img = mx.createImageData(size, size);
  const speck = mulberry(seed + 5);
  for (let i = 0; i < size * size; i++) {
    let base = 208 + (h[i] - 0.5) * 66 + (speck() - 0.5) * 16;
    if (speck() < 0.02) base *= 0.72;
    const o = i * 4;
    img.data[o] = Math.min(255, base * 1.03);
    img.data[o + 1] = base;
    img.data[o + 2] = base * 0.96;
    img.data[o + 3] = 255;
  }
  mx.putImageData(img, 0, 0);
  const nc = cnv(size), nx = nc.getContext("2d")!;
  const nimg = nx.createImageData(size, size);
  const S = 1.8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = (x + size - 1) % size, xr = (x + 1) % size, yd = (y + size - 1) % size, yu = (y + 1) % size;
      const dx = (h[y * size + xr] - h[y * size + xl]) * S;
      const dy = (h[yu * size + x] - h[yd * size + x]) * S;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      nimg.data[o] = (-dx / l) * 0.5 + 0.5;
      nimg.data[o] *= 255;
      nimg.data[o + 1] = (-dy / l) * 0.5 + 0.5;
      nimg.data[o + 1] *= 255;
      nimg.data[o + 2] = (1 / l) * 0.5 + 0.5;
      nimg.data[o + 2] *= 255;
      nimg.data[o + 3] = 255;
    }
  }
  nx.putImageData(nimg, 0, 0);
  return { map: toTex(mc), normal: toTex(nc, false) };
}
