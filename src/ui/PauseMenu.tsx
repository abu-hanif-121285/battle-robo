import { useEffect, useRef, useState } from "react";
import type { Game } from "../game/Game";
import { ITEMS, QUESTS, RARITY_COLOR, Slot, statsOf, xpNeed } from "../game/store";
import { CLASS_LIST, CLASSES, ClassId, WEAPONS } from "../robot/classes";
import { VARIANTS, Quality } from "../robot/materials";
import { ZONES, HALF } from "../game/world";
import RobotViewport from "./RobotViewport";

const TABS = [["character", "Character"], ["inventory", "Inventory"], ["skills", "Skills"], ["quest", "Quest"], ["map", "World Map"], ["companion", "Companion"], ["settings", "Settings"]] as const;
const SLOTS: [Slot, string][] = [["weapon", "Weapon"], ["offhand", "Off-hand"], ["helmet", "Helmet"], ["chest", "Chest"], ["legs", "Legs"], ["boots", "Boots"]];
const ICON: Record<string, string> = { weapon: "⚔", offhand: "◧", helmet: "◓", chest: "▣", legs: "▥", boots: "▤", potion: "✚" };

export default function PauseMenu({ game, tab, setTab, onClose, onExit, quality, setQuality, touch, setTouch, showFps, setShowFps }: {
  game: Game; tab: string; setTab(t: string): void; onClose(): void; onExit(): void; quality: Quality; setQuality(q: Quality): void; touch: boolean; setTouch(b: boolean): void; showFps: boolean; setShowFps(b: boolean): void;
}) {
  const s = game.save;
  const st = statsOf(s);
  const [, force] = useState(0);
  const re = () => force((x) => x + 1);
  const [test, setTest] = useState<{ name: string; pass: boolean; detail: string }[] | null>(null);
  return (
    <div className="absolute inset-0 bg-black/60 flex items-center justify-center p-2 pointer-events-auto z-20">
      <div className="panel w-full max-w-[1000px] h-[min(640px,96vh)] flex flex-col">
        <div className="flex items-center gap-1 p-2 border-b border-cyan-500/30 overflow-x-auto scroll">
          {TABS.map(([k, l]) => <button key={k} className={`btn !py-1 !px-3 text-sm whitespace-nowrap ${tab === k ? "on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}
          <button className="btn !py-1 ml-auto" onClick={onClose}>✕ Resume</button>
        </div>
        <div className="flex-1 overflow-y-auto scroll p-3 text-sm">
          {tab === "character" && (
            <div className="flex flex-col md:flex-row gap-3 h-full">
              <div className="relative md:w-1/3 min-h-[260px] rounded-lg overflow-hidden bg-black/30">
                <RobotViewport cls={s.cls} chassis={s.chassis} variant={s.variant} weapon="default" clip="idle" autoRotate quality={quality === "high" ? "medium" : quality} />
              </div>
              <div className="flex-1">
                <div className="title-font text-xl font-bold text-cyan-200">{s.name} — {CLASSES[s.cls].name} <span className="text-amber-300 text-base">Lv.{s.level}</span></div>
                <div className="text-xs opacity-70 mb-2">XP {s.xp}/{xpNeed(s.level)} · Kills {s.kills} · Gold {s.gold} · Skill points {s.skillPts}</div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mb-3">
                  {[["HP", st.hp], ["Attack", st.atk], ["Defense", st.def], ["Energy", st.en], ["Stamina", st.st], ["Speed", `${Math.round(st.spd * 100)}%`]].map(([k, v]) => <div key={k} className="panel p-2"><div className="text-[11px] opacity-70">{k}</div><div className="text-lg font-bold">{v}</div></div>)}
                </div>
                <div className="text-xs uppercase text-cyan-300/80 mb-1">Equipment (changes stats & armour colour set)</div>
                <div className="grid grid-cols-2 gap-1 mb-3">
                  {SLOTS.map(([sl, l]) => { const it = s.equip[sl] ? ITEMS[s.equip[sl]!] : null; return (
                    <div key={sl} className="panel p-2 flex items-center gap-2"><span className="text-xl">{ICON[sl]}</span>
                      <div className="flex-1 leading-tight"><div className="text-[10px] opacity-60">{l}</div><div style={{ color: it ? RARITY_COLOR[it.rarity] : "#789" }}>{it?.name ?? "— empty —"}</div></div>
                      {it && <button className="btn !py-0 !px-2 text-xs" onClick={() => { game.unequip(sl); re(); }}>✕</button>}
                    </div>); })}
                </div>
                <div className="text-xs uppercase text-cyan-300/80 mb-1">Armour colour</div>
                <div className="flex gap-1 flex-wrap">
                  <button className={`btn !py-1 text-xs ${s.variant === "default" ? "on" : ""}`} onClick={() => { s.variant = "default"; game.applyEquipment(); re(); }}>Class</button>
                  {Object.entries(VARIANTS).map(([k, v]) => <button key={k} className={`btn !py-1 text-xs ${s.variant === k ? "on" : ""}`} onClick={() => { s.variant = k; game.applyEquipment(); game.persist(); re(); }}>{v.label}</button>)}
                </div>
              </div>
            </div>
          )}
          {tab === "inventory" && (
            <div>
              <div className="flex justify-between mb-2"><div className="text-amber-300 font-bold">◈ {s.gold} gold</div><button className="btn !py-1" onClick={() => { game.usePotion(); re(); }}>Use Repair Kit ({s.potions})</button></div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {s.inv.map((id) => { const it = ITEMS[id]; if (!it) return null; const eq = s.equip[it.slot as Slot] === id; return (
                  <button key={id} className={`panel p-2 text-left ${eq ? "ring-2 ring-cyan-300" : ""}`} onClick={() => { game.equipItem(id); re(); }}>
                    <div className="flex items-center gap-2"><span className="text-2xl">{ICON[it.slot]}</span><div className="leading-tight"><div className="font-bold text-xs" style={{ color: RARITY_COLOR[it.rarity] }}>{it.name}</div><div className="text-[10px] opacity-60 capitalize">{it.rarity} {it.slot}</div></div></div>
                    <div className="text-[11px] mt-1 opacity-85">{it.weapon ? `ATK ${WEAPONS[it.weapon].atk + (it.atk ?? 0)} · ` : ""}{it.def ? `DEF +${Math.round(it.def)} ` : ""}{it.hp ? `HP +${Math.round(it.hp)} ` : ""}{it.skin ? `· ${it.skin} colour set` : ""}</div>
                    <div className="text-[10px] text-cyan-300">{eq ? "EQUIPPED" : "click to equip"}</div>
                  </button>); })}
              </div>
            </div>
          )}
          {tab === "skills" && (
            <div>
              <div className="mb-2">Skill points: <b className="text-amber-300">{s.skillPts}</b> <span className="opacity-60 text-xs">(+1 per level, max skill level 6, +15% damage each)</span></div>
              <div className="grid md:grid-cols-2 gap-2">
                {CLASSES[s.cls].skills.map((k, i) => { const lv = s.skills[k.id] ?? 1, un = s.level >= k.unlock; return (
                  <div key={k.id} className={`panel p-3 ${un ? "" : "opacity-50"}`}>
                    <div className="flex items-center gap-2"><div className={`skill !w-10 !h-10 ${k.ult ? "ult" : ""} flex items-center justify-center font-black`}>{i === 3 ? "R" : i + 1}</div>
                      <div className="flex-1"><div className="font-bold">{k.name} <span className="text-xs text-amber-300">Lv.{lv}</span></div><div className="text-xs opacity-70">{k.desc}</div></div>
                      <button className="btn !py-1 !px-3" disabled={!un || s.skillPts <= 0 || lv >= 6} onClick={() => { game.upgradeSkill(k.id); re(); }}>＋</button></div>
                    <div className="text-[11px] opacity-70 mt-1">CD {k.cd}s · Energy {k.cost} · {k.kind}{k.mult ? ` · ×${(k.mult * (1 + 0.15 * (lv - 1))).toFixed(1)} dmg` : ""} · unlock Lv.{k.unlock}</div>
                  </div>); })}
              </div>
            </div>
          )}
          {tab === "quest" && (
            <div className="space-y-2">
              {Object.entries(s.quests).map(([id, q]) => { const d = QUESTS[id]; return (
                <div key={id} className="panel p-3"><div className="flex justify-between"><b>{d.title}</b><span className={q.state === "claimed" ? "text-emerald-400" : "text-amber-300"}>{q.state === "claimed" ? "COMPLETE" : `${q.prog}/${d.goal}`}</span></div>
                  <div className="text-xs opacity-75">{d.desc}</div><div className="text-[11px] text-cyan-300">Reward: {d.xp} XP · {d.gold} gold{d.item ? ` · ${ITEMS[d.item].name}` : ""}</div></div>); })}
            </div>
          )}
          {tab === "map" && <WorldMap game={game} />}
          {tab === "companion" && (
            <div className="flex flex-col md:flex-row gap-3">
              <div className="md:w-1/3">
                <label className="flex items-center gap-2 mb-2"><input type="checkbox" checked={s.companion.on} onChange={(e) => { game.setCompanion(s.companion.cls, e.target.checked); game.persist(); re(); }} /> Companion bot active</label>
                <div className="space-y-1">{CLASS_LIST.map((c) => <button key={c.id} className={`btn w-full text-left ${s.companion.cls === c.id ? "on" : ""}`} onClick={() => { game.setCompanion(c.id as ClassId, true); game.persist(); re(); }}>{c.name} <span className="text-[10px] opacity-70">{c.tag}</span></button>)}</div>
                <p className="text-xs opacity-70 mt-2">Companions follow you, fight with their own weapons and Medic Droid auto-repairs you.</p>
              </div>
              <div className="relative flex-1 min-h-[300px] bg-black/30 rounded-lg overflow-hidden"><RobotViewport cls={s.companion.cls} chassis={CLASSES[s.companion.cls].gender} variant="default" clip="victory" autoRotate quality={quality === "high" ? "medium" : quality} /></div>
            </div>
          )}
          {tab === "settings" && (
            <div className="max-w-xl space-y-3">
              <div><div className="text-xs uppercase text-cyan-300/80 mb-1">Graphics quality (reloads the scene)</div>
                <div className="flex gap-1">{(["low", "medium", "high"] as Quality[]).map((q) => <button key={q} className={`btn flex-1 capitalize ${quality === q ? "on" : ""}`} onClick={() => setQuality(q)}>{q}</button>)}</div>
                <p className="text-xs opacity-70 mt-1">Low: 128px textures, no shadows/bloom, LOD1 meshes, 16 enemies (Android). Medium: 256px, shadows, 28 enemies. High: 512px, bloom, MSAA, 40 enemies.</p></div>
              <label className="flex items-center gap-2"><input type="checkbox" checked={touch} onChange={(e) => setTouch(e.target.checked)} /> On-screen touch controls (Android / tablet)</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={showFps} onChange={(e) => setShowFps(e.target.checked)} /> Show FPS / triangle count</label>
              <div className="flex gap-2"><button className="btn" onClick={() => { game.persist(); game.ev.onToast("Game saved", "good"); }}>Save now</button><button className="btn" onClick={() => setTest(game.selfTest())}>Run in-game QC</button><button className="btn btn-red ml-auto" onClick={onExit}>Quit to title</button></div>
              {test && <div className="text-xs space-y-0.5">{test.map((t, i) => <div key={i} className={t.pass ? "text-emerald-300" : "text-red-400"}>{t.pass ? "✔" : "✘"} {t.name} <span className="opacity-50">— {t.detail}</span></div>)}</div>}
              <div className="text-xs opacity-60 leading-relaxed">Controls: WASD move · Shift run · Space jump · C dodge · LMB/J attack combo · K heavy · 1-3 skills · R ultimate · F swap weapon · H repair kit · E interact · Right-mouse drag / arrows = camera · Wheel = zoom · Tab/Esc = menu · I T L M P = Inventory / Skills / Quests / Map / Companion.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function WorldMap({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!, S = c.width, k = S / (HALF * 2);
    const X = (x: number) => (x + HALF) * k, Z = (z: number) => (z + HALF) * k;
    g.fillStyle = "#2f5a2a"; g.fillRect(0, 0, S, S);
    for (const z of ZONES) {
      const gr = g.createRadialGradient(X(z.cx), Z(z.cz), 0, X(z.cx), Z(z.cz), z.r * k);
      const hex = "#" + z.color.toString(16).padStart(6, "0");
      gr.addColorStop(0, hex); gr.addColorStop(0.8, hex); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(X(z.cx), Z(z.cz), z.r * k, 0, 7); g.fill();
    }
    g.textAlign = "center"; g.font = "bold 13px system-ui";
    for (const z of ZONES) { g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 3; g.strokeText(z.name, X(z.cx), Z(z.cz)); g.fillText(z.name, X(z.cx), Z(z.cz)); }
    const dot = (x: number, z: number, col: string, r: number) => { g.fillStyle = col; g.beginPath(); g.arc(X(x), Z(z), r, 0, 7); g.fill(); g.strokeStyle = "#000"; g.lineWidth = 1.5; g.stroke(); };
    if (game.boss && game.boss.state !== "dead") dot(game.boss.pos.x, game.boss.pos.z, "#ff2a2a", 7);
    if (game.save.quests.q3?.state === "active") dot(ZONES[1].cx + 10, ZONES[1].cz - 10, "#4cd2ff", 6);
    dot(0, 14, "#ffd45a", 5);
    dot(game.pos.x, game.pos.z, "#ffffff", 6);
  });
  return (
    <div className="flex flex-col items-center">
      <canvas ref={ref} width={520} height={520} className="rounded-lg border border-cyan-400/50 max-w-full" style={{ maxHeight: "60vh", aspectRatio: "1" }} />
      <div className="text-xs mt-1 opacity-80">⚪ You · 🟡 Elder Unit · 🔴 Dark Colossus · 🔵 Quest beacon</div>
    </div>
  );
}
