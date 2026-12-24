// Weitere Sportgeräte (Sprungbrett, Bock, Pferd, Hürden, Stangen, Reifen, Tischtennisplatte …) und Einlagerung in den Geräteräumen.
// Erweitert die Klasse Extras: extras.makeGear(typ, position, gier, optionen)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as P from './phys-defs.js';
import { HALL } from './config.js';
import { Extras } from './equipment2.js';

const { CANNON } = P;
const V = (x = 0, y = 0, z = 0) => new CANNON.Vec3(x, y, z);
const std = (o) => new THREE.MeshStandardMaterial(o);
const GRAB = new THREE.MeshBasicMaterial({ visible: false });
const COLORS = [0xe23b2e, 0x2367d1, 0xf2c21b, 0x22a05a, 0xf07a1a, 0x8a3fc0];
const bx = (g, w, h, d, mat, x = 0, y = 0, z = 0, r = 0) => { const m = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };
const cy = (g, r0, r1, h, mat, x = 0, y = 0, z = 0, seg = 16) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat); m.position.set(x, y, z); g.add(m); return m; };
/** Rohr zwischen zwei Punkten */
const tube = (g, a, b, r, mat) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = cy(g, r, r, A.distanceTo(B), mat, 0, 0, 0, 12); m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m; };

