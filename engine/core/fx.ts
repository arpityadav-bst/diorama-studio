// Picture effects from plan.fx (all unlit, NOINK layer, normal blend so nothing washes the subject to white):
//  glow     {a, b, fadeIn, fadeOut}: warm body-heat glow on the animal's hip
//  ghostBox {box, a, b, fadeIn, fadeOut}: dashed outline of a prop group's oriented box (props.boxes)
//  ribbons  {box, a, b, rise, count}: heat ribbons curling up out of the top of a box
// ("lift" entries are applied by props.ts; marks, curves and weather by marks.ts)
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { NOINK } from "./layers";
import { softTex } from "./load";
import { PLAN, FxSpec, ramp, hh } from "./plan";
import { Particles } from "./fx2";

type Win = { a: number; b: number; fadeIn?: [number, number]; fadeOut?: [number, number] };
const amt = (w: Win, f: number) => (f >= w.a && f < w.b ? (w.fadeIn ? ramp(f, w.fadeIn[0], w.fadeIn[1]) : 1) * (w.fadeOut ? 1 - ramp(f, w.fadeOut[0], w.fadeOut[1]) : 1) : 0);
const EDGES = (() => {
  const c = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].map((v) => v.map((x) => x * 0.5));
  const e = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
  return e.flatMap(([a, b]) => [...c[a], ...c[b]]);
})();
type Ctx = { hip: () => THREE.Vector3 | null; box: (name: string, f: number) => THREE.Matrix4 | null };

export class Effects {
  private items: { spec: FxSpec; objs: THREE.Object3D[] }[] = [];
  private ribbonMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.36, 0.05), transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  constructor(root: THREE.Object3D) {
    const sm = (c: THREE.Color, o: number) => new THREE.SpriteMaterial({ map: softTex(), color: c, transparent: true, opacity: o, depthWrite: false, depthTest: false, blending: THREE.NormalBlending, toneMapped: false, fog: false });
    for (const spec of PLAN?.fx ?? []) {
      let objs: THREE.Object3D[] = [];
      if (spec.kind === "glow") objs = [new THREE.Sprite(sm(new THREE.Color(1.0, 0.45, 0.1), 0.9)), new THREE.Sprite(sm(new THREE.Color(1.0, 0.62, 0.22), 0.8))];
      else if (spec.kind === "ghostBox") {
        const mat = new LineMaterial({ color: 0xffd9a0, linewidth: 5, transparent: true, opacity: 0.9, dashed: true, dashSize: 0.09, gapSize: 0.05, worldUnits: false, depthTest: false, fog: false });
        mat.resolution.set(PLAN!.width, PLAN!.height);
        const l = new LineSegments2(new LineSegmentsGeometry().setPositions(EDGES), mat);
        l.computeLineDistances(); l.renderOrder = 5; l.matrixAutoUpdate = false; objs = [l];
      } else if (spec.kind === "ribbons") objs = Array.from({ length: (spec.count as number) ?? 6 }, () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), this.ribbonMat); m.renderOrder = 6; return m; });
      else continue;
      for (const o of objs) { o.layers.set(NOINK); o.frustumCulled = false; o.visible = false; root.add(o); }
      this.items.push({ spec, objs });
    }
    this.parts = new Particles(root); // dust, smoke, fire, splash (core/fx2.ts)
  }
  private parts: Particles;
  update(f: number, ctx: Ctx) {
    this.parts.update(f);
    for (const { spec, objs } of this.items) {
      const w = spec as unknown as Win & { box?: string; rise?: [number, number] };
      if (spec.kind === "glow") {
        const k = amt(w, f), h = k > 0.01 ? ctx.hip() : null;
        objs.forEach((o) => (o.visible = !!h));
        if (!h) continue;
        const pulse = 1 + 0.06 * Math.sin(f * 0.21), [g, core] = objs as THREE.Sprite[];
        g.position.set(h.x, h.y + 0.05, h.z); core.position.copy(g.position);
        g.scale.setScalar(0.95 * pulse); core.scale.setScalar(0.45 * pulse);
        (g.material as THREE.SpriteMaterial).opacity = 0.6 * k; (core.material as THREE.SpriteMaterial).opacity = 0.45 * k;
      } else if (spec.kind === "ghostBox") {
        const k = amt(w, f), box = k > 0.01 ? ctx.box(w.box!, f) : null, l = objs[0] as LineSegments2;
        l.visible = !!box;
        if (box) { l.matrix.copy(box); l.matrixWorld.copy(box); (l.material as LineMaterial).opacity = 0.85 * k; }
      } else if (spec.kind === "ribbons") {
        const box = f >= w.a && f < w.b ? ctx.box(w.box!, f) : null, rk = box ? ramp(f, w.rise![0], w.rise![1]) : 0;
        objs.forEach((o, i) => {
          const m = o as THREE.Mesh;
          m.visible = rk > 0.01;
          if (!m.visible || !box) return;
          const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
          box.decompose(p, q, s);
          const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q), az = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
          const u = (i + 0.5) / objs.length - 0.5, wv = 0.35 * Math.sin(i * 2.1);
          const top = p.clone().addScaledVector(ax, u * s.x * 0.8).addScaledVector(az, wv * s.z * 0.5);
          top.y = p.y + s.y / 2 + 0.06;
          const H = Math.min(0.75, 0.5 * s.y + 0.25) * rk, t = f / 30, pts: THREE.Vector3[] = [];
          for (let k = 0; k <= 16; k++) {
            const v = k / 16, sw = Math.sin(v * 5.5 + t * 3.2 + i * 1.7) * 0.07 * (0.3 + v);
            pts.push(top.clone().addScaledVector(ax, sw).addScaledVector(az, Math.cos(v * 4 + t * 2.4 + i) * 0.04 * v).setY(top.y + v * H));
          }
          m.geometry.dispose();
          m.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.045 * (0.8 + 0.4 * hh(i, 2)), 6, false);
          this.ribbonMat.opacity = 0.95;
        });
      }
    }
  }
}
