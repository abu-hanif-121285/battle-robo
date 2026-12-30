// Main game engine: third-person controller, camera, collision, combat, enemy AI, companion, quests, FX, save.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { Robot } from "../robot/robot";
import { AnimController, buildClips, ClipName } from "../robot/anim";
import { CLASSES, ClassId, SkillDef, WEAPONS, WeaponId } from "../robot/classes";
import type { Quality } from "../robot/materials";
import { makeEnvTexture } from "../robot/stage";
import { createWorld, heightAt, resolveCollision, World, zoneAt, ZONES, HALF } from "./world";
import { FXSystem } from "./fx";
import { grantXp, ITEMS, LOOT_POOL, paletteOf, QUESTS, SaveData, skillMult, Slot, statsOf, writeSave, xpNeed } from "./store";

export interface HudState {
  hp: number; maxHp: number; en: number; maxEn: number; st: number; maxSt: number; xp: number; xpNeed: number; level: number; gold: number; potions: number;
  zone: string; quest: { title: string; prog: number; goal: number; desc: string } | null;
  skills: { id: string; name: string; cd: number; cdMax: number; cost: number; unlock: number; unlocked: boolean; ult: boolean; key: string }[];
  boss: { name: string; hp: number; max: number } | null;
  target: { name: string; level: number; hp: number; max: number } | null;
  prompt: string | null; fps: number; buffs: string[]; weapon: string; name: string; dead: boolean; tris: number;
}
export interface GameEvents {
  onHud(h: HudState): void;
  onToast(msg: string, kind?: "info" | "good" | "warn" | "loot"): void;
  onDialog(): void;
  onDeath(): void;
  onChange(): void;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const lerpAngle = (a: number, b: number, t: number) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * Math.min(1, t); };
const V = THREE.Vector3;