/** Je Gerät: Masse, Verhalten, Kollision (Körper-Ursprung = Mitte), Aussehen */
const GEAR = {
  springboard: { name: 'Sprungbrett', mass: 16, low: true, drag: true, snd: 'wood', y: 0.11,
    shape(b) { b.addShape(new CANNON.Box(V(0.3, 0.015, 0.6)), V(0, -0.095, 0)); const q = new CANNON.Quaternion(); q.setFromAxisAngle(V(1, 0, 0), 0.14); b.addShape(new CANNON.Box(V(0.3, 0.015, 0.6)), V(0, 0.005, 0), q); },
    mesh(g, X) {
      const prof = (off) => { const s = new THREE.Shape(), n = 16, f = (t) => -0.092 + 0.185 * Math.sin(t * Math.PI / 2) ** 1.4 + off; s.moveTo(0.6, f(0)); for (let i = 1; i <= n; i++) s.lineTo(0.6 - 1.2 * i / n, f(i / n)); for (let i = n; i >= 0; i--) s.lineTo(0.6 - 1.2 * i / n, f(i / n) + 0.018); return s; };
      const top = new THREE.Mesh(new THREE.ExtrudeGeometry(prof(0), { depth: 0.6, bevelEnabled: false }), X.woodLight); top.rotation.y = -Math.PI / 2; top.position.x = 0.3; g.add(top);
      const felt = new THREE.Mesh(new THREE.ExtrudeGeometry(prof(0.0185), { depth: 0.5, bevelEnabled: false }), std({ color: 0x2a5fb0, roughness: 0.95 })); felt.scale.set(0.96, 0.98, 1); felt.rotation.y = -Math.PI / 2; felt.position.x = 0.25; g.add(felt);
      bx(g, 0.6, 0.02, 1.2, X.woodLight, 0, -0.1, 0); for (const x of [-0.2, 0, 0.2]) for (const z of [-0.1, -0.3]) cy(g, 0.022, 0.022, 0.13, X.metal, x, -0.03, z, 10); bx(g, 0.62, 0.03, 0.06, X.equip.rubber, 0, -0.1, -0.57); bx(g, 0.62, 0.03, 0.06, X.equip.rubber, 0, -0.1, 0.57);
    } },
  buck: { name: 'Bock', mass: 32, low: true, drag: true, fix: true, snd: 'wood', y: 0.6,
    shape(b) { b.addShape(new CANNON.Box(V(0.18, 0.16, 0.31)), V(0, 0.44, 0)); for (const x of [-1, 1]) for (const z of [-1, 1]) b.addShape(new CANNON.Box(V(0.03, 0.44, 0.03)), V(x * 0.25, -0.16, z * 0.33)); },
    mesh(g, X) { bx(g, 0.36, 0.32, 0.62, X.leather, 0, 0.44, 0, 0.11); bx(g, 0.3, 0.04, 0.5, X.wood, 0, 0.28, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) { tube(g, [x * 0.12, 0.27, z * 0.2], [x * 0.27, -0.57, z * 0.36], 0.024, X.metal); cy(g, 0.036, 0.04, 0.04, X.equip.rubber, x * 0.275, -0.58, z * 0.365); cy(g, 0.03, 0.03, 0.05, X.paintBlue, x * 0.2, -0.17, z * 0.285); } } },
  horse: { name: 'Pferd', mass: 60, low: true, drag: true, fix: true, snd: 'wood', y: 0.6,
    shape(b) { b.addShape(new CANNON.Box(V(0.18, 0.16, 0.8)), V(0, 0.44, 0)); for (const x of [-1, 1]) for (const z of [-1, 1]) b.addShape(new CANNON.Box(V(0.03, 0.44, 0.03)), V(x * 0.28, -0.16, z * 0.62)); },
    mesh(g, X) { bx(g, 0.36, 0.32, 1.6, X.leather, 0, 0.44, 0, 0.13); bx(g, 0.28, 0.05, 1.3, X.wood, 0, 0.27, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) { tube(g, [x * 0.12, 0.26, z * 0.48], [x * 0.3, -0.57, z * 0.66], 0.027, X.metal); cy(g, 0.04, 0.045, 0.04, X.equip.rubber, x * 0.305, -0.58, z * 0.665); } for (const z of [-0.42, 0.42]) bx(g, 0.365, 0.33, 0.035, std({ color: 0xe9e2d2, roughness: 0.8 }), 0, 0.44, z, 0.1); } },
  hurdle: { name: 'Hürde', mass: 3, carry: true, hold: 0.42, zone: [1.0, 0.72, 0.16], snd: 'metal', y: 0.38,
    shape(b) { b.addShape(new CANNON.Box(V(0.5, 0.035, 0.015)), V(0, 0.34, 0)); for (const x of [-1, 1]) { b.addShape(new CANNON.Box(V(0.015, 0.34, 0.015)), V(x * 0.46, -0.02, 0)); b.addShape(new CANNON.Box(V(0.015, 0.015, 0.2)), V(x * 0.46, -0.365, 0.1)); } },
    mesh(g, X, o) { const w = std({ color: 0xf4f4f2, roughness: 0.5 }), c = std({ color: COLORS[(o.c ?? 0) % 6], roughness: 0.5 }); for (let i = 0; i < 5; i++) bx(g, 0.2, 0.07, 0.03, i % 2 ? c : w, -0.4 + i * 0.2, 0.34, 0); for (const x of [-1, 1]) { tube(g, [x * 0.46, 0.33, 0], [x * 0.46, -0.36, 0], 0.014, X.metal); tube(g, [x * 0.46, -0.365, -0.1], [x * 0.46, -0.365, 0.3], 0.014, X.metal); for (const z of [-0.1, 0.3]) cy(g, 0.02, 0.02, 0.035, X.equip.rubber, x * 0.46, -0.363, z).rotation.x = Math.PI / 2; } } },
  pole: { name: 'Slalomstange', mass: 1.6, carry: true, hold: 0, zone: [0.16, 1.55, 0.16], snd: 'wood', y: 0.8,
    shape(b) { b.addShape(new CANNON.Box(V(0.13, 0.03, 0.13)), V(0, -0.77, 0)); b.addShape(new CANNON.Box(V(0.014, 0.74, 0.014)), V(0, 0.02, 0)); },
    mesh(g, X, o) { const c = std({ color: COLORS[(o.c ?? 0) % 6], roughness: 0.45 }), w = std({ color: 0xf5f5f3, roughness: 0.45 }); cy(g, 0.11, 0.15, 0.06, X.equip.rubber, 0, -0.77, 0, 24); for (let i = 0; i < 6; i++) cy(g, 0.0135, 0.0135, 0.25, i % 2 ? w : c, 0, -0.615 + i * 0.25, 0, 12); cy(g, 0.018, 0.0135, 0.02, c, 0, 0.77, 0); } },
  disc: { name: 'Markierungsteller', mass: 0.4, carry: true, hold: 0.1, zone: [0.24, 0.06, 0.24], low: true, snd: 'wood', y: 0.012, ang: 0.8,
    shape(b) { b.addShape(new CANNON.Box(V(0.085, 0.011, 0.085))); },
    mesh(g, X, o) { const m = new THREE.Mesh(new THREE.LatheGeometry([[0.03, 0.026], [0.036, 0.029], [0.092, -0.008], [0.098, -0.011], [0.09, -0.011], [0.03, 0.024]].map(p => new THREE.Vector2(...p)), 28), std({ color: COLORS[(o.c ?? 0) % 6], roughness: 0.5, side: THREE.DoubleSide })); g.add(m); } },
  ring: { name: 'Gymnastikreifen', mass: 0.8, carry: true, hold: 0.38, zone: [0.84, 0.05, 0.84], low: true, snd: 'wood', y: 0.012, ang: 0.6,
    shape(b) { for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, q = new CANNON.Quaternion(); q.setFromAxisAngle(V(0, 1, 0), -a); b.addShape(new CANNON.Box(V(0.011, 0.011, 0.125)), V(Math.cos(a) * 0.39, 0, Math.sin(a) * 0.39), q); } },
    mesh(g, X, o) { const m = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.0115, 10, 48), std({ color: COLORS[(o.c ?? 0) % 6], roughness: 0.4 })); m.rotation.x = Math.PI / 2; g.add(m); } },
  baton: { name: 'Staffelstab', mass: 0.4, carry: true, hold: 0.09, zone: [0.12, 0.09, 0.36], snd: 'wood', y: 0.02, ang: 0.8,
    shape(b) { b.addShape(new CANNON.Box(V(0.018, 0.018, 0.15))); },
    mesh(g, X, o) { const c = std({ color: COLORS[(o.c ?? 0) % 6], roughness: 0.3, metalness: 0.35 }); cy(g, 0.019, 0.019, 0.3, c, 0, 0, 0, 18).rotation.x = Math.PI / 2; for (const z of [-0.148, 0.148]) cy(g, 0.0195, 0.0195, 0.008, X.metal, 0, 0, z, 18).rotation.x = Math.PI / 2; } },
  rope: { name: 'Springseil', mass: 0.4, carry: true, hold: 0.1, zone: [0.28, 0.1, 0.28], low: true, snd: 'mat', y: 0.025, ang: 0.9,
    shape(b) { b.addShape(new CANNON.Box(V(0.11, 0.022, 0.11))); },
    mesh(g, X, o) {
      const pts = []; for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 8, r = 0.085 + 0.014 * Math.sin(i * 0.7); pts.push(new THREE.Vector3(Math.cos(a) * r, -0.014 + i / 90 * 0.028, Math.sin(a) * r)); }
      g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0045, 6), std({ color: COLORS[(o.c ?? 0) % 6], roughness: 0.7 }))); for (const s of [-1, 1]) cy(g, 0.012, 0.014, 0.12, X.woodLight, s * 0.03, 0.014, 0, 12).rotation.x = Math.PI / 2;
    } },
  minigoal: { name: 'Kleintor', mass: 12, drag: true, fix: true, floor: true, snd: 'metal', y: 0.4,
    shape(b) { for (const s of [-1, 1]) { b.addShape(new CANNON.Box(V(0.025, 0.4, 0.025)), V(s * 0.6, 0, 0.3)); b.addShape(new CANNON.Box(V(0.012, 0.3, 0.28)), V(s * 0.6, -0.1, 0)); } b.addShape(new CANNON.Box(V(0.62, 0.025, 0.025)), V(0, 0.375, 0.3)); b.addShape(new CANNON.Box(V(0.6, 0.38, 0.012)), V(0, -0.02, -0.3)); },
    mesh(g, X) {
      const r = std({ color: 0xd8342a, roughness: 0.4 }), net = new THREE.MeshStandardMaterial({ map: X.netTex.clone(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.9 }); net.map.repeat.set(14, 9); net.userData.net = true;
      for (const s of [-1, 1]) { tube(g, [s * 0.6, -0.4, 0.3], [s * 0.6, 0.375, 0.3], 0.025, r); tube(g, [s * 0.6, -0.38, 0.3], [s * 0.6, -0.38, -0.3], 0.018, r); tube(g, [s * 0.6, 0.375, 0.3], [s * 0.6, -0.38, -0.3], 0.012, r); const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute([s * 0.6, 0.375, 0.3, s * 0.6, -0.38, 0.3, s * 0.6, -0.38, -0.3], 3)); t.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 0.5, 0], 2)); t.computeVertexNormals(); g.add(new THREE.Mesh(t, net)); }
      tube(g, [-0.62, 0.375, 0.3], [0.62, 0.375, 0.3], 0.025, r); tube(g, [-0.6, -0.38, -0.3], [0.6, -0.38, -0.3], 0.018, r);
      const n = new THREE.Mesh(new THREE.PlaneGeometry(1.2, Math.hypot(0.755, 0.6)), net); n.position.set(0, -0.0025, 0); n.rotation.x = -Math.PI + Math.atan2(0.6, 0.755) + Math.PI; n.rotation.x = Math.atan2(0.6, 0.755); g.add(n);
    } },
  ttable: { name: 'Tischtennisplatte', mass: 45, drag: true, snd: 'wood', y: 0.8, tableToggle: true,
    shape(b, o) {
      if (o.open) { b.addShape(new CANNON.Box(V(0.7625, 0.0125, 1.37)), V(0, 0.3675, 0)); b.addShape(new CANNON.Box(V(0.8, 0.07, 0.006)), V(0, 0.455, 0)); for (const x of [-1, 1]) for (const z of [-1, 1]) b.addShape(new CANNON.Box(V(0.025, 0.36, 0.025)), V(x * 0.6, -0.02, z * 0.95)); }
      else { b.addShape(new CANNON.Box(V(0.7625, 0.69, 0.11)), V(0, 0.1, 0)); b.addShape(new CANNON.Box(V(0.6, 0.05, 0.28)), V(0, -0.74, 0)); }
    },
    mesh(g, X, o) {
      const top = X._ttTop ||= (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 230; const x = c.getContext('2d'); x.fillStyle = '#1c4f94'; x.fillRect(0, 0, 256, 230); x.strokeStyle = '#fff'; x.lineWidth = 7; x.strokeRect(3, 3, 250, 240); x.lineWidth = 1.6; x.beginPath(); x.moveTo(128, 0); x.lineTo(128, 230); x.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return std({ map: t, roughness: 0.42 }); })();
      const edge = X.equip.frameMat, plate = (p) => { bx(p, 1.525, 0.022, 1.37, edge); const f = new THREE.Mesh(new THREE.PlaneGeometry(1.525, 1.37), top); f.rotation.x = -Math.PI / 2; f.position.y = 0.0115; p.add(f); };
      if (o.open) {
        for (const s of [-1, 1]) { const p = new THREE.Group(); plate(p); p.position.set(0, 0.369, s * 0.685); if (s < 0) { p.children[1].rotation.z = Math.PI; } g.add(p); for (const x of [-1, 1]) { tube(g, [x * 0.6, 0.35, s * 0.95], [x * 0.6, -0.37, s * 0.95], 0.02, edge); cy(g, 0.028, 0.03, 0.03, X.equip.rubber, x * 0.6, -0.365, s * 0.95); } tube(g, [-0.6, -0.1, s * 0.95], [0.6, -0.1, s * 0.95], 0.014, edge); }
        const net = new THREE.MeshStandardMaterial({ map: X.netTex.clone(), transparent: true, side: THREE.DoubleSide, depthWrite: false, color: 0x1d2530 }); net.userData.net = true; net.map.repeat.set(70, 6); const n = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.14), net); n.position.set(0, 0.455, 0); g.add(n); bx(g, 1.76, 0.014, 0.008, std({ color: 0xffffff }), 0, 0.527, 0); for (const x of [-0.88, 0.88]) cy(g, 0.008, 0.008, 0.18, X.metal, x, 0.44, 0);
      } else {
        for (const s of [-1, 1]) { const p = new THREE.Group(); plate(p); p.position.set(0, 0.1, s * 0.085); p.rotation.x = s * Math.PI / 2; g.add(p); }
        for (const x of [-0.55, 0.55]) { bx(g, 0.05, 0.04, 0.54, edge, x, -0.7, 0); tube(g, [x, -0.7, 0], [x, -0.5, 0], 0.02, edge); for (const z of [-0.24, 0.24]) { const w = X.equip._wheel(0.045); w.position.set(x, -0.745, z); g.add(w); } } bx(g, 1.1, 0.04, 0.05, edge, 0, -0.7, 0);
      }
    } },
};

