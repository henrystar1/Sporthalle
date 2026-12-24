// Interaktion: Greifen/Ziehen (Federkraft am Griffpunkt), Drehen, Bälle werfen mit Flugbahn, Tore, Bodenläufer aus-/aufrollen
import * as THREE from 'three';
import * as P from './phys-defs.js';
import { HALL, PLAYER, BALLS } from './config.js';
import { setStatic } from './equipment2.js';

const { CANNON } = P;
const V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LIGHT_KINDS = new Set(['mat', 'roll', 'runner', 'boxpart', 'goal', 'bigmat', 'smallbox', 'beam', 'parallel', 'netroll', 'bench']);   // Gier wird beim Halten stabilisiert
const BUILD_KINDS = new Set([...LIGHT_KINDS, 'post', 'bar']);   // im Baumodus in 90°-Schritten ausrichtbar
const TWO_CARRY = new Set(['goal', 'beam', 'parallel', 'cart', 'bigmat', 'bench']);   // lassen sich zu zweit tragen/schieben
const UPRIGHT = new Set(['beam', 'parallel', 'goal', 'bench']);   // bleiben beim Tragen waagerecht
const Y3 = new V3(0, 1, 0);
const tq = new THREE.Quaternion(), tm = new THREE.Matrix4();
/** Orientierung auf die nächste der 24 achsenparallelen Lagen runden */
function snapQuat(q) {
  tq.set(q.x, q.y, q.z, q.w); tm.makeRotationFromQuaternion(tq);
  const e = tm.elements, cols = [new V3(e[0], e[1], e[2]), new V3(e[4], e[5], e[6]), new V3(e[8], e[9], e[10])], used = new Set(), out = [];
  const axis = (v, skip) => { let bi = -1, bv = -1; for (let i = 0; i < 3; i++) { if (skip.has(i)) continue; const a = Math.abs(v.getComponent(i)); if (a > bv) { bv = a; bi = i; } } const r = new V3(); r.setComponent(bi, Math.sign(v.getComponent(bi)) || 1); skip.add(bi); return r; };
  const c0 = axis(cols[0], used), c1 = axis(cols[1], used), c2 = new V3().crossVectors(c0, c1);
  tm.makeBasis(c0, c1, c2); tq.setFromRotationMatrix(tm);
  return new CANNON.Quaternion(tq.x, tq.y, tq.z, tq.w);
}
const qAxis = (axis, ang) => { const q = new CANNON.Quaternion(); q.setFromAxisAngle(new CANNON.Vec3(axis.x, axis.y, axis.z), ang); return q; };

