// Realistic FX system: fireballs, smoke, sparks, flying debris, shockwaves, scorch marks, light flashes, muzzle flashes, projectile trails.
import * as THREE from "three";
import { fireTexture, smokeTexture, sparkTexture, ringTexture, scorchTexture } from "./textures";
import { heightAt } from "./world";

interface FB { a: THREE.Sprite; b: THREE.Sprite; t: number; dur: number; s0: number; s1: number; on: boolean }
interface SM { s: THREE.Sprite; t: number; dur: number; vel: THREE.Vector3; grow: number; s0: number; o0: number; on: boolean }
interface RG { m: THREE.Mesh; t: number; dur: number; max: number; on: boolean }
interface SC { m: THREE.Mesh; t: number; dur: number; on: boolean }
interface LT { l: THREE.PointLight; t: number; dur: number; i0: number; on: boolean }
interface DB { pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Euler; rv: THREE.Vector3; life: number; max: number; scale: number; on: boolean }

const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);

export class FXSystem {
  private fireballs: FB[] = [];
  private smokes: SM[] = [];
  private rings: RG[] = [];
  private scorches: SC[] = [];
  private lights: LT[] = [];
  private debris: DB[] = [];
  private debrisMesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private PN = 2400;
  private pPos = new Float32Array(this.PN * 3);
  private pCol = new Float32Array(this.PN * 3);
  private pVel = new Float32Array(this.PN * 3);
  private pLife = new Float32Array(this.PN);
  private pMax = new Float32Array(this.PN);
  private pBase = new Float32Array(this.PN * 3);
  private pHead = 0;
  private pts: THREE.Points;

