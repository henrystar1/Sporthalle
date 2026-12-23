// Spielfigur: echtes Körpermodell mit Skelett (human.js), Kleidung, Haaren und Bewegungen (Gehen, Laufen, Springen, Turnen, Greifen)
import * as THREE from 'three';
import * as HM from './human.js';
import { gymPose } from './motion.js';
import { REGIONS } from './kit.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Qn = () => new THREE.Quaternion();
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1), I = Qn();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const rotX = (a) => Qn().setFromAxisAngle(X, a), rotY = (a) => Qn().setFromAxisAngle(Y, a), rotZ = (a) => Qn().setFromAxisAngle(Z, a);
const { B } = HM;

/** Löst Zwei-Knochen-IK: liefert die Gelenkposition (Ellenbogen/Knie). pole = Richtung, in die das Gelenk knicken soll */
export function solveTwoBone(root, target, l1, l2, pole, out = new THREE.Vector3(), reach = { v: 1 }) {
  const dir = target.clone().sub(root); let dist = dir.length(); dir.divideScalar(dist || 1);
  dist = clamp(dist, Math.abs(l1 - l2) * 1.001 + 0.001, (l1 + l2) * 0.9995); reach.v = dist / (l1 + l2);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)); if (p.lengthSq() < 1e-8) p.set(0, 0, 1).addScaledVector(dir, -dir.z);
  p.normalize(); out.copy(root).addScaledVector(dir, a).addScaledVector(p, h);
  reach.dir = dir; reach.pole = p; reach.end = root.clone().addScaledVector(dir, dist); return out;
}
const _m = new THREE.Matrix4();
/** Drehung mit y-Achse = d und x-Achse ≈ h */
function frame(d, h) { const y = d.clone().normalize(), z = h.clone().cross(y).normalize(), x = y.clone().cross(z); return Qn().setFromRotationMatrix(_m.makeBasis(x, y, z)); }

