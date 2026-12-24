// Erweiterte Geräte: Pfosten + Bodenhülsen, Reckstange, Volleyballnetz, Basketballkörbe, Kästen (klein/groß, zerlegbar),
// Torwagen, Seitenmattenwagen, Schwebebalken, Barren, schwenkbare Sprossenwand. Halterungen (Mounts) über LockConstraints.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './textures.js';
import * as P from './phys-defs.js';
import { HALL } from './config.js';

const { CANNON } = P;
const V = (x, y, z) => new CANNON.Vec3(x, y, z);
const std = (o) => new THREE.MeshStandardMaterial(o);
const shadow = (obj, cast = true, receive = true) => { obj.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } }); return obj; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const Yaxis = new THREE.Vector3(0, 1, 0);

export const NET_H = 2.43, NET_L = 9.6, POST_H = 2.55;
export const RIM_Y = 3.05;

/** Körper statisch/dynamisch schalten (feste Montage) */
export function setStatic(b, on) {
  if (on) {
    if (b.mass > 0) b._m0 = b.mass;
    b.type = CANNON.Body.STATIC; b.mass = 0;
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.force.set(0, 0, 0); b.torque.set(0, 0, 0);
  } else { b.type = CANNON.Body.DYNAMIC; b.mass = b._m0 || 10; }
  b.updateMassProperties(); b.aabbNeedsUpdate = true;
}
const quatY = (a) => { const q = new CANNON.Quaternion(); q.setFromAxisAngle(V(0, 1, 0), a); return q; };
const asQuat = (q) => (typeof q === 'number' ? quatY(q) : q.clone());

/** Netz-/Band-Fläche: Raster aus Spalten x Zeilen; Oberkante folgt einer Kurve */
class Ribbon {
  constructor(cols, rows, mat, localSpace = false) {
    this.cols = cols; this.rows = rows;
    const g = new THREE.PlaneGeometry(1, 1, cols, rows);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false;
    this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    this.pos = g.attributes.position; this.uv = g.attributes.uv;
  }
  /** top: Array (cols+1) von Vector3, hgt: Höhe, wave: optional (i,j)->Verschiebung entlang n, n: Normale (xz) */
  set(top, hgt, floorY = 0.03, wave = null, n = null) {
    const C = this.cols, R = this.rows; let len = 0;
    for (let i = 1; i <= C; i++) len += top[i].distanceTo(top[i - 1]);
    let acc = 0;
    for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) {
      if (j === 0 && i > 0) acc += top[i].distanceTo(top[i - 1]);
      const idx = j * (C + 1) + i, t = top[i];
      let y = Math.max(floorY, t.y - hgt * j / R), x = t.x, z = t.z;
      if (wave && n) { const w = wave(i / C, j / R); x += n.x * w; z += n.z * w; }
      this.pos.setXYZ(idx, x, y, z);
      this.uv.setXY(idx, (i / C) * len / 0.1, 1 - (j / R) * hgt / 0.1);
    }
    this.pos.needsUpdate = true; this.uv.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere();
  }
}

