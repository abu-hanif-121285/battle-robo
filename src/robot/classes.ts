// Class, weapon, and skill data. Every class shares the same generator + quality standard.
import { BASE_PALETTE, Palette, VARIANTS } from "./materials";
import type { Chassis } from "./rig";

export type ClassId = "titan" | "mage" | "archer" | "assassin" | "guardian" | "medic";
export type WeaponId = "sword" | "rifle" | "bow" | "dual" | "cannon" | "shield" | "staff";
export type SkillKind = "slash" | "bolt" | "nova" | "barrage" | "heal" | "buff" | "dash";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  type: "melee" | "ranged" | "defense";
  atk: number;
  speed: number; // attack rate multiplier
  range: number;
  desc: string;
  clip: "slash" | "shoot";
  hands: "R" | "L" | "both";
}
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  sword: { id: "sword", name: "Energy Sword", type: "melee", atk: 24, speed: 1, range: 3.2, desc: "Close-range energy blade.", clip: "slash", hands: "R" },
  rifle: { id: "rifle", name: "Plasma Rifle", type: "ranged", atk: 18, speed: 1.15, range: 26, desc: "Long-range plasma bolts.", clip: "shoot", hands: "R" },
  bow: { id: "bow", name: "Energy Bow", type: "ranged", atk: 26, speed: 0.85, range: 30, desc: "Precision light arrows.", clip: "shoot", hands: "L" },
  dual: { id: "dual", name: "Dual Plasma Blade", type: "melee", atk: 17, speed: 1.4, range: 2.8, desc: "Twin blades, very fast.", clip: "slash", hands: "both" },
  cannon: { id: "cannon", name: "Heavy Cannon", type: "ranged", atk: 52, speed: 0.55, range: 24, desc: "Slow, devastating shells.", clip: "shoot", hands: "R" },
  shield: { id: "shield", name: "Energy Shield", type: "defense", atk: 12, speed: 0.9, range: 2.6, desc: "Barrier + bash. Raises defense.", clip: "slash", hands: "L" },
  staff: { id: "staff", name: "Arcane Staff", type: "ranged", atk: 20, speed: 1, range: 24, desc: "Channels arcane plasma orbs.", clip: "shoot", hands: "R" },
};

export interface SkillDef {
  id: string;
  name: string;
  kind: SkillKind;
  cd: number;
  cost: number;
  mult: number;
  range: number;
  radius?: number;
  unlock: number;
  desc: string;
  clip: "special" | "ultimate";
  ult?: boolean;
  buff?: { atk?: number; def?: number; spd?: number; dur: number };
  heal?: number;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  tag: string;
  desc: string;
  gender: Chassis;
  palette: Partial<Palette>;
  helmet: "horns" | "visor" | "stealth" | "hood";
  shoulder: "heavy" | "medium" | "light";
  cape: "none" | "short" | "long";
  backpack: "core" | "quiver" | "blades" | "medpack" | "halo" | "none";
  weapon: WeaponId;
  offhand?: WeaponId;
  scale: number;
  stride: number;
  base: { hp: number; en: number; st: number; atk: number; def: number; spd: number };
  growth: { hp: number; atk: number; def: number };
  skills: SkillDef[];
}

const ult = (id: string, name: string, kind: SkillKind, mult: number, range: number, radius: number, desc: string): SkillDef => ({ id, name, kind, cd: 40, cost: 60, mult, range, radius, unlock: 10, desc, clip: "ultimate", ult: true });

