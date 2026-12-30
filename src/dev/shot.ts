// QA harness: renders one robot from a requested angle (used for automated multi-angle testing).
// Open with: ?shot&cls=titan&ch=male&view=front&q=high
import * as THREE from "three";
import { Robot, MatMode } from "../robot/robot";
import { makeEnvTexture, makePlatform } from "../robot/stage";
import type { ClassId } from "../robot/classes";
import { buildClips, AnimController } from "../robot/anim";

export function runShot() {
  const q = new URLSearchParams(location.search);
  const cls = (q.get("cls") ?? "titan") as ClassId;
  const ch = (q.get("ch") ?? "") as "male" | "female" | "";
  const view = q.get("view") ?? "front";
  const quality = (q.get("q") ?? "high") as "low" | "medium" | "high";
  const clip = q.get("clip");
  const t = parseFloat(q.get("t") ?? "0.5");
  const mode = (q.get("mode") ?? "pbr") as MatMode;
  const weapon = q.get("w");
  const W = 760, H = 960;
  document.body.style.margin = "0";
  document.body.style.background = "#111";
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.style.cssText = "position:fixed;left:0;top:0;z-index:99"; document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1a2030);
  scene.environment = makeEnvTexture(renderer, "studio");
  scene.add(new THREE.HemisphereLight(0x9ab8ff, 0x202030, 0.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-3, 5, 4);
  key.castShadow = true;
  scene.add(key);
  scene.add(makePlatform());
  const t0 = performance.now();
  const robot = new Robot({ cls, chassis: ch || undefined, quality, variant: q.get("v") ?? "default" });
  if (weapon) robot.equip(weapon as never, null);
  scene.add(robot.root);
  robot.setMode(mode);
  const clips = buildClips(robot.def.stride);
  const ctl = new AnimController(robot, clips);
  if (clip) ctl.debugPose(clip as never, t);
  robot.root.updateMatrixWorld(true);
  const info = { ms: Math.round(performance.now() - t0), ...robot.stats };
  const cam = new THREE.PerspectiveCamera(30, W / H, 0.1, 50);
  const d = q.get("d") ? parseFloat(q.get("d")!) : 5.6;
  const ang: Record<string, [number, number, number]> = {
    front: [0, 1.15, d], back: [0, 1.15, -d], side: [d, 1.15, 0], top: [0.01, d, 0.4], q3: [d * 0.7, 1.5, d * 0.7],
    headfront: [0, 1.95, 1.4], headq: [0.9, 2.0, 1.2], hand: [0.9, 1.0, 1.0], legs: [0.6, 0.5, 1.6],
  };
  const p = ang[view] ?? ang.front;
  cam.position.set(...p);
  cam.lookAt(0, view.startsWith("head") ? 1.95 : view === "hand" ? 0.95 : view === "legs" ? 0.5 : 1.05, 0);
  renderer.render(scene, cam);
  (window as unknown as { __shot: unknown }).__shot = info;
  document.title = "done";
}
