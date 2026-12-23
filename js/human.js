// Lädt die Spielfiguren (assets/human.bin): Körperformen, Kleidung, Haare und Skelettgewichte.
// Erzeugt mit tools/human/build.py aus dem CC0-Grundmodell von MakeHuman (siehe assets/LIZENZ-FIGUREN.txt).
import * as THREE from 'three';

const base = new URL('../assets/', import.meta.url);
const [buf, faceImg] = await Promise.all([
  fetch(new URL('human.bin', base)).then(r => { if (!r.ok) throw new Error('assets/human.bin fehlt'); return r.arrayBuffer(); }),
  new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('assets/human-face.png fehlt')); im.src = new URL('human-face.png', base).href; }),
]);
const jsonLen = new DataView(buf).getUint32(4, true);
const META = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jsonLen))), OFF = 8 + jsonLen;
const arr = (T, o, n) => new T(buf, OFF + o, n);

export const BONES = META.bones, SHAPES = META.shapes, HAIR_STYLES = META.hair.st.length;
export const B = Object.fromEntries(BONES.map((b, i) => [b, i]));
/** Gelenkpositionen in Ruhehaltung (Meter) für eine Körperform */
export const joints = (shape) => Object.fromEntries(Object.entries(META.joints).map(([k, v]) => [k, new THREE.Vector3(...v[shape])]));
export const eyes = (shape) => META.eyes.map(e => ({ pos: new THREE.Vector3(e[shape][0], e[shape][1], e[shape][2]), r: e[shape][3] }));

const cache = new Map();
const memo = (k, fn) => { if (!cache.has(k)) cache.set(k, fn()); return cache.get(k); };
function morphGeo(m, shape, Cls = THREE.BufferGeometry) {
  const g = new Cls(), n = m.n, q = arr(Uint16Array, m.pos + shape * n * 6, n * 3), p = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { const k = i % 3; p[i] = m.lo[k] + (m.hi[k] - m.lo[k]) * q[i] / 65535; }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(arr(Int8Array, m.nor + shape * n * 3, n * 3), 3, true));
  const uv = arr(Uint16Array, m.uv, n * 2), u = new Float32Array(n * 2); for (let i = 0; i < n * 2; i++) u[i] = uv[i] / 32767;
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  g.setIndex(new THREE.BufferAttribute(arr(Uint16Array, m.idx, m.ni), 1));
  return g;
}
/** Körperteil mit Skinning-Daten: head, arms, legs, socks, shirt, shorts, shoes */
export const part = (name, shape) => memo(name + shape, () => {
  const m = META.parts[name], g = morphGeo(m, shape);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(arr(Uint8Array, m.si, m.n * 4), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(arr(Uint8Array, m.sw, m.n * 4), 4, true));
  if (m.col !== undefined) g.setAttribute('aMask', new THREE.BufferAttribute(arr(Uint8Array, m.col, m.n), 1, true));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2.2);
  return g;
});
export const hairGeo = (style, shape, shells) => memo(`h${style}-${shape}-${shells}`, () => {
  const m = META.hair, g = morphGeo(m, shape, THREE.InstancedBufferGeometry), s = m.st[style];
  g.setAttribute('aDens', new THREE.BufferAttribute(arr(Uint8Array, m.dens, m.n), 1, true));
  g.setAttribute('aLen', new THREE.BufferAttribute(arr(Uint8Array, s.len, m.n), 1, true));
  g.setAttribute('aComb', new THREE.BufferAttribute(arr(Int8Array, s.comb, m.n * 3), 3, true));
  return finishShells(g, shells);
});
/** Zusatzhaar: Pferdeschwanz ('tail') oder Bob ('bob') */
export const extraHair = (kind, shape, shells) => memo(`${kind}${shape}-${shells}`, () => {
  const m = META[kind], g = morphGeo(m, shape, THREE.InstancedBufferGeometry), n = m.n, c = new Int8Array(n * 3); for (let i = 0; i < n; i++) c[i * 3 + 1] = -127;
  g.setAttribute('aDens', new THREE.BufferAttribute(new Uint8Array(n).fill(255), 1, true));
  g.setAttribute('aLen', new THREE.BufferAttribute(new Uint8Array(n).fill(kind === 'bob' ? 34 : 26), 1, true));
  g.setAttribute('aComb', new THREE.BufferAttribute(c, 3, true));
  return finishShells(g, shells);
});
function finishShells(g, shells) {
  const t = new Float32Array(shells); for (let i = 0; i < shells; i++) t[i] = i / Math.max(1, shells - 1);
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(t, 1)); g.instanceCount = shells;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.6, 0), 0.4); return g;
}
export const hairFlat = (style) => META.hair.st[style].flat;

/** Gesichtsmasken als Pixel: 1024×2048, oben Lippen/Brauen/Rötung, unten Bart/Verschattung/Haaransatz */
export const faceMask = () => memo('mask', () => { const c = document.createElement('canvas'); c.width = 1024; c.height = 2048; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(faceImg, 0, 0); return x.getImageData(0, 0, 1024, 2048).data; });
