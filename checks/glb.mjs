// Read a GLB without a renderer: its JSON, triangle count (instances included), world bounding box (node transforms
// applied to each primitive's POSITION min and max) and the sizes of embedded images. Used by asset_check.
import fs from "fs";

const mul = (a, b) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const trs = (n) => {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [sx, sy, sz] = n.scale ?? [1, 1, 1], [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
};
const imgSize = (b) => {
  if (b[0] === 0x89 && b[1] === 0x50) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  for (let i = 2; i < b.length - 9;) { // JPEG: walk the markers to a start-of-frame
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return [0, 0];
};
export const imageFileSize = (file) => imgSize(fs.readFileSync(file));

export const readGlb = (file) => {
  const b = fs.readFileSync(file);
  if (b.toString("latin1", 0, 4) !== "glTF") throw new Error("not a GLB");
  const jl = b.readUInt32LE(12), j = JSON.parse(b.toString("utf8", 20, 20 + jl));
  const binStart = 20 + jl + 8, acc = j.accessors ?? [];
  let tris = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], parts = [];
  const visit = (i, parent) => {
    const n = j.nodes[i], m = mul(parent, trs(n));
    if (n.mesh !== undefined) {
      const pl = [Infinity, Infinity, Infinity], ph = [-Infinity, -Infinity, -Infinity];
      let pt = 0;
      for (const p of j.meshes[n.mesh].primitives) {
        const pos = acc[p.attributes.POSITION];
        pt += ((p.indices !== undefined ? acc[p.indices].count : pos.count) / 3) | 0;
        if (!pos.min) continue;
        for (let c = 0; c < 8; c++) {
          const v = [c & 1 ? pos.max[0] : pos.min[0], c & 2 ? pos.max[1] : pos.min[1], c & 4 ? pos.max[2] : pos.min[2]];
          for (let k = 0; k < 3; k++) { const w = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]; pl[k] = Math.min(pl[k], w); ph[k] = Math.max(ph[k], w); }
        }
      }
      tris += pt;
      parts.push({ name: n.name ?? `node${i}`, lo: pl, size: ph.map((h, k) => h - pl[k]), tris: pt });
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pl[k]); hi[k] = Math.max(hi[k], ph[k]); }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of j.scenes?.[j.scene ?? 0]?.nodes ?? []) visit(r, I);
  const images = (j.images ?? []).map((im) => {
    if (im.bufferView === undefined) return { name: im.uri ?? im.name, size: [0, 0] };
    const bv = j.bufferViews[im.bufferView];
    return { name: im.name ?? `image${im.bufferView}`, size: imgSize(b.subarray(binStart + (bv.byteOffset ?? 0), binStart + (bv.byteOffset ?? 0) + bv.byteLength)) };
  });
  return { json: j, tris, box: { lo, hi, size: hi.map((h, k) => h - lo[k]) }, parts, images, bytes: b.length };
};
