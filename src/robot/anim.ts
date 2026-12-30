// Animation system: procedural + keyframed AnimationClips, driven by THREE.AnimationMixer with weight-blended state machine.
// Conventions: character faces +Z, +X = left (_L). rx<0 swings limbs forward, knees bend with rx>0.
import * as THREE from "three";
import type { Robot } from "./robot";

const DEG = Math.PI / 180;
const D = (x: number) => x * DEG;
type E3 = [number, number, number];
interface Pose {
  r: Map<string, E3>;
  root: E3;
}
const newPose = (): Pose => ({ r: new Map(), root: [0, 0, 0] });
function put(P: Pose, bone: string, x: number, y = 0, z = 0) {
  const c = P.r.get(bone);
  if (c) { c[0] += x; c[1] += y; c[2] += z; } else P.r.set(bone, [x, y, z]);
}
/** set both sides: left gets (x,y,z), right gets mirrored (x,-y,-z) */
function sym(P: Pose, bone: string, x: number, y = 0, z = 0) {
  put(P, bone + "_L", x, y, z);
  put(P, bone + "_R", x, -y, -z);
}
const ease = (t: number) => t * t * (3 - 2 * t);
function sample(ch: number[], t: number): number {
  if (t <= ch[0]) return ch[1];
  for (let i = 0; i < ch.length - 2; i += 2) {
    if (t <= ch[i + 2]) {
      const u = (t - ch[i]) / (ch[i + 2] - ch[i]);
      return ch[i + 1] + (ch[i + 3] - ch[i + 1]) * ease(u);
    }
  }
  return ch[ch.length - 1];
}

type Ch = number[];
interface BoneKeys { x?: Ch; y?: Ch; z?: Ch }
interface ClipData { dur: number; loop?: boolean; bones: Record<string, BoneKeys>; root?: BoneKeys }

function dataSampler(d: ClipData) {
  return (u: number): Pose => {
    const P = newPose();
    for (const [name, k] of Object.entries(d.bones)) {
      const x = k.x ? sample(k.x, u) * DEG : 0, y = k.y ? sample(k.y, u) * DEG : 0, z = k.z ? sample(k.z, u) * DEG : 0;
      if (name.endsWith("_S")) sym(P, name.slice(0, -2), x, y, z);
      else put(P, name, x, y, z);
    }
    if (d.root) P.root = [d.root.x ? sample(d.root.x, u) : 0, d.root.y ? sample(d.root.y, u) : 0, d.root.z ? sample(d.root.z, u) : 0];
    return P;
  };
}

function build(name: string, dur: number, loop: boolean, fn: (u: number) => Pose, fps = 30): THREE.AnimationClip {
  const n = Math.max(4, Math.round(dur * fps));
  const times: number[] = [];
  const poses: Pose[] = [];
  for (let i = 0; i <= n; i++) {
    times.push((i / n) * dur);
    poses.push(fn(i / n));
  }
  const names = new Set<string>();
  poses.forEach((p) => p.r.forEach((_v, k) => names.add(k)));
  const tracks: THREE.KeyframeTrack[] = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const b of names) {
    const vals: number[] = [];
    for (const p of poses) {
      const r = p.r.get(b) ?? [0, 0, 0];
      q.setFromEuler(e.set(r[0], r[1], r[2], "XYZ"));
      vals.push(q.x, q.y, q.z, q.w);
    }
    // make quaternions continuous (avoid long-way slerp)
    for (let i = 4; i < vals.length; i += 4) {
      const dot = vals[i] * vals[i - 4] + vals[i + 1] * vals[i - 3] + vals[i + 2] * vals[i - 2] + vals[i + 3] * vals[i - 1];
      if (dot < 0) for (let k = 0; k < 4; k++) vals[i + k] = -vals[i + k];
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, vals));
  }
  const rv: number[] = [];
  poses.forEach((p) => rv.push(...p.root));
  tracks.push(new THREE.VectorKeyframeTrack("Root.position", times, rv));
  const clip = new THREE.AnimationClip(name, dur, tracks);
  (clip as unknown as { userData: { loop: boolean } }).userData = { loop };
  return clip;
}

export type ClipName =
  | "idle" | "walk" | "run" | "jump" | "fall" | "land" | "dodge" | "attack1" | "attack2" | "attack3" | "heavy"
  | "shoot" | "shootBow" | "special" | "ultimate" | "hit" | "death" | "victory" | "guard";
