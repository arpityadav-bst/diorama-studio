// Story marks from plan.fx, unlit on the NOINK layer:
//  curve   {name, pts, w, arrow, keys: [f, from, to, vis]}: a streak or arrow drawn on along its path
//  mark    {type: breath | drop | pulse | redx, born?, keys: [f, 12 matrix floats, vis]}: a keyed puff, drip, red ring, cross
//  rain / snow {spans}: weather around the lens (seeded, so every render is identical)
// Every curve and mark fades out within 0.3 to 0.8 m of the lens, so nothing passes it as a white bar (LESSONS 14).
// Floor ripple rings are not drawn: they read as circles sliding on the floor (LESSONS 2).
import * as THREE from "three";
import { NOINK } from "./layers";
import { softTex } from "./load";
import { rng } from "./paint";
import { PLAN, FxSpec, stepKey, inSpans, smooth, Key, Span } from "./plan";

const P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), M = new THREE.Matrix4();
const clearance = (d: number) => smooth((d - 0.3) / 0.5);
type Curve = { spec: FxSpec; mesh: THREE.Mesh; n: number; head?: THREE.Mesh; samples: THREE.Vector3[]; mat: THREE.MeshBasicMaterial };
type Mark = { spec: FxSpec; obj: THREE.Object3D; mat: THREE.Material & { opacity: number } };

