import { useEffect, useReducer, useRef, useState } from "react";
import { Game, HudState } from "./game/Game";
import { hasSave, loadSave, newSave, QUESTS, SaveData, writeSave } from "./game/store";
import type { Quality } from "./robot/materials";
import type { ClassId } from "./robot/classes";
import type { Chassis } from "./robot/rig";
import RobotViewport from "./ui/RobotViewport";
import CreateScreen from "./ui/CreateScreen";
import Showroom from "./ui/Showroom";
import Hud from "./ui/Hud";
import PauseMenu from "./ui/PauseMenu";

type Screen = "menu" | "create" | "showroom" | "game";
const isTouch = () => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent));
const ls = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

export default function App() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [save, setSave] = useState<SaveData | null>(null);
  const [quality, setQ] = useState<Quality>(() => {
    const u = new URLSearchParams(location.search).get("q") as Quality | null;
    return u ?? (ls.get("leweta.q") as Quality | null) ?? (isTouch() ? "low" : "high");
  });
  const [touch, setT] = useState<boolean>(() => (ls.get("leweta.touch") ? ls.get("leweta.touch") === "1" : isTouch()));
  const [fps, setFps] = useState(false);
  const [settings, setSettings] = useState(false);
  const setQuality = (q: Quality) => { ls.set("leweta.q", q); setQ(q); };
  const setTouch = (b: boolean) => { ls.set("leweta.touch", b ? "1" : "0"); setT(b); };
  const start = (s: SaveData) => { writeSave(s); setSave(s); setScreen("game"); };

  if (screen === "game" && save)
    return <GameScreen key={quality} save={save} quality={quality} setQuality={setQuality} touch={touch} setTouch={setTouch} showFps={fps} setShowFps={setFps} onExit={() => setScreen("menu")} />;
  if (screen === "create")
    return <CreateScreen quality={quality === "high" ? "medium" : quality} onBack={() => setScreen("menu")} onStart={(c: ClassId, ch: Chassis, v: string, n: string) => start(newSave(c, ch, v, n))} />;
  if (screen === "showroom") return <Showroom quality={quality === "low" ? "medium" : quality} onBack={() => setScreen("menu")} />;
  const vq: Quality = quality === "high" ? "medium" : quality;
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: "radial-gradient(ellipse at 50% 30%, #1d4a8e 0%, #0a1a3a 45%, #04070f 100%)" }}>
      <div className="absolute bottom-0 top-[17vh] left-0 w-[42%] min-w-[220px]"><RobotViewport cls="titan" chassis="male" variant="default" weapon="default" clip="idle" autoRotate={false} quality={vq} /></div>
      <div className="absolute bottom-0 top-[17vh] right-0 w-[42%] min-w-[220px]"><RobotViewport cls="guardian" chassis="female" variant="default" weapon="default" clip="idle" autoRotate={false} quality={vq} /></div>
      <div className="absolute inset-0 flex flex-col items-center justify-start pt-[5vh] pointer-events-none">
        <div className="text-center px-2">
          <div className="title-font text-[clamp(22px,4.4vw,56px)] font-black gold-text leading-none">LEGENDS OF</div>
          <div className="title-font text-[clamp(34px,8vw,104px)] font-black leading-none glow-text" style={{ color: "#dfeaff", WebkitTextStroke: "2px #2b5fd0" }}>ETERNAL WORLD</div>
          <div className="inline-block mt-1 px-6 py-1 title-font font-black italic text-[clamp(14px,2.6vw,30px)] text-white" style={{ background: "linear-gradient(90deg,#7a0f16,#d8262b,#7a0f16)", border: "2px solid #ffc83d", clipPath: "polygon(3% 0,97% 0,100% 50%,97% 100%,3% 100%,0 50%)" }}>MECHA APOCALYPSE</div>
          <div className="mt-1 text-cyan-200 tracking-[0.3em] text-xs md:text-sm font-bold">3D OPEN WORLD RPG</div>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-[8vh] flex flex-col items-center gap-2 [@media(max-height:520px)]:bottom-[6vh] [@media(max-height:520px)]:grid [@media(max-height:520px)]:grid-cols-[repeat(2,230px)] [@media(max-height:520px)]:justify-center [@media(max-height:520px)]:gap-1">
        <button className="btn btn-gold w-[260px] !py-3 text-lg [@media(max-height:520px)]:!w-[230px] [@media(max-height:520px)]:!py-1.5" onClick={() => setScreen("create")}>New Game</button>
        <button className="btn w-[260px] !py-3 text-lg [@media(max-height:520px)]:!w-[230px] [@media(max-height:520px)]:!py-1.5" disabled={!hasSave()} onClick={() => { const s = loadSave(); if (s) start(s); }}>Continue</button>
        <button className="btn w-[260px] !py-2 [@media(max-height:520px)]:!w-[230px] [@media(max-height:520px)]:!py-1.5" onClick={() => setScreen("showroom")}>Character Preview (3D)</button>
        <button className="btn w-[260px] !py-2 [@media(max-height:520px)]:!w-[230px] [@media(max-height:520px)]:!py-1.5" onClick={() => setSettings(!settings)}>Settings</button>
        {settings && (
          <div className="panel p-3 w-[300px] text-sm space-y-2 [@media(max-height:520px)]:col-span-2 [@media(max-height:520px)]:justify-self-center">
            <div className="text-xs uppercase text-cyan-300/80">Graphics quality</div>
            <div className="flex gap-1">{(["low", "medium", "high"] as Quality[]).map((q) => <button key={q} className={`btn flex-1 capitalize ${quality === q ? "on" : ""}`} onClick={() => setQuality(q)}>{q}</button>)}</div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={touch} onChange={(e) => setTouch(e.target.checked)} /> Touch controls (Android)</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={fps} onChange={(e) => setFps(e.target.checked)} /> Show FPS</label>
          </div>
        )}
      </div>
      <div className="absolute bottom-1 inset-x-0 text-center text-[11px] opacity-70">Single Player · AI Bots · created by <b className="text-amber-300">wiyanto abu hanif</b></div>
    </div>
  );
}

