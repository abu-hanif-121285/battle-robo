import { useEffect, useRef } from "react";
import type { Game, HudState } from "../game/Game";

const pct = (a: number, b: number) => `${Math.max(0, Math.min(100, (a / Math.max(1, b)) * 100))}%`;

export default function Hud({ hud, game, toasts, touch, showFps, onMenu }: { hud: HudState | null; game: Game | null; toasts: { id: number; msg: string; kind: string }[]; touch: boolean; showFps: boolean; onMenu(tab: string): void }) {
  const mm = useRef<HTMLCanvasElement>(null);
  useEffect(() => () => { if (game) game.minimap = null; }, [game]);
  if (!hud) return null;
  const col = (k: string) => (k === "good" ? "#6bffb0" : k === "warn" ? "#ffb02e" : k === "loot" ? "#c06bff" : "#9be8ff");
  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* status */}
      <div className="absolute top-2 left-2 panel p-2 w-[250px] md:w-[300px]">
        <div className="flex items-center gap-2 mb-1">
          <div className="w-10 h-10 rounded-full border-2 border-cyan-300 flex items-center justify-center font-black text-lg" style={{ background: "radial-gradient(circle,#2b6cff,#0a1a40)" }}>{hud.level}</div>
          <div className="leading-tight"><div className="text-xs opacity-70">Lv.{hud.level}</div><div className="font-bold text-sm tracking-wide">{hud.name}</div></div>
          <div className="ml-auto text-right text-xs"><div className="text-amber-300 font-bold">◈ {hud.gold}</div><div className="opacity-80">Kit ×{hud.potions}</div></div>
        </div>
        <div className="bar mb-1" title="HP"><i style={{ width: pct(hud.hp, hud.maxHp), background: "linear-gradient(90deg,#d8262b,#ff6a4a)" }} /></div>
        <div className="text-[10px] -mt-0.5 mb-0.5 opacity-80">{Math.round(hud.hp)} / {hud.maxHp}</div>
        <div className="bar mb-1" title="Energy"><i style={{ width: pct(hud.en, hud.maxEn), background: "linear-gradient(90deg,#1f56ff,#4cd2ff)" }} /></div>
        <div className="bar mb-1" title="Stamina"><i style={{ width: pct(hud.st, hud.maxSt), background: "linear-gradient(90deg,#2fae3b,#9dff6a)" }} /></div>
        <div className="bar !h-[6px]" title="XP"><i style={{ width: pct(hud.xp, hud.xpNeed), background: "linear-gradient(90deg,#c98a10,#ffd45a)" }} /></div>
        {hud.buffs.length > 0 && <div className="flex gap-1 mt-1 flex-wrap">{hud.buffs.map((b) => <span key={b} className="chip text-amber-200">{b}</span>)}</div>}
      </div>
      {/* minimap */}
      <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
        <div className="flex gap-1 pointer-events-auto">
          {[["☰", "character"], ["▣", "inventory"], ["✦", "skills"], ["◎", "map"]].map(([i, t]) => <button key={t} className="btn !px-2 !py-1" onClick={() => onMenu(t)} title={t}>{i}</button>)}
        </div>
        <div className="panel !rounded-full p-1"><canvas ref={(el) => { mm.current = el; if (game) game.minimap = el; }} width={150} height={150} className="rounded-full block" style={{ width: touch ? 92 : 150, height: touch ? 92 : 150 }} /></div>
        <div className={`panel px-3 py-0.5 text-xs font-bold text-cyan-200 ${touch ? "!text-[10px] !px-2" : ""}`}>{hud.zone}</div>
        {showFps && <div className="text-[10px] opacity-70">{hud.fps} fps · {hud.tris.toLocaleString()} tris (player)</div>}
      </div>
      {/* quest */}
      {hud.quest && (
        <div className="absolute left-2 top-[150px] md:top-[158px] panel p-2 w-[230px] text-xs">
          <div className="text-amber-300 font-bold">◆ Quest Utama</div>
          <div className="font-semibold">{hud.quest.title} ({hud.quest.prog}/{hud.quest.goal})</div>
          <div className="opacity-70 text-[11px]">{hud.quest.desc}</div>
        </div>
      )}
      {/* boss / target */}
      {hud.boss && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[min(520px,50vw)]">
          <div className="text-center font-black text-red-300 tracking-widest text-sm glow-text">{hud.boss.name}</div>
          <div className="bar !h-[14px]"><i style={{ width: pct(hud.boss.hp, hud.boss.max), background: "linear-gradient(90deg,#8b1d24,#ff4a3a)" }} /></div>
        </div>
      )}
      {hud.target && !hud.boss && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[200px] text-center text-xs">
          <div className="font-bold text-red-200">{hud.target.name} · Lv.{hud.target.level}</div>
          <div className="bar"><i style={{ width: pct(hud.target.hp, hud.target.max), background: "linear-gradient(90deg,#8b1d24,#ff4a3a)" }} /></div>
        </div>
      )}
      {/* toasts */}
      <div className="absolute top-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 w-[90vw]">
        {toasts.map((t) => <div key={t.id} className="toast panel px-4 py-1 text-sm font-semibold text-center" style={{ color: col(t.kind) }}>{t.msg}</div>)}
      </div>
      {hud.prompt && <div className="absolute bottom-40 left-1/2 -translate-x-1/2 panel px-4 py-1 text-sm text-amber-200 font-bold">{hud.prompt}</div>}
      {/* skill bar */}
      <div className={`absolute left-1/2 -translate-x-1/2 flex items-end gap-2 pointer-events-auto ${touch ? "bottom-1 opacity-0 pointer-events-none" : "bottom-3"}`}>
        {hud.skills.map((s, i) => (
          <div key={s.id} className={`skill ${s.ult ? "ult" : ""}`} onClick={() => game?.press(i === 3 ? "ult" : (`s${i + 1}` as "s1"))} title={`${s.name} — cost ${s.cost}`} style={{ opacity: s.unlocked ? 1 : 0.4 }}>
            <div className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-center leading-tight px-1">{s.name}</div>
            <div className="absolute left-1 top-0 text-[11px] font-black text-amber-200">{s.key}</div>
            <div className="absolute bottom-0 right-1 text-[9px] text-cyan-200">{s.cost}</div>
            {s.cd > 0 && <div className="absolute inset-0 bg-black/70 flex items-center justify-center font-black text-lg">{Math.ceil(s.cd)}</div>}
            {!s.unlocked && <div className="absolute inset-0 bg-black/60 flex items-center justify-center text-[11px] font-bold">Lv.{s.unlock}</div>}
          </div>
        ))}
        <div className="panel px-2 py-1 text-[11px] ml-2 leading-tight"><div className="text-cyan-200 font-bold">{hud.weapon}</div><div className="opacity-70">LMB/J attack · K heavy · F swap</div><div className="opacity-70">Space jump · C dodge · H repair</div></div>
      </div>
      {hud.dead && <div className="absolute inset-0 bg-red-900/30" />}
      {touch && game && <Touch game={game} hud={hud} />}
    </div>
  );
}