export class Marks {
  private curves: Curve[] = [];
  private marks: Mark[] = [];
  private rain: THREE.LineSegments; private snow: THREE.Points;
  private rainSpans: Span[] = []; private snowSpans: Span[] = [];
  constructor(root: THREE.Object3D) {
    const white = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.25, 1.25), transparent: true, opacity: 0.8, depthWrite: false, fog: false });
    const puff = new THREE.SpriteMaterial({ map: softTex(), color: new THREE.Color(1.1, 1.12, 1.18), transparent: true, opacity: 0.55, depthWrite: false, fog: false });
    const drop = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.86, 1.0), transparent: true, opacity: 0.8 });
    const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.16, 0.12), side: THREE.DoubleSide, depthTest: false, transparent: true });
    const add = (o: THREE.Object3D, order: number) => { o.layers.set(NOINK); o.frustumCulled = false; o.renderOrder = order; o.visible = false; root.add(o); };
    for (const spec of PLAN?.fx ?? []) {
      if (spec.kind === "curve") {
        const pts = (spec.pts as number[][]).map((p) => new THREE.Vector3(p[0], p[1], p[2]));
        if (pts.length < 2) continue;
        const arrow = !!spec.arrow, path = new THREE.CatmullRomCurve3(pts), mat = white();
        const g = new THREE.TubeGeometry(path, 64, Math.max(arrow ? 0.016 : 0.009, (spec.w as number) ?? 0), 6, false);
        const c: Curve = { spec, mesh: new THREE.Mesh(g, mat), n: g.index!.count, mat, samples: path.getSpacedPoints(24) };
        if (arrow) { c.head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 10), mat); add(c.head, 4); }
        add(c.mesh, 4); this.curves.push(c);
      } else if (spec.kind === "mark") {
        let obj: THREE.Object3D | null = null;
        const t = spec.type as string;
        if (t === "breath") obj = new THREE.Sprite(puff.clone());
        else if (t === "drop") obj = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), drop.clone());
        else if (t === "pulse") obj = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), red.clone());
        else if (t === "redx") {
          const g = new THREE.Group(), bar = new THREE.PlaneGeometry(0.5, 0.09), m = red.clone();
          for (const r of [0.785, -0.785]) { const b = new THREE.Mesh(bar, m); b.rotation.z = r; b.layers.set(NOINK); b.renderOrder = 7; g.add(b); }
          obj = g; (obj as unknown as { material: THREE.Material }).material = m;
        }
        if (!obj) continue;
        add(obj, 7);
        this.marks.push({ spec, obj, mat: (obj as unknown as { material: THREE.Material & { opacity: number } }).material });
      } else if (spec.kind === "rain") this.rainSpans.push(...(spec.spans as Span[]));
      else if (spec.kind === "snow") this.snowSpans.push(...(spec.spans as Span[]));
    }
    const R = rng(4242), rp: number[] = [];
    for (let i = 0; i < 1600; i++) { const x = R() * 10 - 5, y = R() * 6, z = R() * 10 - 5; rp.push(x, y, z, x + 0.02, y - 0.32, z); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: new THREE.Color(0.85, 0.9, 1.0), transparent: true, opacity: 0.35, depthWrite: false }));
    const sp: number[] = [];
    for (let i = 0; i < 1400; i++) sp.push(R() * 12 - 6, R() * 7, R() * 12 - 6);
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3));
    this.snow = new THREE.Points(sg, new THREE.PointsMaterial({ map: softTex(), color: new THREE.Color(1.2, 1.22, 1.3), size: 0.05, transparent: true, depthWrite: false }));
    add(this.rain, 0); add(this.snow, 0);
  }
  update(f: number, cam: THREE.PerspectiveCamera) {
    for (const c of this.curves) {
      const s = stepKey(c.spec.keys as Key[], Math.round(f)), on = !!s && s[3] > 0.5 && s[2] > s[1] + 0.01;
      c.mesh.visible = on; if (c.head) c.head.visible = on;
      if (!on || !s) continue;
      const per = 36, segs = c.n / per, i0 = Math.floor(s[1] * segs) * per, i1 = Math.ceil(s[2] * segs) * per;
      c.mesh.geometry.setDrawRange(i0, Math.max(0, i1 - i0));
      const near = Math.min(...c.samples.map((p) => p.distanceTo(cam.position)));
      c.mat.opacity = 0.8 * clearance(near);
      if (c.head) {
        const path = (c.mesh.geometry as THREE.TubeGeometry).parameters.path, t = Math.min(0.999, s[2]);
        c.head.position.copy(path.getPointAt(t));
        c.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), path.getTangentAt(t));
      }
    }
    for (const m of this.marks) {
      const r = stepKey(m.spec.keys as Key[], Math.round(f)), vis = !!r && r[13] > 0.5;
      m.obj.visible = vis;
      if (!r || !vis) continue;
      M.set(r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], r[12], 0, 0, 0, 1).decompose(P, Q, S);
      m.obj.position.copy(P);
      const s = Math.max(S.x, S.y, S.z), t = m.spec.type, clear = clearance(P.distanceTo(cam.position));
      if (t === "breath") { m.obj.scale.setScalar(Math.max(0.03, s * 0.1)); m.mat.opacity = 0.45 * Math.max(0, 1 - (s - 1) / 1.5) * clear; }
      else if (t === "pulse" || t === "redx") { m.obj.quaternion.copy(cam.quaternion); m.obj.scale.setScalar(t === "pulse" ? s * 0.22 : Math.max(0.6, s)); m.mat.opacity = clear; }
      else { m.obj.quaternion.copy(Q); m.obj.scale.copy(S); m.mat.opacity = 0.8 * clear; }
      m.obj.visible = s > 0.005;
      if (t === "pulse") { const k = (f - (m.spec.born as number)) / 20; m.obj.visible = k >= 0 && k < 1; m.mat.opacity = (1 - k * k) * clear; }
    }
    const fw = new THREE.Vector3(); cam.getWorldDirection(fw);
    const c = cam.position.clone().addScaledVector(fw, 3.5);
    this.rain.visible = inSpans(this.rainSpans, f); this.snow.visible = inSpans(this.snowSpans, f);
    if (this.rain.visible) this.rain.position.set(c.x, c.y - 1.7 - ((f * 0.3) % 3), c.z);
    if (this.snow.visible) this.snow.position.set(c.x + Math.sin(f * 0.02) * 0.2, c.y - 3.5 + ((-(f * 0.025) % 3.5) + 3.5) % 3.5 - 1.7, c.z);
  }
}