export const CLIP_NAMES: ClipName[] = ["idle", "walk", "run", "jump", "fall", "land", "dodge", "attack1", "attack2", "attack3", "heavy", "shoot", "shootBow", "special", "ultimate", "hit", "death", "victory", "guard"];
export const CLIP_LABEL: Record<ClipName, string> = {
  idle: "Idle", walk: "Walk", run: "Run", jump: "Jump", fall: "Airborne", land: "Landing", dodge: "Dodge", attack1: "Attack 1", attack2: "Attack 2 (combo)",
  attack3: "Attack 3 (finisher)", heavy: "Heavy attack", shoot: "Shoot (rifle)", shootBow: "Shoot (bow)", special: "Special skill", ultimate: "Ultimate skill",
  hit: "Hit reaction", death: "Death", victory: "Victory", guard: "Guard",
};

export function buildClips(stride = 1): Record<ClipName, THREE.AnimationClip> {
  const C = {} as Record<ClipName, THREE.AnimationClip>;
  const sn = Math.sin, cs = Math.cos;

  // ---------------------------------------------------------------- idle
  C.idle = build("idle", 3.2, true, (u) => {
    const P = newPose(), f = u * Math.PI * 2, s = sn(f), s2 = sn(f - 0.9);
    P.root[1] = 0.008 * s;
    put(P, "Hips", D(1) * s2);
    put(P, "Spine", D(2) + D(1) * s2);
    put(P, "Chest", D(1.5) * s2);
    put(P, "Neck", -D(1) * s2);
    put(P, "Head", -D(1.5) + D(1) * s, D(3) * sn(f + 1));
    sym(P, "Shoulder", 0, 0, D(1) * s);
    put(P, "UpperArm_L", D(3) * s2, 0, -D(8) + D(1) * s);
    put(P, "UpperArm_R", -D(14) + D(2) * s2, 0, D(8) - D(1) * s);
    put(P, "Forearm_L", -D(24));
    put(P, "Forearm_R", -D(48) - D(2) * s);
    put(P, "UpperLeg_L", -D(5), 0, D(3));
    put(P, "LowerLeg_L", D(9));
    put(P, "Foot_L", -D(4), 0, -D(3));
    put(P, "UpperLeg_R", D(2), 0, -D(3));
    put(P, "LowerLeg_R", D(5));
    put(P, "Foot_R", -D(7), 0, D(3));
    return P;
  });

  // ---------------------------------------------------------------- locomotion cycles
  const gait = (amp: number, kneeA: number, armA: number, bob: number, lean: number, elbow: number, twist: number) => (u: number): Pose => {
    const P = newPose(), f = u * Math.PI * 2;
    P.root[1] = bob * cs(2 * f) - bob * 0.5;
    P.root[0] = 0.012 * sn(f);
    put(P, "Hips", D(lean * 0.4), -D(twist) * sn(f), D(2.5) * sn(f));
    put(P, "Spine", D(lean * 0.6), D(twist * 1.2) * sn(f), -D(2) * sn(f));
    put(P, "Chest", 0, D(twist * 0.6) * sn(f));
    put(P, "Head", -D(lean * 0.7), -D(twist * 1.2) * sn(f));
    for (const side of [0, 1]) {
      const S = side ? "R" : "L", ph = f + side * Math.PI, s = sn(ph), c = cs(ph);
      const thigh = -amp * s - D(2), knee = D(7) + kneeA * Math.pow(Math.max(0, cs(ph + 0.5)), 2);
      put(P, `UpperLeg_${S}`, thigh, 0, side ? -D(2) : D(2));
      put(P, `LowerLeg_${S}`, knee);
      put(P, `Foot_${S}`, -(thigh + knee) * 0.92 + D(16) * Math.max(0, -s) * Math.max(0, -c), 0, side ? D(2) : -D(2));
      const k = side ? 0.55 : 1;
      put(P, `UpperArm_${S}`, armA * s * k + (side ? -D(16) : 0), 0, side ? D(9) : -D(9));
      put(P, `Forearm_${S}`, -elbow - D(14) * (0.5 - 0.5 * s) * k - (side ? D(22) : 0));
      put(P, `Shoulder_${S}`, 0, 0, 0);
    }
    return P;
  };
  C.walk = build("walk", 1.0 / Math.max(0.6, stride), true, gait(D(27) * stride, D(48), D(24) * stride, 0.02, 3, D(22), 5));
  C.run = build("run", 0.62, true, gait(D(46) * stride, D(96), D(52) * stride, 0.055, 15, D(78), 9));

  C.fall = build("fall", 1.2, true, (u) => {
    const P = newPose(), f = u * Math.PI * 2;
    put(P, "Spine", D(6));
    put(P, "Head", -D(6));
    sym(P, "UpperLeg", -D(24) + D(4) * sn(f), 0, D(6));
    put(P, "LowerLeg_L", D(52));
    put(P, "LowerLeg_R", D(30));
    put(P, "UpperLeg_R", D(34));
    sym(P, "Foot", D(10));
    sym(P, "UpperArm", -D(25), 0, D(38));
    put(P, "UpperArm_R", D(-25) * 0, 0, 0);
    sym(P, "Forearm", -D(28) + D(5) * sn(f));
    P.root[1] = 0.01 * sn(f);
    return P;
  });

  // ---------------------------------------------------------------- keyframed actions
  const act = (name: ClipName, d: ClipData) => (C[name] = build(name, d.dur, !!d.loop, dataSampler(d)));
  const legsBase: Record<string, BoneKeys> = {};
  void legsBase;

  act("jump", {
    dur: 0.5,
    bones: {
      Spine: { x: [0, 2, 0.35, 22, 0.6, -6, 1, 4] }, Head: { x: [0, 0, 0.35, 8, 1, -6] },
      UpperLeg_S: { x: [0, -4, 0.35, -48, 0.6, -10, 1, -22], z: [0, 3, 1, 6] },
      LowerLeg_S: { x: [0, 8, 0.35, 90, 0.6, 20, 1, 40] },
      Foot_S: { x: [0, -4, 0.35, -40, 0.6, 20, 1, 8] },
      UpperArm_S: { x: [0, 0, 0.35, 40, 0.65, -85, 1, -25], z: [0, 8, 1, 35] },
      Forearm_S: { x: [0, -24, 0.35, -20, 1, -28] },
    },
    root: { y: [0, 0, 0.35, -0.2, 0.62, 0.04, 1, 0] },
  });
  act("land", {
    dur: 0.45,
    bones: {
      Spine: { x: [0, 5, 0.3, 24, 1, 2] }, Head: { x: [0, -5, 0.3, -12, 1, -1.5] }, Hips: { x: [0, 0, 0.3, 8, 1, 0] },
      UpperLeg_S: { x: [0, -20, 0.3, -62, 1, -4], z: [0, 6, 0.3, 14, 1, 3] },
      LowerLeg_S: { x: [0, 40, 0.3, 104, 1, 9] },
      Foot_S: { x: [0, 5, 0.3, -42, 1, -5] },
      UpperArm_S: { x: [0, -20, 0.3, 14, 1, 0], z: [0, 30, 0.3, 24, 1, 8] },
      Forearm_S: { x: [0, -30, 0.3, -42, 1, -36] },
    },
    root: { y: [0, 0, 0.3, -0.3, 1, 0] },
  });
  act("dodge", {
    dur: 0.5,
    bones: {
      Hips: { x: [0, 0, 0.3, 28, 0.7, 14, 1, 0] },
      Spine: { x: [0, 2, 0.3, 16, 1, 2] }, Head: { x: [0, 0, 0.3, -20, 1, -1.5] },
      UpperLeg_L: { x: [0, -5, 0.3, -52, 0.7, -20, 1, -5], z: [0, 3, 1, 3] },
      LowerLeg_L: { x: [0, 9, 0.3, 30, 1, 9] },
      UpperLeg_R: { x: [0, 2, 0.3, 38, 0.7, 10, 1, 2], z: [0, -3, 1, -3] },
      LowerLeg_R: { x: [0, 5, 0.3, 80, 1, 5] },
      Foot_L: { x: [0, -4, 0.3, -6, 1, -4] }, Foot_R: { x: [0, -7, 0.3, 30, 1, -7] },
      UpperArm_S: { x: [0, 0, 0.3, 48, 0.7, 20, 1, 0], z: [0, 8, 0.3, 28, 1, 8] },
      Forearm_S: { x: [0, -30, 0.3, -35, 1, -30] },
    },
    root: { y: [0, 0, 0.3, -0.22, 0.8, -0.05, 1, 0], z: [0, 0, 0.3, 0.25, 1, 0.1] },
  });
  const slashPose = (dur: number, b: Record<string, BoneKeys>, root: BoneKeys) => ({ dur, bones: b, root });
  act("attack1", slashPose(0.6, {
    Hips: { y: [0, 0, 0.25, 10, 0.42, -14, 1, 0] },
    Spine: { x: [0, 2, 0.25, -6, 0.42, 12, 1, 2], y: [0, 0, 0.25, -30, 0.42, 34, 0.7, 10, 1, 0] },
    Chest: { y: [0, 0, 0.25, -16, 0.42, 22, 1, 0] }, Head: { y: [0, 0, 0.25, 14, 0.42, -16, 1, 0], x: [0, -1.5, 1, -1.5] },
    UpperArm_R: { x: [0, -14, 0.25, -158, 0.42, -62, 0.7, -38, 1, -14], z: [0, 8, 0.25, -14, 0.42, 14, 1, 8], y: [0, 0, 0.25, 20, 0.42, -25, 1, 0] },
    Forearm_R: { x: [0, -48, 0.25, -74, 0.42, -22, 0.7, -40, 1, -48] },
    UpperArm_L: { x: [0, 0, 0.25, 28, 0.42, -36, 1, 0], z: [0, -8, 0.25, -26, 1, -8] },
    Forearm_L: { x: [0, -24, 0.25, -50, 0.42, -64, 1, -24] },
    UpperLeg_L: { x: [0, -5, 0.25, 8, 0.42, -38, 1, -5], z: [0, 3, 1, 3] }, LowerLeg_L: { x: [0, 9, 0.25, 12, 0.42, 34, 1, 9] },
    UpperLeg_R: { x: [0, 2, 0.25, -8, 0.42, 22, 1, 2], z: [0, -3, 1, -3] }, LowerLeg_R: { x: [0, 5, 0.25, 8, 0.42, 22, 1, 5] },
    Foot_L: { x: [0, -4, 0.42, 14, 1, -4] }, Foot_R: { x: [0, -7, 0.42, 4, 1, -7] },
  }, { y: [0, 0, 0.25, -0.05, 0.42, -0.1, 1, 0], z: [0, 0, 0.42, 0.14, 1, 0] }));
  act("attack2", slashPose(0.55, {
    Hips: { y: [0, 0, 0.25, -10, 0.42, 14, 1, 0] },
    Spine: { x: [0, 2, 0.42, 8, 1, 2], y: [0, 0, 0.25, 32, 0.42, -38, 0.7, -10, 1, 0] },
    Chest: { y: [0, 0, 0.25, 18, 0.42, -24, 1, 0] }, Head: { y: [0, 0, 0.25, -14, 0.42, 16, 1, 0] },
    UpperArm_R: { x: [0, -14, 0.25, -82, 0.42, -86, 1, -14], z: [0, 8, 0.25, 54, 0.42, -78, 0.7, -30, 1, 8] },
    Forearm_R: { x: [0, -48, 0.25, -44, 0.42, -18, 1, -48] },
    UpperArm_L: { x: [0, 0, 0.42, -30, 1, 0], z: [0, -8, 0.25, -20, 0.42, -30, 1, -8] },
    Forearm_L: { x: [0, -24, 0.42, -70, 1, -24] },
    UpperLeg_R: { x: [0, 2, 0.25, -6, 0.42, -36, 1, 2] }, LowerLeg_R: { x: [0, 5, 0.42, 32, 1, 5] },
    UpperLeg_L: { x: [0, -5, 0.25, 10, 0.42, 20, 1, -5] }, LowerLeg_L: { x: [0, 9, 0.42, 20, 1, 9] },
  }, { y: [0, 0, 0.42, -0.09, 1, 0], z: [0, 0, 0.42, 0.14, 1, 0] }));
  act("attack3", slashPose(0.8, {
    Hips: { x: [0, 0, 0.3, -6, 0.5, 14, 1, 0] },
    Spine: { x: [0, 2, 0.3, -18, 0.5, 26, 1, 2], y: [0, 0, 0.3, -12, 0.5, 8, 1, 0] },
    Head: { x: [0, -1.5, 0.3, 8, 0.5, -14, 1, -1.5] },
    UpperArm_R: { x: [0, -14, 0.3, -176, 0.5, -34, 0.75, -30, 1, -14], z: [0, 8, 0.3, -22, 0.5, 6, 1, 8] },
    Forearm_R: { x: [0, -48, 0.3, -40, 0.5, -10, 1, -48] },
    UpperArm_L: { x: [0, 0, 0.3, -150, 0.5, -30, 1, 0], z: [0, -8, 0.3, -24, 0.5, -10, 1, -8] },
    Forearm_L: { x: [0, -24, 0.3, -30, 0.5, -14, 1, -24] },
    UpperLeg_L: { x: [0, -5, 0.3, 8, 0.5, -56, 1, -5] }, LowerLeg_L: { x: [0, 9, 0.5, 38, 1, 9] },
    UpperLeg_R: { x: [0, 2, 0.3, -18, 0.5, 30, 1, 2] }, LowerLeg_R: { x: [0, 5, 0.3, 24, 0.5, 40, 1, 5] },
    Foot_L: { x: [0, -4, 0.5, 18, 1, -4] },
  }, { y: [0, 0, 0.25, 0.22, 0.5, -0.14, 1, 0], z: [0, 0, 0.5, 0.25, 1, 0.05] }));
  act("heavy", slashPose(1.0, {
    Hips: { x: [0, 0, 0.45, -8, 0.62, 16, 1, 0] },
    Spine: { x: [0, 2, 0.45, -22, 0.62, 30, 1, 2], y: [0, 0, 0.45, -18, 0.62, 12, 1, 0] },
    Head: { x: [0, -1.5, 0.45, 10, 0.62, -16, 1, -1.5] },
    UpperArm_R: { x: [0, -14, 0.45, -180, 0.62, -30, 0.85, -28, 1, -14], z: [0, 8, 0.45, -26, 0.62, 6, 1, 8] },
    Forearm_R: { x: [0, -48, 0.45, -34, 0.62, -8, 1, -48] },
    UpperArm_L: { x: [0, 0, 0.45, -160, 0.62, -26, 1, 0], z: [0, -8, 0.45, -28, 1, -8] },
    Forearm_L: { x: [0, -24, 0.45, -26, 0.62, -12, 1, -24] },
    UpperLeg_L: { x: [0, -5, 0.45, 10, 0.62, -58, 1, -5], z: [0, 3, 0.62, 10, 1, 3] }, LowerLeg_L: { x: [0, 9, 0.62, 40, 1, 9] },
    UpperLeg_R: { x: [0, 2, 0.45, -24, 0.62, 34, 1, 2], z: [0, -3, 0.62, -10, 1, -3] }, LowerLeg_R: { x: [0, 5, 0.45, 30, 0.62, 48, 1, 5] },
  }, { y: [0, 0, 0.45, 0.06, 0.62, -0.18, 1, 0], z: [0, 0, 0.62, 0.3, 1, 0.05] }));
  act("shoot", {
    dur: 0.45,
    bones: {
      Spine: { x: [0, 2, 0.12, -5, 0.5, 4, 1, 2], y: [0, 0, 0.2, 10, 1, 0] }, Chest: { y: [0, 0, 0.2, 8, 1, 0] }, Head: { x: [0, -1.5, 0.2, 2, 1, -1.5] },
      UpperArm_R: { x: [0, -14, 0.1, -84, 0.14, -78, 0.6, -86, 1, -14], z: [0, 8, 0.1, -4, 1, 8] },
      Forearm_R: { x: [0, -48, 0.1, -10, 0.6, -10, 1, -48] },
      UpperArm_L: { x: [0, 0, 0.1, -64, 0.6, -64, 1, 0], z: [0, -8, 0.1, 34, 0.6, 34, 1, -8] },
      Forearm_L: { x: [0, -24, 0.1, -58, 0.6, -58, 1, -24] },
      UpperLeg_L: { x: [0, -5, 0.15, -20, 0.8, -20, 1, -5] }, LowerLeg_L: { x: [0, 9, 0.15, 18, 0.8, 18, 1, 9] },
      UpperLeg_R: { x: [0, 2, 0.15, 14, 0.8, 14, 1, 2] }, LowerLeg_R: { x: [0, 5, 0.15, 18, 0.8, 18, 1, 5] },
    },
    root: { z: [0, 0, 0.12, -0.05, 0.5, 0, 1, 0], y: [0, 0, 0.15, -0.05, 0.8, -0.05, 1, 0] },
  });
  act("shootBow", {
    dur: 0.6,
    bones: {
      Spine: { y: [0, 0, 0.3, -22, 0.55, -22, 1, 0] }, Chest: { y: [0, 0, 0.3, -12, 0.55, -12, 1, 0] }, Head: { y: [0, 0, 0.3, 28, 0.55, 28, 1, 0], x: [0, -1.5, 1, -1.5] },
      UpperArm_L: { x: [0, 0, 0.3, -90, 0.55, -90, 1, 0], y: [0, 0, 0.3, 22, 0.55, 22, 1, 0], z: [0, -8, 0.3, -4, 1, -8] },
      Forearm_L: { x: [0, -24, 0.3, -6, 0.55, -6, 1, -24] },
      UpperArm_R: { x: [0, -14, 0.3, -78, 0.55, -80, 0.62, -60, 1, -14], z: [0, 8, 0.3, -72, 0.55, -72, 1, 8] },
      Forearm_R: { x: [0, -48, 0.3, -126, 0.55, -126, 0.6, -30, 1, -48] },
      UpperLeg_L: { x: [0, -5, 0.3, -14, 1, -5], z: [0, 3, 0.3, 14, 1, 3] }, UpperLeg_R: { x: [0, 2, 0.3, 8, 1, 2], z: [0, -3, 0.3, -14, 1, -3] },
      LowerLeg_S: { x: [0, 7, 0.3, 14, 1, 7] },
    },
    root: { y: [0, 0, 0.3, -0.05, 1, 0] },
  });
  act("special", {
    dur: 0.85,
    bones: {
      Hips: { x: [0, 0, 0.3, -5, 0.5, 8, 1, 0] },
      Spine: { x: [0, 2, 0.3, -12, 0.5, 14, 1, 2] }, Head: { x: [0, -1.5, 0.3, 8, 0.5, -10, 1, -1.5] },
      UpperArm_S: { x: [0, -8, 0.3, 40, 0.5, -92, 0.8, -88, 1, -8], z: [0, 8, 0.3, 40, 0.5, 6, 1, 8] },
      Forearm_S: { x: [0, -36, 0.3, -90, 0.5, -6, 0.8, -6, 1, -36] },
      UpperLeg_L: { x: [0, -5, 0.3, 8, 0.5, -34, 1, -5], z: [0, 3, 0.5, 14, 1, 3] }, LowerLeg_L: { x: [0, 9, 0.5, 30, 1, 9] },
      UpperLeg_R: { x: [0, 2, 0.3, -14, 0.5, 26, 1, 2], z: [0, -3, 0.5, -14, 1, -3] }, LowerLeg_R: { x: [0, 5, 0.5, 30, 1, 5] },
    },
    root: { y: [0, 0, 0.3, -0.08, 0.5, -0.12, 1, 0], z: [0, 0, 0.5, 0.12, 1, 0] },
  });
  act("ultimate", {
    dur: 1.7,
    bones: {
      Hips: { x: [0, 0, 0.25, 8, 0.55, -10, 0.78, 14, 1, 0] },
      Spine: { x: [0, 2, 0.25, 22, 0.55, -22, 0.78, 32, 1, 2] }, Chest: { x: [0, 0, 0.55, -8, 0.78, 8, 1, 0] },
      Head: { x: [0, -1.5, 0.55, -18, 0.78, 12, 1, -1.5] },
      UpperArm_S: { x: [0, -8, 0.25, 30, 0.55, -172, 0.78, -40, 1, -8], z: [0, 8, 0.25, 20, 0.55, 40, 0.78, 6, 1, 8] },
      Forearm_S: { x: [0, -36, 0.25, -50, 0.55, -20, 0.78, -10, 1, -36] },
      UpperLeg_S: { x: [0, -2, 0.25, -50, 0.55, -8, 0.78, -36, 1, -2], z: [0, 3, 0.25, 16, 0.55, 20, 1, 3] },
      LowerLeg_S: { x: [0, 7, 0.25, 98, 0.55, 14, 0.78, 54, 1, 7] },
      Foot_S: { x: [0, -5, 0.25, -44, 0.55, 20, 0.78, -10, 1, -5] },
    },
    root: { y: [0, 0, 0.25, -0.32, 0.55, 0.24, 0.78, -0.16, 1, 0], z: [0, 0, 0.78, 0.2, 1, 0] },
  });
  act("hit", {
    dur: 0.42,
    bones: {
      Hips: { x: [0, 0, 0.15, -8, 1, 0] },
      Spine: { x: [0, 2, 0.15, -16, 1, 2] }, Chest: { x: [0, 0, 0.15, -8, 1, 0] }, Head: { x: [0, -1.5, 0.15, -22, 1, -1.5], y: [0, 0, 0.15, 14, 1, 0] },
      UpperArm_S: { x: [0, -8, 0.15, 28, 1, -8], z: [0, 8, 0.15, 36, 1, 8] },
      Forearm_S: { x: [0, -36, 0.15, -20, 1, -36] },
      UpperLeg_L: { x: [0, -5, 0.15, 12, 1, -5] }, UpperLeg_R: { x: [0, 2, 0.15, -14, 1, 2] }, LowerLeg_S: { x: [0, 7, 0.15, 28, 1, 7] },
    },
    root: { z: [0, 0, 0.15, -0.14, 1, 0], y: [0, 0, 0.15, -0.05, 1, 0] },
  });
  act("death", {
    dur: 1.9,
    bones: {
      Hips: { x: [0, 0, 0.18, -10, 0.6, -50, 1, -90] },
      Spine: { x: [0, 2, 0.18, -12, 0.6, -10, 1, -4] }, Head: { x: [0, -1.5, 0.3, -18, 1, -22] },
      UpperArm_L: { x: [0, 0, 0.3, 30, 1, 18], z: [0, -8, 0.5, 20, 1, 62] },
      UpperArm_R: { x: [0, -14, 0.3, 24, 1, 30], z: [0, 8, 0.5, -20, 1, -66] },
      Forearm_S: { x: [0, -36, 0.4, -10, 1, -30] },
      UpperLeg_L: { x: [0, -5, 0.3, -28, 0.7, -50, 1, -14], z: [0, 3, 1, 8] }, UpperLeg_R: { x: [0, 2, 0.3, -12, 0.7, -26, 1, -8], z: [0, -3, 1, -12] },
      LowerLeg_L: { x: [0, 9, 0.3, 74, 1, 30] }, LowerLeg_R: { x: [0, 5, 0.3, 60, 1, 22] },
      Foot_S: { x: [0, -5, 1, 14] },
    },
    root: { y: [0, 0, 0.3, -0.22, 0.6, -0.55, 1, -0.9], z: [0, 0, 0.6, -0.12, 1, -0.38] },
  });
  act("victory", {
    dur: 2.4, loop: true,
    bones: {
      Spine: { x: [0, 0, 0.5, -6, 1, 0] }, Head: { x: [0, -2, 0.5, -10, 1, -2], y: [0, -8, 0.5, 8, 1, -8] },
      UpperArm_R: { x: [0, -150, 0.25, -166, 0.5, -150, 0.75, -166, 1, -150], z: [0, -22, 0.5, -30, 1, -22] },
      Forearm_R: { x: [0, -22, 0.5, -34, 1, -22] },
      UpperArm_L: { x: [0, -30, 1, -30], z: [0, -12, 1, -12] }, Forearm_L: { x: [0, -86, 0.5, -96, 1, -86] },
      UpperLeg_L: { x: [0, -8, 1, -8], z: [0, 6, 1, 6] }, UpperLeg_R: { x: [0, 4, 1, 4], z: [0, -6, 1, -6] },
      LowerLeg_S: { x: [0, 9, 0.5, 13, 1, 9] }, Foot_L: { x: [0, -1, 1, -1] }, Foot_R: { x: [0, -13, 1, -13] },
    },
    root: { y: [0, 0, 0.25, 0.04, 0.5, 0, 0.75, 0.04, 1, 0] },
  });
  act("guard", {
    dur: 0.4,
    bones: {
      Spine: { x: [0, 2, 0.4, 8, 1, 8], y: [0, 0, 1, 12] },
      UpperArm_L: { x: [0, 0, 0.4, -52, 1, -52], z: [0, -8, 0.4, -14, 1, -14] }, Forearm_L: { x: [0, -24, 0.4, -112, 1, -112] },
      UpperArm_R: { x: [0, -14, 0.4, -40, 1, -40], z: [0, 8, 1, 8] }, Forearm_R: { x: [0, -48, 0.4, -70, 1, -70] },
      UpperLeg_L: { x: [0, -5, 0.4, -22, 1, -22], z: [0, 3, 1, 8] }, LowerLeg_L: { x: [0, 9, 0.4, 26, 1, 26] },
      UpperLeg_R: { x: [0, 2, 0.4, 12, 1, 12] }, LowerLeg_R: { x: [0, 5, 0.4, 24, 1, 24] },
    },
    root: { y: [0, 0, 0.4, -0.08, 1, -0.08] },
  });
  return C;
}

