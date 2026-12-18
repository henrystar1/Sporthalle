// Spieler: Bewegung, Sprung, federnde Matten, Turnübungen, Ganzkörper-Rig mit Kamera
import * as THREE from 'three';
import { PLAYER, HALL } from './config.js';
import * as P from './phys-defs.js';
import { Avatar } from './avatar.js';

const { CANNON } = P;
const TAU = Math.PI * 2, G = 9.82;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const bump = (u, a, b, f = 0.08) => smooth((u - a) / f) * (1 - smooth((u - (b - f)) / f));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Player {
  constructor({ scene, camera, world, sound, toast }) {
    this.scene = scene; this.camera = camera; this.world = world; this.sound = sound; this.toast = toast || (() => {});
    this.body = P.playerBody(world, { x: 0, y: 0, z: 9 });
    this.yaw = 0; this.pitch = 0; this.bodyYaw = 0;
    this.feetY = 0; this.vy = 0; this.grounded = true; this.surf = null; this.onSoft = false;
    this.vel = new THREE.Vector2(); this.speed = 0;
    this.dip = 0; this.dipV = 0; this.camOffset = 0; this.bounceBoost = 0;
    this.speedScale = 1;
    this.gym = null;
    this.stepIndex = 0; this.lastSpeed = 0; this.lastDir = new THREE.Vector2();
    this.eyeBase = PLAYER.eye;

    // Rig: rig(yaw) -> pivot(Drehpunkt Hüfte) -> inner -> [avatarYaw -> avatar, camHolder -> camera]
    this.rig = new THREE.Group(); this.pivot = new THREE.Group(); this.inner = new THREE.Group();
    this.avatarYaw = new THREE.Group(); this.camHolder = new THREE.Group();
    this.pivotH = 0.93;
    this.rig.add(this.pivot); this.pivot.add(this.inner); this.pivot.position.y = this.pivotH; this.inner.position.y = -this.pivotH;
    this.avatar = new Avatar();
    this.avatarYaw.add(this.avatar.root); this.avatarYaw.position.z = 0.17;
    this.inner.add(this.avatarYaw, this.camHolder);
    this.camHolder.add(camera); this.camHolder.position.y = this.eyeBase;
    scene.add(this.rig);

    // Gravitation für den Körper selbst abschalten (Vertikalbewegung wird per Code gesteuert)
    world.addEventListener('preStep', () => {
      this.body.force.y += this.body.mass * G; this.body.velocity.y = 0; this.body.position.y = this.feetY;
    });
  }

  get position() { return this.body.position; }

  // -------------------------------------------------------------- Untergrund
  _ground(x, z, fromY) {
    const r = P.raycastDown(this.world, x, fromY, z, -0.2);
    return r ? { y: Math.max(0, r.y), body: r.body } : { y: 0, body: null };
  }

  // -------------------------------------------------------------- Update pro Frame (vor Physik)
  pre(dt, input) {
    const b = this.body;
    // Blickrichtung
    this.yaw -= input.lookDX; this.pitch = clamp(this.pitch - input.lookDY, -1.5, 1.5);
    if (this.gym) { this._gymPre(dt, input); return; }

    const ax = input.axes();
    const sprint = input.isSprinting() && ax.y > 0.2;
    const base = (sprint ? PLAYER.run : PLAYER.walk) * this.speedScale * (this.onSoft && this.grounded ? 0.88 : 1);
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    // Vorwärts = (-sin yaw, -cos yaw) bei yaw-Drehung um Y; rechts = (cos yaw, -sin yaw)
    let tx = (-s * ax.y + c * ax.x) * base, tz = (-c * ax.y - s * ax.x) * base;
    // Stufen-/Hindernisprüfung voraus: hohe Stapel blocken wie Wände
    const len = Math.hypot(tx, tz);
    if (len > 0.1) {
      const nx = tx / len, nz = tz / len;
      const ahead = this._ground(b.position.x + nx * 0.42, b.position.z + nz * 0.42, this.feetY + 1.3);
      if (ahead.y - this.feetY > PLAYER.stepMax + 0.01 && ahead.body) { tx = 0; tz = 0; }
    }
    const k = this.grounded ? Math.min(1, dt * 11) : Math.min(1, dt * 2.2);
    this.vel.x += (tx - this.vel.x) * k; this.vel.y += (tz - this.vel.y) * k;
    b.velocity.x = this.vel.x; b.velocity.z = this.vel.y;
    b.wakeUp?.();

    // Sprung
    if (input.jumpPressed || (input.jumpHeld && this.onSoft)) {
      if (this.grounded && !this.gym) {
        if (this.onSoft) { this.bounceBoost = input.jumpHeld ? Math.min(PLAYER.jumpSoftMax - PLAYER.jumpSoft, this.bounceBoost + 0.0) : 0; this.vy = PLAYER.jumpSoft + this.bounceBoost; this.dipV += 0.8; }
        else this.vy = PLAYER.jump;
        this.grounded = false; this.sound.jump(this._feetPos(), this.onSoft);
      }
    }
    if (input.gymPressed) this.startGym(input.gymPressed);
  }

  _feetPos() { return { x: this.body.position.x, y: this.feetY + 0.05, z: this.body.position.z }; }

  // -------------------------------------------------------------- Update pro Frame (nach Physik)
  post(dt, input, hands = {}) {
    const b = this.body;
    // Begrenzung: Spieler bleibt in Halle bzw. Geräteräumen
    const hx = HALL.L / 2 - 0.35, zN = -(12.4 + HALL.garageDepth) + 0.35;
    b.position.x = clamp(b.position.x, -hx, hx); b.position.z = clamp(b.position.z, zN, HALL.W / 2 - 0.35);

    // Untergrund
    const g = this._ground(b.position.x, b.position.z, this.feetY + 1.3);
    let ground = g.y;
    if (ground - this.feetY > PLAYER.stepMax + 0.05 && this.feetY > 0.05) ground = this.feetY; // mitten in Hindernis: ignorieren
    const wasGrounded = this.grounded;
    if (!this.gym || this.gym.physics) {
      if (this.grounded) {
        // folgen (Treppe hoch/runter)
        const diff = ground - this.feetY;
        if (diff > 0.001 && diff <= PLAYER.stepMax + 0.05) { this.camOffset -= diff; this.feetY = ground; }
        else if (diff < -0.001 && diff > -0.45) { this.camOffset -= diff; this.feetY = ground; }
        else if (diff <= -0.45) { this.grounded = false; }
      }
      if (!this.grounded) {
        this.vy -= G * dt; this.feetY += this.vy * dt;
        if (this.feetY + 1.75 > HALL.H - 0.45) { this.feetY = HALL.H - 0.45 - 1.75; this.vy = Math.min(0, this.vy); }
        if (this.feetY <= ground && this.vy <= 0) {
          const impact = -this.vy; this.feetY = ground; this.vy = 0; this.grounded = true;
          const soft = g.body?.userData?.surface === 'soft';
          this.dipV -= impact * (soft ? 0.55 : 0.18);
          if (impact > 1.6) this.sound.land(this._feetPos(), impact, soft);
          if (soft && impact > 2) this.bounceBoost = Math.min(PLAYER.jumpSoftMax - PLAYER.jumpSoft, this.bounceBoost + impact * 0.07); else if (!soft) this.bounceBoost = 0;
          if (soft && impact > 2.5 && input.jumpHeld) { /* nächster Sprung im selben Frame durch pre() */ }
        }
      }
    }
    this.surf = g.body; this.onSoft = this.grounded && g.body?.userData?.surface === 'soft' && Math.abs(ground - this.feetY) < 0.06;
    if (!this.onSoft && this.grounded) this.bounceBoost = 0;
    if (this.grounded && g.body === null && ground === 0) this.onSoft = false;

    // Federung der Matte: gedämpfter Feder-Schwinger für Kamerahöhe/Hüfte
    const kS = this.onSoft ? 150 : 260, cS = this.onSoft ? 9 : 24;
    const target = this.onSoft ? -0.035 : 0;
    this.dipV += (-(this.dip - target) * kS - this.dipV * cS) * dt; this.dip += this.dipV * dt; this.dip = clamp(this.dip, -0.35, 0.2);
    this.camOffset += (0 - this.camOffset) * Math.min(1, dt * 12);

    // Geschwindigkeit & Schritte
    const vx = b.velocity.x, vz = b.velocity.z; this.speed = Math.hypot(vx, vz);
    if (this.gym) this.speed = Math.min(this.speed, 3);
    if (this.grounded && this.speed > 0.4 && !this.gym) {
      const idx = Math.floor(this.avatar.phase / Math.PI);
      if (idx !== this.stepIndex) { this.stepIndex = idx; this.sound.step(this._feetPos(), { run: this.speed > 3.6, soft: this.onSoft }); }
    } else this.stepIndex = Math.floor(this.avatar.phase / Math.PI);
    // Quietschen beim abrupten Bremsen/Richtungswechsel
    const cur = new THREE.Vector2(vx, vz);
    if (this.grounded && !this.onSoft && this.lastSpeed > 3 && cur.distanceTo(this.lastDir) / Math.max(dt, 1e-3) > 28) { if (!this._sqCool || performance.now() - this._sqCool > 220) { this.sound.squeak(this._feetPos(), 0.8); this._sqCool = performance.now(); } }
    this.lastSpeed = this.speed; this.lastDir.copy(cur);

    this._applyRig(dt, input, hands);
  }

  // -------------------------------------------------------------- Rig / Kamera / Avatar
  _applyRig(dt, input, hands) {
    const b = this.body, gy = this.gym;
    let drop = 0, tuck = 0, rx = 0, rz = 0, crouch = 0, lean = 0, airborne = this.grounded ? 0 : clamp(Math.abs(this.vy) < 1.2 && !this.gym ? 1 : 0.8, 0, 1);
    let pitchAdd = 0, pose = null, ghands = null;
    if (gy) { ({ drop, tuck, rx, rz, crouch, lean, airborne = airborne, pitchAdd = 0, hands: ghands } = this._gymVisual()); }
    this.rig.position.set(b.position.x, this.feetY + this.camOffset - drop, b.position.z);
    this.rig.rotation.y = this.yaw;
    this.pivot.rotation.set(rx, 0, rz);
    // Körper folgt dem Blick
    const moving = this.speed > 0.3;
    const diff = wrap(this.yaw - this.bodyYaw);
    if (moving || Math.abs(diff) > 1.0) this.bodyYaw += diff * Math.min(1, dt * (moving ? 10 : 5));
    this.avatarYaw.rotation.y = this.bodyYaw - this.yaw;
    const bodyYawLocal = this.bodyYaw;
    // Bewegungsrichtung im Körperrahmen
    const mdir = new THREE.Vector3(b.velocity.x, 0, b.velocity.z);
    if (mdir.lengthSq() > 1e-4) { mdir.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), -bodyYawLocal); } else mdir.set(0, 0, -1);
    this.camHolder.position.y = this.eyeBase + this.dip - tuck - crouch * 0.5;
    this.camera.rotation.set(clamp(this.pitch + pitchAdd, -1.55, 1.55), 0, 0);
    // Kopfbewegung beim Laufen
    if (this.grounded && !this.gym && this.speed > 0.5) this.camHolder.position.y += Math.sin(this.avatar.phase * 2) * 0.012 * Math.min(1, this.speed / 4);

    this.rig.updateMatrixWorld(true);
    // Hände (Weltkoordinaten) -> Avatar-lokal
    const toLocal = (h) => h && { weight: h.weight, pos: this.avatar.root.worldToLocal(h.pos.clone()), grip: h.grip, pole: h.pole ? h.pole.clone().transformDirection(new THREE.Matrix4().copy(this.avatar.root.matrixWorld).invert()) : null };
    const hh = { left: toLocal((ghands && ghands.left) || hands.left), right: toLocal((ghands && ghands.right) || hands.right) };
    this.avatar.update(dt, {
      speed: this.gym ? 0 : (this.grounded ? this.speed : this.speed * 0.5), moveDir: mdir, airborne: this.gym ? (airborne || 0) : (this.grounded ? 0 : 1),
      dip: this.dip, hands: hh, lookPitch: this.pitch, pose: { crouch, lean }, sprint: this.speed > 4,
    });
  }

  // -------------------------------------------------------------- Turnübungen
  startGym(type) {
    if (this.gym) return;
    if (!this.grounded || !this.onSoft) { this.toast('Turnübungen gehen nur auf einer Weichbodenmatte oder einem Bodenläufer'); return; }
    const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const dur = { roll: 1.7, cartwheel: 1.8, handstand: 3.4, salto: 1.65 }[type]; if (!dur) return;
    this.gym = { type, t: 0, dur, f, r, start: new THREE.Vector3(this.body.position.x, this.feetY, this.body.position.z), jumped: false, physics: type === 'salto' };
    this.vel.set(0, 0); this.sound.jump(this._feetPos(), true);
  }

  _gymPre(dt, input) {
    const gy = this.gym; gy.t += dt;
    const u = clamp(gy.t / gy.dur, 0, 1), b = this.body;
    let target = null;
    const S = gy.start;
    switch (gy.type) {
      case 'roll': { const s = 1.5 * smooth((u - 0.2) / 0.65); target = S.clone().addScaledVector(gy.f, s); break; }
      case 'cartwheel': { const s = 2.4 * smooth((u - 0.1) / 0.8); target = S.clone().addScaledVector(gy.r, s); break; }
      case 'handstand': { const s = 0.55 * (smooth(u / 0.24) - smooth((u - 0.76) / 0.24)); target = S.clone().addScaledVector(gy.f, s); break; }
      case 'salto': {
        const tj = 0.25;
        if (!gy.jumped && gy.t >= tj) { gy.jumped = true; this.vy = 6.4; this.grounded = false; this.dipV += 0.8; this.sound.jump(this._feetPos(), true); }
        if (gy.jumped) { b.velocity.x = gy.f.x * 1.7; b.velocity.z = gy.f.z * 1.7; } else { b.velocity.x = b.velocity.z = 0; }
        break;
      }
    }
    if (target) { b.velocity.x = (target.x - b.position.x) / dt; b.velocity.z = (target.z - b.position.z) / dt; }
    if (gy.t >= gy.dur && (gy.type !== 'salto' || this.grounded)) { this.gym = null; this.vel.set(b.velocity.x * 0.3, b.velocity.z * 0.3); b.velocity.x *= 0.3; b.velocity.z *= 0.3; this.camOffset -= 0.0; if (gy.type === 'salto') this.sound.matLand(this._feetPos(), 4); }
  }

  _gymVisual() {
    const gy = this.gym, u = clamp(gy.t / gy.dur, 0, 1);
    const out = { drop: 0, tuck: 0, rx: 0, rz: 0, crouch: 0, lean: 0, airborne: 0, pitchAdd: 0, hands: null };
    const S = gy.start; const floorY = S.y + 0.02;
    const hp = (x, z) => new THREE.Vector3(x, floorY, z);
    const add = (v, d, k) => v.clone().addScaledVector(d, k);
    switch (gy.type) {
      case 'roll': {
        const a = bump(u, 0.0, 0.2, 0.1);                 // Hocke
        const r = smooth((u - 0.22) / 0.58);              // Rotation
        const mid = Math.sin(Math.PI * clamp((u - 0.18) / 0.7, 0, 1));
        out.rx = -TAU * r; out.drop = 0.32 * mid; out.tuck = 0.6 * mid; out.crouch = 0.28 * Math.max(a, mid) * 0.8; out.lean = 0.5 * mid;
        out.airborne = 0; out.pitchAdd = -0.3 * Math.max(0, 1 - Math.abs(u - 0.15) * 6);
        const w = bump(u, 0.12, 0.5, 0.1);
        const p0 = add(S, gy.f, 0.5 + 1.5 * smooth((u - 0.2) / 0.65) * 0.6);
        out.hands = { left: { pos: add(p0.setY(floorY), gy.r, -0.2), weight: w }, right: { pos: add(p0.clone(), gy.r, 0.4), weight: w } };
        break;
      }
      case 'cartwheel': {
        const r = smooth((u - 0.12) / 0.76);
        out.rz = -TAU * r; out.drop = 0; out.tuck = 0.0; out.lean = 0; out.airborne = bump(u, 0.35, 0.65, 0.15);
        const pos = 2.4 * smooth((u - 0.1) / 0.8);
        out.hands = {
          right: { pos: add(S, gy.r, pos + 0.55).setY(floorY), weight: bump(u, 0.2, 0.5, 0.1) },
          left: { pos: add(S, gy.r, pos + 1.15).setY(floorY), weight: bump(u, 0.34, 0.66, 0.1) },
        };
        break;
      }
      case 'handstand': {
        const up = smooth(u / 0.24), down = smooth((u - 0.76) / 0.24), r = up - down;
        const wob = Math.sin(gy.t * 2.4) * 0.05 * smooth((u - 0.25) / 0.1) * (1 - smooth((u - 0.7) / 0.06));
        out.rx = -Math.PI * r + wob; out.drop = -0.24 * r; out.pitchAdd = 0.38 * r; out.crouch = 0.15 * (1 - r);
        out.airborne = 0;
        const shift = 0.55 * r;
        out.hands = { left: { pos: add(S, gy.f, shift + 0.6).setY(floorY).addScaledVector(gy.r, -0.2), weight: bump(u, 0.05, 0.9, 0.1) }, right: { pos: add(S, gy.f, shift + 0.6).setY(floorY).addScaledVector(gy.r, 0.2), weight: bump(u, 0.05, 0.9, 0.1) } };
        break;
      }
      case 'salto': {
        const tj = 0.25 / gy.dur, air = !this.grounded && gy.jumped;
        const flightU = clamp((gy.t - 0.25) / 1.28, 0, 1);
        const rr = smooth((flightU - 0.12) / 0.78);
        out.crouch = gy.jumped ? 0 : 0.35 * bump(u, 0.0, tj + 0.01, 0.06) + 0.0;
        out.rx = gy.jumped ? -TAU * rr : 0; out.tuck = 0.5 * Math.sin(Math.PI * clamp(rr, 0, 1)); out.airborne = air ? 1 : 0; out.lean = 0.3 * Math.sin(Math.PI * clamp(rr, 0, 1));
        out.hands = { left: { pos: this._tuckHand(-1), weight: out.tuck > 0.1 ? 1 : 0 }, right: { pos: this._tuckHand(1), weight: out.tuck > 0.1 ? 1 : 0 } };
        break;
      }
    }
    return out;
  }
  _tuckHand(s) { // Hände umfassen die Knie während des Salto (im Rig-Raum bleiben)
    const v = new THREE.Vector3(s * 0.22, this.feetY + 0.62 + 0, 0); this.avatarYaw.localToWorld(v.set(s * 0.2, 0.6, -0.22)); return v;
  }
}