/** Roter Markierungspunkt (Scheibe + Ring) für die nächste Kollision des Balls */
export function makeHitMark() {
  const g = new THREE.Group(), m = (o) => new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: o, side: THREE.DoubleSide, depthTest: false });
  const d = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), m(0.95)), r = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.22, 28), m(0.8));
  d.renderOrder = r.renderOrder = 11; g.add(d, r); g.visible = false; return g;
}
export class Interaction {
  constructor({ scene, camera, world, equip, hall, player, sound, input, toast, extras }) {
    Object.assign(this, { scene, camera, world, equip, hall, player, sound, input, extras });
    this.build = false; this.pid = 0; this.viewOnly = false; this.catchUntil = 0; this.onThrow = null; this.onCatch = null;
    this.toast = toast || (() => {});
    this.rc = new THREE.Raycaster(); this.rc.near = 0.05;
    this.held = null; this.hover = null; this.hint = 'dot';
    this.context = {};
    this.anims = [];
    this.camPos = new V3(); this.camDir = new V3(); this.camRight = new V3(); this.camUp = new V3();
    this._tmp = new CANNON.Vec3(); this._tmp2 = new CANNON.Vec3();
    this.charge = 0; this.aiming = false;

    // Flugbahn-Vorschau (Punkte + Landering)
    this.NPTS = 90;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.NPTS * 3), 3));
    this.trail = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.1, sizeAttenuation: true, transparent: true, opacity: 0.9, depthTest: false }));
    this.trail.frustumCulled = false; this.trail.renderOrder = 10; this.trail.visible = false; scene.add(this.trail);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.2, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthTest: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.ring.renderOrder = 10; scene.add(this.ring);
    this.ring2 = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.1, 24), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }));
    this.ring2.rotation.x = -Math.PI / 2; this.ring2.visible = false; this.ring2.renderOrder = 10; scene.add(this.ring2);
    this.hitMark = makeHitMark(); scene.add(this.hitMark); this.mark = null; this.scoreIdx = -1;

    world.addEventListener('preStep', () => this._applyHold());
  }

  // ------------------------------------------------------------------ Hilfen
  _camera() {
    const o = (this.player.tpOn && this.player.fpCam) || this.camera;   // Third-Person: Zielstrahl kommt aus den Augen
    if (o !== this.camera) o.updateWorldMatrix(true, false);
    const q = o.getWorldQuaternion(new THREE.Quaternion());
    o.getWorldPosition(this.camPos);
    if (o === this.camera) o.getWorldDirection(this.camDir); else this.camDir.set(0, 0, -1).applyQuaternion(q);   // (Remote-Kamera ist ein Object3D: +z = Blickrichtung)
    this.camRight.set(1, 0, 0).applyQuaternion(q);
    this.camUp.set(0, 1, 0).applyQuaternion(q);
  }
  _pick() {
    this._camera();
    const targets = [];
    for (const it of this.equip.items) if (it.noPick) continue; else if (!it.held || (TWO_CARRY.has(it.kind) && it.holders && !it.holders.has(this) && it.holders.size < 2)) targets.push(it.mesh);
    for (const d of this.hall.doors) targets.push(d.group);
    this.rc.set(this.camPos, this.camDir); this.rc.far = PLAYER.reach + 0.8;
    const hits = this.rc.intersectObjects(targets, true).filter(h => h.object.isMesh && (h.object.visible));
    if (!hits.length || (hits[0].distance > 1.2 && hits[0].object.userData.item?.kind !== 'ball')) {
      // Fang-/Greifhilfe: Ball nahe am Fadenkreuz (≈ 6°) auswählen
      let best = null, ba = 0.1;
      for (const it of this.equip.items) {
        if (it.kind !== 'ball' || it.held) continue;
        const v = new V3(it.body.position.x, it.body.position.y, it.body.position.z).sub(this.camPos), d = v.length();
        if (d > PLAYER.reach + 0.3 || d < 0.2) continue;
        const a = Math.acos(clamp(v.normalize().dot(this.camDir), -1, 1));
        if (a < ba && (!hits.length || d < hits[0].distance)) { ba = a; best = { it, d }; }
      }
      if (best) return { hit: { point: new V3(best.it.body.position.x, best.it.body.position.y, best.it.body.position.z), distance: best.d, object: best.it.mesh }, item: best.it, door: null, dist: best.d };
    }
    if (!hits.length) return null;
    let hit = hits[0];
    const hh = hits.find(h => h.object.userData.handle && h.distance < hit.distance + 0.5);   // Griff hat Vorrang
    if (hh) hit = hh;
    // verdeckt eine Wand das Ziel?
    const occ = this.rc.intersectObject(this.hall.group, true).find(h => !h.object.userData.door && h.object.parent?.name !== 'garage0' && !this._isDoorPart(h.object));
    if (occ && occ.distance < hit.distance - 0.02) return null;
    let o = hit.object, item = null, door = null;
    while (o) { if (o.userData.item) { item = o.userData.item; break; } if (o.userData.door !== undefined) { door = this.hall.doors[o.userData.door]; break; } o = o.parent; }
    if (!item && !door) return null;
    return { hit, item, door, dist: hit.distance };
  }
  _isDoorPart(o) { while (o) { if (o.userData.door !== undefined) return true; o = o.parent; } return false; }

  // ------------------------------------------------------------------ Hauptupdate
  update(dt) {
    const inp = this.input;
    this._camera();
    if (this.viewOnly) return this._viewUpdate(dt);
    this.context = {}; this.hint = 'dot';
    this.player.speedScale = 1;
    this.hands = {};
    if (inp.buildPressed) { this.build = !this.build; document.body.classList.toggle('build', this.build); this.toast(this.build ? 'Baumodus an – Teile rasten in 90°-Schritten ein' : 'Baumodus aus'); }

    const tapO = inp.tapO || (inp.tapN ? this.ndcOffset(inp.tapN) : null);
    if (tapO && !this.held) this._tapBall(tapO);
    if (inp.catchPressed || (inp.actionDown && !this.held && this._flyingBallNear())) this.catchUntil = 0.5;
    if (this.catchUntil > 0) this.catchUntil -= dt;
    if (!this.held && this.catchUntil > 0) this._tryCatch();
    if (!this.player.gym && !this.player.busy && this.held?.mode === 'ball' && this.held.charge >= 0.9 && inp.jumpPressed && this.player.startDunk) { const hp = this._dunkHoop(); if (hp) this.player.startDunk(hp); }
    if (this.player.gym?.type === 'dunk' && this.held?.mode === 'ball') this._dunkBall();
    else if (this.player.gym || this.player.busy) { if (this.held) this.release(); }
    else if (this.held) this._updateHeld(dt); else this._updateFree(dt);
    this._updateAnims(dt);
    if (this.throwAnim) { if (this.held) this.throwAnim = null; else this._throwHands(dt); }
    // Tor
    for (const d of this.hall.doors) this.sound.setMotor(d.index, d.moving, new V3(d.x, 3, -12.4), 0.9 + (d.target > d.t ? 0.1 : 0));
    return { hint: this.hint, context: this.context, hands: this.hands };
  }

  /** Fangen: Ball in der Fangzone vor der Brust (Fenster 0,5 s nach Tastendruck) greifen */
  _tryCatch() {
    const c = new V3().copy(this.camPos).addScaledVector(this.camDir, 0.85); c.y -= 0.25;
    let best = null, bd = 1.15;
    for (const it of this.equip.items) {
      if (it.kind !== 'ball' || it.held) continue;
      const d = c.distanceTo(it.body.position); if (d < bd) { bd = d; best = it; }
    }
    if (!best) return;
    this._takeBall(best);
  }
  _takeBall(best) {
    if (best.noPick) return;
    const fresh = best.live && best.thrower !== undefined && best.thrower !== this.pid;
    this._holdBall(best); this.catchUntil = 0;
    if (fresh) { this.onCatch?.(best); this.toast('Gefangen!'); }
    best.live = false; best.thrower = this.pid;
  }
  /** Fliegt ein Ball auf uns zu? Dann fängt der normale Klick (statt zu greifen) */
  _flyingBallNear() {
    for (const it of this.equip.items) {
      if (it.kind !== 'ball' || it.held) continue;
      const p = it.body.position, v = it.body.velocity;
      if (Math.hypot(v.x, v.y, v.z) < 1.2) continue;
      const d = new V3(p.x, p.y, p.z).sub(this.camPos), l = d.length();
      if (l < 3.6 && d.dot(this.camDir) > 0) return true;
    }
    return false;
  }
  /** Bildschirmpunkt (NDC) -> Versatz zur Blickrichtung (Kamera-rechts/-oben) */
  ndcOffset(n) { const f = this.camera.fov || 78, a = this.camera.aspect || 1.5, th = Math.tan(f * Math.PI / 360); return [n.x * th * a, n.y * th]; }
  /** iPad: Antippen eines Balls in Reichweite greift ihn bzw. fängt ihn, wenn er fliegt */
  _tapBall(o) {
    const d = new V3().copy(this.camDir).addScaledVector(this.camRight, o[0]).addScaledVector(this.camUp, o[1]).normalize();
    let best = null, bd = 1e9, fly = false;
    for (const it of this.equip.items) {
      if (it.kind !== 'ball' || it.held) continue;
      const bp = it.body.position, bv = it.body.velocity, flying = Math.hypot(bv.x, bv.y, bv.z) > 1.2;
      const v = new V3(bp.x, bp.y, bp.z).sub(this.camPos), t = v.dot(d);
      if (t < 0.15 || t > (flying ? 14 : PLAYER.reach + 0.9)) continue;
      const off = v.clone().addScaledVector(d, -t).length();
      if (off < (flying ? 0.45 + 0.12 * t : 0.22 + 0.1 * t) && off < bd) { bd = off; best = it; fly = flying; }
    }
    if (best) { if (fly) this.catchUntil = 0.9; else this._takeBall(best); }   // fliegender Ball: Fangfenster öffnen, Ball wird automatisch gefangen
  }
  /** Client: Interaktion läuft beim Host – hier nur Fadenkreuz-Hinweise */
  _viewUpdate() {
    const pick = this._pick(); this.hover = pick; this.context = {}; this.hint = 'dot'; this.hands = this.netHands || {};
    const inp = this.input;
    if (inp.buildPressed) { this.build = !this.build; document.body.classList.toggle('build', this.build); this.toast(this.build ? 'Baumodus an – Teile rasten in 90°-Schritten ein' : 'Baumodus aus'); }
    if (this.netHeld) { this.hint = 'rotate'; this.context = { grab: true, rotate: true, drop: true }; if (this.build) { this.context.rotx = true; this.context.rotz = true; } this.aiming = !!this.netCharge; this.held = { charge: this.netCharge || 0 }; }
    else {
      this.held = null; this.aiming = false;
      if (pick?.door && pick.dist < 5) { this.hint = 'door'; this.context.door = true; }
      else if (pick?.item && pick.dist <= PLAYER.reach + 0.3) { const it = pick.item; this.hint = it.kind === 'roll' ? 'unroll' : it.kind === 'runner' ? 'reroll' : 'grab'; this.context.grab = true; if (it.kind === 'roll' || it.kind === 'runner') this.context.unroll = true; if (it.fixable) this.context.fix = true; if (it.loosenable) this.context.loosen = true; }
      if (this.player.onSoft && !this.player.gym) this.context.gym = true;
    }
    return { hint: this.hint, context: this.context, hands: this.hands };
  }

  _updateFree(dt) {
    const inp = this.input, pick = this._pick();
    this.hover = pick;
    const onSoft = this.player.onSoft;
    if (pick?.door && pick.dist < 5) {
      this.hint = 'door'; this.context.door = true;
      if (inp.actionDown || inp.doorPressed) { pick.door.toggle(); this.sound.grab(pick.hit.point); }
    } else if (pick?.item && pick.dist <= PLAYER.reach + 0.3) {
      const it = pick.item;
      this.hint = it.kind === 'roll' ? 'unroll' : it.kind === 'runner' ? 'reroll' : 'grab';
      this.context.grab = true; if (it.kind === 'roll' || it.kind === 'runner') this.context.unroll = true;
      if (it.fixable) { this.context.fix = true; if (inp.fixPressed) this._toggleFix(it); }
      if (it.loosenable) { this.context.loosen = true; if (inp.loosenPressed) this._loosen(it); }
      if (inp.unrollPressed && it.kind === 'roll') this.unroll(it);
      else if (inp.unrollPressed && it.kind === 'runner') this.reroll(it, pick.hit.point);
      else if (inp.actionDown) this.grab(pick);
    }
    if (this._trySteal(inp)) return;
    this._tryKick(inp);
    if (!this.held && onSoft && !this.player.gym) this.context.gym = true;
    if (!this.held) for (const it of this.equip.items) if (it.kind === 'ball' && !it.held && it.body.position.distanceTo(this.camPos) < 5) { this.context.catch = true; break; }
    if (!this.held && this.player.grounded && this.extras) {
      const px = this.player.body.position.x, pz = this.player.body.position.z;
      for (const L of this.extras.ladders()) { const rel = { x: px - L.c.x, y: pz - L.c.y }; if (Math.abs(rel.x * L.n.x + rel.y * L.n.y) < 1.1 && Math.abs(rel.x * L.w.x + rel.y * L.w.y) < L.halfW + 0.4 && this.player.feetY < 1.8) { this.context.climb = true; break; } }
    }
    if (!this.held) { this.input.resetTouchGrab?.(); this.trail.visible = this.ring.visible = this.ring2.visible = this.hitMark.visible = false; }
  }

  /** Bodenball mit dem Fuß schießen: Q / Rechtsklick / Button, wenn ein Ball vor den Füßen liegt */
  _tryKick(inp) {
    const pl = this.player, px = pl.body.position.x, pz = pl.body.position.z;
    const fx = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw);
    let best = null, bd = 1.5;
    for (const it of this.equip.items) {
      if (it.kind !== 'ball' || it.held) continue;
      const p = it.body.position, r = BALLS[it.ballType].r;
      if (p.y > pl.feetY + r + 0.45) continue;
      const dx = p.x - px, dz = p.z - pz, d = Math.hypot(dx, dz); if (d > bd) continue;
      if (d > 0.5 && (dx * fx + dz * fz) / d < 0.35) continue;   // nicht hinter dem Spieler
      best = it; bd = d;
    }
    const edge = inp.aimHeld && !this._aimPrev; this._aimPrev = inp.aimHeld;
    if (!best) return;
    this.context.kick = true;
    if (!(inp.kickPressed || edge) || pl.gym || pl.busy) return;
    const b = best.body, run = Math.hypot(pl.body.velocity.x, pl.body.velocity.z);
    const sp = 8 + run * 0.9 + 4;
    const pitch = Math.max(0.12, Math.min(0.6, -this.player.pitch * 0.8 + 0.18));
    const dx = this.camDir.x, dz = this.camDir.z, hl = Math.hypot(dx, dz) || 1;
    b.wakeUp?.(); b.velocity.set(dx / hl * sp * Math.cos(pitch), sp * Math.sin(pitch), dz / hl * sp * Math.cos(pitch));
    b.angularVelocity.set(-dz / hl * 6, 0, dx / hl * 6);
    best.thrower = this.pid; best.live = true; this.onThrow?.(best);
    this.sound.bounce(b.position, best.ballType, 6); this.sound.throwBall(b.position);
    pl.dipV = (pl.dipV || 0) - 0.5; pl.kickT = 0.35;
  }

  // ------------------------------------------------------------------ Greifen
  grab(pick) {
    const it = pick.item, b = it.body, inp = this.input;
    if (it.kind === 'ball') { this._holdBall(it); return; }
    const ex = this.extras;
    if (it.kind === 'net') {
      // Netz abhängen: am näheren Pfosten lösen, Rolle in die Hand
      const hp = pick.hit.point, a = it.postA.body.position, bpos = it.postB.body.position;
      const nearA = Math.hypot(hp.x - a.x, hp.z - a.z) < Math.hypot(hp.x - bpos.x, hp.z - bpos.z);
      const keep = nearA ? it.postB : it.postA, from = nearA ? a : bpos;
      const roll = ex.removeNet(it, keep, { x: hp.x, y: Math.max(1.0, hp.y), z: hp.z });
      this.toast('Netz ausgehängt');
      return this.grab({ item: roll, hit: { point: new V3(roll.body.position.x, roll.body.position.y, roll.body.position.z), object: { userData: {} } }, dist: pick.dist });
    }
    if (it.fixed) {
      if (it.kind === 'post') ex.unfixPost(it); else if (it.kind === 'bar') ex.unfixBar(it);
      else { this.toast('Fest montiert – mit Q lösen'); return; }
    }
    if (it.mount) ex.unmount(it);
    if (it.kind === 'swing') {
      const dist = clamp(this.camPos.distanceTo(pick.hit.point), 0.6, 2.4);
      const anchor = new CANNON.Vec3(); b.pointToLocalFrame(new CANNON.Vec3(pick.hit.point.x, pick.hit.point.y, pick.hit.point.z), anchor);
      const t = new V3().copy(this.camPos).addScaledVector(this.camDir, dist);
      this.held = { item: it, mode: 'swing', t0: performance.now(), dist, anchor, moved: 0, startCam: this.camPos.clone(), ang0: it.ang, phi0: ex.swingAngleFromPoint(it, t.x, t.z) };
      it.held = true; this.sound.grab(pick.hit.point); return;
    }
    // Griffpunkt in Körperkoordinaten
    const anchor = new CANNON.Vec3(); b.pointToLocalFrame(new CANNON.Vec3(pick.hit.point.x, pick.hit.point.y, pick.hit.point.z), anchor);
    let horizontal = false;
    if (it.casters && !it.handleLocal) horizontal = true;
    if (it.horizontal) horizontal = true;
    if (it.kind === 'cart' && it.handleLocal) {
      horizontal = true;
      const hp = it.handleLocal;
      if (pick.hit.object.userData.handle) anchor.set(clamp(anchor.x, -hp.x - 0.4, hp.x + 0.4), hp.y, hp.z);
      else if (Math.abs(anchor.z - hp.z) < 0.45) anchor.set(clamp(anchor.x, -0.4, 0.4), hp.y, hp.z);
    }
    if (it.kind === 'goal' || it.kind === 'boxpart' && false) horizontal = true;
    const dist = clamp(this.camPos.distanceTo(pick.hit.point), 0.6, 1.15);
    const q = b.quaternion, fwd = new CANNON.Vec3(0, 0, 1); q.vmult(fwd, fwd);
    this.held = {
      item: it, mode: 'drag', anchor, horizontal, dist, t0: performance.now(), startCam: this.camPos.clone(),
      holdY: pick.hit.point.y, yaw: Math.atan2(fwd.x, fwd.z), yawTarget: Math.atan2(fwd.x, fwd.z), origAngDamp: b.angularDamping,
      anchor2: anchor.clone(), moved: 0, carry: !!it.carry, qt: null,
    };
    if (it.carry) { this.held.anchor.set(0, 0, 0); this.held.anchor2.set(0, 0, 0); this.held.dist = 0.8; }
    if (it.kind === 'post') { this.held.anchor.set(0, 0, 0); this.held.anchor2.set(0, 0, 0); this.held.dist = clamp(this.held.dist, 0.8, 1.1); }
    if (this.build && (it.gear || BUILD_KINDS.has(it.kind)) && !it.casters) this.held.qt = snapQuat(b.quaternion);
    else if (it.kind === 'post') this.held.qt = new CANNON.Quaternion(0, 0, 0, 1);
    else if (it.carry) this.held.qt = qAxis(Y3, this.player.yaw);
    else if (it.upright || UPRIGHT.has(it.kind)) this.held.qt = qAxis(Y3, this.held.yaw);
    else if (it.kind === 'bar' || it.kind === 'netroll') { const ax = b.quaternion.vmult(new CANNON.Vec3(it.kind === 'bar' ? 1 : 0, 0, it.kind === 'bar' ? 0 : 0)); this.held.qt = it.kind === 'bar' ? qAxis(Y3, Math.atan2(-ax.z, ax.x)) : null; }
    // zweite Hand: zur Objektmitte hin versetzt
    const side = anchor.x > 0 ? -1 : 1; this.held.anchor2.x += side * (it.kind === 'cart' ? 0.32 : 0.35);
    if (it.kind === 'cart' || it.kind === 'goal') b.angularDamping = Math.max(b.angularDamping, 0.7); else b.angularDamping = 0.85;
    if (it.kind === 'goal') { b._mask0 ??= b.collisionFilterMask; b.collisionFilterMask = b._mask0 & ~P.GROUP.PLAYER; }   // Tor kollidiert beim Tragen nicht mit dem Träger
    this.player.carried?.add(b); (it.holders ||= new Set()).add(this); it.held = true; this.sound.grab(pick.hit.point);
  }

  _sp() { return this.sport?.() || null; }
  /** Volleyball: Ball nicht greifen, sondern pritschen/schlagen */
  _bump(it) {
    const now = performance.now(); if (now < (this._bumpT || 0)) return;
    const pl = this.player, b = it.body, d = Math.hypot(b.position.x - this.camPos.x, b.position.y - this.camPos.y, b.position.z - this.camPos.z);
    if (d > 2.8) return; this._bumpT = now + 380;
    const hl = Math.hypot(this.camDir.x, this.camDir.z) || 1, high = b.position.y < 1.3;
    const sp = 7.5 + Math.hypot(pl.body.velocity.x, pl.body.velocity.z) * 0.3 + (pl.grounded ? 0 : 3);   // Sprungschlag (Schmetterball) kräftiger
    const up = pl.grounded ? (high ? 7.4 : 6.2) : 2.0 - this.camDir.y * 6;
    b.wakeUp?.(); b.velocity.set(this.camDir.x / hl * sp, up, this.camDir.z / hl * sp); b.angularVelocity.set(0, 0, 0);
    it.thrower = this.pid; it.live = true; this.onThrow?.(it); this.sound.bounce(b.position, it.ballType, 5);
  }
  _holdBall(it) {
    if (it.noPick) return;
    if (this._sp()?.noHold) { this._bump(it); this.catchUntil = 0; return; }
    if (performance.now() < (this.noGrabUntil || 0)) return;
    const b = it.body; it.holder = this;
    b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.updateMassProperties(); b.collisionResponse = false;
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
    it.held = true;
    this.held = { item: it, mode: 'ball', t0: performance.now(), needRelease: true, charge: 0, aimT: 0, steps: 0, sx: this.player.body.position.x, sz: this.player.body.position.z, hadDribble: false };
    this.sound.grab(b.position);
  }

  release(vel = null) {
    const h = this.held; if (!h) return;
    const it = h.item, b = it.body; if (it.holder === this) { it.holder = null; it.dribbling = false; }
    this.player.carried?.delete(b); it.holders?.delete(this); it.held = (it.holders?.size || 0) > 0;
    if (!it.held && b._mask0 !== undefined) b.collisionFilterMask = b._mask0;
    if (h.mode === 'ball') {
      b.type = CANNON.Body.DYNAMIC; b.mass = BALLS[it.ballType].m; b.updateMassProperties(); b.collisionResponse = true;
      if (vel) { b.velocity.copy(vel.v); b.angularVelocity.copy(vel.w); }
    } else if (h.mode === 'swing') { if (it.target < 0.16) it.target = 0; }
    else if (!it.held) b.angularDamping = h.origAngDamp;
    this.held = null; this.input.resetTouchGrab?.();
    if (h.mode === 'drag') this._afterRelease(it, h);
    this.trail.visible = this.ring.visible = this.ring2.visible = this.hitMark.visible = false;
  }

  _updateHeld(dt) {
    const h = this.held, it = h.item, inp = this.input;
    if (h.mode === 'ball') return this._updateBall(dt);

    if (h.mode === 'swing') return this._updateSwing(dt);
    this.hint = 'rotate'; this.context.grab = true; this.context.rotate = true; this.context.drop = true;
    if (this.build) { this.context.rotx = true; this.context.rotz = true; }
    if (it.fixable && !it.fixed) { this.context.fix = true; if (inp.fixPressed) { const itm = it; this.release(); this._toggleFix(itm); return; } }
    if (h.qt) this._rotateTarget(h, it, inp);
    if (it.kind === 'roll' || it.kind === 'runner') this.context.unroll = true;
    // Drehen (R / Mausrad / Button): 15° pro Rasterschritt, R = 45°
    if (inp.rotatePressed && !h.qt) h.yawTarget += inp.rotatePressed * (Math.abs(inp.rotatePressed) >= 1 ? Math.PI / 4 : Math.PI / 12);
    const b = it.body, anchorW = b.pointToWorldFrame(h.anchor, new CANNON.Vec3());
    const d = Math.hypot(anchorW.x - this.camPos.x, anchorW.y - this.camPos.y, anchorW.z - this.camPos.z);
    h.moved = Math.max(h.moved, this.camPos.distanceTo(h.startCam));
    // Hände: nebeneinander am Griffpunkt (rechte Hand rechts, linke links – keine gekreuzten Arme)
    const rightV = this.camRight.clone().setY(0).normalize();
    const hr = new V3(anchorW.x, anchorW.y, anchorW.z).addScaledVector(rightV, it.hold ?? (h.carry ? 0.3 : 0.17)), hl = new V3(anchorW.x, anchorW.y, anchorW.z).addScaledVector(rightV, -(it.hold ?? (h.carry ? 0.3 : 0.17)));
    if (it.hold === 0) { hr.y += 0.1; hl.y -= 0.12; }   // Stange: Hände übereinander
    this.hands = { right: { pos: hr, weight: 1, grip: 0 }, left: { pos: hl, weight: 1, grip: 0 } };
    // Gewicht bremst den Spieler
    this.player.speedScale = clamp(1 - (b.mass + this._stackMass(it)) / (360 * Math.max(1, it.holders?.size || 1)), 0.5, 1);
    this.sound.setDrag(0, null);

    const released = inp.actionUp || (!inp.actionHeld && !inp.isTouch) || inp.dropPressed;
    if (inp.unrollPressed && (it.kind === 'roll')) { this.release(); this.unroll(it); return; }
    if (d > PLAYER.reach + 1.6) { this.release(); this.toast('Zu weit weg – losgelassen'); return; }
    if (released) {
      const tap = performance.now() - h.t0 < 260 && h.moved < 0.2 && !inp.dropPressed;
      this.release();
      if (tap && it.kind === 'roll') this.unroll(it);
      else if (tap && it.kind === 'runner') this.reroll(it, anchorW);
    }
  }
  _stackMass(it) { return 0; }

  /** Pro Physik-Substep: Federkraft am Griffpunkt Richtung Zielpunkt vor der Kamera */
  _applyHold() {
    const h = this.held; if (!h || h.mode !== 'drag') return;
    const it = h.item, b = it.body; b.wakeUp?.();
    const lift = TWO_CARRY.has(it.kind) && it.kind !== 'cart' && (it.holders?.size || 0) >= 2;   // zu zweit wird angehoben
    const aw = b.pointToWorldFrame(h.anchor, this._tmp);
    const t = new V3().copy(this.camPos).addScaledVector(this.camDir, h.dist);
    if (h.carry) { const fl = Math.hypot(this.camDir.x, this.camDir.z) || 1; t.set(this.camPos.x + this.camDir.x / fl * h.dist, this.camPos.y - 0.62, this.camPos.z + this.camDir.z / fl * h.dist); }
    else if (it.kind === 'post') t.y = 1.3;
    else if (lift) t.y = h.holdY + 0.35;
    else if (h.horizontal) t.y = h.holdY; else t.y = clamp(t.y, 0.1, it.kind === 'bar' || it.kind === 'netroll' ? 2.6 : 1.5);
    const err = new CANNON.Vec3(t.x - aw.x, t.y - aw.y, t.z - aw.z);
    const m = b.mass, Kp = clamp(m, 10, 40) * 60, Kd = Math.min(1.8 * Math.sqrt(Kp * m), 240);
    const v = b.getVelocityAtWorldPoint(aw, new CANNON.Vec3());
    const cv = this.player.body.velocity; if (cv) { v.x -= cv.x; v.z -= cv.z; }   // Dämpfung relativ zum Träger (sonst bremst sie schweres Tragegut)
    const F = new CANNON.Vec3(err.x * Kp - v.x * Kd, err.y * Kp - v.y * Kd, err.z * Kp - v.z * Kd);
    const maxF = it.kind === 'cart' ? 1100 : 750;
    if (h.horizontal && !lift) {
      // Schleifen: Gewicht wird zum Teil mitgetragen, damit die Reibung das Tragegut nicht festhält (Wagen rollen ohnehin)
      const fh = Math.hypot(F.x, F.z); if (fh > maxF) { F.x *= maxF / fh; F.z *= maxF / fh; }
      F.y = it.casters ? 0 : m * 9.82 * 0.88 / Math.max(1, it.holders?.size || 1);
    } else { const fl = F.length(); if (fl > maxF) F.scale(maxF / fl, F); }
    b.applyForce(F, aw.vsub(b.position, new CANNON.Vec3()));
    // Gier stabilisieren (Platzieren von Matten, Kästen, Läufern, Toren)
    if (h.qt) this._orientTorque(b, h.qt);
    else if (LIGHT_KINDS.has(it.kind)) {
      const f = new CANNON.Vec3(0, 0, 1); b.quaternion.vmult(f, f);
      const yaw = Math.atan2(f.x, f.z), e = wrap(h.yawTarget - yaw);
      const I = Math.max(b.inertia.y, 1);
      b.torque.y += clamp(I * (22 * e - 7 * b.angularVelocity.y), -400, 400);
    }
  }

  /** Drehmoment Richtung Ziel-Orientierung (Weltachsen), gedämpft */
  _orientTorque(b, qt, kp = 34, kd = 9) {
    const e = qt.mult(b.quaternion.inverse());
    let w = e.w, x = e.x, y = e.y, z = e.z; if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
    const sn = Math.hypot(x, y, z), ang = 2 * Math.atan2(sn, w), k = sn > 1e-6 ? 1 / sn : 0;
    const av = b.angularVelocity, q = b.quaternion;
    // gewünschte Winkelbeschleunigung (Welt) -> lokal -> mit Hauptträgheit skalieren -> zurück
    const al = q.inverse().vmult(new CANNON.Vec3(kp * ang * x * k - kd * av.x, kp * ang * y * k - kd * av.y, kp * ang * z * k - kd * av.z));
    const tl = q.vmult(new CANNON.Vec3(al.x * b.inertia.x, al.y * b.inertia.y, al.z * b.inertia.z));
    let tx = tl.x, ty = tl.y, tz = tl.z;
    const m = Math.hypot(tx, ty, tz), cap = 1400; if (m > cap) { tx *= cap / m; ty *= cap / m; tz *= cap / m; }
    b.torque.x += tx; b.torque.y += ty; b.torque.z += tz;
  }
  /** R/T/V: Zielorientierung der gehaltenen Teile drehen (Baumodus: exakt 90°) */
  _rotateTarget(h, it, inp) {
    const step = this.build ? Math.PI / 2 : Math.PI / 4;
    const snapAx = (v) => (Math.abs(v.x) > Math.abs(v.z) ? new V3(Math.sign(v.x), 0, 0) : new V3(0, 0, Math.sign(v.z) || 1));
    const apply = (axis, n) => { h.qt = qAxis(axis, step * n).mult(h.qt); if (this.build) h.qt = snapQuat(h.qt); };
    if (inp.rotatePressed) apply(Y3, Math.sign(inp.rotatePressed) * (Math.abs(inp.rotatePressed) >= 0.99 || this.build ? 1 : 0.34));
    if (this.build && it.kind !== 'post') {
      const right = snapAx(this.camRight.clone().setY(0)), fwd = snapAx(this.camDir.clone().setY(0));
      if (inp.rotXPressed) apply(right, Math.sign(inp.rotXPressed));
      if (inp.rotZPressed) apply(fwd, Math.sign(inp.rotZPressed));
    }
  }
  _toggleFix(it) {
    const ex = this.extras;
    if (!it.fixable) return;
    if (!it.fixed && it.floorFix) { // Tore: nur am Boden stehend, werden genau aufgerichtet
      if (it.mount) { this.toast('Erst das Tor vom Wagen nehmen'); return; }
      const b = it.body, up = b.quaternion.vmult(new CANNON.Vec3(0, 1, 0)), f = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1)), y0 = it.kind === 'goal' ? 0 : 0.4;
      if (up.y < 0.9 || b.position.y > y0 + 0.25) { this.toast('Das Tor muss auf dem Boden stehen'); return; }
      b.quaternion.setFromEuler(0, Math.atan2(f.x, f.z), 0); b.position.y = y0 + 0.002;
    }
    if (it.fixed) { it.fixed = false; setStatic(it.body, false); this.toast('Gelöst'); this.sound.grab(it.body.position); }
    else {
      if (it.mount) ex.unmount(it);
      setStatic(it.body, true); it.fixed = true; this.toast('Fest montiert'); this.sound.metal?.(it.body.position, 3);
    }
  }
  _loosen(it) {
    const ex = this.extras;
    if (it.kind === 'ttable') { if (!it.open && it.body.position.z < -11) { this.toast('Erst in die Halle ziehen, dann aufklappen'); return; } ex.toggleTable(it); return; }
    if (it.kind === 'bigbox') { if (it.fixed) { this.toast('Erst mit Q lösen'); return; } ex.loosenBigBox(it); }
    else ex.tightenBigBox(it);
  }
  /** Nach dem Loslassen: einrasten (Baumodus-Raster, Bodenhülse, Reck, Netz, Wagen-Halterung) */
  _afterRelease(it, h) {
    const ex = this.extras, b = it.body;
    if (this.build && (it.gear || BUILD_KINDS.has(it.kind)) && !it.casters && h.qt) {
      b.quaternion.copy(snapQuat(b.quaternion)); b.position.x = Math.round(b.position.x * 20) / 20; b.position.z = Math.round(b.position.z * 20) / 20;
      b.angularVelocity.set(0, 0, 0); b.velocity.set(0, 0, 0);
    }
    if (it.kind === 'post') {
      const up = b.quaternion.vmult(new CANNON.Vec3(0, 1, 0)), bot = { x: b.position.x - up.x * 1.275, y: b.position.y - up.y * 1.275, z: b.position.z - up.z * 1.275 };
      const sk = ex.nearestSocket(bot.x, bot.z, 0.45);
      if (sk && up.y > 0.8 && bot.y < 1.1) ex.fixPost(it, sk);
    } else if (it.kind === 'bar') ex.tryMountBar(it);
    else if (it.kind === 'netroll') ex.tryNetRelease(it);
    else if (it.kind === 'goal' || it.kind === 'bigmat') ex.tryMount(it);
  }
  _updateSwing(dt) {
    const h = this.held, it = h.item, inp = this.input, ex = this.extras;
    this.hint = 'rotate'; this.context.grab = true; this.context.drop = true;
    const t = new V3().copy(this.camPos).addScaledVector(this.camDir, h.dist);
    it.target = clamp(h.ang0 + (ex.swingAngleFromPoint(it, t.x, t.z) - h.phi0), 0, 2.7);
    const aw = it.body.pointToWorldFrame(h.anchor, new CANNON.Vec3());
    const rightV = this.camRight.clone().setY(0).normalize();
    this.hands = { right: { pos: new V3(aw.x, aw.y, aw.z).addScaledVector(rightV, 0.12), weight: 1, grip: 0 }, left: { pos: new V3(aw.x, aw.y - 0.1, aw.z).addScaledVector(rightV, -0.12), weight: 1, grip: 0 } };
    h.moved = Math.max(h.moved, this.camPos.distanceTo(h.startCam));
    const d = Math.hypot(aw.x - this.camPos.x, aw.y - this.camPos.y, aw.z - this.camPos.z);
    if (inp.actionUp || (!inp.actionHeld && !inp.isTouch) || inp.dropPressed || d > PLAYER.reach + 1.8) this.release();
  }

  // ------------------------------------------------------------------ Dunking
  _dunkHoop() {
    const px = this.player.body.position.x, pz = this.player.body.position.z, fx = this.camDir.x, fz = this.camDir.z, fl = Math.hypot(fx, fz) || 1;
    let best = null, bd = 1e9;
    for (const h of this.extras?.hoops || []) {
      const dx = h.x - px, dz = h.z - pz, d = Math.hypot(dx, dz); if (d < 1.2 || d > 4.8 || (dx * fx + dz * fz) / (d * fl) < 0.6 || this.player.feetY > 0.6) continue;
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }
  _dunkBall() {
    const gy = this.player.gym, h = this.held, it = h.item, b = it.body, u = gy.t / gy.dur;
    h.charge = 1; this.aiming = false;
    if (gy.ballPos) b.position.set(gy.ballPos.x, gy.ballPos.y, gy.ballPos.z); b.velocity.set(0, 0, 0); b.quaternion.set(0, 0, 0, 1);
    if (u >= 0.56 && !gy.dropped) {
      gy.dropped = true; const hh = gy.hoop; b.position.set(hh.x, hh.y + 0.24, hh.z);
      this.release({ v: new CANNON.Vec3(0, -3.5, 0), w: new CANNON.Vec3(0, 0, 0) });
      it.thrower = this.pid; it.live = true; this.onThrow?.(it); this.sound.throwBall(b.position);
    }
  }

  // ------------------------------------------------------------------ Ball halten, zielen, werfen
  _handPos(aimK) {
    const idle = new V3().copy(this.camPos).addScaledVector(this.camRight, 0.24).addScaledVector(this.camDir, 0.5).addScaledVector(this.camUp, -0.34);
    const aim = new V3().copy(this.camPos).addScaledVector(this.camRight, 0.3).addScaledVector(this.camDir, 0.36).addScaledVector(this.camUp, -0.14);
    return idle.lerp(aim, aimK);
  }
  _updateBall(dt) {
    const h = this.held, it = h.item, b = it.body, inp = this.input;
    this.hint = 'throw'; this.context.throw = true; this.context.drop = true;
    if (h.needRelease && !inp.actionHeld) h.needRelease = false;
    const aimInput = inp.aimHeld || (!h.needRelease && inp.actionHeld);
    this.aiming = aimInput;
    this.context.dribble = true;
    if (inp.dribblePressed) { h.dribble = !h.dribble; h.dph = 0; h.dnext = 0; if (h.dribble) this.toast?.('Prellen – Q / Button zum Beenden'); }
    if (aimInput) h.dribble = false;
    const sp = this._sp();
    if (sp && sp.steps) {
      if (inp.dribblePressed && !h.dribble && h.hadDribble) { this._violation('Doppelt gespielt!'); return; }   // Prellen beendet und wieder begonnen
      if (h.dribble) { h.hadDribble = true; h.steps = 0; h.sx = this.player.body.position.x; h.sz = this.player.body.position.z; }
      else {
        const px = this.player.body.position.x, pz = this.player.body.position.z, mv = Math.hypot(px - h.sx, pz - h.sz);
        if (mv > 0.8) { h.steps++; h.sx = px; h.sz = pz; if (h.steps === sp.steps) this.toast?.(`Letzter Schritt! (${sp.steps} erlaubt)`); }
        if (h.steps > sp.steps) { this._violation('Schritte!'); return; }
      }
    }
    it.dribbling = !!h.dribble;
    if (aimInput) h.charge = Math.min(1, h.charge + dt / 1.05); else if (h.charge > 0 && !aimInput) { this._throw(); return; }
    const k = clamp(h.charge * 3, 0, 1);
    const pos = this._handPos(k);
    const rr = BALLS[it.ballType].r; if (rr > 0.2) pos.addScaledVector(this.camDir, rr).addScaledVector(this.camUp, -rr * 0.9).addScaledVector(this.camRight, -0.24);
    if (h.dribble) {
      // Prellen: Ball pendelt zwischen Hand und Boden (Periode ~0.55 s), leicht vor dem Körper
      const sp = Math.hypot(this.player.body.velocity.x, this.player.body.velocity.z);
      const per = 0.56 - Math.min(0.1, sp * 0.02);
      h.dph = (h.dph || 0) + dt / per;
      const ph = h.dph % 1, a = Math.abs(Math.sin(ph * Math.PI));   // 0 = Boden, 1 = Hand
      const hy = pos.y, bottom = rr;
      const fwd = new V3(this.camDir.x, 0, this.camDir.z).normalize();
      const side = new V3(this.camRight.x, 0, this.camRight.z).normalize();
      const px = this.camPos.x + fwd.x * 0.62 + side.x * 0.3 + this.player.body.velocity.x * 0.03, pz = this.camPos.z + fwd.z * 0.62 + side.z * 0.3 + this.player.body.velocity.z * 0.03;
      const yy = bottom + (hy - bottom) * (1 - (1 - a) * (1 - a));
      pos.set(px, Math.max(bottom, yy), pz);
      const cyc = Math.floor(h.dph);
      if (cyc !== h.dlast) { h.dlast = cyc; if (cyc > 0) this.sound.bounce(new V3(px, 0, pz), it.ballType, 3.5); }
      this.context.drop = true;
    }
    b.position.set(pos.x, pos.y, pos.z); b.velocity.set(0, 0, 0);
    b.quaternion.set(0, 0, 0, 1);
    if (inp.dropPressed) { this.release({ v: new CANNON.Vec3(this.player.body.velocity.x, 0, this.player.body.velocity.z), w: new CANNON.Vec3(0, 0, 0) }); return; }
    const r = BALLS[it.ballType].r;
    // Hand IK: Hand hält den Ball von unten/hinten
    const handP = pos.clone().addScaledVector(this.camUp, -r * 0.6).addScaledVector(this.camDir, -r * 0.3);
    this.hands = { right: { pos: handP, weight: 1, grip: 0.3 },
      left: { pos: pos.clone().addScaledVector(this.camRight, -r * 1.3).addScaledVector(this.camDir, -0.02).addScaledVector(this.camUp, -r * 0.2), weight: aimInput ? 0 : 1 } };
    if (aimInput) { this._preview(it, h.charge); } else this.trail.visible = this.ring.visible = this.ring2.visible = this.hitMark.visible = false;
  }
  _violation(msg) {
    const h = this.held; if (!h) return; this.toast?.(msg); this.noGrabUntil = performance.now() + 2200;
    this.release({ v: new CANNON.Vec3(0, 0.5, 0), w: new CANNON.Vec3(0, 0, 0) }); this.onViolation?.(msg);
  }
  /** Gegner schlägt dem Prellenden den Ball weg */
  stolenBy(thief, it) {
    if (!this.held || this.held.item !== it) return;
    const b = it.body, dx = b.position.x - thief.camPos.x, dz = b.position.z - thief.camPos.z, d = Math.hypot(dx, dz) || 1;
    this.noGrabUntil = performance.now() + 1200; this.toast?.('Ball weggeschlagen!');
    this.release({ v: new CANNON.Vec3(dx / d * 3.5, 2.5, dz / d * 3.5), w: new CANNON.Vec3(0, 0, 0) });
  }
  _trySteal(inp) {
    const sp = this._sp(); if (!sp?.steal || !(inp.actionDown || inp.kickPressed) || this.held) return false;
    const fx = this.camDir.x, fz = this.camDir.z, fl = Math.hypot(fx, fz) || 1;
    for (const it of this.equip.items) {
      if (it.kind !== 'ball' || !it.dribbling || !it.holder || it.holder === this) continue;
      const p = it.body.position, dx = p.x - this.camPos.x, dz = p.z - this.camPos.z, d = Math.hypot(dx, dz);
      if (d > 1.6 || p.y > 1.15 || (dx * fx + dz * fl * 0 + dz * fz) / (d * fl) < 0.2) continue;
      it.holder.stolenBy(this, it); this.sound.grab(p); return true;
    }
    return false;
  }
  _launch(it, charge) {
    const r = BALLS[it.ballType].r;
    const scale = { handball: 1, volleyball: 1.02, basketball: 0.94, football: 1.06 }[it.ballType] ?? BALLS[it.ballType].pow ?? 1;
    const speed = (4.5 + 15 * Math.max(charge, 0.12)) * scale;
    const origin = new V3().copy(this.camPos).addScaledVector(this.camDir, 0.34).addScaledVector(this.camRight, 0.17).addScaledVector(this.camUp, -0.1);
    const dir = new V3().copy(this.camDir).addScaledVector(this.camUp, 0.09).normalize();
    const pv = this.player.body.velocity;
    const vel = new V3().copy(dir).multiplyScalar(speed); vel.x += pv.x * 0.6; vel.z += pv.z * 0.6;
    return { origin, vel, speed, dir };
  }
  _preview(it, charge) {
    const { origin, vel } = this._launch(it, charge);
    const r = BALLS[it.ballType].r, rest = BALLS[it.ballType].rest;
    const pos = origin.clone(), v = vel.clone(), prev = new V3(); const arr = this.trail.geometry.attributes.position.array;
    let n = 0, bounces = 0, hit = null, hit2 = null, t = 0, first = null, score = -1, assisted = false; const h = 1 / 40;
    const from = new CANNON.Vec3(), to = new CANNON.Vec3(), res = new CANNON.RaycastResult(), hoops = this.extras?.hoops || [];
    const note = (p, nrm) => { if (!first) first = { p: p.clone(), n: nrm.clone() }; };
    const rimHit = (q, hs) => {   // Ringkante (18 Kugeln) – wie die echte Physik
      for (const hp of hoops) {
        if (Math.abs(pos.y - hp.y) > 0.4 || Math.hypot(pos.x - hp.x, pos.z - hp.z) > hp.r + 0.4) continue;
        let bk = -1, bd = 1e9;
        for (let k = 0; k < 18; k++) {
          const a = k / 18 * Math.PI * 2, d = Math.hypot(pos.x - (hp.x + Math.cos(a) * hp.r), pos.y - hp.y, pos.z - (hp.z + Math.sin(a) * hp.r)); if (d < bd) { bd = d; bk = k; }
        }
        const R = r + 0.03; if (bd >= R || bd < 1e-4) continue;
        const a = bk / 18 * Math.PI * 2, sx = hp.x + Math.cos(a) * hp.r, sz = hp.z + Math.sin(a) * hp.r;
        const nx = (pos.x - sx) / bd, ny = (pos.y - hp.y) / bd, nz = (pos.z - sz) / bd; pos.set(sx + nx * R, hp.y + ny * R, sz + nz * R);
        const vn = v.x * nx + v.y * ny + v.z * nz; if (vn < 0) { const f = 1.3 * vn; v.x -= f * nx; v.y -= f * ny; v.z -= f * nz; }
        note(new V3(sx, hp.y, sz), new V3(nx, ny, nz)); bounces++;
      }
    };
    let done = false;
    while (n < this.NPTS && t < 4 && !done) {
      let near = false; for (const hp of hoops) if (Math.hypot(pos.x - hp.x, pos.z - hp.z) < 1.6 && Math.abs(pos.y - hp.y) < 1.2) near = true;
      const ns = near ? 4 : 1, hs = h / ns;
      for (let sub = 0; sub < ns && !done; sub++) {
        prev.copy(pos); if (!it?.big && this.extras?.assist?.(pos, v, hs)) assisted = true; v.y -= 9.82 * hs; v.multiplyScalar(Math.pow(0.98, hs)); pos.addScaledVector(v, hs); t += hs;
        if (score < 0) for (let k = 0; k < hoops.length; k++) { const q = hoops[k]; if (prev.y > q.y && pos.y <= q.y && Math.hypot(pos.x - q.x, pos.z - q.z) < q.r - r * 0.5) score = k; }
        rimHit();
        // Kollision mit Brett, Wänden, Matten, Kästen … (Strahl über den Schritt)
        const sp = v.length() || 1, ex = pos.x + v.x / sp * r, ey = pos.y + v.y / sp * r, ez = pos.z + v.z / sp * r;
        from.set(prev.x, prev.y, prev.z); to.set(ex, ey, ez); res.reset();
        this.world.raycastClosest(from, to, { collisionFilterMask: P.GROUP.DYN | P.GROUP.LOW, skipBackfaces: true }, res);
        if (res.hasHit && res.body !== it.body) {
          const nw = new V3(res.hitNormalWorld.x, res.hitNormalWorld.y, res.hitNormalWorld.z), hp = new V3(res.hitPointWorld.x, res.hitPointWorld.y, res.hitPointWorld.z);
          note(hp, nw); pos.copy(hp).addScaledVector(nw, r + 0.002);
          const vn = v.dot(nw); if (vn < 0) { v.addScaledVector(nw, -(1 + rest * 0.8) * vn); v.multiplyScalar(0.9); }
          if (++bounces > 5) { done = true; break; }
        }
        if (pos.y <= r) {
          pos.y = r; if (!hit) hit = pos.clone(); else if (!hit2) hit2 = pos.clone(); note(pos, new V3(0, 1, 0));
          if (bounces++ > 4) { done = true; break; } v.y = -v.y * rest * 0.95; v.x *= 0.85; v.z *= 0.85; if (v.y < 0.7) { done = true; break; }
        }
        const hx = HALL.L / 2 - r, hz = HALL.W / 2 - r;
        if (Math.abs(pos.x) > hx) { note(pos, new V3(-Math.sign(pos.x), 0, 0)); pos.x = Math.sign(pos.x) * hx; v.x *= -0.6; }
        if (pos.z > hz) { note(pos, new V3(0, 0, -1)); pos.z = hz; v.z *= -0.6; }
        if (pos.y > HALL.H - r) { note(pos, new V3(0, -1, 0)); pos.y = HALL.H - r; v.y = -Math.abs(v.y) * 0.5; }
      }
      arr[n * 3] = pos.x; arr[n * 3 + 1] = pos.y; arr[n * 3 + 2] = pos.z; n++;
    }
    for (let i = n; i < this.NPTS; i++) { arr[i * 3] = pos.x; arr[i * 3 + 1] = pos.y; arr[i * 3 + 2] = pos.z; }
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.setDrawRange(0, n);
    this.trail.visible = true;
    if (hit) { this.ring.position.set(hit.x, 0.012, hit.z); this.ring.visible = true; } else this.ring.visible = false;
    if (hit2) { this.ring2.position.set(hit2.x, 0.012, hit2.z); this.ring2.visible = true; } else this.ring2.visible = false;
    // erste Kollision rot markieren, Treffer in den Korb: Ring grün
    this.mark = first; this.scoreIdx = score; this.assisted = assisted; this.trail.material.color.set(assisted ? 0x7dffa0 : 0xffffff);
    if (first) { this.hitMark.position.copy(first.p).addScaledVector(first.n, 0.01); this.hitMark.lookAt(first.p.clone().add(first.n)); this.hitMark.visible = true; } else this.hitMark.visible = false;
    if (score >= 0) this.extras?.hoopAim?.(score);
  }
  /** Wurf-Nachschwung: Wurfarm schwingt nach vorn und unten (auch für andere Spieler sichtbar, da die Handpositionen übertragen werden) */
  _throwHands(dt) {
    const a = this.throwAnim; a.t += dt; const u = a.t / 0.5; if (u >= 1) { this.throwAnim = null; return; }
    const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const c = this.camPos, d = this.camDir, r = this.camRight, up = this.camUp, k = a.k;
    const at = (f, rr, uu) => new V3().copy(c).addScaledVector(d, f).addScaledVector(r, rr).addScaledVector(up, uu);
    const p0 = a.start, p1 = at(0.62 + 0.2 * k, 0.12, 0.0), p2 = at(0.4, 0.2, -0.46);
    const pos = u < 0.28 ? p0.clone().lerp(p1, 1 - Math.pow(1 - u / 0.28, 2)) : p1.clone().lerp(p2, sm((u - 0.28) / 0.72));
    const w = 1 - sm((u - 0.72) / 0.28);
    this.hands = { right: { pos, weight: w, grip: 0.1 }, left: { pos: at(0.38, -0.22, -0.32), weight: 0.5 * w } };
  }
  _throw() {
    const h = this.held, it = h.item; this.throwAnim = { t: 0, k: clamp(h.charge, 0, 1), start: this._handPos(1) };
    const { origin, vel, speed, dir } = this._launch(it, h.charge);
    const up = new V3(0, 1, 0), axis = new V3().crossVectors(dir, up).normalize();   // Rückdrall
    const w = axis.multiplyScalar(speed * 1.6).add(new V3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6));
    it.body.position.set(origin.x, origin.y, origin.z);
    this.release({ v: new CANNON.Vec3(vel.x, vel.y, vel.z), w: new CANNON.Vec3(w.x, w.y, w.z) });
    it.thrower = this.pid; it.live = true; this.onThrow?.(it);
    this.sound.throwBall(origin);
  }

  // ------------------------------------------------------------------ Bodenläufer
  _freeDistance(start, dir, max = 6) {
    const inside = (x, z) => (Math.abs(x) < HALL.L / 2 - 0.5 && z > -11.7 && z < HALL.W / 2 - 0.5) ||
      HALL.garageX.some(gx => Math.abs(x - gx) < HALL.garageW / 2 - 0.4 && z < -11.6 && z > -(12.4 + HALL.garageDepth) + 0.3);
    let d = 0; while (d < max && inside(start.x + dir.x * (d + 0.25), start.z + dir.z * (d + 0.25))) d += 0.25; return d;
  }
  unroll(roll) {
    const b = roll.body, start = new V3(b.position.x, 0, b.position.z);
    const dir = new V3(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    // Ausrollen immer vom Spieler weg, beginnend an der Rolle
    const len = Math.min(6, this._freeDistance(start, dir));
    if (len < 2) { this.toast('Hier ist nicht genug Platz zum Ausrollen'); return; }
    this.equip.remove(roll);
    this._startRunnerAnim({ start, dir, len, p: 0, speed: 1 / 1.5, mode: 'unroll' });
    this.sound.roll(start);
  }
  reroll(runner, nearPoint) {
    const b = runner.body, q = b.quaternion, f = new CANNON.Vec3(0, 0, 1); q.vmult(f, f);
    const len = runner.len, c = new V3(b.position.x, 0, b.position.z), axis = new V3(f.x, 0, f.z).normalize();
    const e1 = c.clone().addScaledVector(axis, -len / 2), e2 = c.clone().addScaledVector(axis, len / 2);
    const pp = this.camPos; const near = e1.distanceTo(new V3(pp.x, 0, pp.z)) < e2.distanceTo(new V3(pp.x, 0, pp.z)) ? e1 : e2, far = near === e1 ? e2 : e1;
    const dir = far.clone().sub(near).normalize();
    this.equip.remove(runner);
    this._startRunnerAnim({ start: near, dir, len, p: 1, speed: -1 / 1.5, mode: 'reroll' });
    this.sound.roll(near);
  }
  _startRunnerAnim(a) {
    const vis = this.equip.runnerVisual(a.len); const flat = vis.children[0];
    flat.position.z = a.len / 2; // Ursprung am Anfang
    const g = new THREE.Group(); g.add(vis); g.position.copy(a.start); g.position.y = 0.0175;
    g.rotation.y = Math.atan2(a.dir.x, a.dir.z);
    this.scene.add(g);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(P.ROLL.r, P.ROLL.r, 1.5, 24), this.equip.mats.rollSide ||= new THREE.MeshStandardMaterial({ color: 0x1d3f8f, roughness: 0.9 }));
    cyl.castShadow = true; this.scene.add(cyl);
    Object.assign(a, { group: g, flat, cyl, spin: 0 });
    this.anims.push(a);
  }
  _updateAnims(dt) {
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.p = clamp(a.p + a.speed * dt, 0, 1);
      // Rollenkopf bewegt sich, Fläche wächst/schrumpft
      a.flat.scale.z = Math.max(a.p, 0.001); a.flat.position.z = a.len * a.p / 2;
      a.flat.parent.scale.set(1, 1, 1);
      const head = new V3().copy(a.start).addScaledVector(a.dir, a.p * a.len);
      const axis = new V3(a.dir.z, 0, -a.dir.x);
      a.cyl.position.set(head.x, P.ROLL.r, head.z);
      a.cyl.quaternion.setFromUnitVectors(new V3(0, 1, 0), axis);
      a.spin += (a.speed * dt) * a.len / P.ROLL.r; a.cyl.rotateY(-a.spin);
      if ((a.speed > 0 && a.p >= 1) || (a.speed < 0 && a.p <= 0)) {
        this.scene.remove(a.group); this.scene.remove(a.cyl); a.cyl.geometry.dispose();
        if (a.mode === 'unroll') {
          const c = new V3().copy(a.start).addScaledVector(a.dir, a.len / 2);
          this.equip.makeRunner({ x: c.x, y: 0.0185, z: c.z }, Math.atan2(a.dir.x, a.dir.z), a.len);
        } else {
          this.equip.makeRoll({ x: a.start.x, y: P.ROLL.r + 0.01, z: a.start.z }, Math.atan2(a.dir.x, a.dir.z));
        }
        this.sound.matThud(a.start, 1.5);
        this.anims.splice(i, 1);
      }
    }
  }
}
