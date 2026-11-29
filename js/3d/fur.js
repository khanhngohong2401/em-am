// Shell-texture fur and wool. Every furry surface gets N shells: the same surface pushed out along
// its normals (and pulled a little by gravity). A 3D hash in object (rest-pose) space decides where
// a strand exists, so the fur sticks to the body while it moves.
//
// Two flavours:
//  - grow(mesh): rigid parts (ears, clouds). One InstancedMesh, the shell index is gl_InstanceID.
//  - growSkinned(skinnedMesh): the animal bodies. One SkinnedMesh that holds N copies of the body,
//    deformed by the SAME skeleton as the body, so the coat bends with the legs, neck and tail.
//
// Options: curl (curly wool like a Bichon), pattern 'tabby' (ginger stripes, white chest and paws),
// per-vertex `aFur` length (0 around eyes and nose so the face stays clear).
import * as THREE from 'three';

let SHELLS = 0;
export const setFurShells = (n) => { SHELLS = n; };
export const furShells = () => SHELLS;

/* uniforms shared by every fur / thread material (updated once per frame by the world) */
export const FUR = {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },     // view space
  uSunCol: { value: new THREE.Color('#FFF3E2') },
  uSky: { value: new THREE.Color('#BFE6FF') },
  uGround: { value: new THREE.Color('#FFD9E8') },
  uLight: { value: 1 }
};