const LOOPING: ClipName[] = ["idle", "walk", "run", "fall", "victory"];

export class AnimController {
  mixer: THREE.AnimationMixer;
  actions = new Map<ClipName, THREE.AnimationAction>();
  w = new Map<ClipName, number>();
  action: ClipName | null = null;
  hold = false;
  onDone: (() => void) | null = null;
  walkSpeed = 3.2;
  runSpeed = 7;
  speedScale = 1;

  constructor(public robot: Robot, public clips: Record<ClipName, THREE.AnimationClip>) {
    this.mixer = new THREE.AnimationMixer(robot.root);
    for (const n of CLIP_NAMES) {
      const a = this.mixer.clipAction(clips[n]);
      a.setLoop(LOOPING.includes(n) ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = true;
      a.enabled = true;
      a.setEffectiveWeight(0);
      a.play();
      if (!LOOPING.includes(n)) a.paused = true;
      this.actions.set(n, a);
      this.w.set(n, n === "idle" ? 1 : 0);
    }
    this.actions.get("idle")!.setEffectiveWeight(1);
    this.mixer.addEventListener("finished", (e: { action?: THREE.AnimationAction }) => {
      const cur = this.action && this.actions.get(this.action);
      if (cur && e.action === cur && !this.hold) {
        this.action = null;
        const cb = this.onDone;
        this.onDone = null;
        cb?.();
      }
    });
  }

  duration(n: ClipName) {
    return this.clips[n].duration;
  }
  playOnce(name: ClipName, o: { speed?: number; hold?: boolean; onDone?: () => void; fade?: boolean } = {}) {
    const a = this.actions.get(name)!;
    a.paused = false;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.timeScale = (o.speed ?? 1) * this.speedScale;
    a.play();
    this.action = name;
    this.hold = !!o.hold;
    this.onDone = o.onDone ?? null;
    for (const n of CLIP_NAMES) if (n !== name && !LOOPING.includes(n)) this.actions.get(n)!.paused = true;
    // snap action weight quickly
    this.w.set(name, Math.max(this.w.get(name) ?? 0, 0.0));
  }
  cancel() {
    this.action = null;
    this.hold = false;
    this.onDone = null;
  }
  get busy() {
    return this.action !== null;
  }
  get progress() {
    if (!this.action) return 1;
    const a = this.actions.get(this.action)!;
    return a.time / this.clips[this.action].duration;
  }

  update(dt: number, speed: number, airborne: boolean) {
    const tgt = new Map<ClipName, number>();
    for (const n of CLIP_NAMES) tgt.set(n, 0);
    if (this.action) tgt.set(this.action, 1);
    else if (airborne) tgt.set("fall", 1);
    else {
      const wk = Math.min(1, Math.max(0, (speed - 0.15) / (this.walkSpeed - 0.15)));
      const rn = Math.min(1, Math.max(0, (speed - this.walkSpeed) / (this.runSpeed - this.walkSpeed)));
      tgt.set("idle", 1 - wk);
      tgt.set("walk", wk * (1 - rn));
      tgt.set("run", rn);
    }
    let sum = 0;
    for (const n of CLIP_NAMES) {
      const t = tgt.get(n)!;
      let w = this.w.get(n)!;
      const rate = t > w ? (n === this.action ? 14 : 8) : 7;
      w += Math.sign(t - w) * Math.min(Math.abs(t - w), dt * rate);
      this.w.set(n, w);
      sum += w;
    }
    const inv = sum > 1e-4 ? 1 / sum : 1;
    for (const n of CLIP_NAMES) this.actions.get(n)!.setEffectiveWeight(this.w.get(n)! * inv);
    // locomotion time scale + phase sync
    const wa = this.actions.get("walk")!, ra = this.actions.get("run")!;
    const sp = Math.max(0.3, speed);
    wa.timeScale = Math.min(1.5, Math.max(0.6, sp / this.walkSpeed)) * this.speedScale;
    ra.timeScale = Math.min(1.6, Math.max(0.85, sp / this.runSpeed)) * this.speedScale;
    const wd = wa.getClip().duration, rd = ra.getClip().duration;
    if ((this.w.get("run") ?? 0) > 0.01 && (this.w.get("walk") ?? 0) < 0.02) wa.time = ((ra.time / rd) % 1) * wd;
    else if ((this.w.get("walk") ?? 0) > 0.01 && (this.w.get("run") ?? 0) < 0.02) ra.time = ((wa.time / wd) % 1) * rd;
    this.mixer.update(dt);
    this.robot.applySecondary(dt, speed, performance.now() / 1000);
  }

  /** QA: evaluate clip at normalised time t instantly. */
  debugPose(name: ClipName, t: number) {
    for (const n of CLIP_NAMES) {
      const a = this.actions.get(n)!;
      a.paused = true;
      a.setEffectiveWeight(n === name ? 1 : 0);
    }
    const a = this.actions.get(name)!;
    a.paused = false;
    a.time = t * this.clips[name].duration;
    this.mixer.update(0);
    a.paused = true;
    this.robot.applySecondary(1, 0, 0);
  }
}
