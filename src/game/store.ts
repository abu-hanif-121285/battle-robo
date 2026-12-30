// Game data + save system (localStorage): class, level, XP, inventory, equipment, skills, quests, gold, companion, position.
import { CLASSES, ClassId, WEAPONS, WeaponId } from "../robot/classes";
import type { Chassis } from "../robot/rig";
import { BASE_PALETTE, Palette } from "../robot/materials";
import { paletteFor } from "../robot/classes";

export type Slot = "weapon" | "offhand" | "helmet" | "chest" | "legs" | "boots";
export interface Item {
  id: string;
  name: string;
  slot: Slot | "potion";
  weapon?: WeaponId;
  atk?: number;
  def?: number;
  hp?: number;
  rarity: "common" | "rare" | "epic" | "legend";
  skin?: "aurum" | "crimson" | "emerald";
  price: number;
  desc: string;
}

const I: Item[] = [];
const wi = (id: string, name: string, weapon: WeaponId, atk: number, rarity: Item["rarity"], price: number, slot: Slot = "weapon") =>
  I.push({ id, name, slot, weapon, atk, rarity, price, desc: WEAPONS[weapon].desc });
(Object.keys(WEAPONS) as WeaponId[]).forEach((w) => wi(`w_${w}`, WEAPONS[w].name, w, 0, "common", 120, w === "shield" ? "offhand" : "weapon"));
wi("w_sword2", "Aurora Edge", "sword", 18, "rare", 400);
wi("w_rifle2", "Nova Rifle", "rifle", 16, "rare", 400);
wi("w_bow2", "Starlight Bow", "bow", 20, "rare", 420);
wi("w_dual2", "Phantom Twins", "dual", 14, "rare", 420);
wi("w_cannon2", "Void Cannon", "cannon", 40, "epic", 900);
wi("w_shield2", "Aegis Barrier", "shield", 10, "epic", 700, "offhand");
wi("w_staff2", "Eternal Scepter", "staff", 18, "rare", 420);
const set = (key: string, nm: string, rar: Item["rarity"], k: number, skin: Item["skin"], price: number) => {
  I.push({ id: `${key}_helm`, name: `${nm} Helm`, slot: "helmet", def: 3 * k, hp: 12 * k, rarity: rar, skin, price, desc: "Protective helmet." });
  I.push({ id: `${key}_chest`, name: `${nm} Cuirass`, slot: "chest", def: 6 * k, hp: 30 * k, rarity: rar, skin, price: price * 2, desc: "Chest armour. Changes armour colour set." });
  I.push({ id: `${key}_legs`, name: `${nm} Greaves`, slot: "legs", def: 4 * k, hp: 18 * k, rarity: rar, skin, price, desc: "Leg armour." });
  I.push({ id: `${key}_boots`, name: `${nm} Boots`, slot: "boots", def: 2 * k, atk: 1 * k, rarity: rar, skin, price: price / 2, desc: "Boots." });
};
set("rookie", "Recruit", "common", 1, undefined, 60);
set("aegis", "Aegis Mk.II", "rare", 2.4, "aurum", 300);
set("crimson", "Crimson Vanguard", "epic", 3.6, "crimson", 800);
set("eternal", "Eternal", "legend", 5, "emerald", 1500);
I.push({ id: "potion", name: "Repair Kit", slot: "potion", rarity: "common", price: 40, desc: "Restore 45% HP. (H)" });
export const ITEMS: Record<string, Item> = Object.fromEntries(I.map((i) => [i.id, i]));
export const LOOT_POOL = I.filter((i) => i.slot !== "potion" && i.price >= 200).map((i) => i.id);
export const RARITY_COLOR = { common: "#c9d4e3", rare: "#4aa8ff", epic: "#c06bff", legend: "#ffc83d" };

export interface QuestDef {
  id: string;
  title: string;
  desc: string;
  goal: number;
  kind: "talk" | "kill" | "reach" | "boss";
  xp: number;
  gold: number;
  item?: string;
  next?: string[];
}
export const QUESTS: Record<string, QuestDef> = {
  q1: { id: "q1", title: "Awaken in Eternal City", desc: "Speak with the Elder Unit in the city plaza (press E).", goal: 1, kind: "talk", xp: 60, gold: 80, next: ["q2", "q3"] },
  q2: { id: "q2", title: "Hancurkan Markas Dark Machine", desc: "Destroy Dark Machine units outside the city.", goal: 8, kind: "kill", xp: 350, gold: 250, item: "aegis_chest", next: ["q4"] },
  q3: { id: "q3", title: "Scout the Shadow Forest", desc: "Travel to the Shadow Forest (south-west, see map).", goal: 1, kind: "reach", xp: 220, gold: 120, item: "w_sword2" },
  q4: { id: "q4", title: "Slay the Dark Colossus", desc: "Defeat the Dark Colossus on Dragon Mountain (north-east).", goal: 1, kind: "boss", xp: 1800, gold: 900, item: "crimson_chest" },
};