const VS = `
  #include <common>
  #include <skinning_pars_vertex>
  #include <fog_pars_vertex>
  uniform float uLen, uGrav, uShells;
  #ifdef SKINNED_SHELLS
    attribute float aShell;
  #endif
  #ifdef FUR_ATTR
    attribute float aFur;
  #endif
  varying vec3 vObj; varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vRestN; varying float vLenK;
  void main(){
    #ifdef SKINNED_SHELLS
      float h = aShell;
    #else
      float h = (float(gl_InstanceID) + 1.0) / uShells;
    #endif
    vH = h; vObj = position; vRestN = normal;
    #ifdef FUR_ATTR
      float lk = aFur;
    #else
      float lk = 1.0;
    #endif
    vLenK = lk;
    vec3 objectNormal = normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    vec3 transformed = position;
    #include <skinning_vertex>
    vec3 n = normalize(normalMatrix * objectNormal);
    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    vec3 down = (viewMatrix * vec4(0.0, -1.0, 0.0, 0.0)).xyz;
    float L = uLen * lk;
    mvPosition.xyz += n * L * h + down * L * uGrav * h * h;
    vN = n; vV = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const FS = `
  #include <common>
  #include <fog_pars_fragment>
  uniform vec3 uColor, uTip, uSunCol, uSky, uGround, uSunDir; uniform float uDen, uLight, uCurl;
  uniform vec3 uStripe, uWhite; uniform float uWhiteY, uChestZ, uStripeK, uWhiteTop;
  varying vec3 vObj; varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vRestN; varying float vLenK;
  float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z); }
  void main(){
    vec3 p = vObj * uDen;
    vec3 id = floor(p); vec3 f = fract(p);
    float r = hash(id);
    vec3 j = vec3(hash(id + 1.7), hash(id + 3.1), hash(id + 5.3));
    float len = 0.5 + 0.5 * r;
    // bare skin (eyes, nose): fade the coat out per pixel, so the edge is soft instead of following triangles
    if (vH * 0.4 + 0.05 > smoothstep(0.0, 0.5, vLenK)) discard;
    float clump = 1.0;
    #ifdef CURL
      clump = n3(vObj * uDen * 0.16);                   // cauliflower curl clusters (Bichon / wool)
      len *= 0.62 + 0.55 * clump;
    #endif
    if (vH > len) discard;
    vec3 c0 = 0.25 + j * 0.5;
    #ifdef CURL
      float a = vH * 11.0 * uCurl + r * 6.2831;          // each strand winds into a little coil
      c0 += vec3(cos(a), sin(a), cos(a * 0.7 + 1.3)) * 0.2 * uCurl * smoothstep(0.0, 0.4, vH);
    #endif
    // anti-sparkle: when a strand cell is smaller than ~a pixel, fatten strands into a soft coat
    float px = clamp(length(fwidth(p)) * 1.2, 0.0, 1.0);
    float d = length(f - c0);
    float thr = 0.62 * (1.0 - vH / len) + 0.07;
    #ifdef CURL
      thr = 0.72 * (1.0 - vH / len) + 0.14;
    #endif
    thr = mix(thr, 0.9 * (1.0 - vH) + 0.12, px);
    if (d > thr) discard;
    // coat colour
    vec3 base = uColor, tip = uTip;
    #ifdef TABBY
      float w = n3(vObj * 9.0) * 1.4;
      float stripes = sin(vObj.z * uStripeK + w * 1.6 + sin(vObj.x * 6.0) * 0.6) * 0.5 + 0.5;
      float legS = sin(vObj.y * uStripeK * 1.1 + w) * 0.5 + 0.5;
      float onLeg = smoothstep(uWhiteY + 0.16, uWhiteY + 0.05, vObj.y);
      stripes = mix(stripes, legS, onLeg);
      // head: forehead lines run across x (the tabby "M"), the face itself stays light
      float onHead = smoothstep(uWhiteTop - 0.01, uWhiteTop + 0.05, vObj.y) * smoothstep(uChestZ - 0.02, uChestZ + 0.06, vObj.z);
      float brow = sin(vObj.x * uStripeK * 1.5 + w * 1.2) * 0.5 + 0.5;
      float face = smoothstep(0.1, 0.55, vRestN.z) * (1.0 - smoothstep(0.35, 0.8, vRestN.y));
      stripes = mix(stripes, mix(brow, 0.0, face), onHead);
      float dark = smoothstep(0.62, 0.82, stripes) * smoothstep(-0.55, 0.15, vRestN.y + 0.25 * (1.0 - onLeg));
      base = mix(base, uStripe, dark * 0.85); tip = mix(tip, uStripe * 1.25, dark * 0.7);
      float white = max(smoothstep(-0.25, -0.6, vRestN.y), smoothstep(uWhiteY + 0.02, uWhiteY - 0.03, vObj.y));
      float bib = smoothstep(uChestZ, uChestZ + 0.06, vObj.z) * smoothstep(uWhiteTop, uWhiteTop - 0.06, vObj.y) * smoothstep(0.55, 0.0, vRestN.y);
      white = max(white, bib * smoothstep(0.35, 0.6, n3(vObj * 14.0) * 0.5 + 0.5 * smoothstep(uWhiteTop, uWhiteTop - 0.12, vObj.y)));
      base = mix(base, uWhite * 0.93, white); tip = mix(tip, uWhite, white);
    #endif
    vec3 N = normalize(vN); vec3 V = normalize(vV);
    float diff = clamp((dot(N, uSunDir) + 0.5) / 1.5, 0.0, 1.0);
    vec3 amb = mix(uGround, uSky, N.y * 0.5 + 0.5);
    float ao = mix(0.55, 1.0, smoothstep(0.0, 0.9, vH));
    #ifdef CURL
      ao *= mix(0.72, 1.0, smoothstep(0.2, 0.8, clump));
    #endif
    vec3 col = mix(base, tip, smoothstep(0.25, 1.0, vH)) * (0.97 + r * 0.06 * (1.0 - px));
    col *= (amb * 0.55 + uSunCol * diff * 0.8) * ao * uLight;
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
    col += mix(uSky, vec3(1.0), 0.4) * rim * 0.28 * vH * uLight;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`;

const cache = new Map();
function furMaterial(o, den, skinned) {
  const key = JSON.stringify(o) + den.toFixed(1) + skinned;
  if (cache.has(key)) return cache.get(key);
  const defines = {};
  if (skinned) defines.SKINNED_SHELLS = '';
  if (o.curl) defines.CURL = '';
  if (o.pattern === 'tabby') defines.TABBY = '';
  if (o.attr) defines.FUR_ATTR = '';
  const m = new THREE.ShaderMaterial({
    fog: true, defines,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color(o.color) }, uTip: { value: new THREE.Color(o.tip || o.color) },
      uLen: { value: o.len }, uDen: { value: den }, uGrav: { value: o.grav ?? 0.35 }, uShells: { value: SHELLS },
      uCurl: { value: o.curl || 0 }, uStripe: { value: new THREE.Color(o.stripe || '#B5561F') }, uWhite: { value: new THREE.Color(o.white || '#FFF6EC') },
      uWhiteY: { value: o.whiteY ?? -1 }, uChestZ: { value: o.chestZ ?? 9 }, uStripeK: { value: o.stripeK ?? 40 }, uWhiteTop: { value: o.whiteTop ?? 9 }
    }]),
    vertexShader: VS, fragmentShader: FS
  });
  Object.assign(m.uniforms, FUR); // share the light uniforms by reference
  cache.set(key, m);
  return m;
}

const noRay = () => {};
/** Fur on a rigid mesh. len = strand length in world units, spacing = distance between strands. */
export function grow(mesh, o = {}) {
  if (!SHELLS || !mesh) return null;
  const s = mesh.scale, avg = (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3;
  const opts = { color: o.color, tip: o.tip || o.color, len: o.len ?? 0.025, grav: o.grav ?? 0.35, curl: o.curl || 0, pattern: o.pattern };
  const mat = furMaterial(opts, avg / (o.spacing ?? 0.009), false);
  const shells = new THREE.InstancedMesh(mesh.geometry, mat, SHELLS);
  shells.castShadow = false; shells.receiveShadow = false; shells.raycast = noRay;
  shells.frustumCulled = false; shells.renderOrder = 1;
  mesh.add(shells);
  return shells;
}

/* shell geometry for a skinned body: N copies with an aShell attribute (built once per body shape) */
const shellGeoCache = new WeakMap();
function shellGeometry(src, n) {
  const hit = shellGeoCache.get(src); if (hit && hit.n === n) return hit.geo;
  const vc = src.attributes.position.count, ic = src.index.count;
  const geo = new THREE.BufferGeometry();
  const copy = (name, size) => {
    const a = src.attributes[name]; if (!a) return;
    const Arr = a.array.constructor, out = new Arr(vc * size * n);
    for (let s = 0; s < n; s++) out.set(a.array, s * vc * size);
    geo.setAttribute(name, new THREE.BufferAttribute(out, size, a.normalized));
  };
  copy('position', 3); copy('normal', 3); copy('skinIndex', 4); copy('skinWeight', 4); copy('aFur', 1);
  const sh = new Float32Array(vc * n); for (let s = 0; s < n; s++) sh.fill((s + 1) / n, s * vc, (s + 1) * vc);
  geo.setAttribute('aShell', new THREE.BufferAttribute(sh, 1));
  const idx = new Uint32Array(ic * n); for (let s = 0; s < n; s++) for (let i = 0; i < ic; i++) idx[s * ic + i] = src.index.array[i] + s * vc;
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = src.boundingSphere?.clone() || null;
  shellGeoCache.set(src, { n, geo });
  return geo;
}
/** Fur on a SkinnedMesh body (bends with the skeleton). */
export function growSkinned(body, o = {}) {
  if (!SHELLS || !body) return null;
  const opts = { color: o.color, tip: o.tip || o.color, len: o.len ?? 0.03, grav: o.grav ?? 0.3, curl: o.curl || 0, pattern: o.pattern,
    stripe: o.stripe, white: o.white, whiteY: o.whiteY, chestZ: o.chestZ, stripeK: o.stripeK, whiteTop: o.whiteTop, attr: !!body.geometry.attributes.aFur };
  const mat = furMaterial(opts, 1 / (o.spacing ?? 0.008), true);
  const geo = shellGeometry(body.geometry, SHELLS);
  const shells = new THREE.SkinnedMesh(geo, mat);
  shells.bindMode = body.bindMode;
  shells.bind(body.skeleton, body.bindMatrix);
  shells.castShadow = false; shells.receiveShadow = false; shells.raycast = noRay; shells.frustumCulled = false; shells.renderOrder = 1;
  return shells;
}