// ---------------------------------------------------------------- Körpermaße je Form
const rigs = new Map();
function rig(shape) {
  if (rigs.has(shape)) return rigs.get(shape);
  const J = HM.joints(shape), len = (a, b) => J[a].distanceTo(J[b]), S = ['L', 'R'];
  const inv = [], rest = HM.BONES.map(b => J[b]);
  for (const p of rest) inv.push(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
  const limb = (a, b, c) => S.map((s) => { // Ruhe-Rahmen von Ober-/Unterglied (für Drehung um die Längsachse)
    const r = J[a + s], e = J[b + s], t = J[c + s], ax = t.clone().sub(r).normalize(), p = e.clone().sub(r); p.addScaledVector(ax, -p.dot(ax)); if (p.length() < 0.004) p.set(0, 0, a === 'thigh' ? -1 : 1);
    if (a === 'thigh') p.set(0, 0, -1); const h = p.clone().normalize().cross(ax).normalize();
    return { l1: len(a + s, b + s), l2: len(b + s, c + s), q1: frame(e.clone().sub(r), h).invert(), q2: frame(t.clone().sub(e), h).invert() };
  });
  const hand = S.map((s) => { const w = J['hand' + s], d = J['f1' + s].clone().sub(w).normalize(), sd = J['i1' + s].clone().sub(J['p1' + s]); let n = sd.clone().cross(d).normalize(); if (n.dot(J['tip' + s].clone().sub(w)) < 0) n.negate(); const x = d.clone().cross(n).normalize(); return { q: frame(d, x).invert(), n, x, d, len: w.distanceTo(J['tip' + s]) }; });
  const R = { J, inv, rest, arm: limb('uarm', 'farm', 'hand'), leg: limb('thigh', 'shin', 'foot'), hand, hip: J.pelvis.y, sh: J.uarmR.y, eye: HM.eyes(shape), ankle: J.footL.y };
  rigs.set(shape, R); return R;
}

// ---------------------------------------------------------------- Texturen, die alle Figuren teilen
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
let shared = null;
function sharedTex() {
  if (shared) return shared; let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // Haarsträhnen: R = Höhe der Strähne, G = Helligkeit, B = Büschel
  const N = 256, d = new Uint8Array(N * N * 4), clump = []; for (let i = 0; i < 420; i++) clump.push([r() * N, r() * N, r()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4; let bd = 1e9, bv = 0; for (const c of clump) { let dx = Math.abs(c[0] - x), dy = Math.abs(c[1] - y); dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy); const q = dx * dx + dy * dy; if (q < bd) { bd = q; bv = c[2]; } } d[i] = r() * 255; d[i + 1] = r() * 255; d[i + 2] = clamp(1 - Math.sqrt(bd) / 13 + bv * 0.35, 0, 1) * 255; d[i + 3] = 255; }
  const strands = new THREE.DataTexture(d, N, N); strands.wrapS = strands.wrapT = THREE.RepeatWrapping; strands.magFilter = THREE.LinearFilter; strands.minFilter = THREE.LinearMipmapLinearFilter; strands.generateMipmaps = true; strands.needsUpdate = true;
  // Stoff: Gewebe und Falten (Höhe) + Nähte, Kragen, Säume (Helligkeit)
  const [bc, b] = cv(1024, 1024), [dc, g] = cv(1024, 1024); b.fillStyle = '#808080'; b.fillRect(0, 0, 1024, 1024); g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024);
  const fold = (x0, y0, x1, y1, bend, w, a) => { for (const [c, col, al, o] of [[b, 255, a, 0], [b, 0, a, w * 0.8], [g, 0, a * 0.16, w * 0.8]]) { c.strokeStyle = `rgba(${col},${col},${col},${al / 5})`; for (let k = 5; k > 0; k--) { c.lineWidth = w * k / 3; c.beginPath(); c.moveTo(x0, y0 + o); c.quadraticCurveTo((x0 + x1) / 2 + bend, (y0 + y1) / 2 + bend + o, x1, y1 + o); c.stroke(); } } };
  for (const [k, q] of Object.entries(REGIONS)) {
    const [x, y, w, h] = q; for (const c of [b, g]) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); }
    const torso = k === 'front' || k === 'back', n = torso ? 17 : 8;
    for (let i = 0; i < n; i++) { const yy = y + h * (torso ? 0.35 + r() * 0.62 : 0.15 + r() * 0.8), xx = x + r() * w, l = w * (0.18 + r() * 0.3); fold(xx - l / 2, yy, xx + l / 2, yy + (r() - 0.5) * h * 0.2, (r() - 0.5) * 50, 12 + r() * 16, 0.2 + r() * 0.22); }
    if (torso) for (const sx of [0.13, 0.87]) for (let i = 0; i < 5; i++) fold(x + w * sx, y + h * (0.22 + i * 0.035), x + w * (sx + (sx < 0.5 ? 0.2 : -0.2) * (0.6 + r() * 0.6)), y + h * (0.27 + i * 0.07), 10, 6, 0.4);
    const seam = (yy, two) => { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, yy, w, 2); g.fillStyle = 'rgba(255,255,255,.0)'; if (two) { g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, yy + 5, w, 1.5); } b.fillStyle = 'rgba(0,0,0,.6)'; b.fillRect(x, yy, w, 3); };
    if (k.startsWith('pants')) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y, w, h * 0.16); for (let i = 0; i < w; i += 5) { b.fillStyle = 'rgba(0,0,0,.5)'; b.fillRect(x + i, y, 2, h * 0.16); } } else seam(y + h * 0.945, true);
    for (const c of [b, g]) c.restore();
  }
  const id = b.getImageData(0, 0, 1024, 1024), p = id.data; for (let i = 0; i < p.length; i += 4) { const k = i / 4, w = ((k & 3) === 0 || ((k >> 10) & 3) === 0 ? -9 : 5) + (r() - 0.5) * 8; p[i] = p[i + 1] = p[i + 2] = p[i] + w; } b.putImageData(id, 0, 0);
  const tx = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t; };
  // Schuh: x = Ferse → Spitze, y = rund herum (0 = Sohle, 0,5 = Spann). R Streifen, G Schnürsenkel, B Sohle, A Nähte/Schatten
  const S = 512, L = (fn) => { const [c, g] = cv(S, S); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); fn(g); return g.getImageData(0, 0, S, S).data; }, both = (g, f) => { f(); g.save(); g.translate(0, S); g.scale(1, -1); f(); g.restore(); };
  // Winkel im Ring: a = 2π·y − 90°; y-Werte: Sohlenkante 0,1 · Seite 0,25 · Spann 0,5
  const sR = L((g) => both(g, () => { g.strokeStyle = '#fff'; g.lineWidth = 17; g.lineCap = 'round'; g.beginPath(); g.moveTo(S * 0.18, S * 0.40); g.quadraticCurveTo(S * 0.34, S * 0.17, S * 0.66, S * 0.335); g.stroke(); g.fillStyle = '#fff'; g.fillRect(0, S * 0.3, S * 0.035, S * 0.25); }));
  const sG = L((g) => { g.fillStyle = '#777'; g.beginPath(); g.ellipse(S * 0.52, S * 0.5, S * 0.2, S * 0.062, 0, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 7; for (let i = 0; i < 6; i++) { const q = S * (0.37 + i * 0.056); g.beginPath(); g.moveTo(q, S * 0.415); g.lineTo(q + 9, S * 0.585); g.moveTo(q, S * 0.585); g.lineTo(q + 9, S * 0.415); g.stroke(); } });
  const sB = L((g) => both(g, () => { g.fillStyle = '#fff'; g.fillRect(0, 0, S, S * 0.232); }));
  const sA = L((g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); both(g, () => { g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, S * 0.234); g.lineTo(S, S * 0.234); g.stroke(); g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.moveTo(S * 0.70, S * 0.5); g.quadraticCurveTo(S * 0.66, S * 0.36, S * 0.78, S * 0.24); g.stroke(); g.beginPath(); g.moveTo(S * 0.12, S * 0.5); g.quadraticCurveTo(S * 0.2, S * 0.36, S * 0.16, S * 0.24); g.stroke(); for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(i * S / 40, S * 0.13, 3, S * 0.06); } for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(S * (0.76 + i * 0.03), S * (0.38 + k * 0.03), 2, 0, 7); g.fill(); } g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(S * 0.21, S * 0.5, S * 0.12, S * 0.05, 0, 0, 7); g.fill(); }); });
  const sd = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { sd[i * 4] = sR[i * 4]; sd[i * 4 + 1] = sG[i * 4]; sd[i * 4 + 2] = sB[i * 4]; sd[i * 4 + 3] = sA[i * 4]; }
  const shoe = new THREE.DataTexture(sd, S, S); shoe.magFilter = THREE.LinearFilter; shoe.minFilter = THREE.LinearMipmapLinearFilter; shoe.generateMipmaps = true; shoe.anisotropy = 4; shoe.needsUpdate = true;
  // Hautporen
  const [pc, pg] = cv(256, 256); pg.fillStyle = '#808080'; pg.fillRect(0, 0, 256, 256); for (let i = 0; i < 5200; i++) { const v = r() * 255 | 0; pg.fillStyle = `rgba(${v},${v},${v},.16)`; pg.beginPath(); pg.arc(r() * 256, r() * 256, 0.6 + r() * 1.3, 0, 7); pg.fill(); }
  const pores = tx(pc); pores.wrapS = pores.wrapT = THREE.RepeatWrapping; pores.repeat.set(9, 9);
  return shared = { strands, bump: tx(bc), detail: tx(dc), pores, shoe };
}
const faceCache = new Map(), eyeCache = new Map();
function faceTexture(L, male) {
  const key = [L.skin, L.hair, L.brow, L.stubble && male, L.style === 1, male].join(); if (faceCache.has(key)) return faceCache.get(key);
  const M = HM.faceMask(), N = 1024, [c, g] = cv(N, N), id = g.createImageData(N, N), o = id.data, off = N * N * 4;
  const rgb = (h) => { const v = parseInt(h.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; };
  const S = rgb(L.skin), H = rgb(L.hair), dark = (S[0] + S[1] + S[2]) / 765, lip = male ? [S[0] * 0.80, S[1] * 0.60, S[2] * 0.60] : [S[0] * 0.84, S[1] * 0.58, S[2] * 0.60], brow = [0.5, 0.68, 0.85][L.brow] * (male ? 1 : 0.8), st = L.stubble && male ? 0.42 : male ? 0.10 : 0;
  let s = 11; const cell = new Float32Array(129 * 129).map(() => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
  const noise = (x, y) => { const a = x | 0, b = y | 0, fx = x - a, fy = y - b, k = b * 129 + a; return lerp(lerp(cell[k], cell[k + 1], fx), lerp(cell[k + 129], cell[k + 130], fx), fy); };
  for (let i = 0, k = 0; k < N * N; k++, i += 4) {
    const x = k & 1023, y = k >> 10, n = noise(x / 8, y / 8) * 0.05 + noise(x / 40, y / 40) * 0.07 + ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 0.035;
    const red = M[i + 2] / 255 * 0.8, cav = M[off + i + 1] / 255, lp = M[i] / 255 * 0.85, bw = M[i + 1] / 255 * brow, be = M[off + i] / 255 * st, hl = M[off + i + 2] / 255 * 0.5;
    for (let q = 0; q < 3; q++) {
      let v = S[q] * (1 + n) * (1 - cav * (q ? 0.52 : 0.38)) * (1 - red * [0.02, 0.17, 0.15][q]);
      v = lerp(v, lip[q] * (1 + n), lp); v = lerp(v, H[q] * 0.55 + 10 * dark, be); v = lerp(v, H[q] * 0.75, Math.max(bw, hl)); if (cav > 0.78) v *= 1 - (cav - 0.78) * 3.2; o[i + q] = v;
    }
    o[i + 3] = 255;
  }
  g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; faceCache.set(key, t); return t;
}
function eyeTexture(col) {
  if (eyeCache.has(col)) return eyeCache.get(col); const [c, g] = cv(256, 256), C = new THREE.Color(col); let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#e9e4dc'; g.fillRect(0, 0, 256, 256); const q = g.createRadialGradient(128, 128, 40, 128, 128, 128); q.addColorStop(0, 'rgba(255,255,255,.0)'); q.addColorStop(1, 'rgba(190,110,95,.55)'); g.fillStyle = q; g.fillRect(0, 0, 256, 256);
  const R = 47; g.fillStyle = '#' + C.clone().multiplyScalar(0.55).getHexString(); g.beginPath(); g.arc(128, 128, R, 0, 7); g.fill();
  for (let i = 0; i < 230; i++) { const a = r() * 6.283, k = C.clone().multiplyScalar(0.6 + r() * 1.1); g.strokeStyle = '#' + k.getHexString(); g.globalAlpha = 0.6; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(128 + Math.cos(a) * 16, 128 + Math.sin(a) * 16); g.lineTo(128 + Math.cos(a + 0.05) * (R - 5 - r() * 8), 128 + Math.sin(a + 0.05) * (R - 5 - r() * 8)); g.stroke(); }
  g.globalAlpha = 1; g.strokeStyle = 'rgba(15,12,10,.75)'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, R - 1, 0, 7); g.stroke(); g.fillStyle = '#060505'; g.beginPath(); g.arc(128, 128, 18, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; eyeCache.set(col, t); return t;
}
const patch = (mat, key, vs, fs, un = {}) => { mat.onBeforeCompile = (s) => { Object.assign(s.uniforms, un); s.vertexShader = vs(s.vertexShader); s.fragmentShader = fs(s.fragmentShader); }; mat.customProgramCacheKey = () => key; return mat; };
const maskVS = (s) => s.replace('#include <common>', '#include <common>\nattribute float aMask; varying float vMask;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = aMask;');
// Haut: Licht scheint an den Rändern leicht rötlich durch
const skinFS = (s) => s.replace('#include <opaque_fragment>', 'float rimS = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0); outgoingLight += diffuseColor.rgb * vec3(0.12, 0.05, 0.03) * rimS;\n#include <opaque_fragment>');

export const SKINS = ['#f2cfae', '#e6b793', '#d49d77', '#b9805a', '#8f5a3b', '#6a4129'], HAIRS = ['#17110d', '#2d2018', '#4a3020', '#7a5230', '#b58b4a', '#d1b06a', '#7b2f1a', '#6b6b6b'], EYES = ['#4a6a8a', '#3f7a52', '#5a3a22', '#2f2a26', '#6b86a0'];
const noColor = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

export class Avatar {
  static shells = 14;
  constructor() {
    this.root = new THREE.Group(); this.root.name = 'avatar';
    const T = sharedTex(), std = (o) => new THREE.MeshStandardMaterial(o);
    const cloth = (key) => patch(std({ roughness: 0.82, bumpMap: T.bump, bumpScale: 1.0, side: THREE.DoubleSide }), key, (s) => s.replace('#include <common>', '#include <common>\nvarying vec2 vDet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDet = uv;'), (s) => s.replace('#include <common>', '#include <common>\nuniform sampler2D tDet; varying vec2 vDet;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(tDet, vDet).rgb;'), { tDet: { value: T.detail } });
    this.uSole = { value: new THREE.Color('#e9e9e6') }; this.uStripe = { value: new THREE.Color('#1e5aa8') }; this.uLace = { value: new THREE.Color('#ffffff') };
    const face = patch(std({ roughness: 0.56, bumpMap: T.pores, bumpScale: 0.35 }), 'face', (s) => s, skinFS);
    const skin = patch(std({ roughness: 0.58 }), 'skin', maskVS, (s) => skinFS(s).replace('#include <common>', '#include <common>\nvarying float vMask;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.80, 0.77), vMask);'));
    const shoe = patch(std({ roughness: 0.5 }), 'shoe', (s) => s.replace('#include <common>', '#include <common>\nvarying vec2 vSu;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSu = uv;'), (s) => s.replace('#include <common>', '#include <common>\nvarying vec2 vSu; uniform vec3 uSole, uStripe, uLace; uniform sampler2D tShoe;').replace('#include <color_fragment>', '#include <color_fragment>\nvec4 sm = texture2D(tShoe, vSu); diffuseColor.rgb = mix(mix(mix(diffuseColor.rgb, uStripe, sm.r), uLace, sm.g), uSole, sm.b) * sm.a;'), { tShoe: { value: T.shoe }, uSole: this.uSole, uStripe: this.uStripe, uLace: this.uLace });
    this.mats = { face, skin, shirt: cloth('shirt'), shorts: cloth('shirt'), sock: std({ roughness: 0.95 }), shoe, eye: std({ roughness: 0.08 }) };
    // Haare: mehrere Schichten derselben Kopfhaut, jede Strähne endet in anderer Höhe
    this.uHair = { uFlat: { value: 0.7 }, tStr: { value: T.strands }, uRep: { value: 4 } };
    this.mats.hair = patch(std({ roughness: 0.78, side: THREE.DoubleSide }), 'hair',
      (s) => s.replace('#include <common>', '#include <common>\nattribute float aShell, aDens, aLen; attribute vec3 aComb; uniform float uFlat; varying float vSh, vDn; varying vec2 vHu;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(objectNormal + aComb * 0.35 * aShell);')
        .replace('#include <begin_vertex>', 'float hl = aLen * 0.255; vec3 transformed = position + normal * (0.0012 + hl * aShell * (1.0 - uFlat) + 0.004 * aShell * uFlat) + aComb * hl * uFlat * aShell; vSh = aShell; vDn = aDens; vHu = uv;'),
      (s) => s.replace('#include <common>', '#include <common>\nuniform sampler2D tStr; uniform float uRep; varying float vSh, vDn; varying vec2 vHu;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec4 st = texture2D(tStr, vHu * uRep); vec4 cl = texture2D(tStr, vHu * uRep * 0.31); float hh = (0.45 + 0.55 * st.r) * (0.55 + 0.45 * cl.b) * smoothstep(0.05, 0.95, vDn * 1.25 + (st.g - 0.75) * 0.9); if (vSh > hh) discard; diffuseColor.rgb *= (0.40 + 0.75 * vSh) * (0.55 + 0.75 * st.g) * (0.88 + 0.2 * cl.b);'), this.uHair);

    this.bones = HM.BONES.map((b) => { const o = new THREE.Bone(); o.name = b; return o; }); this.root.add(...this.bones);
    this.shape = 0; const R = rig(0); this.skeleton = new THREE.Skeleton(this.bones, R.inv.map(m => m.clone()));
    const mk = (n, mat) => { const m = new THREE.SkinnedMesh(HM.part(n, 0), mat); m.name = n; m.castShadow = m.receiveShadow = true; m.bind(this.skeleton, new THREE.Matrix4()); this.root.add(m); return m; };
    this.parts = { head: mk('head', face), arms: mk('arms', skin), legs: mk('legs', skin), socks: mk('socks', this.mats.sock), shirt: mk('shirt', this.mats.shirt), shorts: mk('shorts', this.mats.shorts), shoes: mk('shoes', shoe) };
    // Kopf-Anbauten (starr am Kopfknochen): Augen, Haare
    this.headVis = new THREE.Group(); this.root.add(this.headVis);
    const eg = new THREE.SphereGeometry(1, 20, 14); { const p = eg.attributes.position, uv = eg.attributes.uv; for (let i = 0; i < p.count; i++) { const f = p.getZ(i) < 0; uv.setXY(i, f ? 0.5 - p.getX(i) * 0.5 : 0.02, f ? 0.5 + p.getY(i) * 0.5 : 0.02); } }
    this.eyes = [0, 1].map(() => { const m = new THREE.Mesh(eg, this.mats.eye); this.headVis.add(m); return m; });
    this.hair = new THREE.Mesh(HM.hairGeo(0, 0, Avatar.shells), this.mats.hair); this.tail = new THREE.Mesh(HM.extraHair('tail', 0, Avatar.shells), this.mats.hair); this.headVis.add(this.hair, this.tail);
    // Halsabschluss für die Ego-Ansicht (Blick nach unten, Kopf ist dort ausgeblendet)
    this.neckCap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 10), this.mats.skin); this.neckCap.scale.set(1, 0.35, 1.05); this.neckCap.geometry.setAttribute('aMask', new THREE.BufferAttribute(new Float32Array(this.neckCap.geometry.attributes.position.count), 1)); this.root.add(this.neckCap);

    this.phase = 0; this.lastSpeed = 0; this.time = Math.random() * 10; this.airK = 0; this.moveK = V(0, 0, -1); this.handB = [0, 0]; this._last = null;
    this.setLook('Spieler'); this._applyOutfit(); this.setThirdPerson(false);
  }

  // ---------------------------------------------------------------- Aussehen
  /** Aussehen aus einer Kennung (z. B. Name) ableiten; im Ankleidezimmer gewählte Merkmale haben Vorrang */
  setLook(seed = 'x') {
    let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } const R = (n) => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return h % n; };
    const L = { skin: SKINS[R(6)], hair: HAIRS[R(8)], eye: EYES[R(5)], style: R(5), brow: R(3), stubble: R(4) === 0 };
    const si = SKINS.indexOf(L.skin); if (si < 2) L.hair = HAIRS[R(6)]; else if (si > 3) L.hair = HAIRS[R(3)]; L.body = L.style === 2 || L.style === 4 ? 1 : 0; L.face = 0;
    L.face = si < 2 ? 0 : si > 3 ? 1 : [0, 2, 1][R(3)]; if (L.face === 2) L.hair = HAIRS[R(3)]; if (L.face && L.eye !== EYES[2]) L.eye = EYES[3];
    this.autoLook = L; this._applyLook();
  }
  _applyLook() {
    const L = this.look = { ...this.autoLook }, o = this._kitColors?.look; if (!this.mats.hair) return;
    if (o) { if (o.body >= 0) L.body = o.body; if (o.style >= 0) L.style = o.style; else if (o.body >= 0 && (L.style === 2 || L.style === 4) !== !!L.body) L.style = L.body ? 4 : 0; if (o.skin >= 0) { L.skin = SKINS[o.skin]; L.face = o.skin > 3 ? 1 : o.skin > 1 ? L.face : 0; } if (o.hair >= 0) L.hair = HAIRS[o.hair]; }
    const shape = (L.body ? 3 : 0) + L.face, R = rig(shape), m = this.mats; this.shape = shape; this.R = R;
    R.inv.forEach((q, i) => this.skeleton.boneInverses[i].copy(q));
    for (const [n, p] of Object.entries(this.parts)) p.geometry = HM.part(n, shape);
    R.eye.forEach((e, i) => { this.eyes[i].position.copy(e.pos); this.eyes[i].scale.setScalar(e.r); });
    m.eye.map = eyeTexture(L.eye); m.eye.needsUpdate = true; m.face.map = faceTexture(L, !L.body); m.face.needsUpdate = true; m.skin.color.set(L.skin); m.hair.color.set(L.hair);
    this.hair.geometry = HM.hairGeo(L.style, shape, Avatar.shells); this.uHair.uFlat.value = HM.hairFlat(L.style); this.tail.visible = L.style === 2 || L.style === 4; this.tail.geometry = HM.extraHair(L.style === 2 ? 'bob' : 'tail', shape, Avatar.shells);
  }
  /** Teamfarbe (Minispiel) überschreibt das Trikot; null -> eigenes Outfit */
  setTeamColor(c) { this._team = c || null; this._applyOutfit(); }
  /** Outfit: Farben + Atlas (Canvas oder Bild); null -> Standard */
  applyKit(colors, source) {
    this._kitColors = colors || null;
    if (this._kitTex) { this._kitTex.dispose(); this._kitTex = null; }
    if (source) { const t = source.isTexture ? source : (source.tagName === 'CANVAS' ? new THREE.CanvasTexture(source) : new THREE.Texture(source)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; this._kitTex = t; }
    this._applyLook(); this._applyOutfit();
  }
  _applyOutfit() {
    const m = this.mats, kc = this._kitColors, t = this._kitTex;
    const set = (mat, col, map) => { const had = !!mat.map; mat.map = map || null; mat.color.set(map ? '#ffffff' : col); if (had !== !!mat.map) mat.needsUpdate = true; };
    const shirt = this._team || kc?.shirt || '#1e5aa8';
    set(m.shirt, shirt, this._team ? null : t); set(m.shorts, kc?.pants || '#1b1f27', t);
    m.sock.color.set(kc?.socks || '#f2f2f2'); m.shoe.color.set(kc?.shoes || '#f5f5f7'); this.uStripe.value.set(shirt); this.uLace.value.set(m.shoe.color.getHSL({}).l > 0.6 ? '#c9ccd2' : '#f4f4f4');
  }
  /** Außenansicht: Kopf sichtbar. Ego-Ansicht: Kopf wirft nur Schatten */
  setThirdPerson(on) { if (this._third === on) return; this._third = on; this.headVis.visible = on; this.parts.head.material = on ? this.mats.face : noColor; this.neckCap.visible = !on; }
  setVisible(v) { this.root.visible = v; }

  // ---------------------------------------------------------------- Haltung -> Knochen
  _set(b, p, q) { const o = this.bones[B[b]]; o.position.copy(p); o.quaternion.copy(q); }
  /** P: { pel, pelQ, chestQ, headQ, arms[2]: {t, pole, hq?, hw, curl, thumb}, legs[2]: {t, pole, footQ, fw, pt, toe} } – alles in Figur-Koordinaten */
  _solve(P) {
    const R = this.R, J = R.J, off = (q, a, b) => J[b].clone().sub(J[a]).applyQuaternion(q);
    const q1 = P.pelQ.clone().slerp(P.chestQ, 0.34), q2 = P.pelQ.clone().slerp(P.chestQ, 0.68), qn = P.chestQ.clone().slerp(P.headQ, 0.5);
    const s1 = P.pel.clone().add(off(P.pelQ, 'pelvis', 'spine1')), s2 = s1.clone().add(off(q1, 'spine1', 'spine2')), ch = s2.clone().add(off(q2, 'spine2', 'chest')), nk = ch.clone().add(off(P.chestQ, 'chest', 'neck')), hd = nk.clone().add(off(qn, 'neck', 'head'));
    this._set('pelvis', P.pel, P.pelQ); this._set('spine1', s1, q1); this._set('spine2', s2, q2); this._set('chest', ch, P.chestQ); this._set('neck', nk, qn); this._set('head', hd, P.headQ);
    const hv = hd.clone().sub(J.head.clone().applyQuaternion(P.headQ)); this.headVis.position.copy(hv); this.headVis.quaternion.copy(P.headQ);
    this.neckCap.position.copy(nk).add(V(0, 0.012, -0.012).applyQuaternion(P.chestQ)); this.neckCap.quaternion.copy(P.chestQ);
    this.miss = 0; this.low = [0, 0]; const chI = P.chestQ.clone().invert();
    for (const i of [0, 1]) {
      const s = 'LR'[i], sd = i ? 1 : -1, a = P.arms[i], A = R.arm[i], H = R.hand[i], hw = a.hw || 0;
      // Schulter: Schlüsselbein hebt sich mit dem Arm
      const cl = ch.clone().add(off(P.chestQ, 'chest', 'clav' + s)), sh0 = cl.clone().add(off(P.chestQ, 'clav' + s, 'uarm' + s)), td = a.t.clone().sub(sh0).normalize().applyQuaternion(chI);
      const qc = P.chestQ.clone().multiply(rotZ(sd * (smooth((td.y + 0.75) / 1.7) * 0.72 - 0.15))).multiply(rotY(sd * clamp(-td.z, -0.3, 1) * 0.2)), sh = cl.clone().add(off(qc, 'clav' + s, 'uarm' + s));
      const re = {}, el = solveTwoBone(sh, a.t, A.l1, A.l2, a.pole, V(), re), h = re.pole.clone().cross(re.dir), wr = re.end;
      if (a.pw > 0.95) this.miss = Math.max(this.miss, wr.distanceTo(a.t));
      const qu = frame(el.clone().sub(sh), h).multiply(A.q1), qf = frame(wr.clone().sub(el), h).multiply(A.q2);
      let qh = qf.clone(); if (a.hq && hw > 0) qh.slerp(a.hq, hw);
      // Drehung des Unterarms auf zwei Knochen verteilen
      const rel = qf.clone().invert().multiply(qh), ax = J['hand' + s].clone().sub(J['farm' + s]).normalize(), k = rel.x * ax.x + rel.y * ax.y + rel.z * ax.z, tw = Qn().set(ax.x * k, ax.y * k, ax.z * k, rel.w); if (tw.lengthSq() < 1e-6) tw.identity(); else tw.normalize();
      const qf2 = qf.clone().multiply(I.clone().slerp(tw, 0.65)), f2 = el.clone().add(off(qf, 'farm' + s, 'farm2' + s));
      this._set('clav' + s, cl, qc); this._set('sh' + s, sh, qc.clone().slerp(qu, 0.5)); this._set('uarm' + s, sh, qu); this._set('farm' + s, el, qf); this._set('farm2' + s, f2, qf2); this._set('hand' + s, wr, qh);
      // Finger beugen sich zur Handfläche
      const c = a.curl ?? 0.35, ca = H.d.clone().cross(H.n).normalize(), g1 = qh.clone().multiply(Qn().setFromAxisAngle(ca, c * 0.9)), g2 = g1.clone().multiply(Qn().setFromAxisAngle(ca, c * 1.25)), p1 = wr.clone().add(off(qh, 'hand' + s, 'f1' + s)), p2 = p1.clone().add(off(g1, 'f1' + s, 'f2' + s));
      this._set('f1' + s, p1, g1); this._set('f2' + s, p2, g2);
      const tc = a.thumb ?? c * 0.35, t1 = qh.clone().multiply(Qn().setFromAxisAngle(ca, tc * 0.7)), tp = wr.clone().add(off(qh, 'hand' + s, 'th1' + s)); this._set('th1' + s, tp, t1); this._set('th2' + s, tp.clone().add(off(t1, 'th1' + s, 'th2' + s)), t1.clone().multiply(Qn().setFromAxisAngle(ca, tc)));
      // Bein
      const l = P.legs[i], G = R.leg[i], hip = P.pel.clone().add(off(P.pelQ, 'pelvis', 'thigh' + s)), rl = {}, kn = solveTwoBone(hip, l.t, G.l1, G.l2, l.pole, V(), rl), hl = rl.pole.clone().cross(rl.dir), an = rl.end;
      if (l.pw > 0.95) this.miss = Math.max(this.miss, an.distanceTo(l.t));
      const qt = frame(kn.clone().sub(hip), hl).multiply(G.q1), qs = frame(an.clone().sub(kn), hl).multiply(G.q2), qft = qs.clone().multiply(rotX(-(l.pt || 0))); if (l.footQ) qft.slerp(l.footQ, l.fw ?? 1);
      for (const [z, f] of [[-0.19, 1], [0.055, 0]]) this.low[i] = Math.min(this.low[i], an.y + V(0, -R.ankle, z).applyQuaternion(qft).y);
      this._set('thigh' + s, hip, qt); this._set('shin' + s, kn, qs); this._set('foot' + s, an, qft); this._set('toe' + s, an.clone().add(off(qft, 'foot' + s, 'toe' + s)), qft.clone().multiply(rotX(l.toe || 0)));
    }
  }
  _shoulder(P, i) { const J = this.R.J, s = 'LR'[i], f = (q, a, b) => J[b].clone().sub(J[a]).applyQuaternion(q), q1 = P.pelQ.clone().slerp(P.chestQ, 0.34), q2 = P.pelQ.clone().slerp(P.chestQ, 0.68); return P.pel.clone().add(f(P.pelQ, 'pelvis', 'spine1')).add(f(q1, 'spine1', 'spine2')).add(f(q2, 'spine2', 'chest')).add(f(P.chestQ, 'chest', 'uarm' + s)); }
  _hip(P, i) { const J = this.R.J; return J['thigh' + 'LR'[i]].clone().sub(J.pelvis).applyQuaternion(P.pelQ).add(P.pel); }
  /** Arm aus Winkeln: fl = Beugung nach vorn/oben, ab = seitlich, el = Ellenbogen */
  _armFK(P, i, fl, ab, el) {
    const A = this.R.arm[i], sd = i ? 1 : -1, e = Math.max(el, 0.12), dir = (a) => V(sd * Math.sin(ab), -Math.cos(a) * Math.cos(ab), -Math.sin(a) * Math.cos(ab)).applyQuaternion(P.chestQ);
    const sh = this._shoulder(P, i), k = sh.clone().addScaledVector(dir(fl), A.l1), t = k.clone().addScaledVector(dir(fl + e), A.l2);
    return { t, pole: k.clone().sub(sh.clone().add(t).multiplyScalar(0.5)).normalize().add(V(sd * 0.25, 0, 0.0).applyQuaternion(P.chestQ)) };
  }
  _legFK(P, i, th, k, ab) {
    const G = this.R.leg[i], sd = i ? 1 : -1, kk = Math.max(k, 0.04), dir = (a) => V(sd * Math.sin(ab), -Math.cos(a) * Math.cos(ab), -Math.sin(a) * Math.cos(ab)).applyQuaternion(P.pelQ);
    const h = this._hip(P, i), n = h.clone().addScaledVector(dir(th), G.l1), t = n.clone().addScaledVector(dir(th - kk), G.l2);
    return { t, pole: n.clone().sub(h.clone().add(t).multiplyScalar(0.5)).normalize() };
  }
  /** Hand-Ausrichtung: Finger in Richtung d, Handfläche zeigt nach n */
  _handQ(i, d, n) { const nn = n.clone().addScaledVector(d, -n.dot(d)).normalize(); return frame(d, d.clone().cross(nn)).multiply(this.R.hand[i].q); }

  // ---------------------------------------------------------------- Turnen
  _gym(type, u) {
    const g = gymPose(type, u), R = this.R, k = R.hip / 0.955, turn = g.side ? rotZ(-g.turn) : rotX(-g.turn), P = { arms: [], legs: [] };
    P.pel = V(0, g.y * k + g.lift, 0); P.pelQ = turn; P.chestQ = turn.clone().multiply(g.side ? rotZ(-g.lat) : rotX(-g.flex)); P.headQ = P.chestQ.clone().multiply(rotX(-g.head));
    const pins = [];
    for (const i of [0, 1]) { const a = g.arms[i].pin, l = g.legs[i].pin; if (a.w > 0) pins.push([1, i, V(a.x - g.x, 0.078, a.z - g.z), a.w]); if (l.w > 0) pins.push([0, i, V(l.x - g.x, R.ankle, l.z - g.z), l.w]); }
    // (gehobene Schultern verlängern den Arm)
    // Kontakte halten: Körper so weit zu den Aufsatzpunkten ziehen, dass Arme/Beine sie erreichen; Rücken und Kopf bleiben über dem Boden
    for (let it = 0; it < 6; it++) {
      for (const [arm, i, p, w] of pins) { const o = arm ? this._shoulder(P, i) : this._hip(P, i), L = arm ? (R.arm[i].l1 + R.arm[i].l2) : (R.leg[i].l1 + R.leg[i].l2) * 0.998, d = p.clone().sub(o), up = arm ? Math.max(0, d.clone().normalize().applyQuaternion(P.chestQ.clone().invert()).y) * 0.085 : 0, ex = d.length() - L - up; if (ex > 0) P.pel.addScaledVector(d.normalize(), ex * w * 0.7); }
      if (g.lift < 0.01) { let low = 0; const sh = this._shoulder(P, 0).add(this._shoulder(P, 1)).multiplyScalar(0.5), hd = sh.clone().add(V(0, 0.27, -0.02).applyQuaternion(P.headQ)), md = sh.clone().lerp(P.pel, 0.5).add(V(0, 0, 0.05).applyQuaternion(P.pelQ.clone().slerp(P.chestQ, 0.5))); for (const [c, r] of [[P.pel, 0.09], [md, 0.08], [sh, 0.085], [hd, 0.09]]) low = Math.max(low, r - c.y); if (low > 0) P.pel.y += low; }
    }
    const fd = V(g.fingers[0], 0, g.fingers[1]).normalize();
    for (const i of [0, 1]) {
      const a = g.arms[i], l = g.legs[i], A = this._armFK(P, i, a.fl, a.ab, a.el), L = this._legFK(P, i, l.th, l.k, l.ab), sd = i ? 1 : -1, pa = pins.find(p => p[0] && p[1] === i), pl = pins.find(p => !p[0] && p[1] === i);
      const arm = { t: A.t, pole: A.pole, curl: 0.12, thumb: 0, pw: a.pin.w }; if (pa) { arm.t.lerp(pa[2], pa[3]); const f = fd.clone(); f.x += sd * 0.18; arm.hq = this._handQ(i, f.normalize().add(V(0, -0.10, 0)).normalize(), V(0, -1, 0)); arm.hw = pa[3]; }
      const leg = { t: L.t, pole: L.pole, pt: l.pt, pw: l.pin.w }; if (pl) { leg.t.lerp(pl[2], pl[3]); leg.footQ = rotY(-sd * 0.12); leg.fw = pl[3]; }
      P.arms.push(arm); P.legs.push(leg);
    }
    return P;
  }

  // ---------------------------------------------------------------- Stehen, Gehen, Laufen, Springen, Hängen
  _loco(dt, { speed, moveDir, airborne = 0, dip = 0, hands = {}, lookPitch = 0, pose = null }) {
    const R = this.R, sp = this.lastSpeed, t = this.time, P = { arms: [], legs: [] }, LL = R.leg[0].l1 + R.leg[0].l2;
    const w = smooth(sp / 0.7), run = smooth((sp - 1.9) / 2.2), cr = pose?.crouch || 0, ph = this.phase, air = this.airK;
    this.root.updateWorldMatrix(true, false);
    const hl = hands.left, hr = hands.right, over = !!(hl && hr && hl.weight > 0.5 && hr.weight > 0.5 && hl.pos.y > R.sh + 0.2 && hr.pos.y > R.sh + 0.2);
    this.stretchK = (this.stretchK || 0) + ((over ? 1 : 0) - (this.stretchK || 0)) * Math.min(1, dt * 10); const hang = this.stretchK;
    // Becken: Auf und Ab, Seitneigung zum Standbein, Drehung mit dem Schwungbein
    const breath = Math.sin(t * 1.55), sway = Math.sin(t * 0.55);
    const bob = w * lerp(0.018, 0.036, run) * -Math.cos(ph * 2 + lerp(0.2, 0.9, run)), drop = w * lerp(0.02, 0.055, run) + (1 - w) * 0.006;
    P.pel = V((1 - w) * sway * 0.012 + w * (1 - run) * Math.cos(ph) * -0.014, R.hip - drop + bob + dip - cr, 0.012);
    const yawP = w * Math.sin(ph) * lerp(0.09, 0.14, run) * -moveDir.z, rollP = w * Math.cos(ph) * 0.045 * (1 - air), lean = (pose?.lean ?? 0) + w * lerp(0.035, 0.17, run) * -moveDir.z * (1 - hang) + cr * 0.9;
    P.pelQ = rotY(yawP).multiply(rotX(-lean * 0.55)).multiply(rotZ(rollP));
    // weit entfernte Griffpunkte: Oberkörper neigt sich hin, Arme werden nie länger
    let need = 0; const act = [hl, hr].map((h, i) => [h, i]).filter(o => o[0] && o[0].weight > 0.3), chest = (l) => rotY(-yawP * 1.25 - w * moveDir.x * 0.0).multiply(rotX(-l + (1 - w) * breath * 0.006)).multiply(rotZ(-rollP * 0.7 - (1 - w) * sway * 0.012));
    if (act.length && !over) for (let l = 0; l <= 0.36; l += 0.04) { P.chestQ = chest(lean + l); need = l; if (act.every(([h, i]) => this._shoulder(P, i).distanceTo(h.pos) < (R.arm[i].l1 + R.arm[i].l2) * 1.05)) break; }
    this.reachLean = (this.reachLean || 0) + (need - (this.reachLean || 0)) * Math.min(1, dt * 9); P.chestQ = chest(lean + this.reachLean);
    P.headQ = rotY((1 - w) * Math.sin(t * 0.37) * 0.05).multiply(rotX(clamp(lookPitch, -1, 0.8) * 0.72 - 0.02));
    // Beine
    const freqDuty = lerp(lerp(0.62, 0.42, smooth(sp / 2.6)), 0.30, run), half = Math.min(LL * 0.60, 0.5 * sp * freqDuty / Math.max(0.3, this._freq(sp)));
    for (const i of [0, 1]) {
      const sd = i ? 1 : -1, hipX = Math.abs(R.J.thighR.x), c = ((ph / (Math.PI * 2) + (i ? 0.5 : 0)) % 1 + 1) % 1, st = c < freqDuty, k = st ? c / freqDuty : (c - freqDuty) / (1 - freqDuty);
      // Standphase: Fuß steht fest am Boden und wandert mit Lauftempo nach hinten; Schwungphase: Knie zieht durch, Ferse hoch
      let s, up, pitch, toe = 0;
      if (st) { s = lerp(half, -half, k); const off = smooth((k - 0.62) / 0.38); pitch = lerp(0.30 * (1 - run * 0.6), 0, smooth(k / 0.16)) - off * lerp(0.62, 0.85, run); toe = off * lerp(0.55, 0.7, run); up = off * lerp(0.075, 0.105, run) + (1 - smooth(k / 0.16)) * 0.012; }
      else { const e = smooth(k); s = lerp(-half, half, lerp(k, e, 0.75)) + Math.sin(Math.PI * k) * 0.05; const lift = Math.sin(Math.PI * Math.min(1, k * 1.12) ** 0.8); up = lerp(lerp(0.075, 0.105, run), 0.012, k) + Math.max(0, lift) * lerp(0.07, 0.30, run) * (moveDir.z < 0.3 ? 1 : 0.6); pitch = lerp(-lerp(0.62, 0.85, run) - Math.sin(Math.PI * Math.min(1, k * 1.6)) * 0.55 * run, 0.30 * (1 - run * 0.6), smooth(k * 1.15)); toe = (1 - smooth(k * 3)) * 0.5; }
      const fwd = -moveDir.z, a = V(sd * lerp(hipX + 0.012, hipX * lerp(0.75, 0.55, run), w), R.ankle + w * up, 0.0); a.x += w * moveDir.x * s; a.z += w * moveDir.z * s;
      const yaw = -sd * lerp(0.16, 0.05, w) + yawP * 0.3; let footQ = rotY(yaw).multiply(rotX(w * pitch * clamp(fwd + 0.35, 0.25, 1))), pole = V(sd * 0.10, 0.1, -1).applyQuaternion(rotY(yawP));
      a.z -= (1 - w) * 0.012; if (cr > 0.02) a.x += sd * cr * 0.12;
      // Sprung: Beine leicht angezogen, versetzt; Hang: gestreckt, geschlossen
      const F = this._legFK(P, i, lerp(i ? 0.95 : 0.35, 0.02, hang), lerp(i ? 1.25 : 0.95, 0.06, hang), lerp(0.06, 0.0, hang)), free = Math.max(air, hang); a.lerp(F.t, free); if (free > 0.5) pole = F.pole;
      P.legs.push({ t: a, pole, footQ, fw: 1 - free, pt: lerp(0.55, 0.9, hang), toe: toe * w * (1 - free) });
    }
    // Arme: gegengleicher Schwung, beim Laufen angewinkelt; Sprung: Arme heben sich
    const D = hl && hr && hl.pos.distanceTo(hr.pos);
    for (const i of [0, 1]) {
      const sd = i ? 1 : -1, h = i ? hr : hl, sw = -Math.sin(ph + (i ? Math.PI : 0) + 0.25) * w * -moveDir.z, breathe = (1 - w) * breath * 0.012;
      const F = this._armFK(P, i, lerp(sw * lerp(0.42, 0.72, run) + lerp(0.02, -0.12, run) + breathe, 0.75, air), lerp(lerp(0.13, 0.17, run), 0.75, air), lerp(lerp(0.26 + Math.max(0, sw) * 0.35, 1.55 + sw * 0.28, run), 0.6, air));
      this.handB[i] += (((h && h.weight > 0) ? h.weight : 0) - this.handB[i]) * Math.min(1, dt * 14); const b = this.handB[i], a = { t: F.t, pole: F.pole, curl: lerp(0.45, 0.95, run) }; if (run > 0) a.pole.add(V(sd * 0.35 * run, 0, 0));
      if (h && b > 0.001) {
        const sh = this._shoulder(P, i), fd = h.pos.clone().sub(sh).normalize(), wrist = h.pos.clone().addScaledVector(fd, -0.055); a.t = F.t.clone().lerp(wrist, b);
        if (b > 0.4) a.pole = h.pole ? h.pole.clone() : over ? V(sd * 0.8, -1, 0.35) : V(sd * 0.75, -0.8, 0.5).applyQuaternion(P.chestQ);
        if (h.grip) { a.curl = lerp(a.curl, 1.35, b); a.thumb = 0.9 * b; }
        else if (D < 0.5 && D > 0.08) { const o = (i ? hl : hr).pos.clone().sub(h.pos).normalize(); a.hq = this._handQ(i, fd.clone().addScaledVector(Y, 0.45).normalize(), o); a.hw = b; a.curl = lerp(a.curl, 0.28, b); a.thumb = 0.1; }
        else a.curl = lerp(a.curl, 0.5, b);
      }
      P.arms.push(a);
    }
    return P;
  }
  _freq(sp) { return sp < 0.15 ? 0 : 0.62 + sp * 0.17; }

  /**
   * dt, speed (m/s), moveDir (lokal, Einheitsvektor), airborne 0..1, hands: {left:{pos,weight,grip,pole}, right:{...}} in Avatar-Koordinaten,
   * lookPitch: Blickneigung (Rad), dip: Federung (m), gym: {type, u} = Turnübung (übernimmt den ganzen Körper)
   */
  update(dt, o) {
    this.time += dt; this.lastSpeed += (o.speed - this.lastSpeed) * Math.min(1, dt * 8); this.phase += dt * this._freq(o.speed) * Math.PI * 2;
    this.airK += (clamp(o.airborne || 0, 0, 1) - this.airK) * Math.min(1, dt * 11); this.moveK.lerp(o.moveDir, Math.min(1, dt * 10));
    const P = this._loco(dt, { ...o, moveDir: this.moveK });
    if (o.gym?.type) {
      const g = this._gym(o.gym.type, o.gym.u), k = smooth(Math.min(o.gym.u, 1 - o.gym.u) / 0.05);
      if (k < 1) this._mix(P, g, k); else Object.assign(P, g);
    }
    this._solve(P);
    if (o.gym?.type && (this.low[0] < -0.004 || this.low[1] < -0.004)) for (let k = 0; k < 2; k++) { P.legs.forEach((l, i) => { l.t.y -= this.low[i]; }); this._solve(P); }   // kein Fuß taucht in den Boden
    this.last = P;
  }
  _mix(P, g, k) {
    P.pel.lerp(g.pel, k); for (const q of ['pelQ', 'chestQ', 'headQ']) P[q].slerp(g[q], k);
    for (const i of [0, 1]) { for (const n of ['arms', 'legs']) { const a = P[n][i], b = g[n][i]; a.t.lerp(b.t, k); a.pole.normalize().lerp(b.pole.clone().normalize(), k); a.curl = lerp(a.curl ?? 0.35, b.curl ?? 0.35, k); a.pt = lerp(a.pt || 0, b.pt || 0, k); if (b.hq) { a.hq = b.hq; a.hw = (b.hw || 0) * k; } if (n === 'legs') { a.toe = (a.toe || 0) * (1 - k); a.fw = lerp(a.fw ?? 1, b.footQ ? b.fw : 0, k); } } }
  }
}