function GameScreen({ save, quality, setQuality, touch, setTouch, showFps, setShowFps, onExit }: {
  save: SaveData; quality: Quality; setQuality(q: Quality): void; touch: boolean; setTouch(b: boolean): void; showFps: boolean; setShowFps(b: boolean): void; onExit(): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [dialog, setDialog] = useState(false);
  const [dead, setDead] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: string }[]>([]);
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const tid = useRef(0);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let g: Game | null = null;
    try {
      g = new Game(host.current!, save, quality, {
        onHud: setHud,
        onToast: (msg, kind = "info") => { const id = ++tid.current; setToasts((t) => [...t.slice(-3), { id, msg, kind }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800); },
        onDialog: () => setDialog(true),
        onDeath: () => setDead(true),
        onChange: tick,
      });
      setGame(g);
      (window as unknown as { __game: Game }).__game = g;
      g.ev.onToast("Welcome, Awakener. Press Tab for the menu. Speak with the Elder Unit (E).", "info");
    } catch (e) {
      setErr(String(e));
    }
    return () => g?.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { if (game) game.paused = menu !== null || dialog || dead; }, [game, menu, dialog, dead]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (dialog || dead) { if (e.key === "Escape") setDialog(false); return; }
      const m: Record<string, string> = { i: "inventory", t: "skills", l: "quest", m: "map", p: "companion" };
      if (e.key === "Tab" || e.key === "Escape") { e.preventDefault(); setMenu((x) => (x ? null : "character")); }
      else if (m[e.key.toLowerCase()] && !e.ctrlKey) setMenu((x) => (x === m[e.key.toLowerCase()] ? null : m[e.key.toLowerCase()]));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [dialog, dead]);

  const aq = game?.activeQuest();
  return (
    <div className="absolute inset-0 bg-black">
      <div ref={host} className="absolute inset-0" />
      {err && <div className="absolute inset-0 flex items-center justify-center p-6 text-center"><div className="panel p-6"><div className="text-red-300 font-bold mb-2">Could not start WebGL renderer</div><div className="text-xs opacity-80 mb-3">{err}</div><button className="btn" onClick={onExit}>Back</button></div></div>}
      <Hud hud={hud} game={game} toasts={toasts} touch={touch} showFps={showFps} onMenu={(t) => setMenu(t)} />
      {menu && game && (
        <PauseMenu game={game} tab={menu} setTab={setMenu} onClose={() => setMenu(null)} onExit={() => { game.persist(); onExit(); }} quality={quality}
          setQuality={(q) => { game.persist(); setQuality(q); }} touch={touch} setTouch={setTouch} showFps={showFps} setShowFps={setShowFps} />
      )}
      {dialog && game && (
        <div className="absolute inset-0 bg-black/50 flex items-end md:items-center justify-center p-3 z-20">
          <div className="panel p-4 max-w-lg w-full">
            <div className="title-font text-lg font-bold text-amber-300">Elder Unit</div>
            <p className="text-sm mt-1 leading-relaxed">
              {save.quests.q4?.state === "claimed" ? "The Colossus has fallen. Eternal Civilization is safe — for now. Thank you, Awakener." :
                aq ? `Awakener, the Dark Machine army grows stronger. ${aq.def.title}: ${aq.def.desc}` : "Stay vigilant, Awakener. Dark Machines roam beyond the walls."}
            </p>
            {aq && <div className="text-xs text-cyan-300 mt-1">Active quest: {aq.def.title} ({aq.q.prog}/{aq.def.goal}) — {QUESTS[aq.def.id].xp} XP</div>}
            <div className="flex gap-2 mt-3">
              <button className="btn flex-1" onClick={() => game.buyPotion()}>Buy Repair Kit — 40 ◈ ({game.save.gold})</button>
              <button className="btn btn-gold flex-1" onClick={() => setDialog(false)}>Understood</button>
            </div>
          </div>
        </div>
      )}
      {dead && game && (
        <div className="absolute inset-0 bg-red-950/70 flex flex-col items-center justify-center z-30 gap-4">
          <div className="title-font text-4xl md:text-6xl font-black text-red-300 glow-text">SYSTEM FAILURE</div>
          <button className="btn btn-gold !px-8 !py-3 text-lg" onClick={() => { setDead(false); game.respawn(); }}>Reboot at Eternal City</button>
        </div>
      )}
    </div>
  );
}