export interface SaveData {
  v: 1;
  name: string;
  cls: ClassId;
  chassis: Chassis;
  variant: string;
  level: number;
  xp: number;
  gold: number;
  skillPts: number;
  skills: Record<string, number>;
  inv: string[];
  potions: number;
  equip: Partial<Record<Slot, string>>;
  quests: Record<string, { state: "active" | "done" | "claimed"; prog: number }>;
  companion: { cls: ClassId; on: boolean };
  pos: [number, number];
  hp: number;
  kills: number;
  time: number;
}

export const KEY = "legends-eternal-world.save.v1";
export function newSave(cls: ClassId, chassis: Chassis, variant: string, name = "ETERNAL-01"): SaveData {
  const c = CLASSES[cls];
  const rookie = ["rookie_helm", "rookie_chest", "rookie_legs", "rookie_boots"];
  const s: SaveData = {
    v: 1, name, cls, chassis, variant, level: 1, xp: 0, gold: 120, skillPts: 0, skills: {}, inv: Array.from(new Set([`w_${c.weapon}`, ...(c.offhand ? [`w_${c.offhand}`] : []), ...rookie, "w_cannon", "w_rifle"])),
    potions: 3, equip: { weapon: `w_${c.weapon}`, helmet: rookie[0], chest: rookie[1], legs: rookie[2], boots: rookie[3] },
    quests: { q1: { state: "active", prog: 0 } },
    companion: { cls: cls === "medic" ? "archer" : "medic", on: true },
    pos: [0, 8], hp: 0, kills: 0, time: 0,
  };
  if (c.offhand) s.equip.offhand = `w_${c.offhand}`;
  c.skills.forEach((k) => (s.skills[k.id] = 1));
  s.hp = statsOf(s).hp;
  return s;
}
export const hasSave = () => !!localStorage.getItem(KEY);
export function loadSave(): SaveData | null {
  try {
    const r = localStorage.getItem(KEY);
    if (!r) return null;
    const s = JSON.parse(r) as SaveData;
    if (s.v !== 1) return null;
    s.inv = Array.from(new Set(s.inv));
    return s;
  } catch {
    return null;
  }
}
export function writeSave(s: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}
export const xpNeed = (lv: number) => Math.round(80 + lv * lv * 18);
export const MAX_LEVEL = 100;

export function statsOf(s: SaveData) {
  const c = CLASSES[s.cls];
  const lv = s.level;
  let hp = c.base.hp + c.growth.hp * (lv - 1), atk = 10 + c.growth.atk * (lv - 1), def = 10 + c.growth.def * (lv - 1);
  let weaponAtk = 0;
  for (const [slot, id] of Object.entries(s.equip)) {
    const it = id ? ITEMS[id] : undefined;
    if (!it) continue;
    hp += it.hp ?? 0;
    def += it.def ?? 0;
    atk += slot === "weapon" || slot === "offhand" ? 0 : it.atk ?? 0;
    if (slot === "weapon") weaponAtk = (it.weapon ? WEAPONS[it.weapon].atk : 0) + (it.atk ?? 0);
    if (slot === "offhand") def += 4 + (it.atk ?? 0);
  }
  return { hp: Math.round(hp), atk: Math.round((atk + weaponAtk) * c.base.atk), def: Math.round(def * c.base.def), en: c.base.en + lv * 2, st: c.base.st + lv, spd: c.base.spd, weaponAtk };
}

/** Armour equipment changes the visible armour colour set (chest slot decides). */
export function paletteOf(s: SaveData): Palette {
  const p = paletteFor(CLASSES[s.cls], s.variant);
  const skin = s.equip.chest ? ITEMS[s.equip.chest]?.skin : undefined;
  if (skin === "aurum") { p.blue = 0xe0a920; p.glow = 0xffd45a; p.gold = 0xffe08a; }
  else if (skin === "crimson") { p.blue = 0xd8262b; p.glow = 0xff6a3a; }
  else if (skin === "emerald") { p.blue = 0x1f9e6a; p.glow = 0x6bffc8; p.white = 0xe9f4ee; }
  return { ...BASE_PALETTE, ...p };
}

export function skillMult(s: SaveData, id: string) {
  return 1 + 0.15 * ((s.skills[id] ?? 1) - 1);
}

export function grantXp(s: SaveData, xp: number): number {
  s.xp += xp;
  let ups = 0;
  while (s.level < MAX_LEVEL && s.xp >= xpNeed(s.level)) {
    s.xp -= xpNeed(s.level);
    s.level++;
    s.skillPts++;
    ups++;
  }
  return ups;
}
