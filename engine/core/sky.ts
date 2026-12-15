// Sky for all three lights (v2: muted palettes from lights.ts MOODS, night clouds dimmed to 0.3 so they read as
// dark cloud shapes, not white): the template's 5-stop elevation gradient (tone-map-inverted), a ring of painted clouds
// that follows the lens, the golden sun disc (HDR, blooms), and at night a moon disc and stars.
import * as THREE from "three";
import { cloudHD, rng } from "./paint";
import { untone } from "../cast/shade";
import { NOINK } from "./layers";
import { LOOK } from "../looks/diorama/moods";
import type { Light } from "../looks/diorama/moods";

const MOON_DIR = new THREE.Vector3(0.88, 0.25, -0.4).normalize();
export class Sky {
  group = new THREE.Group();
  private mat: THREE.ShaderMaterial; private dome: THREE.Mesh;
  private clouds: THREE.Mesh[] = []; private maps: Record<Light, THREE.Texture[]>;
  private sun: THREE.Mesh; private moon: THREE.Mesh; private stars: THREE.Points;
  private light: Light | null = null;
  constructor() {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el)); c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el)); c = mix(c, c4, smoothstep(e.z, e.w, el)); gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.mat);
    this.dome.renderOrder = -1; this.dome.frustumCulled = false; this.dome.layers.set(NOINK); this.group.add(this.dome);
    this.maps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)), night: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.night.cloud)) };
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.maps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      m.layers.set(NOINK); m.frustumCulled = false; this.clouds.push(m); this.group.add(m);
    }
    this.sun = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(), fog: false, depthWrite: false, toneMapped: true }));
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.45), fog: false, depthWrite: false }));
    const sp: number[] = [], R = rng(1944);
    for (let i = 0; i < 420; i++) { const a = R() * Math.PI * 2, y = 0.08 + 0.92 * R() ** 0.8, r = Math.sqrt(1 - y * y); sp.push(Math.cos(a) * r * 1000, y * 1000, Math.sin(a) * r * 1000); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: new THREE.Color(1.3, 1.3, 1.4), size: 2.2, sizeAttenuation: false, fog: false, depthWrite: false, transparent: true, opacity: 0.85 }));
    for (const o of [this.sun, this.moon, this.stars]) { o.layers.set(NOINK); o.frustumCulled = false; o.renderOrder = -0.5; this.group.add(o); }
  }
  /** per frame: follow the lens, switch palette when the light changes; sunDir = world direction toward the sun */
  update(light: Light, cam: THREE.PerspectiveCamera, sunDir: THREE.Vector3) {
    const K = LOOK[light];
    if (light !== this.light) {
      K.sky.c.forEach((h, i) => untone(h, this.mat.uniforms["c" + i].value));
      const e = K.sky.e.map((d) => THREE.MathUtils.degToRad(d));
      this.mat.uniforms.e.value.set(e[1], e[2], e[3], e[4]);
      this.clouds.forEach((m, i) => { (m.material as THREE.MeshBasicMaterial).map = this.maps[light][i % 4]; (m.material as THREE.MeshBasicMaterial).color.setScalar(light === "night" ? 0.3 : 0.95); });
      (this.sun.material as THREE.MeshBasicMaterial).color.copy(untone("#ffcf9e")).multiplyScalar(2.6);
      this.light = light;
    }
    const c = cam.position;
    this.dome.position.copy(c);
    this.clouds.forEach((m, i) => {
      const a = (i / 9) * Math.PI * 2 + 0.4, d = 640, el = [0.16, 0.22, 0.12, 0.19, 0.25, 0.14, 0.2, 0.11, 0.17][i];
      m.position.set(c.x + Math.cos(a) * d, c.y + Math.tan(el) * d, c.z + Math.sin(a) * d);
      const w = [230, 260, 180, 200, 240, 170, 220, 190, 250][i]; m.scale.set(w, w / 2, 1);
      m.lookAt(c.x, m.position.y, c.z);
      m.visible = light !== "night" || i % 3 === 0;
    });
    this.sun.visible = light === "golden";
    this.sun.position.copy(c).addScaledVector(sunDir, 900); this.sun.scale.setScalar(26); this.sun.lookAt(c);
    this.moon.visible = this.stars.visible = light === "night";
    this.moon.position.copy(c).addScaledVector(MOON_DIR, 900); this.moon.scale.setScalar(20); this.moon.lookAt(c);
    this.stars.position.copy(c);
  }
}