Extras.prototype.makeGear = function (type, pos, yaw = 0, opt = {}) {
  const d = GEAR[type]; if (!d) return null;
  const body = this._body(d.mass, this.world.M.wood, pos, { ang: d.ang ?? 0.5 }); d.shape(body, opt); body.quaternion.setFromEuler(0, yaw, 0);
  body.userData = { surface: 'hard', kind: type, sfx: d.snd === 'metal' ? 'metal' : 'wood' }; if (d.low) body.collisionFilterGroup = P.GROUP.LOW; this.world.addBody(body);
  const g = new THREE.Group(); d.mesh(g, this, opt); g.traverse(o => { if (o.isMesh) { const n = o.material.userData?.net; o.castShadow = !n; o.receiveShadow = !n; } });
  if (d.zone) { const z = new THREE.Mesh(new THREE.BoxGeometry(...d.zone), GRAB); z.userData.zone = true; g.add(z); }   // unsichtbare, großzügige Greifzone für dünne Teile
  return this._reg(type, body, g, { name: d.name, gear: true, snd: d.snd, carry: !!d.carry, hold: d.hold, horizontal: !!d.drag, upright: true, fixable: !!d.fix, floorFix: !!d.floor, loosenable: !!d.tableToggle, open: !!opt.open, gearOpt: opt, _m0: d.mass });
};
/** Tischtennisplatte auf- oder zuklappen (X) */
Extras.prototype.toggleTable = function (it) {
  const b = it.body, open = !it.open, f = b.quaternion.vmult(V(0, 0, 1)), yaw = Math.atan2(f.x, f.z);
  this.equip.remove(it); this.sound.wood?.(b.position, 3); this.toast(open ? 'Tischtennisplatte aufgebaut (X = zuklappen)' : 'Tischtennisplatte zugeklappt');
  return this.makeGear('ttable', { x: b.position.x, y: (open ? 0.382 : 0.792) + 0.01, z: b.position.z }, yaw, { ...it.gearOpt, open });
};