export class Extras {
  constructor({ equip, scene, world, hall, sound, toast, quality }) {
    Object.assign(this, { equip, scene, world, hall, sound });
    this.toast = toast || (() => {});
    this.Q = quality || { lights: 2 };
    this.sockets = []; this.hoops = []; this.swings = []; this.nets = [];
    this.score = 0; this.time = 0;
    this.wood = std({ map: TX.woodTexture('#c09258'), roughness: 0.65 });
    this.woodLight = std({ map: TX.woodTexture('#d8b27a'), roughness: 0.6 });
    this.darkM = std({ color: 0x2a1c10, roughness: 0.9 });
    this.metal = std({ color: 0x9aa3ad, roughness: 0.35, metalness: 0.9 });
    this.paintBlue = std({ color: 0x1f4fa8, roughness: 0.45, metalness: 0.5 });
    this.leather = std({ map: TX.leatherTexture('#7a4a2a'), roughness: 0.55, bumpMap: equip.noise, bumpScale: 0.3 });
    this.suede = std({ map: TX.leatherTexture('#b79a76'), roughness: 0.85, bumpMap: equip.noise, bumpScale: 0.2 });
    this.netTex = TX.netTexture({ w: 5 });
    this.netMat = new THREE.MeshBasicMaterial({ map: this.netTex, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide, color: 0xdfe3e8 });
    this.tapeMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f4, side: THREE.DoubleSide });
    world.addEventListener('preStep', () => this.preStep());
  }

  // ====================================================================== Hilfen
  _reg(kind, body, mesh, extra) {
    if (kind === 'bigbox' || kind === 'bbtrolley' || kind === 'boxpart' || kind === 'smallbox') body.collisionFilterGroup = P.GROUP.LOW;   // begehbar (Spieler steht per Strahl darauf)
    return this.equip.register(kind, body, mesh, extra);
  }
  _body(mass, material, pos, { lin = 0.05, ang = 0.4 } = {}) {
    const b = new CANNON.Body({ mass, material });
    b.position.set(pos.x, pos.y, pos.z); b.linearDamping = lin; b.angularDamping = ang; b.allowSleep = false;
    return b;
  }

  // ====================================================================== Pfosten + Hülsen
  buildSockets() {
    const pts = [];
    for (const z of [-9.8, -0.2, 0.2, 9.8]) pts.push([0, z, 'Volleyball']);
    for (const x of [-17, 17]) for (let k = -3; k <= 3; k++) pts.push([x, k * 2.4, 'Reck']);
    const ring = std({ color: 0x8c949c, roughness: 0.4, metalness: 0.9 }), hole = std({ color: 0x050607, roughness: 1 });
    for (const [x, z, tag] of pts) {
      const g = new THREE.Group();
      const r = new THREE.Mesh(new THREE.RingGeometry(0.052, 0.09, 24), ring); r.rotation.x = -Math.PI / 2; r.position.y = 0.004; g.add(r);
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.052, 24), hole); h.rotation.x = -Math.PI / 2; h.position.y = 0.003; g.add(h);
      g.position.set(x, 0, z); g.traverse(o => { o.receiveShadow = true; }); this.scene.add(g);
      this.sockets.push({ x, z, item: null, tag });
    }
  }
  makePost(pos) {
    const body = this._body(8, this.world.M.wood, pos, { ang: 0.3 });
    body.addShape(new CANNON.Box(V(0.04, POST_H / 2, 0.04)));
    body.userData = { surface: 'hard', kind: 'post', sfx: 'metal' };
    this.world.addBody(body);
    const g = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, POST_H, 16), this.paintBlue); g.add(col);
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.1, 16), this.metal); plug.position.y = -POST_H / 2 + 0.05; g.add(plug);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.03, 16), this.metal); cap.position.y = POST_H / 2 - 0.015; g.add(cap);
    for (const h of [1.0, 1.5, 2.0, 2.4]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.025, 16), this.metal); ring.position.y = h - POST_H / 2; g.add(ring); }
    // Haken für das Netz (Netzhöhe 2,43 m)
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 12), this.metal); hook.position.set(0.045, NET_H - POST_H / 2, 0); g.add(hook);
    return this._reg('post', body, shadow(g), { name: 'Pfosten', _m0: 8 });
  }
  nearestSocket(x, z, maxD = 0.4) {
    let best = null, bd = maxD;
    for (const s of this.sockets) { const d = Math.hypot(s.x - x, s.z - z); if (!s.item && d < bd) { bd = d; best = s; } }
    return best;
  }
  fixPost(it, s) {
    const b = it.body; setStatic(b, true);
    b.position.set(s.x, POST_H / 2, s.z); b.quaternion.set(0, 0, 0, 1);
    it.fixed = true; it.socket = s; s.item = it; this.sound.matThud?.(b.position, 1.5);
    b.aabbNeedsUpdate = true;
  }
  unfixPost(it) {
    // Reck/Netz an diesem Pfosten lösen
    for (const o of [...this.equip.items]) {
      if (o.kind === 'bar' && o.fixed && (o.mountA === it || o.mountB === it)) this.unfixBar(o);
      if (o.kind === 'net' && (o.postA === it || o.postB === it)) this.removeNet(o, it === o.postA ? o.postB : o.postA, it.body.position);
    }
    if (it.socket) it.socket.item = null; it.socket = null; it.fixed = false;
    setStatic(it.body, false); it.body.position.y += 0.1;
  }

  // ====================================================================== Reckstange
  makeBar(pos, yaw = 0) {
    const body = this._body(5, this.world.M.wood, pos, { ang: 0.3 });
    body.addShape(new CANNON.Box(V(1.25, 0.02, 0.02)));
    body.quaternion.setFromEuler(0, yaw, 0);
    body.userData = { surface: 'hard', kind: 'bar', sfx: 'metal' };
    this.world.addBody(body);
    const g = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.5, 14), this.metal); rod.rotation.z = Math.PI / 2; g.add(rod);
    for (const s of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 14), this.paintBlue); c.rotation.z = Math.PI / 2; c.position.x = s * 1.15; g.add(c); }
    return this._reg('bar', body, shadow(g), { name: 'Reckstange', _m0: 5 });
  }
  /** Reckstange zwischen zwei festen Pfosten einrasten */
  tryMountBar(it) {
    const b = it.body, ax = b.quaternion.vmult(V(1, 0, 0));
    const e1 = { x: b.position.x - ax.x * 1.1, z: b.position.z - ax.z * 1.1 }, e2 = { x: b.position.x + ax.x * 1.1, z: b.position.z + ax.z * 1.1 };
    const posts = this.equip.items.filter(o => o.kind === 'post' && o.fixed);
    const near = (e) => posts.map(p => [p, Math.hypot(p.body.position.x - e.x, p.body.position.z - e.z)]).filter(a => a[1] < 0.55).sort((a, c) => a[1] - c[1])[0]?.[0];
    const pA = near(e1), pB = near(e2);
    if (!pA || !pB || pA === pB) return false;
    const d = Math.hypot(pA.body.position.x - pB.body.position.x, pA.body.position.z - pB.body.position.z);
    if (d < 2.0 || d > 2.8) { this.toast('Pfosten sollten ca. 2,4 m auseinander stehen'); return false; }
    const y = clamp(Math.round(b.position.y * 10) / 10, 1.0, 2.4);
    const mx = (pA.body.position.x + pB.body.position.x) / 2, mz = (pA.body.position.z + pB.body.position.z) / 2;
    const dx = pB.body.position.x - pA.body.position.x, dz = pB.body.position.z - pA.body.position.z;
    setStatic(b, true); b.position.set(mx, y, mz); b.quaternion.setFromAxisAngle(V(0, 1, 0), Math.atan2(-dz, dx));
    it.fixed = true; it.mountA = pA; it.mountB = pB; it.barY = y; b.aabbNeedsUpdate = true;
    this.toast(`Reckstange eingehängt (Höhe ${y.toFixed(1).replace('.', ',')} m)`); this.sound.metal?.(b.position, 3);
    return true;
  }
  unfixBar(it) { it.fixed = false; it.mountA = it.mountB = null; setStatic(it.body, false); }

  // ====================================================================== Volleyballnetz
  makeNetRoll(pos) {
    const body = this._body(6, this.world.M.soft, pos, { ang: 0.5 });
    body.addShape(new CANNON.Cylinder(0.11, 0.11, 1.1, 12));
    body.quaternion.setFromEuler(0, 0, Math.PI / 2);
    body.userData = { surface: 'soft', kind: 'netroll', sfx: 'mat' };
    this.world.addBody(body);
    const g = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.0, 20), [std({ map: this.netTex.clone(), color: 0x2a2f36, roughness: 0.9 }), std({ color: 0x1a1d22 }), std({ color: 0x1a1d22 })]);
    g.add(cyl);
    for (const y of [-0.38, 0.38]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.113, 0.113, 0.05, 20), std({ color: 0xe9ecef, roughness: 0.8 })); t.position.y = y; g.add(t); }
    const it = this._reg('netroll', body, shadow(g), { name: 'Volleyballnetz (aufgerollt)', anchor: null, _m0: 6 });
    it.ribbon = new Ribbon(this.Q.netCols || 36, 5, this.netMat); it.ribbon.mesh.visible = false; this.scene.add(it.ribbon.mesh);
    it.tape = new Ribbon(this.Q.netCols || 36, 1, this.tapeMat); it.tape.mesh.visible = false; this.scene.add(it.tape.mesh);
    return it;
  }
  /** Netzrolle losgelassen: an Pfosten einhängen bzw. am zweiten Pfosten spannen */
  tryNetRelease(it) {
    const p = it.body.position, posts = this.equip.items.filter(o => o.kind === 'post' && o.fixed);
    const near = posts.map(o => [o, Math.hypot(o.body.position.x - p.x, o.body.position.z - p.z)]).filter(a => a[1] < 1.1 && p.y < 2.4).sort((a, c) => a[1] - c[1])[0]?.[0];
    if (!near) return false;
    if (!it.anchor) { it.anchor = near; this.toast('Netz eingehängt – zum anderen Pfosten laufen und dort loslassen'); this.sound.grab?.(p); return true; }
    if (near === it.anchor) return false;
    const A = it.anchor.body.position, B = near.body.position, d = Math.hypot(B.x - A.x, B.z - A.z);
    if (d > NET_L + 0.4) { this.toast('Die Pfosten sind zu weit auseinander'); return false; }
    if (d < 7.4) { this.toast('Das Netz hängt zu schlaff – Pfosten weiter auseinander (ca. 9,6 m)'); return false; }
    this._finishNet(it, it.anchor, near);
    return true;
  }
  _finishNet(roll, pA, pB) {
    const A = pA.body.position, B = pB.body.position, d = Math.hypot(B.x - A.x, B.z - A.z);
    this._disposeRoll(roll);
    const mid = { x: (A.x + B.x) / 2, y: NET_H - 0.5, z: (A.z + B.z) / 2 };
    const body = new CANNON.Body({ type: CANNON.Body.STATIC, material: this.world.M.net });
    body.addShape(new CANNON.Box(V(d / 2, 0.5, 0.012)));
    body.position.set(mid.x, mid.y, mid.z);
    body.quaternion.setFromAxisAngle(V(0, 1, 0), Math.atan2(-(B.z - A.z), B.x - A.x));
    body.userData = { surface: 'net', kind: 'net', sfx: 'net' };
    this.world.addBody(body);
    const rb = new Ribbon(this.Q.netCols || 36, 8, this.netMat), tp = new Ribbon(this.Q.netCols || 36, 1, this.tapeMat);
    const g = new THREE.Group(); g.add(rb.mesh, tp.mesh);
    const it = this._reg('net', body, g, { name: 'Volleyballnetz', postA: pA, postB: pB, len: d, wave: { amp: 0, u: 0.5, ph: 0 }, rb, tp });
    body.addEventListener('collide', (e) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v < 0.3) return;
      const cp = e.body.position, loc = body.pointToLocalFrame(cp, V(0, 0, 0));
      it.wave.amp = Math.min(0.35, it.wave.amp + v * 0.04); it.wave.u = clamp(loc.x / d + 0.5, 0, 1); it.wave.ph = 0;
      this.sound.netHit?.(cp, v);
    });
    this._updateNet(it, 0);
    this.toast('Netz gespannt'); this.sound.matThud?.(body.position, 1.2);
    return it;
  }
  _disposeRoll(roll) {
    this.scene.remove(roll.ribbon.mesh); this.scene.remove(roll.tape.mesh);
    roll.ribbon.mesh.geometry.dispose(); roll.tape.mesh.geometry.dispose();
    this.equip.remove(roll);
  }
  /** Netz abnehmen -> Rolle am freien Ende, noch am anderen Pfosten eingehängt */
  removeNet(net, keepPost, nearPos) {
    const roll = this.makeNetRoll({ x: nearPos.x, y: Math.max(0.3, nearPos.y), z: nearPos.z });
    roll.anchor = keepPost;
    this.world.removeBody(net.body); this.scene.remove(net.mesh);
    const i = this.equip.items.indexOf(net); if (i >= 0) this.equip.items.splice(i, 1);
    return roll;
  }
  _updateNet(it, dt) {
    const w = it.wave; w.amp *= Math.exp(-2.2 * dt); w.ph += dt * 16;
    const d = it.len, C = it.rb.cols, top = [];
    // lokal: x entlang Netz, y=0.5 Oberkante, leichter Durchhang oben
    for (let i = 0; i <= C; i++) { const u = i / C; top.push(new THREE.Vector3((u - 0.5) * d, 0.5 - 0.02 * Math.sin(Math.PI * u), 0)); }
    const wave = (u, v) => w.amp > 0.003 ? w.amp * Math.exp(-Math.pow((u - w.u) * d / 1.2, 2)) * Math.cos(w.ph - Math.abs(u - w.u) * d * 5) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, v + 0.15))) : 0;
    it.rb.set(top, 1.0, -9, wave, { x: 0, z: 1 });
    const tt = top.map(t => t.clone().add(new THREE.Vector3(0, 0.0, 0)));
    it.tp.set(tt, 0.07, -9, null, null);
  }
  _updateNetRoll(it) {
    const rb = it.ribbon, tp = it.tape;
    if (!it.anchor || !it.anchor.fixed) { rb.mesh.visible = tp.mesh.visible = false; return; }
    const A = it.anchor.body.position, P0 = it.body.position, C = rb.cols;
    const dx = P0.x - A.x, dz = P0.z - A.z, d = Math.hypot(dx, dz), slack = Math.max(0, NET_L - d);
    const endTop = clamp(P0.y + 0.55, 0.6, NET_H);
    const top = [];
    for (let i = 0; i <= C; i++) {
      const u = i / C;
      const y = NET_H + (endTop - NET_H) * u - Math.min(slack * 0.35, 1.6) * 4 * u * (1 - u);
      top.push(new THREE.Vector3(A.x + dx * u, Math.max(0.55, y), A.z + dz * u));
    }
    rb.set(top, 1.0, 0.03); tp.set(top, 0.07, 0.03); rb.mesh.visible = tp.mesh.visible = true;
  }

  // ====================================================================== Basketballkörbe
  makeHoop(sx) {
    const g = new THREE.Group();
    const bx = sx * 12.8, rx = sx * 12.425, rimR = 0.225;
    const boardMat = std({ color: 0xdfeaf0, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.32 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.05, 1.8), boardMat); board.position.set(bx, 3.425, 0); g.add(board);
    const frame = std({ color: 0xf2f2f2, roughness: 0.5 });
    for (const [w, h, y, z] of [[0.05, 0.03, 3.425 + 0.525, 0], [0.05, 0.03, 3.425 - 0.525, 0], [0.05, 1.08, 3.425, 0.9], [0.05, 1.08, 3.425, -0.9]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, h === 0.03 ? 1.8 : 0.03), frame); f.position.set(bx - sx * 0.003, y, z); g.add(f);
    }
    const sq = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.45, 0.59), std({ color: 0xd62828, roughness: 0.6 }));
    sq.visible = false; // Zielquadrat als Rahmen
    // Markierungen auf dem Glas: weißer Rand und Zielquadrat (5 cm breit), unten blaue Schutzpolsterung
    const line = std({ color: 0xffffff, roughness: 0.5 }), mark = (y, z, h, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.044, h, w), line); m.position.set(bx, y, z); g.add(m); };
    mark(3.425 + 0.49, 0, 0.05, 1.77); mark(3.425 - 0.49, 0, 0.05, 1.77); for (const s of [-1, 1]) { mark(3.425, s * 0.86, 0.93, 0.05); mark(3.225, s * 0.27, 0.45, 0.05); } mark(3.425, 0, 0.05, 0.49); mark(3.025, 0, 0.05, 0.49);
    const guard = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.07, 1.86, 3, 0.025), std({ color: 0x1b4e9b, roughness: 0.75 })); guard.position.set(bx, 2.885, 0); g.add(guard);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.009, 8, 32), std({ color: 0xf06a1a, roughness: 0.35, metalness: 0.6 }));
    rim.rotation.x = Math.PI / 2; rim.position.set(rx, RIM_Y, 0); g.add(rim); const rimCol = rim.material.color.clone();
    const arm = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(bx - rx) - rimR + 0.1, 0.02, 0.12), std({ color: 0xf06a1a, roughness: 0.4, metalness: 0.6 }));
    arm.position.set((bx + rx - sx * rimR) / 2 - sx * 0.0, RIM_Y - 0.01, 0); g.add(arm);
    const netM = new THREE.Mesh(new THREE.CylinderGeometry(rimR, 0.13, 0.4, 16, 5, true), new THREE.MeshBasicMaterial({ map: (() => { const t = TX.netTexture({ diamond: true, w: 7 }); t.repeat.set(12, 5); return t; })(), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }));
    netM.position.set(rx, RIM_Y - 0.2, 0); g.add(netM);
    // Deckenabhängung
    const strut = std({ color: 0x3a4350, roughness: 0.5, metalness: 0.7 });
    for (const z of [-0.6, 0.6]) {
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, HALL.H - 3.95, 0.08), strut); s1.position.set(bx + sx * 0.08, 3.95 + (HALL.H - 3.95) / 2, z); g.add(s1);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.4), strut); cross.position.set(bx + sx * 0.08, 3.95, 0); g.add(cross);
    shadow(g); netM.castShadow = false; this.scene.add(g);
    // Physik
    const mk = (x, y, z) => { const b = new CANNON.Body({ type: CANNON.Body.STATIC, material: this.world.M.rim }); b.position.set(x, y, z); b.userData = { surface: 'hard', sfx: 'metal' }; this.world.addBody(b); return b; };
    const bb = new CANNON.Body({ type: CANNON.Body.STATIC, material: this.world.M.wood }); bb.addShape(new CANNON.Box(V(0.07, 0.525, 0.9)), V(sx * 0.045, 0, 0)); bb.position.set(bx, 3.425, 0); bb.userData = { surface: 'hard', sfx: 'wood' }; this.world.addBody(bb);
    const ring = mk(rx, RIM_Y, 0);
    for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; ring.addShape(new CANNON.Sphere(0.03), V(Math.cos(a) * rimR, 0, Math.sin(a) * rimR)); }
    ring.addShape(new CANNON.Box(V(0.075, 0.015, 0.05)), V(sx * 0.3, -0.005, 0));
    this.hoops.push({ x: rx, z: 0, y: RIM_Y, r: rimR, sx, mesh: netM, wob: 0, rim, rimCol, green: 0 });
  }

  // ====================================================================== Kästen
  _bbSeg() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 0.6), this.wood));
    for (const sz of [-1, 1]) { const slot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.012), this.darkM); slot.position.set(0, 0, sz * 0.301); g.add(slot); }
    for (const sy of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.204, 0.014, 0.604), this.darkM); st.position.y = sy * 0.094; g.add(st); }
    return g;
  }
  _bbTop() { const g = new THREE.Group(); g.add(new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.14, 0.6, 3, 0.04), this.leather)); return g; }
  _bbTrolley() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.08, 0.6, 2, 0.012), this.woodLight));
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.03, 0.5), this.equip.frameMat); fr.position.y = -0.05; g.add(fr);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = this.equip._wheel(0.06); w.position.set(sx * 0.5, -0.1, sz * 0.22); g.add(w); }
    return g;
  }
  _wheelsFor(b, hx, hz, y, r = 0.06) {
    b.wheels = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const p = V(sx * hx, y, sz * hz); b.addShape(new CANNON.Sphere(r), p); b.wheels.push({ p, fixed: sz < 0 }); }
  }
  makeBigBox(pos, q = 0, { segs = 4, top = true } = {}) {
    const mass = 28 + segs * 9 + (top ? 6 : 0);
    const body = this._body(mass, this.world.M.cart, pos, { lin: 0.01, ang: 0.6 });
    body.addShape(new CANNON.Box(V(0.6, 0.04, 0.3)));
    for (let k = 0; k < segs; k++) body.addShape(new CANNON.Box(V(0.6, 0.1, 0.3)), V(0, 0.14 + 0.2 * k, 0));
    if (top) body.addShape(new CANNON.Box(V(0.6, 0.07, 0.3)), V(0, 0.04 + segs * 0.2 + 0.07, 0));
    this._wheelsFor(body, 0.5, 0.22, -0.1);
    body.quaternion.copy(asQuat(q));
    body.userData = { surface: 'hard', kind: 'cart', sfx: 'wood' };
    this.world.addBody(body);
    const g = new THREE.Group(); g.add(this._bbTrolley());
    for (let k = 0; k < segs; k++) { const s = this._bbSeg(); s.position.y = 0.14 + 0.2 * k; g.add(s); }
    if (top) { const t = this._bbTop(); t.position.y = 0.04 + segs * 0.2 + 0.07; g.add(t); }
    return this._reg('bigbox', body, shadow(g), { name: 'Großer Kasten', casters: true, fixable: true, loosenable: true, bb: { segs, top }, _m0: mass });
  }
  _spawnTrolley(pos, q) {
    const body = this._body(25, this.world.M.cart, pos, { lin: 0.01, ang: 0.6 });
    body.addShape(new CANNON.Box(V(0.6, 0.04, 0.3))); this._wheelsFor(body, 0.5, 0.22, -0.1);
    body.quaternion.copy(q); body.userData = { surface: 'hard', kind: 'cart', sfx: 'wood' }; this.world.addBody(body);
    return this._reg('bbtrolley', body, shadow(this._bbTrolley()), { name: 'Kastenwagen', casters: true, loosenable: true, fixable: true, _m0: 25 });
  }
  _spawnPart(type, pos, q) {
    const hy = type === 'top' ? 0.07 : 0.1, mass = type === 'top' ? 6 : 9;
    const body = this._body(mass, this.world.M.wood, pos, { ang: 0.4 });
    body.addShape(new CANNON.Box(V(0.6, hy, 0.3))); body.quaternion.copy(q);
    body.userData = { surface: 'hard', kind: 'box', sfx: 'wood' }; this.world.addBody(body);
    const m = type === 'top' ? this._bbTop() : this._bbSeg();
    return this._reg('boxpart', body, shadow(m), { name: type === 'top' ? 'Kastendeckel' : 'Kastenteil', bbType: type, hy, loosenable: true, _m0: mass });
  }
  loosenBigBox(it) {
    const b = it.body, q = b.quaternion.clone(), p = b.position.clone(), { segs, top } = it.bb;
    const w = (y) => { const l = q.vmult(V(0, y, 0)); return { x: p.x + l.x, y: p.y + l.y, z: p.z + l.z }; };
    this.equip.remove(it);
    this._spawnTrolley(p, q);
    for (let k = 0; k < segs; k++) { const c = w(0.14 + 0.2 * k); c.y += 0.003 * (k + 1); this._spawnPart('seg', c, q); }
    if (top) { const c = w(0.04 + segs * 0.2 + 0.07); c.y += 0.003 * (segs + 1); this._spawnPart('top', c, q); }
    this.toast('Kasten gelockert – Teile einzeln abnehmen (X auf dem Kastenwagen = wieder festziehen)');
    this.sound.wood?.(p, 3);
  }
  tightenBigBox(item) {
    let T = item.kind === 'bbtrolley' ? item : null;
    if (!T) { let bd = 1.4; for (const o of this.equip.items) if (o.kind === 'bbtrolley') { const d = Math.hypot(o.body.position.x - item.body.position.x, o.body.position.z - item.body.position.z); if (d < bd) { bd = d; T = o; } } }
    if (!T) { this.toast('Kein Kastenwagen in der Nähe'); return null; }
    const tb = T.body, tq = tb.quaternion, inv = tq.inverse();
    const cand = [];
    for (const o of this.equip.items) {
      if (o.kind !== 'boxpart' || !o.bbType) continue;
      const l = tb.pointToLocalFrame(o.body.position, V(0, 0, 0));
      if (Math.abs(l.x) > 0.2 || Math.abs(l.z) > 0.2 || l.y < 0 || l.y > 1.2) continue;
      const rel = inv.mult(o.body.quaternion), up = rel.vmult(V(0, 1, 0)), fw = rel.vmult(V(1, 0, 0));
      if (up.y < 0.95 || Math.abs(fw.x) < 0.95) continue;
      cand.push({ o, ly: l.y, hy: o.hy });
    }
    cand.sort((a, c) => a.ly - c.ly);
    let expect = 0.04; const used = []; let segs = 0, top = false;
    for (const c of cand) {
      if (Math.abs((c.ly - c.hy) - expect) > 0.07) break;
      used.push(c.o); expect = c.ly + c.hy;
      if (c.o.bbType === 'top') { top = true; break; } else segs++;
    }
    if (!used.length) { this.toast('Keine Kastenteile auf dem Wagen'); return null; }
    const pos = tb.position.clone(), q = tq.clone();
    for (const o of used) this.equip.remove(o);
    this.equip.remove(T);
    const nb = this.makeBigBox(pos, q, { segs, top });
    this.toast('Kasten festgezogen – stabil und fahrbar'); this.sound.wood?.(pos, 3);
    return nb;
  }
  makeSmallBox(pos, yaw = 0) {
    const body = this._body(7, this.world.M.wood, pos, { ang: 0.4 });
    body.addShape(new CANNON.Box(V(0.35, 0.2, 0.25)));
    body.quaternion.setFromEuler(0, yaw, 0);
    body.userData = { surface: 'hard', kind: 'box', sfx: 'wood' }; this.world.addBody(body);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.34, 0.5), this.wood));
    const topM = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.07, 0.5, 2, 0.025), this.leather); topM.position.y = 0.2 - 0.035; g.add(topM);
    for (const sz of [-1, 1]) { const slot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.012), this.darkM); slot.position.set(0, -0.02, sz * 0.251); g.add(slot); }
    return this._reg('smallbox', body, shadow(g), { name: 'Kleiner Kasten', carry: true, _m0: 7 });
  }

  // ====================================================================== Wagen mit Halterungen
  addMounts(cart, slots) {
    cart.mounts = slots.map(s => ({ ...s, item: null, con: null }));
    cart.effMass = () => (cart.body.mass + cart.mounts.reduce((a, s) => a + (s.item ? s.item.body.mass : 0), 0)) * 2.6;
  }
  makeGoalCart(pos, yaw = 0) {
    const deck = { x: 1.1, y: 0.06, z: 1.8 }, handleZ = 1.9;
    const body = P.cartBody(this.world, pos, yaw, { mass: 75, deck, handleZ });
    const mesh = this.equip._cartMesh(deck, handleZ, { color: 0x4a5560 });
    // Aufnahme-Rahmen (nur optisch): Haken, an denen die Tore hängen
    for (const s of [-1, 1]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 3.2), this.equip.frameMat); rail.position.set(s * 1.05, deck.y + 0.03, 0); mesh.add(rail); }
    const it = this._reg('cart', body, mesh, { name: 'Torwagen', handleLocal: mesh.userData.handlePoint.clone(), casters: true });
    const ly = deck.y + 0.004;
    this.addMounts(it, [
      { lp: V(1.0, ly, 0), lq: new CANNON.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2), kinds: ['goal'] },
      { lp: V(-1.0, ly, 0), lq: new CANNON.Quaternion().setFromAxisAngle(V(0, 1, 0), -Math.PI / 2), kinds: ['goal'] },
    ]);
    return it;
  }
  makeBigMat(pos, quat, color = '#2c8a4a') {
    const body = this._body(30, this.world.M.soft, pos, { lin: 0.05, ang: 0.5 });
    body.addShape(new CANNON.Box(V(0.75, 0.15, 1.2)));
    if (quat) body.quaternion.copy(quat);
    body.userData = { surface: 'soft', kind: 'mat', sfx: 'mat' }; body.collisionFilterGroup = P.GROUP.LOW;
    this.world.addBody(body);
    const mesh = shadow(new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.3, 2.4, 3, 0.05), this.equip.matMaterial(color)));
    const hnd = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.012, 0.05), std({ color: 0x0e1114, roughness: 0.8 })); hnd.position.set(0, 0.0, 1.201); mesh.add(hnd);
    const vel = std({ color: 0x1a1d22, roughness: 0.95 });
    for (const sx of [-1, 1]) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.09, 2.1), vel); v.position.set(sx * 0.752, 0, 0); mesh.add(v); }
    for (const sz of [-1, 1]) { const v = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.09, 0.008), vel); v.position.set(0, 0, sz * 1.202); mesh.add(v); }
    return this._reg('bigmat', body, mesh, { name: 'Große Weichbodenmatte', _m0: 30 });
  }
  /** Mattenwagen für aufrecht stehende Matten: schmale Bodenplatte, in der Mitte eine hohe, dünne Trennwand, links und rechts steht je eine Matte (abnehmbar) */
  makeSideMatCart(pos, yaw = 0) {
    const deck = { x: 0.38, y: 0.05, z: 1.4 }, handleZ = 1.5, panelH = 1.7;
    const body = P.cartBody(this.world, pos, yaw, { mass: 55, deck, handleZ, extra: (b) => b.addShape(new CANNON.Box(V(0.016, panelH / 2, 1.3)), V(0, deck.y + panelH / 2, 0)) });
    const mesh = this.equip._cartMesh(deck, handleZ, { color: 0x3b4756 });
    // Trennwand (Stahlrahmen mit Holzfüllung) und niedrige Randleisten, die die Matten unten halten
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.03, panelH, 2.6), this.woodLight); panel.position.y = deck.y + panelH / 2; mesh.add(panel);
    const fr = std({ color: 0x3b4756, roughness: 0.45, metalness: 0.7 });
    for (const y of [deck.y + 0.02, deck.y + panelH - 0.02]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 2.66), fr); r.position.y = y; mesh.add(r); }
    for (const z of [-1.3, 1.3]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, panelH, 0.04), fr); r.position.set(0, deck.y + panelH / 2, z); mesh.add(r); }
    for (const sx of [-1, 1]) { const lip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 2.6), fr); lip.position.set(sx * (deck.x - 0.01), deck.y + 0.06, 0); mesh.add(lip); for (const sz of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.02), fr); st.position.set(sx * 0.17, deck.y + 0.06, sz * 1.29); mesh.add(st); } }
    const it = this._reg('cart', body, mesh, { name: 'Weichbodenmattenwagen', handleLocal: mesh.userData.handlePoint.clone(), casters: true });
    const rq = new CANNON.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2);
    const ly = deck.y + 0.75 + 0.006;
    this.addMounts(it, [
      { lp: V(0.176, ly, 0), lq: rq, kinds: ['bigmat'], sym: true },
      { lp: V(-0.176, ly, 0), lq: rq, kinds: ['bigmat'], sym: true },
    ]);
    const cols = ['#2a5db8', '#b83a2a'];
    it.mounts.forEach((s, i) => {
      const wp = body.pointToWorldFrame(s.lp), wq = body.quaternion.mult(s.lq);
      const m = this.makeBigMat(wp, wq, cols[i]); this._lock(it, s, m);
    });
    return it;
  }
  _lock(cart, slot, item) {
    const cb = cart.body, ib = item.body;
    const wp = cb.pointToWorldFrame(slot.lp), tq = cb.quaternion.mult(slot.lq);
    let q = tq;
    if (slot.sym || true) { // Mehrdeutigkeit durch Symmetrie: nächstliegende gleichwertige Lage wählen
      const flips = [V(0, 0, 0), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)]; let best = -1;
      for (const f of flips) {
        const e = new CANNON.Quaternion(); if (f.x || f.y || f.z) e.setFromAxisAngle(f, Math.PI);
        const c = tq.mult(e), dot = Math.abs(c.x * ib.quaternion.x + c.y * ib.quaternion.y + c.z * ib.quaternion.z + c.w * ib.quaternion.w);
        if (dot > best) { best = dot; q = c; }
      }
    }
    ib.position.copy(wp); ib.quaternion.copy(q); ib.velocity.set(0, 0, 0); ib.angularVelocity.set(0, 0, 0);
    const con = new CANNON.LockConstraint(cb, ib, { maxForce: 2e5 }); con.collideConnected = false;
    this.world.addConstraint(con);
    slot.item = item; slot.con = con; item.mount = { cart, slot };
  }
  tryMount(item) {
    for (const cart of this.equip.items) {
      if (!cart.mounts || cart === item) continue;
      for (const s of cart.mounts) {
        if (s.item || !s.kinds.includes(item.kind)) continue;
        const wp = cart.body.pointToWorldFrame(s.lp);
        if (item.body.position.distanceTo(wp) > 0.95) continue;
        const tq = cart.body.quaternion.mult(s.lq);
        const flips = [V(0, 0, 0), V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)]; let best = 0;
        for (const f of flips) {
          const e = new CANNON.Quaternion(); if (f.x || f.y || f.z) e.setFromAxisAngle(f, Math.PI);
          const c = tq.mult(e); best = Math.max(best, Math.abs(c.x * item.body.quaternion.x + c.y * item.body.quaternion.y + c.z * item.body.quaternion.z + c.w * item.body.quaternion.w));
        }
        if (2 * Math.acos(Math.min(1, best)) > 0.85) continue;
        this._lock(cart, s, item); this.toast(item.kind === 'goal' ? 'Tor am Wagen eingehängt' : 'Matte am Wagen befestigt'); this.sound.metal?.(wp, 3); return true;
      }
    }
    return false;
  }
  unmount(item) {
    const m = item.mount; if (!m) return false;
    this.world.removeConstraint(m.slot.con); m.slot.con = null; m.slot.item = null; item.mount = null; return true;
  }

  // ====================================================================== Turngeräte
  makeBeam(pos, yaw = 0) {
    const body = this._body(60, this.world.M.wood, pos, { ang: 0.6 });
    body.addShape(new CANNON.Box(V(0.05, 0.08, 2.5)));                        // Balken (Oberkante bei +0,08)
    for (const z of [-1.7, 1.7]) body.addShape(new CANNON.Box(V(0.3, 0.2955, 0.03)), V(0, -0.08 - 0.2955, z));
    body.quaternion.setFromEuler(0, yaw, 0);
    body.userData = { surface: 'wood', kind: 'beam', sfx: 'wood' }; body.collisionFilterGroup = P.GROUP.LOW;
    this.world.addBody(body);
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.16, 5.0, 2, 0.03), this.suede));
    for (const z of [-1.7, 1.7]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.591, 0.06), this.metal); leg.position.set(0, -0.08 - 0.2955, z); g.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.03, 0.2), this.equip.rubber); foot.position.set(0, -0.08 - 0.585, z); g.add(foot);
    }
    return this._reg('beam', body, shadow(g), { name: 'Schwebebalken', fixable: true, horizontal: true, _m0: 60 });
  }
  /** Trampolin 1,5 × 1,5 m: Sprungtuch auf Federrahmen, Spieler werden hoch geschleudert (siehe player.js) */
  makeTrampoline(pos, yaw = 0) {
    const body = this._body(45, this.world.M.soft, pos, { lin: 0.3, ang: 0.8 });
    body.addShape(new CANNON.Box(V(0.78, 0.2, 0.78)));
    body.quaternion.setFromEuler(0, yaw, 0); body.collisionFilterGroup = P.GROUP.LOW;
    body.userData = { surface: 'soft', kind: 'trampoline', sfx: 'mat' }; this.world.addBody(body);
    const g = new THREE.Group(), steel = this.metal, blue = std({ color: 0x1f4fa3, roughness: 0.7 });
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.02, 1.3), std({ color: 0x15171a, roughness: 0.95 })); bed.position.y = 0.19; g.add(bed);
    const pad = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.07, 1.56, 3, 0.03), blue); pad.position.y = 0.165; g.add(pad);
    const hole = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.075, 1.3), std({ color: 0x15171a, roughness: 0.95 })); hole.position.y = 0.17; g.add(hole);
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.004, 1.3), this._trampMat ||= (() => { // Sprungtuch: Gurtgeflecht mit Mittelkreuz, rundum Federn
      const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.fillStyle = '#0b0c0e'; x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 46; i++) { const p = 14 + i * 10.7; x.strokeStyle = '#a9b1ba'; x.lineWidth = 4; for (const [a, b, d, e] of [[p, 4, p, 40], [p, 472, p, 508], [4, p, 40, p], [472, p, 508, p]]) { x.setLineDash([3, 2]); x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); } } x.setLineDash([]);
      x.fillStyle = '#2b2f35'; x.fillRect(42, 42, 428, 428); for (let i = 0; i < 36; i++) for (let j = 0; j < 36; j++) { x.fillStyle = (i + j) % 2 ? '#1c1f24' : '#33383f'; x.fillRect(46 + i * 11.7, 46 + j * 11.7, 10.4, 10.4); }
      x.strokeStyle = '#c8372d'; x.lineWidth = 7; x.strokeRect(166, 166, 180, 180); x.beginPath(); x.moveTo(256, 236); x.lineTo(256, 276); x.moveTo(236, 256); x.lineTo(276, 256); x.stroke(); x.strokeStyle = '#d9dde2'; x.lineWidth = 3; x.strokeRect(44, 44, 424, 424);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return std({ map: t, roughness: 0.85 }); })()); top.position.y = 0.2085; g.add(top);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.13, 10), steel); l.position.set(sx * 0.66, 0.065, sz * 0.66); g.add(l); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; }
    g.position.y = -0.2; const wrap = new THREE.Group(); wrap.add(g);
    return this._reg('trampoline', body, shadow(wrap), { name: 'Trampolin', _m0: 45 });
  }
  /** Hütchen (30 cm). cup=1: mit Ring oben, auf dem ein Ball stabil liegen bleibt (Kastenturm-Spiel) */
  makeCone(pos, cup = 0, color = 0) {
    const body = this._body(cup ? 0.45 : 0.3, this.world.M.wood, pos, { lin: 0.05, ang: 0.3 });
    body.addShape(new CANNON.Box(V(0.11, 0.006, 0.11)), V(0, -0.144, 0));
    body.addShape(new CANNON.Box(V(0.075, 0.04, 0.075)), V(0, -0.10, 0));
    body.addShape(new CANNON.Box(V(0.055, 0.04, 0.055)), V(0, -0.02, 0));
    body.addShape(new CANNON.Box(V(0.04, 0.04, 0.04)), V(0, 0.06, 0));
    body.addShape(new CANNON.Box(V(0.028, 0.03, 0.028)), V(0, 0.12, 0));
    if (cup) for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; body.addShape(new CANNON.Box(V(0.02, 0.02, 0.02)), V(Math.cos(a) * 0.062, 0.17, Math.sin(a) * 0.062)); }
    body.userData = { surface: 'hard', kind: 'cone', sfx: 'wood' }; this.world.addBody(body);
    const g = new THREE.Group(), orange = new THREE.MeshStandardMaterial({ color: [0xff6a13, 0xf2c21b, 0x2367d1, 0x22a05a][color] ?? 0xff6a13, roughness: 0.55 }), white = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.55 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.22), orange); base.position.y = -0.144; g.add(base);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.085, 0.29, 20), orange); cone.position.y = 0; g.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0475, 0.0615, 0.05, 20), white); band.position.y = 0.01; g.add(band);
    if (cup) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.02, 8, 24), orange); ring.rotation.x = Math.PI / 2; ring.position.y = 0.17; g.add(ring); }
    return this._reg('cone', body, shadow(g), { name: 'Hütchen', _m0: cup ? 0.45 : 0.3 });
  }
  /** Turnbank (Langbank): 2,4 m, 42 cm hoch – zum Draufstehen/Sitzen, Ausscheide-Bank bei Spielen */
  makeBench(pos, yaw = 0) {
    const body = this._body(22, this.world.M.wood, pos, { ang: 0.6 });
    body.addShape(new CANNON.Box(V(1.2, 0.02, 0.14)), V(0, 0.19, 0));                 // Sitzbrett (Oberkante +0,21)
    for (const x of [-1.0, 1.0]) body.addShape(new CANNON.Box(V(0.025, 0.19, 0.12)), V(x, 0, 0));
    body.quaternion.setFromEuler(0, yaw, 0);
    body.userData = { surface: 'wood', kind: 'bench', sfx: 'wood' }; body.collisionFilterGroup = P.GROUP.LOW; this.world.addBody(body);   // LOW: begehbar wie Matten/Balken
    const g = new THREE.Group(), steel = this.metal;
    const seat = new THREE.Mesh(new RoundedBoxGeometry(2.4, 0.04, 0.28, 3, 0.016), this.woodLight); seat.position.y = 0.19; g.add(seat);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.043, 0.05), new THREE.MeshStandardMaterial({ color: 0xc23a2e, roughness: 0.6 })); stripe.position.y = 0.19; g.add(stripe);
    for (const z of [-0.075, 0.075]) { const l = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.002, 0.004), new THREE.MeshStandardMaterial({ color: 0x6a4a28, roughness: 0.9 })); l.position.set(0, 0.2115, z * 1.6); g.add(l); }
    for (const x of [-1.0, 1.0]) {
      // Gestell: zwei geneigte Holzstützen + Querholm, Gummifüße
      for (const z of [-0.11, 0.11]) { const leg = new THREE.Mesh(new RoundedBoxGeometry(0.045, 0.38, 0.03, 2, 0.008), this.wood); leg.position.set(x, -0.005, z); leg.rotation.x = z > 0 ? -0.05 : 0.05; g.add(leg); }
      const top = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.04, 0.26, 2, 0.01), this.wood); top.position.set(x, 0.155, 0); g.add(top);
      const foot = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.025, 0.3, 2, 0.008), this.equip.rubber); foot.position.set(x, -0.19, 0); g.add(foot);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.22), steel); brace.position.set(x, -0.1, 0); g.add(brace);
      // Einhängehaken (Sprossenwand)
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 12, Math.PI * 1.2), steel); hook.position.set(x, 0.15, 0.15); hook.rotation.y = Math.PI / 2; g.add(hook);
    }
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.0, 10), steel); rail.rotation.z = Math.PI / 2; rail.position.set(0, -0.12, 0); g.add(rail);
    return this._reg('bench', body, shadow(g), { name: 'Bank', horizontal: true, _m0: 22 });
  }
  makeParallel(pos, yaw = 0) {
    const body = this._body(90, this.world.M.wood, pos, { ang: 0.6 });
    for (const x of [-0.21, 0.21]) body.addShape(new CANNON.Box(V(0.025, 0.025, 1.75)), V(x, 0, 0));
    for (const z of [-1.3, 1.3]) {
      for (const x of [-0.21, 0.21]) body.addShape(new CANNON.Box(V(0.025, 0.7, 0.025)), V(x, -0.7, z));
      body.addShape(new CANNON.Box(V(0.4, 0.02, 0.04)), V(0, -1.43, z));
    }
    body.quaternion.setFromEuler(0, yaw, 0);
    body.userData = { surface: 'hard', kind: 'parallel', sfx: 'wood' }; this.world.addBody(body);
    const g = new THREE.Group();
    for (const x of [-0.21, 0.21]) { const r = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.05, 3.5, 2, 0.02), this.woodLight); r.position.x = x; g.add(r); }
    for (const z of [-1.3, 1.3]) {
      for (const x of [-0.21, 0.21]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.4, 10), this.metal); p.position.set(x, -0.7, z); g.add(p); }
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.04, 0.08), this.equip.frameMat); f.position.set(0, -1.43, z); g.add(f);
    }
    return this._reg('parallel', body, shadow(g), { name: 'Barren', fixable: true, horizontal: true, _m0: 90 });
  }
  /** Sprossenwand-Element (an der Westwand, Drehachse senkrecht an der Seite) */
  makeSwing(zc) {
    const hinge = new THREE.Vector3(-HALL.L / 2, 0, zc + 0.45), c0 = new THREE.Vector3(0.047, 1.27, -0.45);
    const body = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0, material: this.world.M.wood });
    body.addShape(new CANNON.Box(V(0.045, 1.25, 0.45)));
    body.position.set(-HALL.L / 2 + c0.x, c0.y, zc); body.userData = { surface: 'hard', kind: 'swing', sfx: 'wood' };
    this.world.addBody(body);
    const g = new THREE.Group();
    for (const z of [-0.41, 0.41]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.5, 0.07), this.wood); r.position.set(0, 0, z); g.add(r); }
    for (let k = 0; k < 19; k++) { const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.84, 8), this.woodLight); rung.rotation.x = Math.PI / 2; rung.position.set(0.035, -1.15 + k * 0.1277, 0); g.add(rung); }
    const it = this._reg('swing', body, shadow(g), { name: 'Sprossenwand', hinge, c0, ang: 0, target: 0, _m0: 0 });
    this.swings.push(it);
    return it;
  }
  swingAngleFromPoint(s, px, pz) {
    const vx = px - s.hinge.x, vz = pz - s.hinge.z;
    return clamp(Math.atan2(vx, -vz), 0, 2.7);
  }
  _swingPose(s, ang) {
    const c = s.c0.clone().applyAxisAngle(Yaxis, -ang);
    return { x: s.hinge.x + c.x, y: c.y, z: s.hinge.z + c.z };
  }

  // ====================================================================== Abfragen für den Spieler
  hangables() {
    const out = [];
    for (const it of this.equip.items) {
      if (it.kind === 'bar' && it.fixed) {
        const b = it.body, ax = b.quaternion.vmult(V(1, 0, 0)), h = 1.05;
        out.push({ item: it, mode: 'hang', y: b.position.y, a: new THREE.Vector3(b.position.x - ax.x * h, b.position.y, b.position.z - ax.z * h), b: new THREE.Vector3(b.position.x + ax.x * h, b.position.y, b.position.z + ax.z * h), half: 0 });
      } else if (it.kind === 'parallel') {
        const b = it.body, ax = b.quaternion.vmult(V(0, 0, 1)), h = 1.6;
        out.push({ item: it, mode: 'support', y: b.position.y, a: new THREE.Vector3(b.position.x - ax.x * h, b.position.y, b.position.z - ax.z * h), b: new THREE.Vector3(b.position.x + ax.x * h, b.position.y, b.position.z + ax.z * h), half: 0.21 });
      }
    }
    return out;
  }
  ladders() {
    return this.swings.map(s => {
      const q = s.body.quaternion, n = q.vmult(V(1, 0, 0)), w = q.vmult(V(0, 0, 1));
      return { item: s, c: new THREE.Vector2(s.body.position.x, s.body.position.z), w: new THREE.Vector2(w.x, w.z).normalize(), n: new THREE.Vector2(n.x, n.z).normalize(), halfW: 0.34, top: 2.3 };
    });
  }

  // ====================================================================== Schritte
  preStep() {
    const dt = P.FIXED_DT;
    for (const s of this.swings) {
      const d = clamp(s.target - s.ang, -2.6 * dt, 2.6 * dt);
      const p = this._swingPose(s, s.ang), b = s.body;
      b.position.set(p.x, p.y, p.z); b.quaternion.setFromAxisAngle(V(0, 1, 0), -s.ang);
      const n = this._swingPose(s, s.ang + d);
      b.velocity.set((n.x - p.x) / dt, 0, (n.z - p.z) / dt); b.angularVelocity.set(0, -d / dt, 0);
      s.ang += d;
    }
    // Netzrolle: Zugbegrenzung am Haken
    for (const it of this.equip.items) {
      if (it.kind !== 'netroll' || !it.anchor || !it.anchor.fixed) continue;
      const A = it.anchor.body.position, p = it.body.position, d = Math.hypot(p.x - A.x, p.z - A.z);
      if (d > NET_L) { const k = (d - NET_L) * 900, nx = (A.x - p.x) / d, nz = (A.z - p.z) / d; it.body.applyForce(V(nx * k, 0, nz * k), V(0, 0, 0)); }
    }
  }
  /** Unmerkbarer Aim-Assist: lenkt einen Ball in Korbnähe sanft zur Ringmitte (v wird direkt verändert). Gibt true zurück, wenn gelenkt wurde. */
  assist(pos, v, dt) {
    let used = false;
    for (const h of this.hoops) {
      const dx = h.x - pos.x, dz = h.z - pos.z, hd = Math.hypot(dx, dz);
      if (hd > 4.2 || hd < 0.06 || pos.y < 1.7 || (v.x * dx + v.z * dz) / hd < 1) continue;
      const g = 9.82, dyh = h.y - pos.y, disc = v.y * v.y - 2 * g * dyh; if (disc < 0) continue;
      const t = (v.y + Math.sqrt(disc)) / g; if (t < 0.04 || t > 2) continue;
      const ex = h.x - (pos.x + v.x * t), ez = h.z - (pos.z + v.z * t), e = Math.hypot(ex, ez); if (e > 2.0 || e < 0.004) continue;
      // Innerhalb ~1.6 m um die Korbmitte wird der Ball garantiert in die Mitte gelenkt (konvergiert vor dem Ring)
      const k = e <= 1.6 ? Math.min(1, (t < 0.7 ? 36 : 14) * dt) : Math.min(1, 7 * dt) * (1 - 0.4 * (e - 1.6) / 0.4);
      v.x += ex / t * k; v.z += ez / t * k; used = true;
      if (e <= 1.6 && hd < 1.3 && pos.y > h.y && pos.y < h.y + 0.6 && v.y < 0) {   // Magnet in den letzten 60 cm über dem Ring: Ball landet garantiert in der Mitte
        const bf = 1 - Math.exp(-34 * dt); pos.x += dx * bf; pos.z += dz * bf; v.x *= 1 - 0.6 * bf; v.z *= 1 - 0.6 * bf;
      } else if (hd < 1.7 && pos.y > h.y + 0.02 && v.y > -3.4) v.y -= 7 * dt * (e <= 1.6 ? 1 : 0.6);
    }
    return used;
  }
  hoopAim(i) { const h = this.hoops[i]; if (h) h.aim = 0.12; }
  hoopHit(i) { const h = this.hoops[i]; if (h) { h.wob = 1; h.green = 1.8; } }
  update(dt) {
    this.time += dt; for (const it of this.equip.items) if (it.clamps) it.clamps.visible = !!it.fixed;
    for (const it of this.equip.items) { if (it.kind === 'ball' && it.live && !it.big && !it.held && it.body.type === 1) { const v = it.body.velocity; if (v.x * v.x + v.y * v.y + v.z * v.z > 9) { const n = Math.max(1, Math.min(8, Math.round(dt * 60))); for (let k = 0; k < n; k++) this.assist(it.body.position, v, dt / n); } } }
    for (const h of this.hoops) {
      if (h.green > 0) h.green -= dt; if (h.aim > 0) h.aim -= dt;
      const on = h.green > 0 || h.aim > 0;
      if (on !== h._on) { h._on = on; h.rim.material.color.copy(on ? new THREE.Color(0x22dd55) : h.rimCol); h.rim.material.emissive?.set(on ? 0x0a6a22 : 0x000000); }
    }
    for (const it of this.equip.items) {
      if (it.kind === 'net') this._updateNet(it, dt);
      else if (it.kind === 'netroll') this._updateNetRoll(it);
      else if (it.kind === 'ball' && !this.isClient) {
        const p = it.body.position, py = it._py ?? p.y;
        for (const h of this.hoops) {
          if (py > h.y && p.y <= h.y && it.body.velocity.y < 0 && Math.hypot(p.x - h.x, p.z - h.z) < 0.15 && this.time - (it._sc || -9) > 1.5) {
            it._sc = this.time; this.score++; this.hoopHit(this.hoops.indexOf(h)); this.onBasket?.(it, this.hoops.indexOf(h));
            this.toast(it.ballType === 'basketball' ? `Treffer! (${this.score})` : `Im Korb! (${this.score})`); this.sound.swish?.(p);
          }
        }
        it._py = p.y;
      }
    }
    for (const h of this.hoops) { if (h.wob > 0) { h.wob = Math.max(0, h.wob - dt * 1.4); h.mesh.scale.set(1 + 0.07 * Math.sin(h.wob * 22) * h.wob, 1 - 0.05 * Math.sin(h.wob * 22) * h.wob, 1 + 0.07 * Math.sin(h.wob * 22) * h.wob); } }
  }

  // ====================================================================== Bestückung
  stock() {
    const zB = -12.4 - HALL.garageDepth, [gA, gB, gC] = HALL.garageX;
    this.buildSockets();
    this.makeHoop(1); this.makeHoop(-1);
    // Sprossenwand: 4 Elemente an der Westwand
    for (let i = 0; i < 4; i++) this.makeSwing(4.5 + i * 0.9);
    // A: Seitenmattenwagen
    this.makeSideMatCart({ x: gA - 0.9, y: P.CART.deckY - 0.1, z: zB + 2.3 }, 0);
    // B: Regale links/rechts (feste Bretter): Netzrollen links, Pfosten und Reckstangen rechts – alles längs der Regale, ohne sich zu berühren
    const sx = HALL.garageW / 2 - 0.31, sz = zB + 3.3, shelfTop = (y) => y + 0.02;   // Regalböden: hall.js / gear.js
    for (let i = 0; i < 4; i++) { const p = this.makePost({ x: gB + sx - 0.17 + i * 0.1, y: shelfTop(0.9) + 0.045, z: sz }); p.body.quaternion.setFromEuler(Math.PI / 2, 0, 0); }
    for (let i = 0; i < 2; i++) this.makeBar({ x: gB + sx - 0.1 + i * 0.2, y: shelfTop(1.6) + 0.04, z: sz }, Math.PI / 2);
    for (let i = 0; i < 2; i++) { const n = this.makeNetRoll({ x: gB - sx - 0.12 + i * 0.26, y: shelfTop(0.9) + 0.115, z: zB + 2.5 }); n.body.quaternion.setFromEuler(Math.PI / 2, 0, 0); }
    this.makeTrampoline({ x: gA + 4.7, y: 0.21, z: zB + 5.0 }, 0); this.makeTrampoline({ x: gA + 4.7, y: 0.21, z: zB + 7.0 }, 0);
    // C: Torwagen mit zwei Toren, großer Kasten, kleine Kästen, Balken, Barren
    const gc = this.makeGoalCart({ x: gC - 3.3, y: P.CART.deckY - 0.1, z: zB + 2.6 }, 0);
    const mk = (slot, yaw) => { const g = this.equip.makeGoal({ x: 0, y: 5, z: 0 }, yaw); this._lock(gc, slot, g); };
    mk(gc.mounts[0], Math.PI / 2); mk(gc.mounts[1], -Math.PI / 2);
    this.makeBigBox({ x: gC + 4.8, y: 0.17, z: zB + 2.3 }, 0);
    for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) this.makeSmallBox({ x: gC + 4.9, y: 0.205 + k * 0.405, z: zB + 0.45 + j * 0.62 }, 0);
    this.makeBeam({ x: gC + 5.1, y: 0.67 + 0.02, z: zB + 9.4 }, 0);
    this.makeParallel({ x: gC - 5.0, y: 1.452, z: zB + 7.4 }, 0);
    // Mehr große Kästen (A, B, C) und Bänke (A)
    this.makeBigBox({ x: gC + 4.8, y: 0.17, z: zB + 3.2 }, 0);
    this.makeBigBox({ x: gA - 4.7, y: 0.17, z: zB + 5.4 }, 0); this.makeBigBox({ x: gA - 4.7, y: 0.17, z: zB + 6.6 }, 0, { segs: 3 });
    this.makeBigBox({ x: gC + 4.8, y: 0.17, z: zB + 4.1 }, 0); this.makeBigBox({ x: gC + 4.8, y: 0.17, z: zB + 5.0 }, 0, { segs: 3 });
    for (let i = 0; i < 4; i++) this.makeBench({ x: gA + 5.35 - i * 0.5, y: 0.215, z: zB + 1.7 }, Math.PI / 2);
    this.stockGear?.();   // weitere Geräte: gear.js (hinten angehängt, damit gespeicherte Aufbauten gültig bleiben)
  }
}