  constructor(scene: THREE.Scene) {
    const ft = fireTexture(), st = smokeTexture(), rt = ringTexture(), sct = scorchTexture();
    const mkSprite = (tex: THREE.Texture, blending: THREE.Blending) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending, depthWrite: false, transparent: true, opacity: 0 }));
      s.visible = false;
      scene.add(s);
      return s;
    };
    for (let i = 0; i < 20; i++) this.fireballs.push({ a: mkSprite(ft, THREE.AdditiveBlending), b: mkSprite(ft, THREE.AdditiveBlending), t: 0, dur: 1, s0: 1, s1: 2, on: false });
    for (let i = 0; i < 70; i++) {
      const s = mkSprite(st, THREE.NormalBlending);
      this.smokes.push({ s, t: 0, dur: 1, vel: new THREE.Vector3(), grow: 1, s0: 1, o0: 0.4, on: false });
    }
    const rgeo = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(rgeo, new THREE.MeshBasicMaterial({ map: rt, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.rings.push({ m, t: 0, dur: 0.4, max: 4, on: false });
    }
    const cgeo = new THREE.CircleGeometry(1, 24);
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(cgeo, new THREE.MeshBasicMaterial({ map: sct, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 1;
      scene.add(m);
      this.scorches.push({ m, t: 0, dur: 8, on: false });
    }
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xff8a30, 0, 20, 1.8);
      scene.add(l);
      this.lights.push({ l, t: 0, dur: 0.3, i0: 0, on: false });
    }
    this.debrisMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.17), new THREE.MeshStandardMaterial({ color: 0x3c4148, metalness: 0.85, roughness: 0.45, flatShading: true }), 160);
    this.debrisMesh.count = 0;
    this.debrisMesh.frustumCulled = false;
    scene.add(this.debrisMesh);
    for (let i = 0; i < 160; i++) this.debris.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), rv: new THREE.Vector3(), life: 0, max: 1, scale: 1, on: false });
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3));
    pg.setAttribute("color", new THREE.BufferAttribute(this.pCol, 3));
    this.pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.3, map: sparkTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
    this.pts.frustumCulled = false;
    scene.add(this.pts);
    for (let i = 0; i < this.PN; i++) this.pPos[i * 3 + 1] = -999;
  }

  private spawnSpark(p: THREE.Vector3, vel: THREE.Vector3, color: number, life: number, bright = 1) {
    const i = this.pHead++ % this.PN;
    this.pPos[i * 3] = p.x;
    this.pPos[i * 3 + 1] = p.y;
    this.pPos[i * 3 + 2] = p.z;
    this.pVel[i * 3] = vel.x;
    this.pVel[i * 3 + 1] = vel.y;
    this.pVel[i * 3 + 2] = vel.z;
    const c = new THREE.Color(color).multiplyScalar(bright);
    this.pBase[i * 3] = c.r;
    this.pBase[i * 3 + 1] = c.g;
    this.pBase[i * 3 + 2] = c.b;
    this.pLife[i] = this.pMax[i] = life;
  }
  burst(p: THREE.Vector3, color: number, n: number, speed: number) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, b = Math.random() * 2 - 0.6, s = speed * (0.3 + Math.random() * 0.7);
      this.spawnSpark(p, new THREE.Vector3(Math.cos(a) * s, b * s * 0.9 + speed * 0.25, Math.sin(a) * s), color, 0.3 + Math.random() * 0.5, 0.7 + Math.random() * 0.6);
    }
  }
  trail(p: THREE.Vector3, color: number) {
    this.spawnSpark(p, new THREE.Vector3(0, 0, 0), color, 0.28, 0.8);
  }
  ring(p: THREE.Vector3, max: number, color: number) {
    const r = this.rings.find((x) => !x.on) || this.rings[0];
    r.on = true;
    r.t = 0;
    r.dur = 0.45;
    r.max = max;
    r.m.position.set(p.x, heightAt(p.x, p.z) + 0.12, p.z);
    (r.m.material as THREE.MeshBasicMaterial).color.setHex(color);
    r.m.visible = true;
  }
  muzzle(p: THREE.Vector3, dir: THREE.Vector3, color: number) {
    const fb = this.fireballs.find((f) => !f.on) || this.fireballs[0];
    fb.on = true;
    fb.t = 0;
    fb.dur = 0.14;
    fb.s0 = 0.22;
    fb.s1 = 0.65;
    fb.a.visible = fb.b.visible = true;
    fb.a.position.copy(p).addScaledVector(dir, 0.35);
    fb.b.position.copy(fb.a.position);
    (fb.a.material as THREE.SpriteMaterial).color.setHex(color);
    (fb.b.material as THREE.SpriteMaterial).color.setHex(0xffffff);
    for (let k = 0; k < 4; k++) this.spawnSpark(p, dir.clone().multiplyScalar(5 + Math.random() * 3).add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2)), color, 0.15, 1.2);
    const lt = this.lights.find((l) => !l.on) || this.lights[0];
    lt.on = true;
    lt.t = 0;
    lt.dur = 0.12;
    lt.i0 = 18;
    lt.l.position.copy(p);
    lt.l.color.setHex(color);
    lt.l.distance = 8;
  }
  dust(p: THREE.Vector3, scale = 1, color = 0xcfc8bb) {
    for (let i = 0; i < 5; i++) {
      const sm = this.smokes.find((s) => !s.on);
      if (!sm) break;
      sm.on = true;
      sm.t = 0;
      sm.dur = 0.7 + Math.random() * 0.4;
      sm.s0 = 0.5 * scale;
      sm.grow = 1.4 * scale;
      sm.o0 = 0.22;
      sm.s.position.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.15, (Math.random() - 0.5) * 0.8));
      sm.vel.set((Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 0.5, (Math.random() - 0.5) * 1.4);
      (sm.s.material as THREE.SpriteMaterial).color.setHex(color);
      sm.s.visible = true;
    }
  }
  explosion(p: THREE.Vector3, scale = 1, color = 0xff7a30) {
    const gp = p.clone();
    gp.y = Math.max(gp.y, heightAt(gp.x, gp.z) + 0.5);
    const fb = this.fireballs.find((f) => !f.on) || this.fireballs[0];
    fb.on = true;
    fb.t = 0;
    fb.dur = 0.6;
    fb.s0 = 0.7 * scale;
    fb.s1 = 3.8 * scale;
    fb.a.visible = fb.b.visible = true;
    fb.a.position.copy(gp);
    fb.b.position.copy(gp);
    (fb.a.material as THREE.SpriteMaterial).color.setHex(color);
    (fb.b.material as THREE.SpriteMaterial).color.setHex(0xfff3d0);
    const n = Math.round(8 * scale);
    for (let i = 0; i < n; i++) {
      const sm = this.smokes.find((s) => !s.on);
      if (!sm) break;
      sm.on = true;
      sm.t = 0;
      sm.dur = 1.1 + Math.random() * 1.2;
      sm.s0 = 0.8 * scale * (0.7 + Math.random() * 0.6);
      sm.grow = (2.4 + Math.random() * 1.8) * scale;
      sm.o0 = 0.5 + Math.random() * 0.15;
      sm.s.position.copy(gp).add(new THREE.Vector3((Math.random() - 0.5) * scale, Math.random() * 0.7 * scale, (Math.random() - 0.5) * scale));
      sm.vel.set((Math.random() - 0.5) * 1.8 * scale, (1.1 + Math.random() * 2.2) * scale, (Math.random() - 0.5) * 1.8 * scale);
      (sm.s.material as THREE.SpriteMaterial).color.setHex(Math.random() < 0.55 ? 0x2e2e2e : 0x4a4038);
      sm.s.visible = true;
    }
    this.burst(gp, color, Math.round(24 * scale), 7 * scale);
    this.burst(gp, 0xffd76a, Math.round(14 * scale), 11 * scale);
    const nd = Math.round(8 * scale);
    for (let i = 0; i < nd; i++) {
      const d = this.debris.find((x) => !x.on);
      if (!d) break;
      d.on = true;
      d.pos.copy(gp);
      d.vel.set((Math.random() - 0.5) * 7 * scale, (3 + Math.random() * 6) * scale, (Math.random() - 0.5) * 7 * scale);
      d.rv.set(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5);
      d.max = d.life = 1.2 + Math.random() * 1.4;
      d.scale = 0.6 + Math.random() * 1.3;
    }
    this.ring(gp, 4.5 * scale, color);
    const sc = this.scorches.find((s) => !s.on) || this.scorches[0];
    sc.on = true;
    sc.t = 0;
    sc.dur = 9;
    sc.m.position.set(gp.x, heightAt(gp.x, gp.z) + 0.05, gp.z);
    sc.m.scale.setScalar(1.7 * scale);
    sc.m.visible = true;
    const lt = this.lights.find((l) => !l.on) || this.lights[0];
    lt.on = true;
    lt.t = 0;
    lt.dur = 0.35;
    lt.i0 = 70 * scale;
    lt.l.position.copy(gp).add(new THREE.Vector3(0, 0.7 * scale, 0));
    lt.l.color.setHex(color);
    lt.l.distance = 24 * scale;
  }
  update(dt: number) {
    for (const f of this.fireballs) {
      if (!f.on) continue;
      f.t += dt;
      const k = f.t / f.dur;
      if (k >= 1) { f.on = false; f.a.visible = f.b.visible = false; continue; }
      const s = f.s0 + (f.s1 - f.s0) * easeOut(k);
      f.a.scale.set(s, s, 1);
      f.b.scale.set(s * 0.55, s * 0.55, 1);
      (f.a.material as THREE.SpriteMaterial).opacity = 0.95 * Math.pow(1 - k, 1.4);
      (f.b.material as THREE.SpriteMaterial).opacity = 0.95 * Math.pow(1 - k, 2);
      f.a.position.y += dt * 0.6;
      f.b.position.y += dt * 0.6;
    }
    for (const sm of this.smokes) {
      if (!sm.on) continue;
      sm.t += dt;
      const k = sm.t / sm.dur;
      if (k >= 1) { sm.on = false; sm.s.visible = false; continue; }
      sm.s.position.addScaledVector(sm.vel, dt);
      sm.vel.multiplyScalar(1 - 0.5 * dt);
      const sc = sm.s0 + sm.grow * k;
      sm.s.scale.set(sc, sc, 1);
      (sm.s.material as THREE.SpriteMaterial).opacity = sm.o0 * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88);
    }
    for (const r of this.rings) {
      if (!r.on) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.on = false; r.m.visible = false; continue; }
      const s = r.max * easeOut(k);
      r.m.scale.set(s, s, 1);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k);
    }
    for (const sc of this.scorches) {
      if (!sc.on) continue;
      sc.t += dt;
      if (sc.t >= sc.dur) { sc.on = false; sc.m.visible = false; continue; }
      (sc.m.material as THREE.MeshBasicMaterial).opacity = 0.85 * (sc.t < sc.dur - 2 ? 1 : (sc.dur - sc.t) / 2);
    }
    for (const lt of this.lights) {
      if (!lt.on) continue;
      lt.t += dt;
      const k = lt.t / lt.dur;
      if (k >= 1) { lt.on = false; lt.l.intensity = 0; continue; }
      lt.l.intensity = lt.i0 * Math.pow(1 - k, 2);
    }
    let di = 0;
    for (const d of this.debris) {
      if (!d.on) continue;
      d.life -= dt;
      if (d.life <= 0) { d.on = false; continue; }
      d.vel.y -= 18 * dt;
      d.pos.addScaledVector(d.vel, dt);
      const g = heightAt(d.pos.x, d.pos.z) + 0.1;
      if (d.pos.y < g) { d.pos.y = g; d.vel.y *= -0.35; d.vel.x *= 0.7; d.vel.z *= 0.7; d.rv.multiplyScalar(0.6); }
      d.rot.x += d.rv.x * dt;
      d.rot.y += d.rv.y * dt;
      d.rot.z += d.rv.z * dt;
      this.dummy.position.copy(d.pos);
      this.dummy.rotation.copy(d.rot);
      this.dummy.scale.setScalar(d.scale);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(di++, this.dummy.matrix);
    }
    this.debrisMesh.count = di;
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.PN; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      const l = Math.max(0, this.pLife[i] / this.pMax[i]);
      this.pVel[i * 3 + 1] -= 9 * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      this.pCol[i * 3] = this.pBase[i * 3] * l;
      this.pCol[i * 3 + 1] = this.pBase[i * 3 + 1] * l;
      this.pCol[i * 3 + 2] = this.pBase[i * 3 + 2] * l;
      if (this.pLife[i] <= 0) this.pPos[i * 3 + 1] = -999;
    }
    (this.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.pts.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }
}