function Touch({ game, hud }: { game: Game; hud: HudState }) {
  const base = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null);
  const id = useRef(-1);
  const move = (e: React.PointerEvent) => {
    if (id.current !== e.pointerId) return;
    const r = base.current!.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    knob.current!.style.transform = `translate(${x * 40}px,${y * 40}px)`;
    game.joy.x = x; game.joy.y = -y; game.touchRun = Math.hypot(x, y) > 0.82;
  };
  const end = (e: React.PointerEvent) => { if (id.current !== e.pointerId) return; id.current = -1; knob.current!.style.transform = ""; game.joy.x = 0; game.joy.y = 0; game.touchRun = false; };
  const B = ({ a, label, cls = "", size = 52 }: { a: Parameters<Game["press"]>[0]; label: string; cls?: string; size?: number }) => (
    <button className={`btn !p-0 rounded-full font-bold text-xs ${cls}`} style={{ width: size, height: size }} onPointerDown={(e) => { e.preventDefault(); game.press(a); }}>{label}</button>
  );
  return (
    <>
      <div ref={base} className="absolute left-5 bottom-6 w-[130px] h-[130px] rounded-full panel pointer-events-auto touch-none flex items-center justify-center" onPointerDown={(e) => { id.current = e.pointerId; (e.target as HTMLElement).setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        <div ref={knob} className="w-[52px] h-[52px] rounded-full pointer-events-none" style={{ background: "radial-gradient(circle,#9be8ff,#2b6cff)", boxShadow: "0 0 14px #4cd2ff" }} />
      </div>
      <div className="absolute right-4 bottom-5 w-[210px] h-[190px] pointer-events-auto">
        <div className="absolute right-0 bottom-0"><B a="attack" label="⚔" size={76} cls="btn-gold !text-2xl" /></div>
        <div className="absolute right-[86px] bottom-0"><B a="dodge" label="DASH" /></div>
        <div className="absolute right-0 bottom-[86px]"><B a="jump" label="JUMP" /></div>
        <div className="absolute right-[64px] bottom-[64px]"><B a="s1" label={hud.skills[0]?.cd > 0 ? String(Math.ceil(hud.skills[0].cd)) : "S1"} size={46} /></div>
        <div className="absolute right-[120px] bottom-[58px]"><B a="s2" label={hud.skills[1]?.cd > 0 ? String(Math.ceil(hud.skills[1].cd)) : "S2"} size={44} /></div>
        <div className="absolute right-[4px] bottom-[140px]"><B a="s3" label={hud.skills[2]?.cd > 0 ? String(Math.ceil(hud.skills[2].cd)) : "S3"} size={44} /></div>
        <div className="absolute right-[64px] bottom-[130px]"><B a="ult" label="ULT" size={46} cls="btn-gold" /></div>
        <div className="absolute right-[150px] bottom-[110px]"><B a="interact" label="E" size={40} /></div>
        <div className="absolute right-[150px] bottom-[158px]"><B a="potion" label="Kit" size={40} /></div>
      </div>
    </>
  );
}
