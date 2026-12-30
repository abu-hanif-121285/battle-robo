import { useState } from "react";
import RobotViewport from "./RobotViewport";
import { CLASS_LIST, ClassId, CLASSES, WEAPONS } from "../robot/classes";
import { VARIANTS, Quality } from "../robot/materials";
import type { Chassis } from "../robot/rig";

const ICON: Record<ClassId, string> = { titan: "⚔", mage: "✦", archer: "➶", assassin: "✂", guardian: "◧", medic: "✚" };

export default function CreateScreen({ quality, onStart, onBack }: { quality: Quality; onStart(cls: ClassId, ch: Chassis, variant: string, name: string): void; onBack(): void }) {
  const [cls, setCls] = useState<ClassId>("titan");
  const [chassis, setChassis] = useState<Chassis>("male");
  const [variant, setVariant] = useState("default");
  const [name, setName] = useState("ETERNAL-01");
  const c = CLASSES[cls];
  return (
    <div className="absolute inset-0 flex flex-col md:flex-row" style={{ background: "radial-gradient(ellipse at 50% 40%, #17305e, #060a16 70%)" }}>
      <div className="panel m-2 p-3 md:w-[300px] shrink-0 overflow-y-auto scroll z-10 max-h-[48vh] md:max-h-none">
        <div className="flex items-center justify-between mb-2">
          <h2 className="title-font text-xl font-extrabold glow-text italic">Pembuatan Karakter</h2>
          <button className="btn !py-1" onClick={onBack}>←</button>
        </div>
        <div className="flex gap-2 mb-3">
          <button className={`btn flex-1 text-lg ${chassis === "male" ? "on" : ""}`} onClick={() => setChassis("male")}>♂ Male</button>
          <button className={`btn flex-1 text-lg ${chassis === "female" ? "on" : ""}`} onClick={() => setChassis("female")} style={chassis === "female" ? { background: "linear-gradient(180deg,#a02dd0,#6a1a9a)" } : undefined}>♀ Female</button>
        </div>
        <div className="space-y-1 mb-3">
          {CLASS_LIST.map((k) => (
            <button key={k.id} className={`btn w-full text-left flex items-center gap-2 ${cls === k.id ? "on" : ""}`} onClick={() => { setCls(k.id); setChassis(k.gender); }}>
              <span className="w-6 text-center">{ICON[k.id]}</span><span className="flex-1">{k.name}</span><span className="text-[10px] opacity-70">{k.tag}</span>
            </button>
          ))}
        </div>
        <div className="text-xs uppercase tracking-wider text-cyan-300/80 mb-1">Warna Armor</div>
        <div className="flex gap-2 mb-3 flex-wrap">
          <button className={`w-8 h-8 rounded-md border-2 ${variant === "default" ? "border-white" : "border-cyan-700"}`} style={{ background: "linear-gradient(135deg,#eef1f6 50%,#1f56ff 50%)" }} onClick={() => setVariant("default")} title="Class default" />
          {Object.entries(VARIANTS).map(([k, v]) => (
            <button key={k} title={v.label} className={`w-8 h-8 rounded-md border-2 ${variant === k ? "border-white" : "border-cyan-700"}`} style={{ background: `linear-gradient(135deg,#eef1f6 50%,#${(v.blue ?? 0).toString(16).padStart(6, "0")} 50%)` }} onClick={() => setVariant(k)} />
          ))}
        </div>
        <input className="btn w-full mb-3 text-center" value={name} maxLength={14} onChange={(e) => setName(e.target.value.toUpperCase())} />
        <button className="btn btn-gold w-full !py-3 text-lg" onClick={() => onStart(cls, chassis, variant, name || "ETERNAL-01")}>Mulai Petualangan</button>
      </div>
      <div className="relative flex-1 min-h-[280px]">
        <RobotViewport cls={cls} chassis={chassis} variant={variant} weapon="default" clip="idle" autoRotate quality={quality} />
        <div className="absolute bottom-3 left-3 right-3 md:left-6 md:right-auto md:max-w-md panel p-3 text-sm pointer-events-none">
          <div className="title-font text-lg font-bold text-cyan-200">{c.name} <span className="text-xs opacity-70">· {chassis === "male" ? "Titan chassis" : "Guardian chassis — fully covered"}</span></div>
          <div className="opacity-85 text-xs">{c.desc}</div>
          <div className="text-xs mt-1 text-amber-200">Weapon: {WEAPONS[c.weapon].name}{c.offhand ? ` + ${WEAPONS[c.offhand].name}` : ""} · Skills: {c.skills.map((s) => s.name).join(", ")}</div>
        </div>
      </div>
    </div>
  );
}
