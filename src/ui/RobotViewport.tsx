import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { Robot, MatMode } from "../robot/robot";
import { AnimController, buildClips, ClipName } from "../robot/anim";
import { CLASSES, ClassId, WeaponId, paletteFor } from "../robot/classes";
import type { Quality } from "../robot/materials";
import type { Chassis } from "../robot/rig";
import { makeEnvTexture, makePlatform } from "../robot/stage";

export interface VPProps {
  cls: ClassId;
  chassis: Chassis;
  variant: string;
  weapon?: WeaponId | "default";
  mode?: MatMode;
  clip?: ClipName;
  autoRotate?: boolean;
  view?: { name: string; n: number };
  turnaround?: boolean;
  quality: Quality;
  exportRef?: React.MutableRefObject<(() => Promise<Blob>) | null>;
  onStats?: (s: { tris: number; verts: number; bones: number; parts: number; drawCalls: number; ms: number }) => void;
}
const VIEWS: Record<string, [number, number, number]> = { front: [0, 1.25, 6], side: [6, 1.25, 0], back: [0, 1.25, -6], top: [0.01, 7, 0.6], q3: [4.2, 1.9, 4.4], head: [1.2, 2.0, 2.2] };
const LOOPING = ["idle", "walk", "run", "fall"];

export default function RobotViewport(p: VPProps) {
  const host = useRef<HTMLDivElement>(null);
  const S = useRef<{ setRobot(): void; props: VPProps; goal: THREE.Vector3 | null; robot: Robot | null } | null>(null);

  // keep the latest props visible to the render loop
  useEffect(() => {
    const s = S.current;
    if (!s) return;
    s.props = p;
  });

  useEffect(() => {
    const el = host.current!;
    const w0 = el.clientWidth || 600, h0 = el.clientHeight || 600;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w0, h0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
    const scene = new THREE.Scene();
    scene.environment = makeEnvTexture(renderer, "studio");
    scene.add(new THREE.HemisphereLight(0x9ab8ff, 0x202030, 0.45));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-3, 5, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -3; key.shadow.camera.right = 3; key.shadow.camera.top = 4; key.shadow.camera.bottom = -2;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x58c8ff, 1.6); rim.position.set(4, 3, -4); scene.add(rim);
    const plat = makePlatform(); scene.add(plat);
    const cam = new THREE.PerspectiveCamera(32, w0 / h0, 0.1, 60);
    cam.position.set(...VIEWS.front);
    const ctrl = new OrbitControls(cam, renderer.domElement);
    ctrl.target.set(0, 1.05, 0); ctrl.enableDamping = true; ctrl.minDistance = 1.5; ctrl.maxDistance = 11; ctrl.maxPolarAngle = Math.PI * 0.98;
    ctrl.update();
    const cams = [0, 1, 2, 3].map(() => new THREE.PerspectiveCamera(32, 1, 0.1, 60));
    if (p.exportRef) p.exportRef.current = () => new Promise<Blob>((res, rej) => {
      const r = st.robot, c = ctl;
      if (!r || !c) return rej(new Error("model not ready"));
      r.setMode("pbr");
      r.root.updateMatrixWorld(true);
      // GLTFExporter needs canvas-backed images: temporarily convert procedural DataTextures
      const cache = new Map<THREE.Texture, THREE.Texture>();
      const slots = ["map", "normalMap", "aoMap", "roughnessMap", "metalnessMap", "emissiveMap"] as const;
      const restore: (() => void)[] = [];
      const conv = (t: THREE.Texture) => {
        let o = cache.get(t);
        if (o) return o;
        const img = t.image as { data: Uint8Array; width: number; height: number };
        const cv = document.createElement("canvas");
        cv.width = img.width; cv.height = img.height;
        cv.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data.buffer.slice(0) as ArrayBuffer), img.width, img.height), 0, 0);
        o = new THREE.CanvasTexture(cv);
        o.colorSpace = t.colorSpace; o.wrapS = t.wrapS; o.wrapT = t.wrapT; o.flipY = false;
        cache.set(t, o);
        return o;
      };
      const mats = new Set<THREE.MeshStandardMaterial>();
      r.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && (m as THREE.Material).isMaterial) mats.add(m); });
      mats.forEach((m) => slots.forEach((k) => { const t = m[k] as THREE.Texture | null; if (t && (t.image as { data?: unknown })?.data) { m[k] = conv(t); restore.push(() => { m[k] = t; }); } }));
      const done = () => restore.forEach((f) => f());
      new GLTFExporter().parse(r.root, (buf) => { done(); res(new Blob([buf as ArrayBuffer], { type: "model/gltf-binary" })); }, (e) => { done(); rej(e); }, { binary: true, animations: Object.values(c.clips), onlyVisible: true });
    });
    const st = { props: p, goal: null as THREE.Vector3 | null, robot: null as Robot | null, setRobot() {} };
    S.current = st;
    let ctl: AnimController | null = null;
    let sig = "", viewN = -1, clipSig = "", timer = 0;
    let last = performance.now();
    let raf = 0;

    const rebuild = () => {
      const q = st.props;
      if (st.robot) { scene.remove(st.robot.root); st.robot.dispose(); }
      const t0 = performance.now();
      const r = new Robot({ cls: q.cls, chassis: q.chassis, quality: q.quality, palette: paletteFor(CLASSES[q.cls], q.variant) });
      scene.add(r.root);
      st.robot = r;
      ctl = new AnimController(r, buildClips(CLASSES[q.cls].stride));
      clipSig = "";
      q.onStats?.({ ...r.stats, ms: Math.round(performance.now() - t0) });
    };
    const playClip = () => {
      const r = st.robot!, c = ctl!;
      window.clearTimeout(timer);
      const name = st.props.clip ?? "idle";
      c.cancel();
      if (LOOPING.includes(name)) return;
      const loop = () => {
        c.playOnce(name, { hold: name === "death", onDone: () => { timer = window.setTimeout(loop, 600); } });
        if (name === "death") timer = window.setTimeout(() => { c.cancel(); loop(); }, 3400);
      };
      loop();
      void r;
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const nowT = performance.now(); const dt = Math.min(0.05, (nowT - last) / 1000); last = nowT;
      const q = st.props;
      const s2 = `${q.cls}|${q.chassis}|${q.quality}`;
      if (s2 !== sig) { sig = s2; rebuild(); }
      const r = st.robot!;
      const pal = paletteFor(CLASSES[q.cls], q.variant);
      if (r.palette.blue !== pal.blue || r.palette.glow !== pal.glow || r.palette.white !== pal.white) r.setPalette(pal);
      const wantW = q.weapon && q.weapon !== "default" ? q.weapon : CLASSES[q.cls].weapon;
      const off = q.weapon && q.weapon !== "default" ? null : CLASSES[q.cls].offhand ?? null;
      if (r.weaponId !== wantW || r.offhandId !== off) r.equip(wantW, off);
      if (r.mode !== (q.mode ?? "pbr")) r.setMode(q.mode ?? "pbr");
      const cs = `${q.clip ?? "idle"}|${sig}`;
      if (cs !== clipSig) { clipSig = cs; playClip(); }
      if (q.view && q.view.n !== viewN) {
        viewN = q.view.n;
        const v = VIEWS[q.view.name] ?? VIEWS.front;
        st.goal = new THREE.Vector3(...v);
        ctrl.target.set(0, q.view.name === "head" ? 1.95 : q.view.name === "top" ? 0.5 : 1.05, 0);
      }
      if (st.goal) { cam.position.lerp(st.goal, 1 - Math.exp(-dt * 6)); if (cam.position.distanceTo(st.goal) < 0.02) st.goal = null; }
      const name = q.clip ?? "idle";
      const sp = name === "walk" ? 4.6 : name === "run" ? 8.8 : 0;
      ctl!.update(dt, sp, name === "fall");
      ctrl.autoRotate = !!q.autoRotate; ctrl.autoRotateSpeed = 2.2;
      ctrl.update();
      plat.children.forEach((c, i) => { if (i > 0) c.rotation.z += dt * (i % 2 ? 0.5 : -0.35); });
      const W = el.clientWidth, H = el.clientHeight;
      if (renderer.domElement.width !== Math.floor(W * renderer.getPixelRatio()) || renderer.domElement.height !== Math.floor(H * renderer.getPixelRatio())) { renderer.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); }
      if (q.turnaround) {
        renderer.setScissorTest(true);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        const names = ["front", "side", "back", "q3"];
        const cw = W / 4;
        names.forEach((n, i) => {
          const c = cams[i];
          c.aspect = cw / H; c.fov = 46; c.updateProjectionMatrix();
          const v = VIEWS[n]; c.position.set(v[0] * 1.0, v[1], v[2] * 1.0);
          c.lookAt(0, 1.05, 0);
          renderer.setViewport(i * cw, 0, cw, H); renderer.setScissor(i * cw, 0, cw, H);
          renderer.render(scene, c);
        });
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, W, H);
      } else renderer.render(scene, cam);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      ctrl.dispose();
      st.robot?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      S.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={host} className="absolute inset-0" />;
}
