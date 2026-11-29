// One continuous, skinned body for each animal (no stacked spheres).
//
// 1. The body is described as soft primitives (ellipsoids, tapered capsules) hung on rig joints.
// 2. They are blended with a smooth-min into one signed distance field and meshed with marching cubes.
// 3. Every vertex gets skin weights from its nearest joints (soft falloff), so the mesh bends at the
//    shoulders, knees, neck and along the tail like a real skeleton-animated character.
// 4. A per-vertex fur length (aFur) is baked from the same pass: short on the muzzle, none on the eyes.
// The geometry is built once per species and shared by every dog / cat in the world.
import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { isLow } from './materials.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

function sdEll(p, c, r) {
  const x = (p.x - c.x) / r.x, y = (p.y - c.y) / r.y, z = (p.z - c.z) / r.z;
  const k0 = Math.sqrt(x * x + y * y + z * z);
  const x2 = x / r.x, y2 = y / r.y, z2 = z / r.z, k1 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2) || 1e-6;
  return (k0 * (k0 - 1)) / k1;
}
function sdCap(p, a, b, r1, r2) {
  const pax = p.x - a.x, pay = p.y - a.y, paz = p.z - a.z, bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)));
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h);
}

const cache = new Map();
/**
 * key: cache key (species). root: creature root (rest pose, at the origin).
 * bones: ordered joint list. parts: [{ bone, e:[cx,cy,cz], r:[rx,ry,rz] } | { bone, a:[...], b:[...], r1, r2, b2: endBone }]
 * (points are in the joint's local space). furFn(p) -> fur length multiplier for a root-space point.
 */
export function bodyGeometry(key, root, bones, parts, { k = 0.045, res, furFn } = {}) {
  if (cache.has(key)) return cache.get(key);
  res = res || (isLow() ? 52 : 76);
  root.updateMatrixWorld(true);
  const toRoot = (bone, arr) => V(...arr).applyMatrix4(bone.matrixWorld);
  const prims = parts.map((q) => {
    const bi = bones.indexOf(q.bone);
    if (q.e) return { t: 0, bi, c: toRoot(q.bone, q.e), r: V(...q.r), blend: q.k ?? k };
    return { t: 1, bi, a: toRoot(q.bone, q.a), b: toRoot(q.b2 || q.bone, q.b), r1: q.r1, r2: q.r2 ?? q.r1, blend: q.k ?? k };
  });
  const sd = (p, pr) => (pr.t === 0 ? sdEll(p, pr.c, pr.r) : sdCap(p, pr.a, pr.b, pr.r1, pr.r2));
  const field = (p) => { let d = 1e9; for (const pr of prims) d = smin(d, sd(p, pr), pr.blend); return d; };
  // bounds
  const bb = new THREE.Box3();
  prims.forEach((pr) => {
    if (pr.t === 0) { bb.expandByPoint(pr.c.clone().sub(pr.r)); bb.expandByPoint(pr.c.clone().add(pr.r)); }
    else { const m = Math.max(pr.r1, pr.r2); [pr.a, pr.b].forEach((q) => { bb.expandByPoint(q.clone().subScalar(m)); bb.expandByPoint(q.clone().addScalar(m)); }); }
  });
  bb.expandByScalar(0.05);
  const center = bb.getCenter(V()), half = Math.max(...bb.getSize(V()).toArray()) / 2;
  const mc = new MarchingCubes(res, new THREE.MeshBasicMaterial(), false, false, 140000);
  const N = mc.size, cell = (2 * half) / N, S = 40 / cell, p = V();
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    p.set(center.x + ((x - N / 2) / (N / 2)) * half, center.y + ((y - N / 2) / (N / 2)) * half, center.z + ((z - N / 2) / (N / 2)) * half);
    mc.field[x + y * N + z * N * N] = mc.isolation - field(p) * S;
  }
  mc.update();
  const n = mc.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = center.x + mc.positionArray[i * 3] * half; pos[i * 3 + 1] = center.y + mc.positionArray[i * 3 + 1] * half; pos[i * 3 + 2] = center.z + mc.positionArray[i * 3 + 2] * half;
    const nx = mc.normalArray[i * 3], ny = mc.normalArray[i * 3 + 1], nz = mc.normalArray[i * 3 + 2], l = Math.hypot(nx, ny, nz) || 1;
    nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
  }
  mc.geometry.dispose(); mc.material.dispose();
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo = mergeVertices(geo, 1e-5);
  // make sure triangles face outward (compare one face normal with the field normal)
  const P = geo.attributes.position, NN = geo.attributes.normal, I = geo.index.array;
  {
    const a = V().fromBufferAttribute(P, I[0]), b = V().fromBufferAttribute(P, I[1]), c = V().fromBufferAttribute(P, I[2]);
    const fn = b.sub(a).cross(c.sub(a)); const vn = V().fromBufferAttribute(NN, I[0]);
    if (fn.dot(vn) < 0) for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  }
  // skin weights: soft falloff from each joint's own primitives
  const vc = P.count, si = new Uint16Array(vc * 4), sw = new Float32Array(vc * 4), fur = new Float32Array(vc);
  const per = new Float32Array(bones.length), sigma = 0.02;
  for (let i = 0; i < vc; i++) {
    p.fromBufferAttribute(P, i);
    per.fill(1e9);
    for (const pr of prims) { const d = sd(p, pr); if (d < per[pr.bi]) per[pr.bi] = d; }
    let dmin = 1e9; for (let b = 0; b < per.length; b++) dmin = Math.min(dmin, per[b]);
    const cand = [];
    for (let b = 0; b < per.length; b++) { const w = Math.exp(-(per[b] - dmin) / sigma); if (w > 0.02) cand.push([b, w]); }
    cand.sort((u, v) => v[1] - u[1]); cand.length = Math.min(4, cand.length);
    const tot = cand.reduce((s, c) => s + c[1], 0);
    cand.forEach(([b, w], j) => { si[i * 4 + j] = b; sw[i * 4 + j] = w / tot; });
    fur[i] = furFn ? furFn(p, V().fromBufferAttribute(NN, i)) : 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setAttribute('aFur', new THREE.Float32BufferAttribute(fur, 1));
  geo.computeBoundingSphere();
  cache.set(key, geo);
  return geo;
}

/** Skin a creature: SkinnedMesh bound to its own joints (geometry shared per species). */
export function skin(root, bones, geometry, material) {
  root.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  root.add(mesh); root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  return mesh;
}
