// Shared lighting / environment helpers (PMREM reflections for realistic metal).
import * as THREE from "three";

export function makeEnvTexture(renderer: THREE.WebGLRenderer, mood: "studio" | "sky"): THREE.Texture {
  const scene = new THREE.Scene();
  const top = mood === "sky" ? new THREE.Color(0x3d86e6) : new THREE.Color(0x2b3d60);
  const hor = mood === "sky" ? new THREE.Color(0xd5e9ff) : new THREE.Color(0x7d90b8);
  const bot = mood === "sky" ? new THREE.Color(0x4b5a44) : new THREE.Color(0x1a2030);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: top }, hor: { value: hor }, bot: { value: bot } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader:
      "varying vec3 vP; uniform vec3 top; uniform vec3 hor; uniform vec3 bot; void main(){ float h = vP.y; vec3 c = h>0.0 ? mix(hor, top, pow(h,0.6)) : mix(hor, bot, pow(-h,0.5)); gl_FragColor = vec4(c,1.0); }",
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), mat));
  const panel = (w: number, h: number, pos: [number, number, number], col: THREE.Color) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  if (mood === "studio") {
    panel(24, 14, [-22, 16, 20], new THREE.Color(7, 7.4, 8));
    panel(14, 24, [26, 8, 10], new THREE.Color(2.2, 4, 6));
    panel(30, 8, [0, 30, -20], new THREE.Color(4, 4, 4.4));
    panel(18, 10, [8, 6, -26], new THREE.Color(1.5, 3, 7));
  } else {
    const sun = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(30, 27, 20) }));
    sun.position.set(-30, 38, 25);
    scene.add(sun);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.03);
  pm.dispose();
  mat.dispose();
  return rt.texture;
}

/** glowing display platform (as in the reference sheet) */
export function makePlatform(glow = 0x35d4ff): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.25, 1.35, 0.12, 64),
    new THREE.MeshStandardMaterial({ color: 0x222833, metalness: 0.9, roughness: 0.35 }),
  );
  base.position.y = -0.06;
  base.receiveShadow = true;
  g.add(base);
  for (const [r, w] of [[1.12, 0.014], [0.92, 0.01]] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 96), new THREE.MeshBasicMaterial({ color: glow }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.004;
    g.add(ring);
  }
  g.userData.rings = g.children.slice(1);
  return g;
}
