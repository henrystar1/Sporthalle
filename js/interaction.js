// Interaktion: Greifen/Ziehen (Federkraft am Griffpunkt), Drehen, Bälle werfen mit Flugbahn, Tore, Bodenläufer aus-/aufrollen
import * as THREE from 'three';
import * as P from './phys-defs.js';
import { HALL, PLAYER, BALLS } from './config.js';

const { CANNON } = P;
const V3 = THREE.Vector3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const LIGHT_KINDS = new Set(['mat', 'roll', 'runner', 'boxpart', 'goal']);   // Gier wird beim Halten stabilisiert

export class Interaction {
  constructor({ scene, camera, world, equip, hall, player, sound, input, toast }) {
    Object.assign(this, { scene, camera, world, equip, hall, player, sound, input });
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

    world.addEventListener('preStep', () => this._applyHold());
  }

  // ------------------------------------------------------------------ Hilfen
  _camera() {
    this.camera.getWorldPosition(this.camPos); this.camera.getWorldDirection(this.camDir);
    this.camRight.set(1, 0, 0).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion()));
    this.camUp.set(0, 1, 0).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion()));
  }
  _pick() {
    this._camera();
    const targets = [];
    for (const it of this.equip.items) if (!it.held) targets.push(it.mesh);
    for (const d of this.hall.doors) targets.push(d.group);
    this.rc.set(this.camPos, this.camDir); this.rc.far = PLAYER.reach + 0.8;
    const hits = this.rc.intersectObjects(targets, true).filter(h => h.object.isMesh && (h.object.visible));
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
    this.context = {}; this.hint = 'dot';
    this.player.speedScale = 1;
    this.hands = {};

    if (this.player.gym) { if (this.held) this.release(); }
    else if (this.held) this._updateHeld(dt); else this._updateFree(dt);
    this._updateAnims(dt);
    // Tor
    for (const d of this.hall.doors) this.sound.setMotor(d.index, d.moving, new V3(d.x, 3, -12.4), 0.9 + (d.target > d.t ? 0.1 : 0));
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
      if (inp.unrollPressed && it.kind === 'roll') this.unroll(it);
      else if (inp.unrollPressed && it.kind === 'runner') this.reroll(it, pick.hit.point);
      else if (inp.actionDown) this.grab(pick);
    }
    if (!this.held && onSoft && !this.player.gym) this.context.gym = true;
    if (!this.held) { this.input.resetTouchGrab?.(); this.trail.visible = this.ring.visible = this.ring2.visible = false; }
  }

  // ------------------------------------------------------------------ Greifen
  grab(pick) {
    const it = pick.item, b = it.body, inp = this.input;
    if (it.kind === 'ball') { this._holdBall(it); return; }
    // Griffpunkt in Körperkoordinaten
    const anchor = new CANNON.Vec3(); b.pointToLocalFrame(new CANNON.Vec3(pick.hit.point.x, pick.hit.point.y, pick.hit.point.z), anchor);
    let horizontal = false;
    if (it.kind === 'cart') {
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
      anchor2: anchor.clone(), moved: 0,
    };
    // zweite Hand: zur Objektmitte hin versetzt
    const side = anchor.x > 0 ? -1 : 1; this.held.anchor2.x += side * (it.kind === 'cart' ? 0.32 : 0.35);
    if (it.kind === 'cart' || it.kind === 'goal') b.angularDamping = Math.max(b.angularDamping, 0.7); else b.angularDamping = 0.85;
    it.held = true; this.sound.grab(pick.hit.point);
  }

  _holdBall(it) {
    const b = it.body;
    b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.updateMassProperties(); b.collisionResponse = false;
    b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0);
    it.held = true;
    this.held = { item: it, mode: 'ball', t0: performance.now(), needRelease: true, charge: 0, aimT: 0 };
    this.sound.grab(b.position);
  }

  release(vel = null) {
    const h = this.held; if (!h) return;
    const it = h.item, b = it.body;
    it.held = false;
    if (h.mode === 'ball') {
      b.type = CANNON.Body.DYNAMIC; b.mass = BALLS[it.ballType].m; b.updateMassProperties(); b.collisionResponse = true;
      if (vel) { b.velocity.copy(vel.v); b.angularVelocity.copy(vel.w); }
    } else b.angularDamping = h.origAngDamp;
    this.held = null; this.input.resetTouchGrab?.();
    this.trail.visible = this.ring.visible = this.ring2.visible = false;
  }

  _updateHeld(dt) {
    const h = this.held, it = h.item, inp = this.input;
    if (h.mode === 'ball') return this._updateBall(dt);

    this.hint = 'rotate'; this.context.grab = true; this.context.rotate = true; this.context.drop = true;
    if (it.kind === 'roll' || it.kind === 'runner') this.context.unroll = true;
    // Drehen (R / Mausrad / Button): 15° pro Rasterschritt, R = 45°
    if (inp.rotatePressed) h.yawTarget += inp.rotatePressed * (Math.abs(inp.rotatePressed) >= 1 ? Math.PI / 4 : Math.PI / 12);
    const b = it.body, anchorW = b.pointToWorldFrame(h.anchor, new CANNON.Vec3());
    const d = Math.hypot(anchorW.x - this.camPos.x, anchorW.y - this.camPos.y, anchorW.z - this.camPos.z);
    h.moved = Math.max(h.moved, this.camPos.distanceTo(h.startCam));
    // Hände: nebeneinander am Griffpunkt (rechte Hand rechts, linke links – keine gekreuzten Arme)
    const rightV = this.camRight.clone().setY(0).normalize();
    const hr = new V3(anchorW.x, anchorW.y, anchorW.z).addScaledVector(rightV, 0.17), hl = new V3(anchorW.x, anchorW.y, anchorW.z).addScaledVector(rightV, -0.17);
    this.hands = { right: { pos: hr, weight: 1, grip: 0 }, left: { pos: hl, weight: 1, grip: 0 } };
    // Gewicht bremst den Spieler
    this.player.speedScale = clamp(1 - (b.mass + this._stackMass(it)) / 520, 0.5, 1);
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
    const aw = b.pointToWorldFrame(h.anchor, this._tmp);
    const t = new V3().copy(this.camPos).addScaledVector(this.camDir, h.dist);
    if (h.horizontal) t.y = h.holdY; else t.y = clamp(t.y, 0.1, 1.5);
    const err = new CANNON.Vec3(t.x - aw.x, t.y - aw.y, t.z - aw.z);
    const m = b.mass, Kp = clamp(m, 10, 40) * 60, Kd = 1.8 * Math.sqrt(Kp * m);
    const v = b.getVelocityAtWorldPoint(aw, new CANNON.Vec3());
    const F = new CANNON.Vec3(err.x * Kp - v.x * Kd, err.y * Kp - v.y * Kd, err.z * Kp - v.z * Kd);
    if (h.horizontal) F.y = 0;
    const maxF = it.kind === 'cart' ? 900 : 650, fl = F.length(); if (fl > maxF) F.scale(maxF / fl, F);
    b.applyForce(F, aw.vsub(b.position, new CANNON.Vec3()));
    // Gier stabilisieren (Platzieren von Matten, Kästen, Läufern, Toren)
    if (LIGHT_KINDS.has(it.kind)) {
      const f = new CANNON.Vec3(0, 0, 1); b.quaternion.vmult(f, f);
      const yaw = Math.atan2(f.x, f.z), e = wrap(h.yawTarget - yaw);
      const I = Math.max(b.inertia.y, 1);
      b.torque.y += clamp(I * (22 * e - 7 * b.angularVelocity.y), -400, 400);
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
    if (aimInput) h.charge = Math.min(1, h.charge + dt / 1.05); else if (h.charge > 0 && !aimInput) { this._throw(); return; }
    const k = clamp(h.charge * 3, 0, 1);
    const pos = this._handPos(k); b.position.set(pos.x, pos.y, pos.z); b.velocity.set(0, 0, 0);
    b.quaternion.set(0, 0, 0, 1);
    if (inp.dropPressed) { this.release({ v: new CANNON.Vec3(this.player.body.velocity.x, 0, this.player.body.velocity.z), w: new CANNON.Vec3(0, 0, 0) }); return; }
    const r = BALLS[it.ballType].r;
    // Hand IK: Hand hält den Ball von unten/hinten
    const handP = pos.clone().addScaledVector(this.camUp, -r * 0.6).addScaledVector(this.camDir, -r * 0.3);
    this.hands = { right: { pos: handP, weight: 1, grip: 0.3 },
      left: { pos: pos.clone().addScaledVector(this.camRight, -r * 1.3).addScaledVector(this.camDir, -0.02).addScaledVector(this.camUp, -r * 0.2), weight: aimInput ? 0 : 1 } };
    if (aimInput) { this._preview(it, h.charge); } else this.trail.visible = this.ring.visible = this.ring2.visible = false;
  }
  _launch(it, charge) {
    const r = BALLS[it.ballType].r;
    const scale = { handball: 1, volleyball: 1.02, basketball: 0.94, football: 1.06 }[it.ballType];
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
    const pos = origin.clone(), v = vel.clone(); const arr = this.trail.geometry.attributes.position.array;
    let n = 0, bounced = false, hit = null, hit2 = null, t = 0; const h = 1 / 40;
    while (n < this.NPTS && t < 4) {
      v.y -= 9.82 * h; v.multiplyScalar(Math.pow(0.98, h)); pos.addScaledVector(v, h); t += h;
      if (pos.y <= r) {
        pos.y = r; if (!hit) hit = pos.clone(); else if (!hit2) hit2 = pos.clone();
        if (bounced) break; bounced = true; v.y = -v.y * rest * 0.95; v.x *= 0.85; v.z *= 0.85; if (v.y < 0.7) break;
      }
      const hx = HALL.L / 2 - r, hz = HALL.W / 2 - r;
      if (Math.abs(pos.x) > hx) { pos.x = Math.sign(pos.x) * hx; v.x *= -0.6; }
      if (pos.z > hz) { pos.z = hz; v.z *= -0.6; }
      if (pos.y > HALL.H - r) { pos.y = HALL.H - r; v.y = -Math.abs(v.y) * 0.5; }
      if (n % 1 === 0) { arr[n * 3] = pos.x; arr[n * 3 + 1] = pos.y; arr[n * 3 + 2] = pos.z; n++; }
    }
    for (let i = n; i < this.NPTS; i++) { arr[i * 3] = pos.x; arr[i * 3 + 1] = pos.y; arr[i * 3 + 2] = pos.z; }
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.setDrawRange(0, n);
    this.trail.visible = true;
    if (hit) { this.ring.position.set(hit.x, 0.012, hit.z); this.ring.visible = true; } else this.ring.visible = false;
    if (hit2) { this.ring2.position.set(hit2.x, 0.012, hit2.z); this.ring2.visible = true; } else this.ring2.visible = false;
  }
  _throw() {
    const h = this.held, it = h.item;
    const { origin, vel, speed, dir } = this._launch(it, h.charge);
    const up = new V3(0, 1, 0), axis = new V3().crossVectors(dir, up).normalize();   // Rückdrall
    const w = axis.multiplyScalar(speed * 1.6).add(new V3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6));
    it.body.position.set(origin.x, origin.y, origin.z);
    this.release({ v: new CANNON.Vec3(vel.x, vel.y, vel.z), w: new CANNON.Vec3(w.x, w.y, w.z) });
    this.sound.throwBall(origin);
  }

  // ------------------------------------------------------------------ Bodenläufer
  _freeDistance(start, dir, max = 6) {
    const inside = (x, z) => (Math.abs(x) < HALL.L / 2 - 0.5 && z > -11.7 && z < HALL.W / 2 - 0.5) ||
      HALL.garageX.some(gx => Math.abs(x - gx) < 3.2 && z < -11.6 && z > -(12.4 + HALL.garageDepth) + 0.3);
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