interface Enemy {
  robot: Robot; ctl: AnimController; pos: THREE.Vector3; yaw: number; hp: number; max: number; level: number; atk: number; def: number;
  state: "patrol" | "chase" | "attack" | "defend" | "retreat" | "dead" | "hit"; t: number; cd: number; home: THREE.Vector3; dest: THREE.Vector3; speed: number;
  ranged: boolean; boss: boolean; scale: number; flash: number; respawn: number; fade: number; retreated: boolean; name: string; swing: number; combo: number; aggro: boolean; rad: number;
}
interface Proj { mesh: THREE.Group; vel: THREE.Vector3; life: number; dmg: number; friendly: boolean; r: number; pierce: boolean; hit: Set<Enemy>; crit: boolean; splash: number; color: number }
interface Float { p: THREE.Vector3; text: string; color: string; t: number; big: boolean }

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer | null = null;
  overlay: HTMLCanvasElement;
  octx: CanvasRenderingContext2D;
  world: World;
  sun: THREE.DirectionalLight;
  last = performance.now();
  raf = 0;
  disposed = false;
  paused = false;
  time = 0;
  fps = 60; fpsAcc = 0; fpsN = 0;

  // player
  pr: Robot; ctl: AnimController;
  pos = new V(); yaw = 0; vy = 0; grounded = true; airTime = 0; speed = 0;
  hp = 100; en = 100; st = 100;
  stats: ReturnType<typeof statsOf> = { hp: 100, atk: 10, def: 10, en: 100, st: 100, spd: 1, weaponAtk: 0 };
  state: "free" | "attack" | "dodge" | "hit" | "dead" | "skill" = "free";
  comboIdx = 0; comboTimer = 0; queued = false; invuln = 0; lunge = 0; dodgeDir = new V();
  cd: Record<string, number> = {};
  buffs: { atk: number; def: number; spd: number; t: number; name: string }[] = [];
  atkCd = 0; potionCd = 0; blocking = false;
  // camera
  camYaw = 0.6; camPitch = 0.38; camDist = 6.4; shake = 0; camPos = new V();
  // input
  keys = new Set<string>(); joy = { x: 0, y: 0 }; touchRun = false;
  // entities
  enemies: Enemy[] = []; boss: Enemy | null = null; projs: Proj[] = []; floats: Float[] = [];
  comp: { robot: Robot; ctl: AnimController; pos: THREE.Vector3; yaw: number; cd: number; heal: number; busy: number } | null = null;
  elder!: { robot: Robot; ctl: AnimController; marker: THREE.Mesh };
  events: { t: number; fn: () => void }[] = [];
  target: Enemy | null = null;
  hudT = 0; saveT = 0; lodT = 0; mapT = 0;
  minimap: HTMLCanvasElement | null = null;
  // fx
  fx: FXSystem;
  geoOrb = new THREE.SphereGeometry(1, 10, 8);
  clipsEnemy = buildClips(1);

  constructor(public host: HTMLElement, public save: SaveData, public quality: Quality, public ev: GameEvents) {
    const w = host.clientWidth || window.innerWidth, h = host.clientHeight || window.innerHeight;
    const q = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: q === "medium", powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === "low" ? 1 : q === "medium" ? 1.5 : 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = q !== "low";
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none;";
    this.overlay = document.createElement("canvas");
    this.overlay.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
    host.appendChild(this.overlay);
    this.octx = this.overlay.getContext("2d")!;
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.1, 700);
    this.scene.fog = new THREE.Fog(0xa9c8ee, 70, q === "low" ? 130 : q === "medium" ? 200 : 300);
    this.scene.environment = makeEnvTexture(this.renderer, "sky");
    this.scene.environmentIntensity = 0.65;
    this.scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x4a5a44, 0.4));
    this.sun = new THREE.DirectionalLight(0xfff1dc, 1.9);
    this.sun.castShadow = q !== "low";
    const ss = q === "high" ? 2048 : 1024;
    this.sun.shadow.mapSize.set(ss, ss);
    const sc = this.sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 140;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.world = createWorld(q);
    this.scene.add(this.world.group);

    this.fx = new FXSystem(this.scene);

    // player
    const def = CLASSES[save.cls];
    this.pr = new Robot({ cls: save.cls, chassis: save.chassis, quality: q, palette: paletteOf(save) });
    this.ctl = new AnimController(this.pr, buildClips(def.stride));
    this.ctl.walkSpeed = 4.6; this.ctl.runSpeed = 8.8;
    this.scene.add(this.pr.root);
    this.pos.set(save.pos[0], 0, save.pos[1]);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.refreshStats(true);
    this.hp = Math.min(this.stats.hp, save.hp || this.stats.hp);
    if (this.hp <= 0) this.hp = this.stats.hp;
    this.en = this.stats.en; this.st = this.stats.st;
    this.applyEquipment();

    // elder NPC
    const er = new Robot({ cls: "mage", chassis: "female", variant: "blue", quality: q });
    er.equip("staff", null);
    const ectl = new AnimController(er, buildClips(0.85));
    er.root.position.set(0, heightAt(0, 14) + 0, 14);
    er.root.rotation.y = Math.PI;
    this.scene.add(er.root);
    const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: 0xffd45a, toneMapped: false }));
    marker.position.set(0, heightAt(0, 14) + 3.0, 14);
    this.scene.add(marker);
    this.elder = { robot: er, ctl: ectl, marker };

    this.spawnEnemies();
    this.setCompanion(save.companion.cls, save.companion.on);
    this.setupComposer(w, h);
    this.bindInput();
    this.syncQuestWorld();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // =============================================================== setup helpers
  setupComposer(w: number, h: number) {
    if (this.quality !== "high") return;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.45, 0.55, 1.5));
    this.composer.addPass(new OutputPass());
  }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.overlay.width = w * dpr; this.overlay.height = h * dpr;
    this.octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  refreshStats(initial = false) {
    const old = this.stats;
    this.stats = statsOf(this.save);
    if (!initial) { this.hp = Math.min(this.stats.hp, this.hp + Math.max(0, this.stats.hp - old.hp)); }
  }
  weaponId(): WeaponId {
    const it = this.save.equip.weapon ? ITEMS[this.save.equip.weapon] : undefined;
    return (it?.weapon ?? CLASSES[this.save.cls].weapon) as WeaponId;
  }
  applyEquipment() {
    this.pr.setPalette(paletteOf(this.save));
    const main = this.weaponId();
    const offId = this.save.equip.offhand ? ITEMS[this.save.equip.offhand]?.weapon ?? null : null;
    this.pr.equip(main, WEAPONS[main].hands === "both" ? null : offId);
  }
  setCompanion(cls: ClassId, on: boolean) {
    this.save.companion = { cls, on };
    if (this.comp) { this.scene.remove(this.comp.robot.root); this.comp.robot.dispose(); this.comp = null; }
    if (!on) return;
    const r = new Robot({ cls, quality: this.quality });
    const c = new AnimController(r, buildClips(CLASSES[cls].stride));
    c.walkSpeed = 4.6; c.runSpeed = 8.8;
    this.scene.add(r.root);
    this.comp = { robot: r, ctl: c, pos: this.pos.clone().add(new V(2, 0, 2)), yaw: 0, cd: 0, heal: 8, busy: 0 };
  }

  spawnEnemies() {
    const max = this.quality === "low" ? 16 : this.quality === "medium" ? 28 : 40;
    const camps = this.world.camps;
    let n = 0, k = 0;
    while (n < max) {
      const c = camps[k % camps.length]; k++;
      const e = this.makeEnemy(c.x + rnd(-6, 6), c.z + rnd(-6, 6), c.level + Math.floor(rnd(0, 2)), false);
      this.enemies.push(e); n++;
    }
    const mt = ZONES[4];
    this.boss = this.makeEnemy(mt.cx + 8, mt.cz + 10, 20, true);
    this.enemies.push(this.boss);
  }
  makeEnemy(x: number, z: number, level: number, boss: boolean): Enemy {
    const ranged = !boss && Math.random() < 0.4;
    const scale = boss ? 2.5 : rnd(0.95, 1.08);
    const robot = new Robot({ cls: "enemy", quality: this.quality, scale });
    robot.equip(boss ? "cannon" : ranged ? "rifle" : "sword", null);
    const ctl = new AnimController(robot, this.clipsEnemy);
    ctl.walkSpeed = 3.2; ctl.runSpeed = 7;
    this.scene.add(robot.root);
    const pos = new V(x, heightAt(x, z), z);
    const m = boss ? 1 : 0;
    const max = boss ? 9000 : 90 + level * 38;
    const e: Enemy = {
      robot, ctl, pos, yaw: rnd(0, 6.28), hp: max, max, level, atk: (12 + level * 3.2) * (boss ? 3 : 1) + m, def: 8 + level * 2.2, state: "patrol", t: rnd(0, 3), cd: rnd(0.5, 2),
      home: pos.clone(), dest: pos.clone(), speed: 0, ranged, boss, scale, flash: 0, respawn: 0, fade: 0, retreated: false, name: boss ? "Dark Colossus" : ranged ? "Dark Gunner" : "Dark Machine", swing: 0, combo: 0, aggro: false, rad: 0.8 * scale,
    };
    robot.root.position.copy(pos);
    return e;
  }

  // =============================================================== input
  private handlers: [EventTarget, string, EventListener][] = [];
  private on(t: EventTarget, n: string, f: (e: never) => void, o?: AddEventListenerOptions) { t.addEventListener(n, f as EventListener, o); this.handlers.push([t, n, f as EventListener]); }
  bindInput() {
    const el = this.renderer.domElement;
    this.on(window, "keydown", (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (this.keys.has(k)) return;
      this.keys.add(k);
      if (this.paused) return;
      if (k === " ") { this.jump(); e.preventDefault(); }
      else if (k === "c") this.dodge();
      else if (k === "j") this.attack(false);
      else if (k === "k") this.attack(true);
      else if (k === "1") this.useSkill(0);
      else if (k === "2") this.useSkill(1);
      else if (k === "3") this.useSkill(2);
      else if (k === "r") this.useSkill(3);
      else if (k === "e") this.interact();
      else if (k === "h") this.usePotion();
      else if (k === "f") this.cycleWeapon();
    });
    this.on(window, "keyup", (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase()));
    this.on(window, "blur", () => this.keys.clear());
    let drag = false, lx = 0, ly = 0, tid = -1;
    this.on(el, "contextmenu", (e: Event) => e.preventDefault());
    this.on(el, "pointerdown", (e: PointerEvent) => {
      if (this.paused) return;
      if (e.pointerType === "touch") {
        if (e.clientX > el.clientWidth * 0.4 && tid < 0) { tid = e.pointerId; drag = true; lx = e.clientX; ly = e.clientY; el.setPointerCapture(e.pointerId); }
      } else if (e.button === 2 || e.button === 1) { drag = true; lx = e.clientX; ly = e.clientY; el.setPointerCapture(e.pointerId); }
      else if (e.button === 0) this.attack(false);
    });
    this.on(el, "pointermove", (e: PointerEvent) => {
      if (!drag || (tid >= 0 && e.pointerId !== tid)) return;
      this.camYaw -= (e.clientX - lx) * 0.0055; this.camPitch = Math.max(-0.15, Math.min(1.25, this.camPitch + (e.clientY - ly) * 0.004));
      lx = e.clientX; ly = e.clientY;
    });
    const up = (e: PointerEvent) => { if (tid >= 0 && e.pointerId !== tid) return; drag = false; tid = -1; };
    this.on(el, "pointerup", up); this.on(el, "pointercancel", up);
    this.on(el, "wheel", (e: WheelEvent) => { this.camDist = Math.max(3.2, Math.min(12, this.camDist + e.deltaY * 0.006)); e.preventDefault(); }, { passive: false });
    this.on(window, "resize", () => this.resize());
    this.resize();
  }
  /** called by on-screen touch buttons */
  press(a: "attack" | "heavy" | "jump" | "dodge" | "s1" | "s2" | "s3" | "ult" | "interact" | "potion" | "weapon") {
    if (this.paused) return;
    if (a === "attack") this.attack(false); else if (a === "heavy") this.attack(true); else if (a === "jump") this.jump(); else if (a === "dodge") this.dodge();
    else if (a === "s1") this.useSkill(0); else if (a === "s2") this.useSkill(1); else if (a === "s3") this.useSkill(2); else if (a === "ult") this.useSkill(3);
    else if (a === "interact") this.interact(); else if (a === "potion") this.usePotion(); else this.cycleWeapon();
  }

  // =============================================================== helpers
  schedule(delay: number, fn: () => void) { this.events.push({ t: this.time + delay, fn }); }
  buffMul(k: "atk" | "def" | "spd") { let m = 1; for (const b of this.buffs) m *= b[k]; return m; }
  get alive() { return this.state !== "dead"; }
  nearestEnemy(range: number, from = this.pos, cone = -1, dir?: THREE.Vector3): Enemy | null {
    let best: Enemy | null = null, bd = range;
    for (const e of this.enemies) {
      if (e.state === "dead") continue;
      const d = e.pos.distanceTo(from) - e.rad;
      if (d >= bd) continue;
      if (cone > -1 && dir) { const v = e.pos.clone().sub(from).setY(0).normalize(); if (v.dot(dir) < cone) continue; }
      best = e; bd = d;
    }
    return best;
  }
  facing() { return new V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  camForward() { return new V(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw)); }
  tipPos(r: Robot = this.pr): THREE.Vector3 {
    const w = r.weapons[0];
    const t = (w?.userData.tip as THREE.Object3D) ?? r.root;
    r.root.updateMatrixWorld(true);
    return t.getWorldPosition(new V());
  }

  // =============================================================== player actions
  jump() {
    if (!this.alive || !this.grounded || this.state === "attack" || this.state === "dodge" || this.state === "hit" || this.st < 8) return;
    this.vy = 9.6; this.grounded = false; this.st -= 8; this.airTime = 0;
    this.ctl.cancel(); this.ctl.playOnce("jump", { speed: 1.3 });
    this.schedule(0.35, () => { if (!this.grounded && this.state === "free") this.ctl.cancel(); });
    this.fx.dust(this.pos.clone(), 1, 0xcfc8bb);
  }
  dodge() {
    if (!this.alive || this.state === "dodge" || this.state === "hit" || this.st < 22) return;
    this.st -= 22; this.state = "dodge"; this.invuln = 0.5;
    const mv = this.moveInput();
    this.dodgeDir = mv.lengthSq() > 0.01 ? mv.normalize() : this.facing().multiplyScalar(-1);
    if (mv.lengthSq() > 0.01) this.yaw = Math.atan2(mv.x, mv.z);
    this.ctl.cancel();
    this.ctl.playOnce("dodge", { speed: 1.15, onDone: () => { if (this.state === "dodge") this.state = "free"; } });
    this.burst(this.pos.clone().add(new V(0, 0.4, 0)), this.pr.palette.glow, 14, 3);
  }
  moveInput() {
    let x = this.joy.x, y = this.joy.y;
    const k = this.keys;
    if (k.has("w") || k.has("arrowup")) y += 1;
    if (k.has("s") || k.has("arrowdown")) y -= 1;
    if (k.has("d")) x += 1;
    if (k.has("a")) x -= 1;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    const f = this.camForward();
    return new V(f.x * y + Math.cos(this.camYaw) * x, 0, f.z * y - Math.sin(this.camYaw) * x);
  }
  attack(heavy: boolean) {
    if (!this.alive || this.state === "dodge" || this.state === "hit" || this.state === "skill") return;
    if (this.state === "attack") { this.queued = true; return; }
    const wid = this.weaponId(), W = WEAPONS[wid];
    const cost = heavy ? 18 : 5;
    if (this.st < cost) return;
    this.st -= cost;
    this.state = "attack";
    const spd = W.speed * this.buffMul("spd") * (heavy ? 0.8 : 1);
    const tgt = this.nearestEnemy(W.type === "ranged" ? 30 : 7, this.pos, 0.2, this.camForward().lengthSq() > 0 && this.moveInput().lengthSq() < 0.01 ? this.facing() : this.moveInput().normalize());
    this.target = tgt ?? this.target;
    if (tgt) this.yaw = Math.atan2(tgt.pos.x - this.pos.x, tgt.pos.z - this.pos.z);
    else if (W.type === "ranged") this.yaw = Math.atan2(this.camForward().x, this.camForward().z);
    const idx = heavy ? 3 : this.comboIdx % 3;
    let clip: ClipName = heavy ? "heavy" : (["attack1", "attack2", "attack3"][idx] as ClipName);
    if (W.clip === "shoot") clip = wid === "bow" ? "shootBow" : "shoot";
    const dur = this.ctl.duration(clip) / spd;
    const mult = heavy ? 2.4 : [1, 1.12, 1.7][idx];
    this.comboIdx = heavy ? 0 : this.comboIdx + 1; this.comboTimer = 1.1;
    this.queued = false;
    this.ctl.cancel();
    this.ctl.playOnce(clip, { speed: spd, onDone: () => { if (this.state === "attack") { this.state = "free"; if (this.queued) { this.queued = false; this.attack(false); } } } });
    this.lunge = W.type === "ranged" ? 0 : 0.18;
    const hitDelay = dur * (W.clip === "shoot" ? (wid === "bow" ? 0.55 : 0.18) : 0.42);
    const base = this.stats.atk * this.buffMul("atk");
    if (W.clip === "shoot") {
      this.schedule(hitDelay, () => this.shootPlayer(base * mult * (wid === "cannon" ? 1.6 : 1), wid));
    } else {
      const hits = wid === "dual" ? [0.32, 0.55] : [0.42];
      hits.forEach((ht) => this.schedule(dur * ht, () => { if (this.alive) this.meleeHit(W.range * (heavy ? 1.15 : 1), 125, (base * mult) / hits.length, heavy ? 3 : 1.4, wid === "dual" ? 0xb36bff : this.pr.palette.glow); }));
    }
    this.en = Math.min(this.stats.en, this.en + 2);
  }
  rollDamage(base: number, def: number, crit = 0.16) {
    const c = Math.random() < crit + (this.buffs.length ? 0.04 : 0);
    return { dmg: Math.max(1, Math.round(base * rnd(0.92, 1.08) * (c ? 1.85 : 1) * (100 / (100 + def)))), crit: c };
  }
  meleeHit(range: number, arc: number, base: number, kb: number, color: number) {
    const dir = this.facing();
    let any = false;
    for (const e of this.enemies) {
      if (e.state === "dead") continue;
      const v = e.pos.clone().sub(this.pos).setY(0);
      const d = v.length() - e.rad;
      if (d > range) continue;
      if (v.normalize().dot(dir) < Math.cos((arc / 2) * (Math.PI / 180)) && d > 1) continue;
      const r = this.rollDamage(base, e.def);
      this.hurtEnemy(e, r.dmg, r.crit, kb, color);
      any = true;
    }
    const tip = this.pos.clone().add(dir.clone().multiplyScalar(1.6)).add(new V(0, 1.2, 0));
    this.slashFx(tip, color);
    if (any) { this.shake = Math.max(this.shake, 0.12); this.en = Math.min(this.stats.en, this.en + 3); }
  }
  slashFx(p: THREE.Vector3, color: number) {
    this.burst(p, color, 10, 4);
  }
  shootPlayer(base: number, wid: WeaponId) {
    const tip = this.tipPos();
    const t = this.target && this.target.state !== "dead" ? this.target : this.nearestEnemy(30, this.pos, 0.55, this.facing());
    const dir = t ? t.pos.clone().add(new V(0, 1.2 * t.scale, 0)).sub(tip).normalize() : this.facing();
    const col = wid === "dual" ? 0xb36bff : this.pr.palette.glow;
    const big = wid === "cannon" ? 0.34 : wid === "staff" ? 0.26 : wid === "bow" ? 0.1 : 0.14;
    const r = this.rollDamage(base, 0);
    const ndir = dir.clone().normalize();
    this.spawnProj(tip, dir.multiplyScalar(wid === "bow" ? 42 : wid === "cannon" ? 26 : 34), r.dmg, true, big, col, wid === "bow", r.crit, wid === "cannon" ? 3 : 0);
    this.fx.muzzle(tip, ndir, col);
  }
  useSkill(i: number) {
    if (!this.alive || this.state === "dodge" || this.state === "hit") return;
    const def = CLASSES[this.save.cls], sk = def.skills[i];
    if (!sk || this.save.level < sk.unlock) { this.ev.onToast(sk ? `${sk.name} unlocks at level ${sk.unlock}` : "No skill", "warn"); return; }
    if ((this.cd[sk.id] ?? 0) > 0) return;
    if (this.en < sk.cost) { this.ev.onToast("Not enough energy", "warn"); return; }
    this.en -= sk.cost; this.cd[sk.id] = sk.cd; this.state = "skill"; this.queued = false;
    const clip: ClipName = sk.clip;
    const dur = this.ctl.duration(clip);
    if (sk.kind === "bolt" || sk.kind === "barrage") { const t = this.nearestEnemy(30, this.pos, 0.3, this.facing()); if (t) this.yaw = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z); else this.yaw = Math.atan2(this.camForward().x, this.camForward().z); }
    this.ctl.cancel();
    this.ctl.playOnce(clip, { speed: 1, onDone: () => { if (this.state === "skill") this.state = "free"; } });
    if (sk.ult) { this.invuln = Math.max(this.invuln, dur * 0.7); this.ev.onToast(`ULTIMATE: ${sk.name}`, "good"); }
    this.schedule(dur * (sk.ult ? 0.5 : 0.48), () => this.castSkill(sk));
  }
  castSkill(sk: SkillDef) {
    if (!this.alive) return;
    const mult = sk.mult * skillMult(this.save, sk.id);
    const base = this.stats.atk * this.buffMul("atk") * mult;
    const col = this.pr.palette.glow;
    const p = this.pos.clone();
    if (sk.kind === "nova") {
      this.explosion(p, (sk.radius ?? 6) / 3, col);
      this.ring(p, sk.radius ?? 6, col); if (sk.ult) { this.ring(p, (sk.radius ?? 6) * 0.6, 0xffffff); this.shake = 0.6; } else { this.shake = 0.3; }
      for (const e of this.enemies) if (e.state !== "dead" && e.pos.distanceTo(p) - e.rad < (sk.radius ?? 6)) { const r = this.rollDamage(base, e.def, 0.25); this.hurtEnemy(e, r.dmg, r.crit, 8, col); }
    } else if (sk.kind === "bolt") {
      const tip = this.tipPos();
      const t = this.nearestEnemy(34, this.pos, 0.3, this.facing());
      const dir = t ? t.pos.clone().add(new V(0, 1.2 * t.scale, 0)).sub(tip).normalize() : this.facing();
      const r = this.rollDamage(base, 0, 0.3);
      this.spawnProj(tip, dir.multiplyScalar(40), r.dmg, true, 0.4, col, true, r.crit, 2.5);
    } else if (sk.kind === "barrage") {
      const n = sk.ult ? 22 : 6;
      for (let k = 0; k < n; k++) this.schedule(sk.ult ? k * 0.05 : k * 0.04, () => {
        const tip = sk.ult ? this.pos.clone().add(new V(rnd(-6, 6), 12, rnd(-6, 6))) : this.tipPos();
        const t = this.nearestEnemy(34, this.pos, -1);
        const aim = t ? t.pos.clone().add(new V(rnd(-1, 1), 1, rnd(-1, 1))) : this.pos.clone().add(this.facing().multiplyScalar(12));
        const dir = aim.sub(tip).normalize();
        if (!sk.ult) dir.applyAxisAngle(new V(0, 1, 0), (k - (n - 1) / 2) * 0.09);
        const r = this.rollDamage(base, 0, 0.2);
        this.spawnProj(tip, dir.multiplyScalar(38), r.dmg, true, 0.14, col, true, r.crit, 1.2);
      });
    } else if (sk.kind === "dash") {
      const dir = this.facing(), startP = this.pos.clone();
      const steps = 9;
      for (let k = 1; k <= steps; k++) this.schedule(k * 0.02, () => { this.pos.addScaledVector(dir, sk.range / steps); resolveCollision(this.pos, 0.5); this.burst(this.pos.clone().add(new V(0, 1, 0)), col, 3, 2); });
      this.schedule(0.22, () => { for (const e of this.enemies) { if (e.state === "dead") continue; const to = e.pos.clone().sub(startP); const along = to.dot(dir); if (along > -1 && along < sk.range + 1.5 && to.clone().sub(dir.clone().multiplyScalar(along)).length() < 2 + e.rad) { const r = this.rollDamage(base, e.def, 0.3); this.hurtEnemy(e, r.dmg, r.crit, 4, col); } } });
    } else if (sk.kind === "heal") {
      this.hp = Math.min(this.stats.hp, this.hp + this.stats.hp * (sk.heal ?? 0.3));
      this.ring(p, sk.radius ?? 4, 0x6bffb0); this.burst(p.clone().add(new V(0, 1, 0)), 0x6bffb0, 40, 5);
      this.floatText(p.clone().add(new V(0, 2.4, 0)), `+${Math.round(this.stats.hp * (sk.heal ?? 0.3))}`, "#6bffb0", true);
      if (sk.radius) { for (const e of this.enemies) if (e.state !== "dead" && e.pos.distanceTo(p) < sk.radius) { const r = this.rollDamage(base, e.def); this.hurtEnemy(e, r.dmg, r.crit, 6, col); } }
    } else if (sk.kind === "buff" && sk.buff) {
      this.buffs = this.buffs.filter((b) => b.name !== sk.name);
      this.buffs.push({ atk: sk.buff.atk ?? 1, def: sk.buff.def ?? 1, spd: sk.buff.spd ?? 1, t: sk.buff.dur, name: sk.name });
      this.ring(p, 3, col); this.burst(p.clone().add(new V(0, 1, 0)), col, 30, 4);
    }
  }
  usePotion() {
    if (!this.alive || this.potionCd > 0) return;
    if (this.save.potions <= 0) { this.ev.onToast("No Repair Kits left", "warn"); return; }
    if (this.hp >= this.stats.hp) return;
    this.save.potions--; this.potionCd = 1.2;
    const heal = this.stats.hp * 0.45;
    this.hp = Math.min(this.stats.hp, this.hp + heal);
    this.floatText(this.pos.clone().add(new V(0, 2.4, 0)), `+${Math.round(heal)}`, "#6bffb0", true);
    this.burst(this.pos.clone().add(new V(0, 1, 0)), 0x6bffb0, 24, 3);
    this.ev.onChange();
  }
  cycleWeapon() {
    const ws = this.save.inv.filter((id) => ITEMS[id]?.slot === "weapon");
    if (ws.length < 2) return;
    const cur = ws.indexOf(this.save.equip.weapon ?? "");
    this.equipItem(ws[(cur + 1) % ws.length]);
    this.ev.onToast(`Weapon: ${ITEMS[this.save.equip.weapon!].name}`, "info");
  }
  equipItem(id: string) {
    const it = ITEMS[id];
    if (!it || it.slot === "potion" || !this.save.inv.includes(id)) return;
    this.save.equip[it.slot as Slot] = id;
    this.refreshStats(); this.applyEquipment(); this.ev.onChange(); this.persist();
  }
  unequip(slot: Slot) { delete this.save.equip[slot]; this.refreshStats(); this.applyEquipment(); this.ev.onChange(); this.persist(); }
  upgradeSkill(id: string) {
    const lv = this.save.skills[id] ?? 1;
    if (this.save.skillPts <= 0 || lv >= 6) return;
    this.save.skillPts--; this.save.skills[id] = lv + 1; this.ev.onChange(); this.persist();
  }
  buyPotion() {
    if (this.save.gold < 40) { this.ev.onToast("Not enough gold", "warn"); return; }
    this.save.gold -= 40; this.save.potions++; this.ev.onChange(); this.persist();
  }
  interact() {
    const d = this.pos.distanceTo(new V(0, this.pos.y, 14));
    if (d < 5) { this.paused = true; this.questEvent("talk"); this.ev.onDialog(); }
  }

  // =============================================================== combat core
  hurtEnemy(e: Enemy, dmg: number, crit: boolean, kb: number, color: number) {
    if (e.state === "dead") return;
    if (e.state === "defend") dmg = Math.round(dmg * 0.4);
    e.hp -= dmg; e.flash = 0.12; e.aggro = true; this.target = e;
    this.floatText(e.pos.clone().add(new V(0, 2.2 * e.scale, 0)), String(dmg), crit ? "#ffd45a" : "#ffffff", crit);
    this.burst(e.pos.clone().add(new V(0, 1.2 * e.scale, 0)), crit ? 0xffd45a : color, crit ? 18 : 8, 5);
    if (!e.boss && kb > 0) { const v = e.pos.clone().sub(this.pos).setY(0).normalize().multiplyScalar(kb * 0.35); e.pos.add(v); resolveCollision(e.pos, e.rad); }
    if (e.hp <= 0) { this.killEnemy(e); return; }
    if (!e.boss && !e.retreated && e.hp < e.max * 0.25) { e.retreated = true; e.state = "retreat"; e.t = 3.2; }
    else if (!e.boss && e.state !== "attack" && Math.random() < 0.55) { e.state = "hit"; e.t = 0.4; e.ctl.cancel(); e.ctl.playOnce("hit", { speed: 1.2 }); }
    else if (!e.boss && e.state === "chase" && Math.random() < 0.15) { e.state = "defend"; e.t = 0.9; e.ctl.cancel(); e.ctl.playOnce("guard", { onDone: undefined }); }
  }
  killEnemy(e: Enemy) {
    e.state = "dead"; e.hp = 0; e.respawn = e.boss ? 600 : 45; e.fade = 3;
    e.ctl.cancel(); e.ctl.playOnce("death", { hold: true, speed: 1 });
    this.explosion(e.pos.clone().add(new V(0, 0.8 * e.scale, 0)), e.boss ? 2.4 : 1.1, 0xff6a30);
    const xp = e.boss ? 2000 : 30 + e.level * 10, gold = e.boss ? 600 : 6 + e.level * 3 + Math.floor(rnd(0, 8));
    this.save.gold += gold; this.save.kills++;
    this.en = Math.min(this.stats.en, this.en + 8);
    const ups = grantXp(this.save, xp);
    this.floatText(e.pos.clone().add(new V(0, 3 * e.scale, 0)), `+${xp} XP`, "#4cd2ff", false);
    if (ups) {
      this.refreshStats(); this.hp = this.stats.hp; this.en = this.stats.en;
      this.ev.onToast(`LEVEL UP! Lv.${this.save.level}  (+${ups} skill point)`, "good");
      this.ring(this.pos.clone(), 4, 0xffd45a); this.burst(this.pos.clone().add(new V(0, 1, 0)), 0xffd45a, 60, 6);
      const cs = CLASSES[this.save.cls].skills.find((s) => s.unlock === this.save.level);
      if (cs) { this.save.skills[cs.id] = Math.max(1, this.save.skills[cs.id] ?? 1); this.ev.onToast(`Skill unlocked: ${cs.name}`, "good"); }
    }
    if (e.boss || Math.random() < 0.12) {
      const id = e.boss ? "crimson_legs" : LOOT_POOL[Math.floor(Math.random() * LOOT_POOL.length)];
      if (!this.save.inv.includes(id)) { this.save.inv.push(id); this.ev.onToast(`Loot: ${ITEMS[id].name}`, "loot"); }
    }
    if (Math.random() < 0.3) { this.save.potions++; this.ev.onToast("Loot: Repair Kit", "loot"); }
    this.questEvent(e.boss ? "boss" : "kill");
    this.ev.onChange();
    this.persist();
  }
  hurtPlayer(raw: number, from?: THREE.Vector3) {
    if (!this.alive || this.invuln > 0) return;
    const dmg = Math.max(1, Math.round(raw * rnd(0.9, 1.1) * (100 / (100 + this.stats.def * 1.4 * this.buffMul("def")))));
    this.hp -= dmg; this.shake = Math.max(this.shake, 0.25);
    this.floatText(this.pos.clone().add(new V(0, 2.5, 0)), String(dmg), "#ff5a4a", false);
    this.burst(this.pos.clone().add(new V(0, 1.2, 0)), 0xff5a33, 12, 4);
    if (from) { const v = this.pos.clone().sub(from).setY(0).normalize().multiplyScalar(0.5); this.pos.add(v); }
    if (this.hp <= 0) {
      this.hp = 0; this.state = "dead"; this.ctl.cancel(); this.ctl.playOnce("death", { hold: true });
      this.schedule(1.6, () => this.ev.onDeath());
      return;
    }
    if (this.state === "free" && dmg > this.stats.hp * 0.05) {
      this.state = "hit"; this.ctl.cancel();
      this.ctl.playOnce("hit", { speed: 1.2, onDone: () => { if (this.state === "hit") this.state = "free"; } });
    }
  }
  respawn() {
    this.paused = false; this.state = "free"; this.hp = this.stats.hp; this.en = this.stats.en; this.st = this.stats.st;
    this.pos.set(0, 0, 8); this.pos.y = heightAt(0, 8); this.vy = 0; this.invuln = 2;
    this.save.gold = Math.floor(this.save.gold * 0.9);
    this.ctl.cancel(); this.ctl.playOnce("land", {});
    this.ev.onChange(); this.persist();
  }

  // =============================================================== quests
  questEvent(kind: "talk" | "kill" | "reach" | "boss") {
    let changed = false;
    for (const [id, q] of Object.entries(this.save.quests)) {
      const def = QUESTS[id];
      if (q.state !== "active" || def.kind !== kind) continue;
      q.prog++; changed = true;
      if (q.prog >= def.goal) {
        q.state = "claimed";
        this.save.gold += def.gold;
        const ups = grantXp(this.save, def.xp);
        if (def.item && !this.save.inv.includes(def.item)) this.save.inv.push(def.item);
        for (const n of def.next ?? []) if (!this.save.quests[n]) this.save.quests[n] = { state: "active", prog: 0 };
        this.ev.onToast(`Quest complete: ${def.title}  +${def.xp} XP +${def.gold} gold${def.item ? ` + ${ITEMS[def.item].name}` : ""}`, "good");
        if (ups) { this.refreshStats(); this.hp = this.stats.hp; this.ev.onToast(`LEVEL UP! Lv.${this.save.level}`, "good"); }
      }
    }
    if (changed) { this.syncQuestWorld(); this.ev.onChange(); this.persist(); }
  }
  activeQuest() {
    const order = ["q1", "q2", "q3", "q4"];
    for (const id of order) { const q = this.save.quests[id]; if (q?.state === "active") return { def: QUESTS[id], q }; }
    return null;
  }
  syncQuestWorld() {
    const a = this.save.quests.q3?.state === "active";
    const f = ZONES[1];
    this.world.beacon.visible = a;
    this.world.beacon.position.set(f.cx + 10, heightAt(f.cx + 10, f.cz - 10) + 35, f.cz - 10);
  }

  // =============================================================== FX
  spawnProj(p: THREE.Vector3, vel: THREE.Vector3, dmg: number, friendly: boolean, r: number, color: number, pierce: boolean, crit: boolean, splash: number) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(this.geoOrb, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const halo = new THREE.Mesh(this.geoOrb, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    core.scale.setScalar(r * 0.6); halo.scale.setScalar(r * 1.5);
    if (pierce) { core.scale.set(r * 0.5, r * 0.5, r * 4); halo.scale.set(r * 1.3, r * 1.3, r * 6); }
    g.add(core, halo); g.position.copy(p); g.lookAt(p.clone().add(vel));
    this.scene.add(g);
    this.projs.push({ mesh: g, vel, life: 2.2, dmg, friendly, r, pierce, hit: new Set(), crit, splash, color });
  }
  burst(p: THREE.Vector3, color: number, n: number, speed: number) { this.fx.burst(p, color, n, speed); }
  ring(p: THREE.Vector3, max: number, color: number) { this.fx.ring(p, max, color); }
  explosion(p: THREE.Vector3, scale: number, color: number) { this.fx.explosion(p, scale, color); }
  floatText(p: THREE.Vector3, text: string, color: string, big: boolean) { this.floats.push({ p, text, color, t: 0, big }); }

  // =============================================================== main update
  loop() {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now(); const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc > 0.5) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; }
    if (!this.paused) this.update(dt); else this.animateIdleOnly(dt);
    this.render(dt);
  }
  animateIdleOnly(dt: number) { this.elder.ctl.update(dt, 0, false); this.ctl.update(dt * 0.0001, this.speed, false); }

  update(dt: number) {
    this.time += dt;
    this.save.time += dt;
    // timers
    for (let i = this.events.length - 1; i >= 0; i--) if (this.events[i].t <= this.time) { const f = this.events[i].fn; this.events.splice(i, 1); f(); }
    for (const k of Object.keys(this.cd)) if (this.cd[k] > 0) this.cd[k] -= dt;
    this.buffs = this.buffs.filter((b) => (b.t -= dt) > 0);
    this.invuln = Math.max(0, this.invuln - dt); this.potionCd = Math.max(0, this.potionCd - dt);
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0 && this.state !== "attack") this.comboIdx = 0; }
    this.world.update(this.time);

    const alive = this.alive;
    const mv = alive ? this.moveInput() : new V();
    const wantRun = (this.keys.has("shift") || this.touchRun) && mv.lengthSq() > 0.01 && this.st > 2;
    const spdMul = this.stats.spd * this.buffMul("spd");
    let target = 0;
    if (alive && (this.state === "free" || (this.state === "attack" && false))) {
      const mag = Math.min(1, mv.length());
      target = mag > 0.05 ? (wantRun ? 8.8 : 4.6) * spdMul * (mag < 0.6 ? 0.7 : 1) : 0;
      if (mag > 0.05) { this.yaw = lerpAngle(this.yaw, Math.atan2(mv.x, mv.z), dt * 12); }
      const dirn = mv.clone().normalize();
      this.pos.x += dirn.x * target * dt * (mag > 0.05 ? 1 : 0); this.pos.z += dirn.z * target * dt * (mag > 0.05 ? 1 : 0);
      if (wantRun && this.grounded) this.st -= 14 * dt; else this.st = Math.min(this.stats.st, this.st + (mag > 0.05 ? 14 : 24) * dt);
    } else {
      this.st = Math.min(this.stats.st, this.st + 12 * dt);
    }
    if (this.state === "dodge") { this.pos.addScaledVector(this.dodgeDir, 13 * Math.max(0, 1 - this.ctl.progress * 1.1) * dt); target = 6; }
    if (this.lunge > 0) { this.lunge -= dt; this.pos.addScaledVector(this.facing(), 5 * dt); }
    this.speed += (target - this.speed) * Math.min(1, dt * 10);
    // collision + vertical
    resolveCollision(this.pos, 0.5);
    const gh = heightAt(this.pos.x, this.pos.z);
    this.vy -= 28 * dt; this.pos.y += this.vy * dt;
    if (this.pos.y <= gh) {
      if (!this.grounded && this.airTime > 0.3 && this.state === "free") { this.ctl.cancel(); this.ctl.playOnce("land", { speed: 1.2 }); this.fx.dust(this.pos.clone(), 1.2, 0xcfc8bb); }
      this.pos.y = gh; this.vy = 0; this.grounded = true; this.airTime = 0;
    } else if (this.pos.y > gh + 0.12) { this.grounded = false; this.airTime += dt; }
    if (this.pos.y < gh + 0.12 && this.vy <= 0) { this.pos.y = Math.max(this.pos.y, gh); }
    this.en = Math.min(this.stats.en, this.en + 3.5 * dt);
    // apply to model
    this.pr.root.position.copy(this.pos);
    this.pr.root.rotation.y = this.yaw;
    this.ctl.speedScale = 1;
    this.ctl.update(dt, this.speed, !this.grounded && this.state === "free");
    // zone / quest checks
    const z = zoneAt(this.pos.x, this.pos.z);
    if (this.save.quests.q3?.state === "active" && z.id === "forest" && Math.hypot(this.pos.x - ZONES[1].cx, this.pos.z - ZONES[1].cz) < 55) this.questEvent("reach");

    this.updateEnemies(dt);
    this.updateCompanion(dt);
    this.updateProjectiles(dt);
    this.updateFx(dt);
    this.elder.ctl.update(dt, 0, false);
    this.elder.marker.rotation.y += dt * 2; this.elder.marker.position.y = heightAt(0, 14) + 3 + Math.sin(this.time * 2) * 0.12;
    this.elder.marker.visible = this.save.quests.q1?.state === "active" || this.pos.distanceTo(this.elder.robot.root.position) < 8;
    // lights follow player
    this.sun.position.set(this.pos.x - 32, this.pos.y + 46, this.pos.z + 24);
    this.sun.target.position.copy(this.pos);
    this.world.sky.position.copy(this.camera.position);

    this.hudT += dt; this.saveT += dt; this.mapT += dt;
    if (this.hudT > 0.1) { this.hudT = 0; this.ev.onHud(this.hud()); }
    if (this.mapT > 0.12) { this.mapT = 0; this.drawMinimap(); }
    if (this.saveT > 12) { this.saveT = 0; this.persist(); }
  }

  updateEnemies(dt: number) {
    this.lodT += dt;
    const doLod = this.lodT > 0.3;
    if (doLod) this.lodT = 0;
    const cam = this.camera.position;
    const inCity = zoneAt(this.pos.x, this.pos.z).id === "city";
    for (const e of this.enemies) {
      const toP = this.pos.clone().sub(e.pos).setY(0);
      const dist = toP.length();
      const dc = e.pos.distanceTo(cam);
      if (doLod) {
        e.robot.root.visible = dc < (this.quality === "low" ? 70 : 110) || e.boss;
        const near = dc < 24;
        e.robot.setLod(near && e.robot.levels.length > 1 ? 0 : e.robot.levels.length - 1);
        if (e.robot.levels.length > 1) { const lv = e.robot.levels[0]; lv.meshes.forEach((m) => (m.castShadow = dc < 18)); }
      }
      if (e.flash > 0) {
        e.flash -= dt;
        const on = e.flash > 0;
        for (const k of ["white", "blue", "silver", "gold"] as const) { e.robot.mats[k].emissive.setHex(on ? 0xff3010 : 0x000000); e.robot.mats[k].emissiveIntensity = on ? 0.8 : 1; }
      }
      if (e.state === "dead") {
        e.t += dt;
        e.ctl.update(dt, 0, false);
        if (e.t > e.fade + 2) e.robot.root.visible = false;
        e.respawn -= dt;
        if (e.respawn <= 0) {
          e.state = "patrol"; e.hp = e.max; e.pos.copy(e.home); e.ctl.cancel(); e.robot.root.visible = true; e.retreated = false; e.aggro = false; e.t = 0;
          e.robot.root.position.copy(e.pos);
        }
        e.robot.root.position.y = heightAt(e.pos.x, e.pos.z);
        continue;
      }
      if (!e.robot.root.visible && dist > 60) continue;
      e.cd -= dt; e.t -= dt;
      const detect = e.boss ? 34 : 17;
      let moveTo: THREE.Vector3 | null = null, spd = 0;
      const playerOk = this.alive && !inCity;
      switch (e.state) {
        case "patrol":
          if (e.t <= 0) { e.dest.set(e.home.x + rnd(-8, 8), 0, e.home.z + rnd(-8, 8)); e.t = rnd(3, 6); }
          { const dd = e.dest.clone().sub(e.pos).setY(0); if (dd.length() > 1) { moveTo = e.dest; spd = 1.8; } }
          if (playerOk && (dist < detect || (e.aggro && dist < detect * 2))) { e.state = "chase"; e.aggro = true; }
          break;
        case "chase": {
          if (!playerOk || dist > detect * 2.4) { e.state = "patrol"; e.aggro = false; break; }
          const range = e.boss ? 6.5 : e.ranged ? 13 : 2.2 * e.scale;
          if (dist < range && e.cd <= 0) { this.enemyAttack(e); break; }
          if (dist > range * 0.85) { moveTo = this.pos; spd = e.boss ? 4.2 : 3.6 + e.level * 0.06; }
          else if (e.ranged && dist < 7) { moveTo = e.pos.clone().sub(toP.clone().normalize().multiplyScalar(4)); spd = 3; }
          break;
        }
        case "attack":
          if (e.swing > 0) { e.swing -= dt; if (e.swing <= 0) this.enemyStrike(e); }
          if (e.t <= 0) { e.state = "chase"; }
          e.yaw = lerpAngle(e.yaw, Math.atan2(toP.x, toP.z), dt * 5);
          break;
        case "defend":
          e.yaw = lerpAngle(e.yaw, Math.atan2(toP.x, toP.z), dt * 5);
          if (e.t <= 0) e.state = "chase";
          break;
        case "hit":
          if (e.t <= 0) e.state = "chase";
          break;
        case "retreat": {
          const away = e.pos.clone().sub(this.pos).setY(0).normalize().multiplyScalar(10).add(e.pos);
          moveTo = away; spd = 5.2; e.hp = Math.min(e.max, e.hp + e.max * 0.03 * dt);
          if (e.t <= 0) { e.state = "chase"; }
          break;
        }
      }
      if (moveTo && spd > 0) {
        const v = moveTo.clone().sub(e.pos).setY(0);
        if (v.lengthSq() > 0.01) { v.normalize(); e.yaw = lerpAngle(e.yaw, Math.atan2(v.x, v.z), dt * 8); e.pos.addScaledVector(v, spd * dt); }
      }
      // separation
      resolveCollision(e.pos, e.rad * 0.7);
      e.pos.y = heightAt(e.pos.x, e.pos.z);
      e.speed += (spd - e.speed) * Math.min(1, dt * 8);
      e.robot.root.position.copy(e.pos); e.robot.root.rotation.y = e.yaw;
      if (e.robot.root.visible) e.ctl.update(dt, e.speed, false);
    }
    // sustain target if far/dead
    if (this.target && (this.target.state === "dead" || this.target.pos.distanceTo(this.pos) > 40)) this.target = null;
  }
  enemyAttack(e: Enemy) {
    e.state = "attack"; e.cd = e.boss ? 2.4 : e.ranged ? 2.3 : 1.7; e.combo++;
    e.ctl.cancel();
    if (e.boss) { e.ctl.playOnce("heavy", { speed: 0.6 }); e.swing = 0.9; e.t = 1.6; }
    else if (e.ranged) { e.ctl.playOnce("shoot", { speed: 0.9 }); e.swing = 0.25; e.t = 0.6; }
    else { e.ctl.playOnce("attack1", { speed: 0.9 }); e.swing = 0.42; e.t = 0.7; }
  }
  enemyStrike(e: Enemy) {
    if (e.state === "dead") return;
    const col = 0xff3a22;
    if (e.boss) {
      this.explosion(e.pos.clone().add(new V(0, 0.5, 0)), 1.6, col); this.shake = Math.max(this.shake, 0.5);
      if (this.pos.distanceTo(e.pos) < 7.5 + 0.5) this.hurtPlayer(e.atk * 1.1, e.pos);
      if (e.combo % 3 === 0) for (let k = -2; k <= 2; k++) { const dir = this.pos.clone().add(new V(0, 1, 0)).sub(e.pos.clone().add(new V(0, 3, 0))).normalize().applyAxisAngle(new V(0, 1, 0), k * 0.18); this.spawnProj(e.pos.clone().add(new V(0, 3.2, 0)), dir.multiplyScalar(16), e.atk * 0.5, false, 0.3, col, false, false, 0); }
    } else if (e.ranged) {
      const tip = this.tipPos(e.robot);
      const dir = this.pos.clone().add(new V(0, 1.2, 0)).sub(tip).normalize();
      this.fx.muzzle(tip, dir, col);
      this.spawnProj(tip, dir.multiplyScalar(22), e.atk, false, 0.16, col, false, false, 0);
    } else if (this.pos.distanceTo(e.pos) < 2.2 * e.scale + 0.9) {
      this.hurtPlayer(e.atk, e.pos);
      this.burst(this.pos.clone().add(new V(0, 1.2, 0)), col, 8, 4);
    }
  }
  updateCompanion(dt: number) {
    const c = this.comp;
    if (!c) return;
    const def = CLASSES[c.robot.spec.cls as ClassId];
    const W = WEAPONS[def.weapon];
    c.cd -= dt; c.heal -= dt; c.busy -= dt;
    const d = c.pos.distanceTo(this.pos);
    if (d > 45) { c.pos.copy(this.pos).add(new V(2, 0, 2)); }
    const foe = this.alive ? this.nearestEnemy(W.type === "ranged" ? 20 : 12, this.pos, -1) : null;
    let goal = this.pos.clone().add(new V(Math.cos(this.camYaw) * 2.4 - Math.sin(this.camYaw) * 1.4, 0, -Math.sin(this.camYaw) * 2.4 - Math.cos(this.camYaw) * 1.4));
    let stop = 1.2;
    if (foe) {
      const dir = c.pos.clone().sub(foe.pos).setY(0).normalize();
      const want = W.type === "ranged" ? 11 : 2.4 * foe.scale;
      goal = foe.pos.clone().add(dir.multiplyScalar(want)); stop = 0.8;
      const fd = foe.pos.distanceTo(c.pos);
      if (c.cd <= 0 && c.busy <= 0 && fd < (W.type === "ranged" ? 17 : 3.4 * foe.scale)) {
        c.cd = def.id === "assassin" ? 0.9 : 1.5; c.busy = 0.55;
        c.yaw = Math.atan2(foe.pos.x - c.pos.x, foe.pos.z - c.pos.z);
        c.ctl.cancel(); c.ctl.playOnce(W.clip === "shoot" ? (def.weapon === "bow" ? "shootBow" : "shoot") : "attack1", { speed: 1.1 });
        const dmg = this.stats.atk * 0.4;
        this.schedule(0.3, () => {
          if (foe.state === "dead") return;
          if (W.type === "ranged") { const tip = this.tipPos(c.robot); const dir = foe.pos.clone().add(new V(0, 1.2 * foe.scale, 0)).sub(tip).normalize(); this.spawnProj(tip, dir.multiplyScalar(32), Math.round(dmg), true, 0.12, c.robot.palette.glow, false, false, 0); }
          else { const r = this.rollDamage(dmg, foe.def); this.hurtEnemy(foe, r.dmg, r.crit, 2, c.robot.palette.glow); }
        });
      }
    }
    if (def.id === "medic" && c.heal <= 0 && this.hp < this.stats.hp * 0.7 && this.alive) {
      c.heal = 9; this.hp = Math.min(this.stats.hp, this.hp + this.stats.hp * 0.12);
      this.ring(this.pos.clone(), 3, 0x6bffb0); this.burst(this.pos.clone().add(new V(0, 1, 0)), 0x6bffb0, 18, 3);
      this.floatText(this.pos.clone().add(new V(0, 2.8, 0)), `+${Math.round(this.stats.hp * 0.12)}`, "#6bffb0", false);
    }
    const v = goal.clone().sub(c.pos).setY(0);
    let spd = 0;
    if (c.busy <= 0 && v.length() > stop) { spd = Math.min(9, 2 + v.length() * 1.6); v.normalize(); c.pos.addScaledVector(v, spd * dt); c.yaw = lerpAngle(c.yaw, Math.atan2(v.x, v.z), dt * 8); }
    else if (c.busy <= 0) c.yaw = lerpAngle(c.yaw, this.yaw, dt * 3);
    resolveCollision(c.pos, 0.5);
    c.pos.y = heightAt(c.pos.x, c.pos.z);
    c.robot.root.position.copy(c.pos); c.robot.root.rotation.y = c.yaw;
    c.ctl.update(dt, spd, false);
  }
  updateProjectiles(dt: number) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      this.fx.trail(p.mesh.position, p.color);
      let kill = p.life <= 0;
      const pp = p.mesh.position;
      if (pp.y < heightAt(pp.x, pp.z) + 0.1) kill = true;
      if (p.friendly) {
        for (const e of this.enemies) {
          if (e.state === "dead" || p.hit.has(e)) continue;
          const dx = pp.x - e.pos.x, dz = pp.z - e.pos.z, dy = pp.y - (e.pos.y + 1.2 * e.scale);
          if (Math.hypot(dx, dz) < e.rad + p.r && Math.abs(dy) < 1.8 * e.scale) {
            p.hit.add(e);
            this.hurtEnemy(e, p.dmg, p.crit, 2, p.color);
            if (p.splash > 0) { this.explosion(pp, p.splash / 2.2, p.color); for (const o of this.enemies) if (o !== e && o.state !== "dead" && o.pos.distanceTo(pp) < p.splash) this.hurtEnemy(o, Math.round(p.dmg * 0.5), false, 3, p.color); }
            if (!p.pierce) { kill = true; break; }
          }
        }
      } else if (this.alive && Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z) < 0.7 + p.r && Math.abs(pp.y - (this.pos.y + 1.1)) < 1.4) {
        this.hurtPlayer(p.dmg, pp); kill = true;
      }
      if (kill) { this.burst(pp.clone(), p.color, 8, 3); this.scene.remove(p.mesh); p.mesh.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).dispose(); }); this.projs.splice(i, 1); }
    }
  }
  updateFx(dt: number) {
    this.fx.update(dt);
    for (let i = this.floats.length - 1; i >= 0; i--) { this.floats[i].t += dt; if (this.floats[i].t > 1.1) this.floats.splice(i, 1); }
    this.shake = Math.max(0, this.shake - dt * 1.6);
  }

  // =============================================================== camera / render / overlay
  render(dt: number) {
    const target = this.pos.clone().add(new V(0, 1.75, 0));
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const want = new V(target.x + Math.sin(this.camYaw) * cp * this.camDist, target.y + sp * this.camDist, target.z + Math.cos(this.camYaw) * cp * this.camDist);
    const gh = heightAt(want.x, want.z) + 0.6;
    if (want.y < gh) want.y = gh;
    if (this.camPos.lengthSq() === 0) this.camPos.copy(want);
    this.camPos.lerp(want, 1 - Math.exp(-dt * (this.paused ? 4 : 12)));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) this.camera.position.add(new V(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(this.shake * 0.12));
    this.camera.lookAt(target);
    // keyboard camera
    if (!this.paused) { if (this.keys.has("arrowleft") || this.keys.has("q")) this.camYaw += dt * 2; if (this.keys.has("arrowright")) this.camYaw -= dt * 2; }
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    this.drawOverlay();
  }
  drawOverlay() {
    const w = this.host.clientWidth, h = this.host.clientHeight, c = this.octx;
    c.clearRect(0, 0, w, h);
    const proj = (p: THREE.Vector3) => { const v = p.clone().project(this.camera); return v.z > 1 ? null : { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h }; };
    c.textAlign = "center";
    for (const e of this.enemies) {
      if (e.state === "dead" || !e.robot.root.visible) continue;
      if (!(e === this.target || e.hp < e.max) || e.pos.distanceTo(this.pos) > 30 || e.boss) continue;
      const s = proj(e.pos.clone().add(new V(0, 2.5 * e.scale, 0)));
      if (!s) continue;
      c.fillStyle = "rgba(0,0,0,.6)"; c.fillRect(s.x - 28, s.y - 4, 56, 7);
      c.fillStyle = e.hp / e.max > 0.3 ? "#ff4a3a" : "#ffb02e"; c.fillRect(s.x - 27, s.y - 3, 54 * (e.hp / e.max), 5);
      c.font = "bold 11px system-ui"; c.fillStyle = "#fff"; c.fillText(`${e.name} Lv.${e.level}`, s.x, s.y - 9);
    }
    const ep = this.elder.robot.root.position;
    const es = proj(new V(ep.x, ep.y + 3.5, ep.z));
    if (es && this.pos.distanceTo(ep) < 30) { c.font = "bold 12px system-ui"; c.fillStyle = "#ffd45a"; c.fillText("Elder Unit", es.x, es.y); }
    if (this.comp) { const cs = proj(this.comp.pos.clone().add(new V(0, 2.5, 0))); if (cs) { c.font = "bold 11px system-ui"; c.fillStyle = "#6bffd8"; c.fillText(CLASSES[this.comp.robot.spec.cls as ClassId].name, cs.x, cs.y); } }
    for (const f of this.floats) {
      const s = proj(f.p.clone().add(new V(0, f.t * 1.4, 0)));
      if (!s) continue;
      c.globalAlpha = Math.max(0, 1 - f.t / 1.1);
      c.font = `${f.big ? "bold 26px" : "bold 18px"} system-ui`;
      c.lineWidth = 4; c.strokeStyle = "rgba(0,0,0,.75)"; c.strokeText(f.text, s.x, s.y);
      c.fillStyle = f.color; c.fillText(f.text, s.x, s.y);
    }
    c.globalAlpha = 1;
  }
  drawMinimap() {
    const cv = this.minimap;
    if (!cv) return;
    const c = cv.getContext("2d")!, S = cv.width, R = S / 2, sc = 0.9;
    c.clearRect(0, 0, S, S);
    c.save(); c.beginPath(); c.arc(R, R, R - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = "#0b1628"; c.fillRect(0, 0, S, S);
    c.translate(R, R); c.rotate(this.camYaw);
    const px = (x: number) => (x - this.pos.x) * sc, pz = (z: number) => (z - this.pos.z) * sc;
    c.fillStyle = "#355a2e"; c.fillRect(px(-HALF), pz(-HALF), HALF * 2 * sc, HALF * 2 * sc);
    for (const z of ZONES) { c.fillStyle = "#" + z.color.toString(16).padStart(6, "0"); c.globalAlpha = 0.75; c.beginPath(); c.arc(px(z.cx), pz(z.cz), z.r * sc, 0, 7); c.fill(); }
    c.globalAlpha = 1;
    const dot = (x: number, z: number, col: string, r = 3) => { c.fillStyle = col; c.beginPath(); c.arc(px(x), pz(z), r, 0, 7); c.fill(); };
    for (const e of this.enemies) if (e.state !== "dead" && e.pos.distanceTo(this.pos) < 110) dot(e.pos.x, e.pos.z, e.boss ? "#ff2a2a" : "#ff6a4a", e.boss ? 6 : 2.6);
    dot(0, 14, "#ffd45a", 4);
    if (this.comp) dot(this.comp.pos.x, this.comp.pos.z, "#6bffd8", 3);
    if (this.save.quests.q3?.state === "active") dot(ZONES[1].cx + 10, ZONES[1].cz - 10, "#4cd2ff", 5);
    if (this.save.quests.q4?.state === "active" && this.boss) dot(this.boss.pos.x, this.boss.pos.z, "#ff2a2a", 7);
    c.rotate(-this.camYaw);
    c.rotate(this.camYaw - this.yaw + Math.PI);
    c.fillStyle = "#ffffff"; c.beginPath(); c.moveTo(0, -7); c.lineTo(5, 6); c.lineTo(0, 3); c.lineTo(-5, 6); c.closePath(); c.fill();
    c.restore();
    c.strokeStyle = "#4cd2ff"; c.lineWidth = 2; c.beginPath(); c.arc(R, R, R - 2, 0, Math.PI * 2); c.stroke();
  }

  hud(): HudState {
    const def = CLASSES[this.save.cls];
    const aq = this.activeQuest();
    const t = this.target && this.target.state !== "dead" ? this.target : null;
    const near = this.pos.distanceTo(new V(0, this.pos.y, 14)) < 5;
    const bossNear = this.boss && this.boss.state !== "dead" && this.boss.pos.distanceTo(this.pos) < 45 && this.boss.aggro;
    return {
      hp: this.hp, maxHp: this.stats.hp, en: this.en, maxEn: this.stats.en, st: this.st, maxSt: this.stats.st, xp: this.save.xp, xpNeed: xpNeed(this.save.level), level: this.save.level,
      gold: this.save.gold, potions: this.save.potions, zone: zoneAt(this.pos.x, this.pos.z).name,
      quest: aq ? { title: aq.def.title, prog: aq.q.prog, goal: aq.def.goal, desc: aq.def.desc } : null,
      skills: def.skills.map((s, i) => ({ id: s.id, name: s.name, cd: Math.max(0, this.cd[s.id] ?? 0), cdMax: s.cd, cost: s.cost, unlock: s.unlock, unlocked: this.save.level >= s.unlock, ult: !!s.ult, key: i === 3 ? "R" : String(i + 1) })),
      boss: bossNear && this.boss ? { name: this.boss.name, hp: this.boss.hp, max: this.boss.max } : null,
      target: t && !t.boss ? { name: t.name, level: t.level, hp: t.hp, max: t.max } : null,
      prompt: near ? "Press E — talk to Elder Unit" : null, fps: this.fps, buffs: this.buffs.map((b) => b.name), weapon: WEAPONS[this.weaponId()].name, name: this.save.name, dead: !this.alive, tris: this.pr.currentTris(),
    };
  }
  persist() {
    this.save.pos = [this.pos.x, this.pos.z]; this.save.hp = this.hp;
    writeSave(this.save);
  }

  // =============================================================== self test (movement / collision / camera / weapons)
  selfTest(): { name: string; pass: boolean; detail: string }[] {
    const out: { name: string; pass: boolean; detail: string }[] = [];
    const t = (name: string, pass: boolean, detail = "") => out.push({ name, pass, detail });
    const p = { x: ZONES[1].cx, z: ZONES[1].cz };
    let hit = false;
    for (let i = 0; i < 400 && !hit; i++) { const q = { x: p.x + (i % 20) * 3 - 30, z: p.z + Math.floor(i / 20) * 3 - 30 }; const c = { ...q }; if (resolveCollision(c, 0.5) && (c.x !== q.x || c.z !== q.z)) hit = true; }
    t("Collision resolves overlaps (forest scan)", hit);
    const hs = [heightAt(0, 0), heightAt(100, -100), heightAt(-95, 85), heightAt(190, 190)];
    t("Terrain height finite", hs.every(Number.isFinite), hs.map((n) => n.toFixed(1)).join(", "));
    t("Camera follows player", this.camera.position.distanceTo(this.pos) < 20, `distance ${this.camera.position.distanceTo(this.pos).toFixed(1)} m`);
    t("Player root bone parented", this.pr.bones.get("Root")?.parent === this.pr.root);
    const w = this.pr.weapons[0];
    t("Weapon attached to hand bone", !!w && !!w.parent && (w.parent.parent?.name?.startsWith("Hand_") ?? false) , w ? `${w.name} → ${w.parent?.parent?.name}` : "no weapon");
    t("Enemies spawned", this.enemies.length > 5, `${this.enemies.length} (boss: ${!!this.boss})`);
    t("Camera clears terrain", this.camera.position.y >= heightAt(this.camera.position.x, this.camera.position.z));
    t("Save serialisable", JSON.stringify(this.save).length > 50);
    return out;
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.persist();
    for (const [t, n, f] of this.handlers) t.removeEventListener(n, f);
    this.composer?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.overlay.remove();
  }
}
