// Skeleton definition. All bones have identity bind rotation; positions are world bind-pose positions.
// Character faces +Z, +Y is up, +X is the character's LEFT side (suffix _L). Right side (_R) is -X.
import type { V3 } from "./geo";

export type Chassis = "male" | "female";
export interface BoneDef {
  name: string;
  parent: string | null;
  pos: V3;
}

export const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"] as const;

export function boneDefs(ch: Chassis): BoneDef[] {
  const out: BoneDef[] = [];
  const P = (name: string, parent: string | null, pos: V3) => out.push({ name, parent, pos });
  P("Root", null, [0, 0, 0]);
  P("Hips", "Root", [0, 1.02, 0]);
  P("Spine", "Hips", [0, 1.18, 0]);
  P("Chest", "Spine", [0, 1.38, 0]);
  P("Neck", "Chest", [0, 1.8, 0]);
  P("Head", "Neck", [0, 1.89, 0.01]);
  P("Cape1", "Chest", [0, 1.68, -0.2]);
  P("Cape2", "Cape1", [0, 1.15, -0.26]);
  P("Cape3", "Cape2", [0, 0.62, -0.24]);
  for (const s of [1, -1]) {
    const S = s > 0 ? "L" : "R";
    const x = (v: number): number => v * s;
    P(`Shoulder_${S}`, "Chest", [x(0.2), 1.68, 0]);
    P(`UpperArm_${S}`, `Shoulder_${S}`, [x(0.47), 1.64, 0]);
    P(`Forearm_${S}`, `UpperArm_${S}`, [x(0.57), 1.27, 0]);
    P(`Hand_${S}`, `Forearm_${S}`, [x(0.635), 0.945, 0]);
    // fingers: palm faces the body, thumb at the front (+Z)
    const kn = 0.945 - 0.105;
    const lens: Record<string, number[]> = {
      Index: [0.04, 0.03, 0.026],
      Middle: [0.044, 0.033, 0.028],
      Ring: [0.04, 0.03, 0.026],
      Pinky: [0.032, 0.024, 0.022],
    };
    const zs: Record<string, number> = { Index: 0.036, Middle: 0.012, Ring: -0.012, Pinky: -0.034 };
    for (const f of ["Index", "Middle", "Ring", "Pinky"]) {
      let y = kn;
      for (let i = 0; i < 3; i++) {
        P(`${f}${i + 1}_${S}`, i === 0 ? `Hand_${S}` : `${f}${i}_${S}`, [x(0.635), y, zs[f]]);
        y -= lens[f][i];
      }
    }
    // thumb
    const d = [-0.12, -0.62, 0.78];
    const dl = Math.hypot(d[0], d[1], d[2]);
    let tp: V3 = [0.635 - 0.03, 0.945 - 0.045, 0.045];
    for (let i = 0; i < 3; i++) {
      P(`Thumb${i + 1}_${S}`, i === 0 ? `Hand_${S}` : `Thumb${i}_${S}`, [x(tp[0]), tp[1], tp[2]]);
      const L = [0.04, 0.032, 0.028][i];
      tp = [tp[0] + (d[0] / dl) * L, tp[1] + (d[1] / dl) * L, tp[2] + (d[2] / dl) * L];
    }
    P(`UpperLeg_${S}`, "Hips", [x(0.17), 1.0, 0]);
    P(`LowerLeg_${S}`, `UpperLeg_${S}`, [x(0.19), 0.58, 0.02]);
    P(`Foot_${S}`, `LowerLeg_${S}`, [x(0.19), 0.17, -0.01]);
    P(`Toe_${S}`, `Foot_${S}`, [x(0.19), 0.06, 0.15]);
  }
  if (ch === "female") {
    for (const b of out) {
      b.pos = [b.pos[0] * 0.88, b.pos[1] * 0.94, b.pos[2] * 0.92];
    }
  }
  return out;
}

export const BONE_ORDER = boneDefs("male").map((b) => b.name);
