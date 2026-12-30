import { useRef, useState } from "react";
import RobotViewport from "./RobotViewport";
import { CLASS_LIST, ClassId, WEAPONS, WeaponId } from "../robot/classes";
import { CLIP_LABEL, CLIP_NAMES, ClipName } from "../robot/anim";
import { VARIANTS, Quality } from "../robot/materials";
import type { Chassis } from "../robot/rig";
import type { MatMode } from "../robot/robot";
import { QCItem, runRobotQC } from "../robot/qc";

const MODES: [MatMode, string][] = [["pbr", "PBR"], ["clay", "Clay"], ["normal", "Normals"], ["wire", "Wireframe"], ["uv", "UV checker"], ["glow", "Emissive only"]];

export default function Showroom({ quality, onBack }: { quality: Quality; onBack(): void }) {
  const [cls, setCls] = useState<ClassId>("titan");
  const [chassis, setChassis] = useState<Chassis>("male");
  const [variant, setVariant] = useState("default");
  const [weapon, setWeapon] = useState<WeaponId | "default">("default");
  const [mode, setMode] = useState<MatMode>("pbr");
  const [clip, setClip] = useState<ClipName>("idle");
  const [auto, setAuto] = useState(true);
  const [turn, setTurn] = useState(false);
  const [view, setView] = useState({ name: "front", n: 0 });
  const [stats, setStats] = useState<{ tris: number; verts: number; bones: number; parts: number; drawCalls: number; ms: number } | null>(null);
  const [qc, setQc] = useState<QCItem[] | null>(null);
  const [running, setRunning] = useState(false);
  const exportRef = useRef<(() => Promise<Blob>) | null>(null);
  const [exp, setExp] = useState("");
  const doExport = async () => {
    try {
      setExp("Exporting…");
      const blob = await exportRef.current!();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `${cls}_${chassis}.glb`; a.click();
      setExp(`Exported ${(blob.size / 1024).toFixed(0)} KB GLB (mesh + skeleton + skin + PBR textures + ${CLIP_NAMES.length} clips)`);
    } catch (e) { setExp("Export failed: " + String(e)); }
  };
  const go = (name: string) => { setView((v) => ({ name, n: v.n + 1 })); setAuto(false); };
  const runQC = () => { setRunning(true); setQc(null); setTimeout(() => { try { setQc(runRobotQC(quality)); } finally { setRunning(false); } }, 60); };
  const pass = qc?.filter((q) => q.pass).length ?? 0;
  return (
    <div className="absolute inset-0 flex flex-col md:flex-row" style={{ background: "radial-gradient(ellipse at 50% 30%, #16264a, #060a16 70%)" }}>
      <div className="panel m-2 p-3 w-full md:w-[330px] shrink-0 overflow-y-auto scroll text-sm max-h-[46vh] md:max-h-none z-10">
        <div className="flex items-center justify-between mb-2">
          <h2 className="title-font text-lg font-extrabold glow-text">3D CHARACTER PREVIEW</h2>
          <button className="btn !py-1" onClick={onBack}>← Back</button>
        </div>
        <Sec t="Class (same generator & mesh standard)">
          <div className="grid grid-cols-3 gap-1">
            {CLASS_LIST.map((c) => (
              <button key={c.id} className={`btn !px-1 !py-1 text-xs ${cls === c.id ? "on" : ""}`} onClick={() => { setCls(c.id); setChassis(c.gender); setWeapon("default"); }}>{c.name}</button>
            ))}
          </div>
        </Sec>
        <Sec t="Chassis">
          <div className="flex gap-1">
            <button className={`btn flex-1 ${chassis === "male" ? "on" : ""}`} onClick={() => setChassis("male")}>♂ Titan chassis</button>
            <button className={`btn flex-1 ${chassis === "female" ? "on" : ""}`} onClick={() => setChassis("female")}>♀ Guardian (covered)</button>
          </div>
        </Sec>
        <Sec t="Armour colour">
          <div className="flex gap-1 flex-wrap">
            <button className={`btn !px-2 !py-1 text-xs ${variant === "default" ? "on" : ""}`} onClick={() => setVariant("default")}>Class</button>
            {Object.entries(VARIANTS).map(([k, v]) => (
              <button key={k} className={`btn !px-2 !py-1 text-xs ${variant === k ? "on" : ""}`} onClick={() => setVariant(k)}><span className="inline-block w-3 h-3 rounded-full mr-1 align-middle" style={{ background: "#" + (v.blue ?? 0).toString(16).padStart(6, "0") }} />{v.label}</button>
            ))}
          </div>
        </Sec>
        <Sec t="Weapon preview">
          <div className="grid grid-cols-2 gap-1">
            <button className={`btn !py-1 text-xs ${weapon === "default" ? "on" : ""}`} onClick={() => setWeapon("default")}>Class default</button>
            {(Object.keys(WEAPONS) as WeaponId[]).map((w) => (
              <button key={w} className={`btn !py-1 text-xs ${weapon === w ? "on" : ""}`} onClick={() => setWeapon(w)}>{WEAPONS[w].name}</button>
            ))}
          </div>
        </Sec>
        <Sec t="Animation preview (AnimationMixer)">
          <select className="btn w-full" value={clip} onChange={(e) => setClip(e.target.value as ClipName)}>
            {CLIP_NAMES.map((c) => <option key={c} value={c}>{CLIP_LABEL[c]}</option>)}
          </select>
        </Sec>
        <Sec t="Material preview">
          <div className="grid grid-cols-3 gap-1">{MODES.map(([m, l]) => <button key={m} className={`btn !px-1 !py-1 text-xs ${mode === m ? "on" : ""}`} onClick={() => setMode(m)}>{l}</button>)}</div>
        </Sec>
        <Sec t="Camera">
          <div className="grid grid-cols-3 gap-1">
            {[["front", "Front"], ["side", "Side"], ["back", "Back"], ["top", "Top"], ["q3", "3/4"], ["head", "Helmet"]].map(([k, l]) => <button key={k} className="btn !py-1 text-xs" onClick={() => go(k)}>{l}</button>)}
          </div>
          <div className="flex gap-1 mt-1">
            <button className={`btn flex-1 !py-1 text-xs ${auto ? "on" : ""}`} onClick={() => setAuto(!auto)}>↻ 360° auto-rotate</button>
            <button className={`btn flex-1 !py-1 text-xs ${turn ? "on" : ""}`} onClick={() => setTurn(!turn)}>Turnaround sheet</button>
          </div>
          <p className="text-[11px] opacity-70 mt-1">Drag = rotate 360°, wheel / pinch = zoom.</p>
        </Sec>
        {stats && (
          <Sec t="Mesh stats (LOD0)">
            <div className="grid grid-cols-2 gap-x-2 text-xs opacity-90">
              <span>Triangles: <b>{stats.tris.toLocaleString()}</b></span><span>Vertices: <b>{stats.verts.toLocaleString()}</b></span>
              <span>Bones: <b>{stats.bones}</b></span><span>Draw calls: <b>{stats.drawCalls}</b></span>
              <span>Armour parts: <b>{stats.parts}</b></span><span>Built in: <b>{stats.ms} ms</b></span>
            </div>
          </Sec>
        )}
        <Sec t="Asset export (GLB)">
          <button className="btn w-full" onClick={doExport}>⬇ Export rigged + animated GLB</button>
          {exp && <div className="text-[11px] opacity-80 mt-1">{exp}</div>}
        </Sec>
        <Sec t="Quality control tests">
          <button className="btn btn-gold w-full" disabled={running} onClick={runQC}>{running ? "Running…" : "Run full QC (8 models)"}</button>
          {qc && (
            <div className="mt-2 text-xs">
              <div className={`font-bold ${pass === qc.length ? "text-emerald-400" : "text-amber-300"}`}>{pass}/{qc.length} checks passed</div>
              <div className="max-h-60 overflow-y-auto scroll mt-1 space-y-0.5">
                {qc.map((q, i) => (
                  <div key={i} className={q.pass ? "text-emerald-300" : "text-red-400"} title={q.detail}>
                    {q.pass ? "✔" : "✘"} <span className="opacity-60">{q.group}:</span> {q.name} <span className="opacity-50">— {q.detail}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Sec>
      </div>
      <div className="relative flex-1 min-h-[300px]">
        <RobotViewport cls={cls} chassis={chassis} variant={variant} weapon={weapon} mode={mode} clip={clip} autoRotate={auto} view={view} turnaround={turn} quality={quality} onStats={setStats} exportRef={exportRef} />
        {turn && <div className="absolute bottom-3 left-0 right-0 flex justify-around text-xs opacity-80 pointer-events-none"><span>Front</span><span>Side</span><span>Back</span><span>3/4</span></div>}
        <div className="absolute top-3 right-3 text-xs opacity-80 panel px-3 py-1">{CLASS_LIST.find((c) => c.id === cls)?.name} · {chassis === "male" ? "Titan chassis" : "Guardian chassis"}</div>
      </div>
    </div>
  );
}
const Sec = ({ t, children }: { t: string; children: React.ReactNode }) => (
  <div className="mb-3"><div className="text-[11px] uppercase tracking-wider text-cyan-300/80 mb-1">{t}</div>{children}</div>
);