// ---------------------------------------------------------------- Einlagerung
/** Regalböden im Kleingeräteraum (B): [Seite, Höhe]; Maße passend zu hall.js */
export const SHELF = { depth: 0.62, z0: 1.6, z1: 11.6, ys: [0.9, 1.6] };
export const shelfX = (s) => s * (HALL.garageW / 2 - SHELF.depth / 2);

Extras.prototype.stockGear = function () {
  const U = -12.4 - HALL.garageDepth, [gA, gB, gC] = HALL.garageX, G = (t, x, y, z, yaw = 0, o = {}) => this.makeGear(t, { x, y: y + GEAR[t].y + 0.003, z: U + z }, yaw, o);
  // A: Turngeräte links und rechts an den Wänden, Mitte bleibt frei
  G('horse', gA - 4.9, 0, 9.4); G('buck', gA - 4.9, 0, 11.4); G('buck', gA - 4.9, 0, 12.6);
  G('springboard', gA + 5.0, 0, 8.9); G('springboard', gA + 5.0, 0, 10.4); G('springboard', gA + 5.0, 0, 11.9);
  // B: Kleingeräte im Regal
  const L = gB + shelfX(-1), R = gB + shelfX(1), top = (y) => y + 0.021;
  for (let i = 0; i < 16; i++) this.makeCone({ x: L - 0.14 + (i % 2) * 0.28, y: top(SHELF.ys[0]) + 0.153, z: U + 4.2 + Math.floor(i / 2) * 0.42 }, 0, i % 4);
  for (let i = 0; i < 16; i++) G('disc', L - 0.14 + (i % 2) * 0.28, top(SHELF.ys[0]) + Math.floor(i / 4) * 0.0235, 8.2 + (Math.floor(i / 2) % 2) * 0.3, 0, { c: i % 4 });
  for (let i = 0; i < 6; i++) G('rope', R + (i % 2 ? 0.14 : -0.14), top(SHELF.ys[0]), 5.6 + Math.floor(i / 2) * 0.32, 0, { c: i });
  for (let i = 0; i < 6; i++) G('baton', R - 0.2 + i * 0.08, top(SHELF.ys[0]), 7.2, 0, { c: i });
  for (let i = 0; i < 8; i++) G('ring', gB + 4.85, i * 0.0245, 12.6, i * 0.31, { c: i });
  this.equip.makeBallCart({ x: gB - 0.7, y: P.CART.deckY - 0.02, z: U + 1.6 }, 0);
  for (let i = 0; i < 6; i++) this.equip.makeBall('medizinball', { x: gB - 0.7 - 0.28 + (i % 3) * 0.28, y: 0.45, z: U + 1.4 + Math.floor(i / 3) * 0.32 });
  for (let i = 0; i < 3; i++) this.equip.makeBall('gymnastikball', { x: gB + 0.75 + i * 0.63, y: 0.302, z: U + 0.53 });
  // C: Tore, Tischtennis, Hürden, Stangen
  G('minigoal', gC + 0.1, 0, 0.62); G('minigoal', gC + 1.5, 0, 0.62);
  G('ttable', gC - 4.7, 0, 10.6); G('ttable', gC - 4.7, 0, 11.5);
  for (let i = 0; i < 6; i++) G('hurdle', gC + 3.0, 0, 0.5 + i * 0.46, 0, { c: i });
  for (let i = 0; i < 6; i++) G('pole', gC + 0.0 + i * 0.36, 0, 1.45, 0, { c: i });
};