export const CLASSES: Record<ClassId, ClassDef> = {
  titan: {
    id: "titan", name: "Titan Warrior", tag: "Frontline bruiser", gender: "male",
    desc: "Heavy white-gold battle frame with horned helm, huge pauldrons and an Energy Sword.",
    palette: {}, helmet: "horns", shoulder: "heavy", cape: "none", backpack: "core", weapon: "sword", scale: 1.0, stride: 1,
    base: { hp: 520, en: 100, st: 100, atk: 1.15, def: 1.2, spd: 1 }, growth: { hp: 48, atk: 4.2, def: 2.4 },
    skills: [
      { id: "surge", name: "Blade Surge", kind: "bolt", cd: 5, cost: 14, mult: 2.2, range: 20, unlock: 1, desc: "Launch a piercing energy wave.", clip: "special" },
      { id: "slam", name: "Titan Slam", kind: "nova", cd: 9, cost: 22, mult: 2.8, range: 0, radius: 5.5, unlock: 3, desc: "Ground slam damaging nearby enemies.", clip: "special" },
      { id: "overdrive", name: "Overdrive", kind: "buff", cd: 18, cost: 20, mult: 0, range: 0, unlock: 5, desc: "+40% damage, +20% speed for 10s.", clip: "special", buff: { atk: 1.4, spd: 1.2, dur: 10 } },
      ult("eternal", "Eternal Blade", "nova", 7, 0, 9, "Colossal energy blade devastates everything nearby."),
    ],
  },
  mage: {
    id: "mage", name: "Cyber Mage", tag: "Ranged caster", gender: "female",
    desc: "Hooded arcane mecha with halo ring and Arcane Staff. Fully covered, robed armour.",
    palette: { blue: 0x2a62f0, glow: 0x4ae6ff }, helmet: "hood", shoulder: "light", cape: "long", backpack: "halo", weapon: "staff", scale: 1.0, stride: 0.85,
    base: { hp: 330, en: 160, st: 90, atk: 1.3, def: 0.85, spd: 1 }, growth: { hp: 30, atk: 5.4, def: 1.4 },
    skills: [
      { id: "orb", name: "Plasma Orb", kind: "bolt", cd: 4, cost: 12, mult: 2.6, range: 24, unlock: 1, desc: "Fire a large explosive orb.", clip: "special" },
      { id: "storm", name: "Arc Storm", kind: "nova", cd: 8, cost: 24, mult: 2.4, range: 0, radius: 7, unlock: 3, desc: "Chain lightning around you.", clip: "special" },
      { id: "barrier", name: "Aegis Field", kind: "buff", cd: 20, cost: 22, mult: 0, range: 0, unlock: 5, desc: "+60% defense for 9s.", clip: "special", buff: { def: 1.6, dur: 9 } },
      ult("singularity", "Singularity", "nova", 8, 0, 11, "Collapse space around you."),
    ],
  },
  archer: {
    id: "archer", name: "Mecha Archer", tag: "Precision hunter", gender: "male",
    desc: "Lean visor-helm scout with Energy Bow, quiver pack and half-cape.",
    palette: { white: 0xdfe4ec, blue: 0x1d3f9c, glow: 0x44c8ff }, helmet: "visor", shoulder: "medium", cape: "short", backpack: "quiver", weapon: "bow", scale: 0.98, stride: 1.1,
    base: { hp: 390, en: 110, st: 120, atk: 1.25, def: 0.9, spd: 1.08 }, growth: { hp: 34, atk: 5, def: 1.6 },
    skills: [
      { id: "pierce", name: "Piercing Shot", kind: "bolt", cd: 4, cost: 12, mult: 3, range: 34, unlock: 1, desc: "High-damage precision arrow.", clip: "special" },
      { id: "rain", name: "Arrow Rain", kind: "barrage", cd: 8, cost: 22, mult: 0.9, range: 24, radius: 4, unlock: 3, desc: "Volley of 7 arrows.", clip: "special" },
      { id: "rapid", name: "Rapid Fire", kind: "buff", cd: 16, cost: 18, mult: 0, range: 0, unlock: 5, desc: "+50% speed, +20% damage for 8s.", clip: "special", buff: { atk: 1.2, spd: 1.5, dur: 8 } },
      ult("starfall", "Starfall", "barrage", 1.6, 30, 6, "Rain of light arrows from the sky."),
    ],
  },
  assassin: {
    id: "assassin", name: "Shadow Assassin", tag: "Burst duelist", gender: "male",
    desc: "Dark violet stealth frame with Dual Plasma Blades and swept-back crest.",
    palette: { white: 0x2d2f3a, blue: 0x6a2cc0, gold: 0x9d7be0, silver: 0x6d6f80, black: 0x0c0d12, glow: 0xb36bff }, helmet: "stealth", shoulder: "light", cape: "short", backpack: "blades", weapon: "dual", scale: 0.97, stride: 1.2,
    base: { hp: 360, en: 100, st: 140, atk: 1.3, def: 0.8, spd: 1.2 }, growth: { hp: 31, atk: 5.2, def: 1.3 },
    skills: [
      { id: "step", name: "Shadow Step", kind: "dash", cd: 4, cost: 12, mult: 2.4, range: 9, unlock: 1, desc: "Dash through foes, slashing.", clip: "special" },
      { id: "fan", name: "Blade Fan", kind: "barrage", cd: 7, cost: 20, mult: 1.1, range: 16, radius: 3, unlock: 3, desc: "Throw five plasma blades.", clip: "special" },
      { id: "veil", name: "Phantom Veil", kind: "buff", cd: 18, cost: 18, mult: 0, range: 0, unlock: 5, desc: "+60% speed, +30% damage for 8s.", clip: "special", buff: { atk: 1.3, spd: 1.6, dur: 8 } },
      ult("dance", "Phantom Dance", "nova", 7.5, 0, 8, "Whirling blade storm."),
    ],
  },
  guardian: {
    id: "guardian", name: "Guardian", tag: "Tank / protector", gender: "female",
    desc: "Fully covered hooded protector with cloak, pleated armoured robe, sword and Energy Shield.",
    palette: {}, helmet: "hood", shoulder: "heavy", cape: "long", backpack: "core", weapon: "sword", offhand: "shield", scale: 1.0, stride: 0.85,
    base: { hp: 600, en: 100, st: 100, atk: 1, def: 1.45, spd: 0.96 }, growth: { hp: 54, atk: 3.4, def: 3 },
    skills: [
      { id: "bash", name: "Shield Bash", kind: "nova", cd: 6, cost: 14, mult: 2.2, range: 0, radius: 4.2, unlock: 1, desc: "Stunning shield shockwave.", clip: "special" },
      { id: "lance", name: "Holy Lance", kind: "bolt", cd: 6, cost: 16, mult: 2.3, range: 20, unlock: 3, desc: "Piercing light lance.", clip: "special" },
      { id: "aegis", name: "Bastion", kind: "buff", cd: 18, cost: 20, mult: 0, range: 0, unlock: 5, desc: "+90% defense for 10s.", clip: "special", buff: { def: 1.9, dur: 10 } },
      ult("nova", "Bastion Nova", "nova", 6.5, 0, 10, "Release a protective shockwave."),
    ],
  },
  medic: {
    id: "medic", name: "Medic Droid", tag: "Support healer", gender: "female",
    desc: "Teal-white covered support droid with repair pack and Plasma Rifle.",
    palette: { blue: 0x14b8a6, glow: 0x5ffbe0 }, helmet: "hood", shoulder: "medium", cape: "long", backpack: "medpack", weapon: "rifle", scale: 1.0, stride: 0.88,
    base: { hp: 400, en: 150, st: 100, atk: 1.0, def: 1.0, spd: 1.02 }, growth: { hp: 36, atk: 3.8, def: 2 },
    skills: [
      { id: "repair", name: "Repair Pulse", kind: "heal", cd: 7, cost: 20, mult: 0, range: 0, heal: 0.35, unlock: 1, desc: "Heal 35% HP (and ally).", clip: "special" },
      { id: "nano", name: "Nano Bolt", kind: "bolt", cd: 4, cost: 12, mult: 2.3, range: 24, unlock: 3, desc: "Nano-plasma bolt.", clip: "special" },
      { id: "over", name: "Overcharge", kind: "buff", cd: 18, cost: 20, mult: 0, range: 0, unlock: 5, desc: "+30% damage, +20% def, 10s.", clip: "special", buff: { atk: 1.3, def: 1.2, dur: 10 } },
      { id: "resurg", name: "Resurgence", kind: "heal", cd: 45, cost: 60, mult: 4, range: 0, radius: 8, heal: 0.8, unlock: 10, desc: "Massive heal and damage pulse.", clip: "ultimate", ult: true },
    ],
  },
};
export const CLASS_LIST = Object.values(CLASSES);
export const ENEMY_CLASS: ClassDef = { ...CLASSES.titan, id: "titan", name: "Dark Machine", palette: { white: 0x23252d, blue: 0xb01c24, gold: 0x6e1a1a, silver: 0x5a5c68, black: 0x0a0a0e, glow: 0xff3322 } };

export function paletteFor(cls: ClassDef, variant: string): Palette {
  const p: Palette = { ...BASE_PALETTE, ...cls.palette };
  if (variant && variant !== "default" && VARIANTS[variant]) {
    const v = VARIANTS[variant];
    if (v.blue !== undefined) p.blue = v.blue;
    if (v.glow !== undefined) p.glow = v.glow;
  }
  return p;
}