// ---------------------------------------------------------------- Ruhezustand
/** Eingelagerte Gegenstände ruhen, solange niemand in der Nähe ist: sie kosten dann kaum Physik-Rechenzeit (nur Host/Einzelspieler).
 *  Wach ist, was gehalten wird, sich bewegt oder nahe an einer Person bzw. an etwas Bewegtem liegt. Wagen mit eingehängten Teilen bleiben wach. */
Extras.prototype.restGarages = function (doors, people) {
  const front = -HALL.W / 2 - 0.55, items = this.equip.items, movers = [], sq = (b) => b.velocity.lengthSquared() + b.angularVelocity.lengthSquared() * 0.05;
  if (this.time > 4) for (const it of items) if (it.held || (it.body.sleepState === CANNON.Body.AWAKE && it.body.type === CANNON.Body.DYNAMIC && it.body.position.z < front + 3 && sq(it.body) > 0.05)) movers.push(it.body.position);
  const near = (p, list, r) => { for (const q of list) if ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < r * r) return true; return false; };
  for (const it of items) {
    const b = it.body, p = b.position; if (b.type !== CANNON.Body.DYNAMIC) continue;
    const s = this.time > 4 && p.z < front && !it.held && !it.mount && !it.mounts && !near(p, people, 2.4) && !near(p, movers, 1.6) ? CANNON.Body.SLEEPING : CANNON.Body.AWAKE;
    if (b.sleepState !== s) { b.sleepState = s; b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.updateSolveMassProperties(); }
  }
};
