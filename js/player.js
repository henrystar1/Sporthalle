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
  constructor({ scene, camera, world, sound, toast, extras }) {
    this.extras = extras; this.hang = null; this.climb = null; this.busyHands = null; this.sideK = 0; this.camFree = false; this.tp = false; this.noTp = false; this.tpK = 0;
    this.scene = scene; this.camera = camera; this.world = world; this.sound = sound; this.toast = toast || (() => {});
    this.body = P.playerBody(world, { x: 0, y: 0, z: 9 });
    this.yaw = 0; this.pitch = 0; this.bodyYaw = 0;
    this.feetY = 0; this.vy = 0; this.grounded = true; this.surf = null; this.onSoft = false;
    this.vel = new THREE.Vector2(); this.speed = 0;
    this.dip = 0; this.dipV = 0; this.camOffset = 0; this.bounceBoost = 0;
    this.speedScale = 1; this.carried = new Set();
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
    this.fpCam = new THREE.Object3D(); this.camHolder.add(this.fpCam);
    scene.add(this.rig);

    // Gravitation für den Körper selbst abschalten (Vertikalbewegung wird per Code gesteuert)
    world.addEventListener('preStep', () => {
      this.body.force.y += this.body.mass * G; this.body.velocity.y = 0; this.body.position.y = this.feetY;
    });
  }

  get position() { return this.body.position; }
  get busy() { return !!(this.hang || this.climb); }

  // -------------------------------------------------------------- Untergrund
  _ground(x, z, fromY) {
    let r = P.raycastDown(this.world, x, fromY, z, -0.2);
    // schmale Geräte (Balken): auch leicht daneben prüfen, damit man nicht an der Kante abrutscht
    for (const [dx, dz] of [[0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1]]) {
      const r2 = P.raycastDown(this.world, x + dx, fromY, z + dz, -0.2);
      if (r2 && (!r || r2.y > r.y + 0.02) && r2.body?.userData?.kind === 'beam') r = r2;
    }
    return r ? { y: Math.max(0, r.y), body: r.body } : { y: 0, body: null };
  }

  /** Hochkant stehende Matten & andere hohe LOW-Körper blockieren seitlich (Spielerkreis gegen Box) */
  _solidLow() {
    const b = this.body, R = 0.3, tmp = new P.CANNON.Vec3(), w = new P.CANNON.Vec3();
    for (const o of this.world.bodies) {
      if (o.collisionFilterGroup !== P.GROUP.LOW || o === b || this.carried?.has(o)) continue;
      if (Math.hypot(o.position.x - b.position.x, o.position.z - b.position.z) > 4) continue;
      for (let si = 0; si < o.shapes.length; si++) {
        const sh = o.shapes[si]; if (!sh.halfExtents) continue;
        const he = sh.halfExtents, off = o.shapeOffsets[si];
        // höchster Punkt der Box in Weltkoordinaten
        const top = o.position.y + (Math.abs(o.quaternion.vmult(new P.CANNON.Vec3(he.x, 0, 0)).y) + Math.abs(o.quaternion.vmult(new P.CANNON.Vec3(0, he.y, 0)).y) + Math.abs(o.quaternion.vmult(new P.CANNON.Vec3(0, 0, he.z)).y));
        if (top - this.feetY < PLAYER.stepMax + 0.12) continue;
        for (const h of [0.35, 0.9, 1.5]) {
          tmp.set(b.position.x, this.feetY + h, b.position.z);
          o.pointToLocalFrame(tmp, w); w.vsub(off, w);
          const px = he.x + R - Math.abs(w.x), py = he.y + 0.05 - Math.abs(w.y), pz = he.z + R - Math.abs(w.z);
          if (px <= 0 || py <= 0 || pz <= 0) continue;
          // kleinste Eindringtiefe in lokalen x/z-Achsen (y = Oberseite, nicht seitlich)
          const axes = [[px, new P.CANNON.Vec3(Math.sign(w.x) || 1, 0, 0)], [pz, new P.CANNON.Vec3(0, 0, Math.sign(w.z) || 1)], [py, new P.CANNON.Vec3(0, Math.sign(w.y) || 1, 0)]].sort((a, c) => a[0] - c[0]);
          const [pen, ln] = axes[0]; const n = o.quaternion.vmult(ln); const hl = Math.hypot(n.x, n.z); if (hl < 0.4) continue;
          b.position.x += n.x / hl * pen * 0.9; b.position.z += n.z / hl * pen * 0.9;
          const vn = b.velocity.x * n.x / hl + b.velocity.z * n.z / hl; if (vn < 0) { b.velocity.x -= vn * n.x / hl; b.velocity.z -= vn * n.z / hl; this.vel.x = b.velocity.x; this.vel.y = b.velocity.z; }
          break;
        }
      }
    }
  }

  // -------------------------------------------------------------- Update pro Frame (vor Physik)
  pre(dt, input) {
    const b = this.body;
    // Blickrichtung
    this.yaw -= input.lookDX; this.pitch = clamp(this.pitch - input.lookDY, -1.5, 1.5);
    if (this.gym) { this._gymPre(dt, input); return; }
    if (this.hang) { this._hangPre(dt, input); return; }
    if (this.climb) { this._climbPre(dt, input); return; }
    if (this.extras && this._tryStartBusy(input)) return;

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
      if (ahead.y - this.feetY > PLAYER.stepMax + 0.01 && ahead.body && !this.carried?.has(ahead.body)) { tx = 0; tz = 0; }
    }
    const k = this.grounded ? Math.min(1, dt * 11) : Math.min(1, dt * 2.2);
    this.vel.x += (tx - this.vel.x) * k; this.vel.y += (tz - this.vel.y) * k;
    b.velocity.x = this.vel.x; b.velocity.z = this.vel.y;
    b.wakeUp?.();
    this._solidLow();

    // Sprung
    if (input.jumpPressed || (input.jumpHeld && this.onSoft)) {
      if (this.grounded && !this.gym) {
        if (this.surf?.userData?.kind === 'trampoline') { this.vy = 9.2; this.dipV += 0.9; }
        else if (this.onSoft) { this.bounceBoost = input.jumpHeld ? Math.min(PLAYER.jumpSoftMax - PLAYER.jumpSoft, this.bounceBoost + 0.0) : 0; this.vy = PLAYER.jumpSoft + this.bounceBoost; this.dipV += 0.8; }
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
    if ((!this.gym || this.gym.physics) && !this.busy) {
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
          if (g.body?.userData?.kind === 'trampoline' && impact > 1.2) {   // Trampolin: Schwung wird zurückgegeben, mit Sprungtaste höher
            this.vy = Math.min(11.5, impact * 0.93 + (input.jumpHeld ? 2.4 : 0)); this.grounded = false; this.dipV += 0.9; this.sound.jump(this._feetPos(), true);
          }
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
    const camPitch = clamp(this.pitch + pitchAdd, -1.55, 1.55);
    this.fpCam.rotation.set(camPitch, 0, 0);
    const wantTp = this.tp && !this.noTp;
    this.tpK += ((wantTp ? 1 : 0) - this.tpK) * Math.min(1, dt * 9);
    if (!wantTp && this.tpK < 0.02) this.tpK = 0;
    this.tpOn = this.tpK > 0.02 || wantTp;
    if (!this.camFree) {
      if (this.tpK > 0) this._thirdCamera(camPitch);
      else { this.camera.position.set(0, 0, 0); this.camera.rotation.set(camPitch, 0, 0); this.avatar.setThirdPerson(false); }
    }
    // Kopfbewegung beim Laufen
    if (this.grounded && !this.gym && this.speed > 0.5) this.camHolder.position.y += Math.sin(this.avatar.phase * 2) * 0.012 * Math.min(1, this.speed / 4);

    this.rig.updateMatrixWorld(true);
    this._sideCamera(dt);
    // Hände (Weltkoordinaten) -> Avatar-lokal
    const toLocal = (h) => h && { weight: h.weight, pos: this.avatar.root.worldToLocal(h.pos.clone()), grip: h.grip, pole: h.pole ? h.pole.clone().transformDirection(new THREE.Matrix4().copy(this.avatar.root.matrixWorld).invert()) : null };
    const bh = this.busyHands;
    const hh = { left: toLocal((ghands && ghands.left) || (bh && bh.left) || hands.left), right: toLocal((ghands && ghands.right) || (bh && bh.right) || hands.right) };
    const _hw = (h) => h ? [h.pos.x, h.pos.y, h.pos.z, h.weight ?? 1, h.grip ?? 0].map(v => Math.round(v * 1000) / 1000) : null;
    const _sp = this.gym || this.busy ? 0 : (this.grounded ? this.speed : this.speed * 0.5);
    this.poseOut = { speed: _sp, md: mdir, airborne: this.gym ? (airborne || 0) : (this.grounded ? 0 : 1), dip: this.dip, pitch: this.pitch, crouch, lean, sprint: this.speed > 4,
      handsW: [_hw((ghands && ghands.left) || (bh && bh.left) || hands.left), _hw((ghands && ghands.right) || (bh && bh.right) || hands.right)] };
    this.avatar.update(dt, {
      speed: this.gym || this.busy ? 0 : (this.grounded ? this.speed : this.speed * 0.5), moveDir: mdir, airborne: this.gym ? (airborne || 0) : (this.grounded ? 0 : 1),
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
    if (!this.camFree) { this.scene.attach(this.camera); this.camFree = true; }
    this.avatar.setThirdPerson(true);
  }

  /** Dunking: Absprung vor dem Korb, Ball von oben durch den Ring (Ablauf & Ballübergabe steuert Interaction) */
  startDunk(h) {
    if (this.gym) return false;
    const px = this.body.position.x, pz = this.body.position.z, dx = h.x - px, dz = h.z - pz, d = Math.hypot(dx, dz) || 1;
    const f = new THREE.Vector3(dx / d, 0, dz / d), r = new THREE.Vector3(-f.z, 0, f.x);
    this.yaw = Math.atan2(-f.x, -f.z);
    this.gym = { type: 'dunk', t: 0, dur: 1.55, f, r, hoop: h, A: new THREE.Vector3(h.x - f.x * 0.55, 0, h.z - f.z * 0.55), start: new THREE.Vector3(px, this.feetY, pz), jumped: true, physics: false, ballPos: null, dropped: false };
    this.vel.set(0, 0); this.vy = 0; this.grounded = false; this.dipV += 0.8; this.sound.jump(this._feetPos(), false);
    if (!this.camFree) { this.scene.attach(this.camera); this.camFree = true; }
    this.avatar.setThirdPerson(true); return true;
  }

  /** Third-Person: Kamera hinter dem Spieler, schaut auf denselben Zielpunkt wie die Augen (Fadenkreuz stimmt) */
  _thirdCamera(pitch) {
    const k = this.tpK, c = Math.cos(pitch), sn = Math.sin(pitch);
    const rot = (x, y, z) => new THREE.Vector3(x, y * c - z * sn, y * sn + z * c);   // Drehung um X
    let d = 2.7 * k;
    this.rig.updateMatrixWorld(true);
    const ok = (dist) => { const l = rot(0.35 * k, 0.22 * k, dist); this.camHolder.updateWorldMatrix(true, false); const w = this.camHolder.localToWorld(l.clone());
      return w.y > 0.15 && w.y < HALL.H - 0.2 && Math.abs(w.x) < HALL.L / 2 - 0.3 && w.z < HALL.W / 2 - 0.3 && w.z > -(12.4 + HALL.garageDepth) + 0.3; };
    for (let i = 0; i < 8 && !ok(d); i++) d *= 0.8;
    const pos = rot(0.35 * k, 0.22 * k, d), tgt = rot(0, 0, -14);
    this.camera.position.copy(pos);
    const m = new THREE.Matrix4().lookAt(pos, tgt, new THREE.Vector3(0, 1, 0));
    this.camera.quaternion.setFromRotationMatrix(m);
    this.avatar.setThirdPerson(true);
  }

  toggleThird() { this.tp = !this.tp; if (!this.tp) this.avatar.setThirdPerson(!!this.gym || this.camFree); return this.tp; }

  // -------------------------------------------------------------- Seitenansicht beim Turnen
  _sideCamera(dt) {
    if (!this.camFree) return;
    const want = !!this.gym;
    this.sideK += ((want ? 1 : 0) - this.sideK) * Math.min(1, dt * 5);
    if (!want && this.sideK < 0.03) {
      this.camHolder.add(this.camera); this.camera.position.set(0, 0, 0); this.camera.rotation.set(clamp(this.pitch, -1.55, 1.55), 0, 0);
      this.camFree = false; this.sideK = 0; this.avatar.setThirdPerson(this.tpOn); return;
    }
    this.fpCam.updateWorldMatrix(true, false);
    const fpP = new THREE.Vector3(), fpQ = new THREE.Quaternion(); this.fpCam.matrixWorld.decompose(fpP, fpQ, new THREE.Vector3());
    const gy = this.gym || this.lastGym || { f: new THREE.Vector3(0, 0, -1), r: new THREE.Vector3(1, 0, 0), type: 'roll' };
    if (this.gym) this.lastGym = this.gym;
    const centre = new THREE.Vector3(this.rig.position.x, this.rig.position.y + 0.95, this.rig.position.z);
    const dirv = gy.type === 'cartwheel' ? gy.f : gy.r;
    const sp = centre.clone().addScaledVector(dirv, 3.4); sp.y += 0.45;
    sp.x = clamp(sp.x, -HALL.L / 2 + 0.4, HALL.L / 2 - 0.4); sp.z = clamp(sp.z, -(12.4 + HALL.garageDepth) + 0.4, HALL.W / 2 - 0.4);
    const m = new THREE.Matrix4().lookAt(sp, centre, new THREE.Vector3(0, 1, 0)), sq = new THREE.Quaternion().setFromRotationMatrix(m);
    const k = this.sideK * this.sideK * (3 - 2 * this.sideK);
    this.camera.position.lerpVectors(fpP, sp, k); this.camera.quaternion.slerpQuaternions(fpQ, sq, k);
  }

  // -------------------------------------------------------------- Hangeln / Stütz / Klettern
  _endBusy(vy = 0, vx = 0, vz = 0) {
    this.hang = null; this.climb = null; this.busyHands = null;
    this.body.collisionFilterMask = ~P.GROUP.LOW;
    this.grounded = false; this.vy = vy; this.vel.set(vx, vz); this.body.velocity.x = vx; this.body.velocity.z = vz;
  }
  _tryStartBusy(input) {
    const b = this.body, px = b.position.x, pz = b.position.z;
    if (input.jumpPressed || (!this.grounded && input.jumpHeld && this.vy > -1)) {
      let best = null, bd = 1e9;
      for (const hg of this.extras.hangables()) {
        const d = hg.b.clone().sub(hg.a), len = d.length(); d.divideScalar(len);
        const s = clamp((px - hg.a.x) * d.x + (pz - hg.a.z) * d.z, 0.2, len - 0.2);
        const cx = hg.a.x + d.x * s, cz = hg.a.z + d.z * s, dist = Math.hypot(px - cx, pz - cz), dy = hg.y - this.feetY;
        const ok = hg.mode === 'hang' ? (dy > 1.7 && dy < 3.0 && dist < 0.85) : (dy > 0.9 && dy < 1.9 && dist < 0.7 && Math.abs((px - cx) * -d.z + (pz - cz) * d.x) < 0.45);
        if (ok && dist < bd) { bd = dist; best = { hg, s, d, len }; }
      }
      if (best) {
        const { hg, s, d, len } = best, n = new THREE.Vector3(-d.z, 0, d.x);
        const P0 = hg.a.clone().addScaledVector(d, s), side = Math.sign((px - P0.x) * n.x + (pz - P0.z) * n.z) || 1;
        const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
        this.hang = { item: hg.item, mode: hg.mode, s, side, pull: 0, fdir: Math.sign(fx * d.x + fz * d.z) || 1, phase: 0 };
        this.body.collisionFilterMask = 0; this.vel.set(0, 0); this.vy = 0; this.grounded = false; this.dipV += 0.4;
        this.sound.grab(P0); this.toast(hg.mode === 'hang' ? 'W/S: ziehen · A/D: hangeln · Leertaste: loslassen' : 'W/S: vor/zurück schwingen · Leertaste: Abgang');
        return true;
      }
    }
    if (input.climbPressed) {
      for (const L of this.extras.ladders()) {
        const rel = new THREE.Vector2(px, pz).sub(L.c), dn = rel.dot(L.n), dw = rel.dot(L.w);
        if (Math.abs(dn) < 1.1 && Math.abs(dw) < L.halfW + 0.4 && this.feetY < 1.8 && this.grounded) {
          this.climb = { lad: L.item, side: Math.sign(dn) || 1, w: clamp(dw, -0.3, 0.3), h: this.feetY, phase: 0 };
          this.body.collisionFilterMask = 0; this.vel.set(0, 0); this.vy = 0; this.grounded = false; this.sound.grab(b.position);
          this.toast('W/S: klettern · Leertaste: abspringen'); return true;
        }
      }
    }
    return false;
  }
  _faceYaw(dx, dz, dt, rate = 6) { // Blick so drehen, dass die Vorwärtsrichtung (dx,dz) zeigt
    const target = Math.atan2(-dx, -dz); this.yaw += wrap(target - this.yaw) * Math.min(1, dt * rate);
  }
  _hangPre(dt, input) {
    const h = this.hang, b = this.body;
    const hg = this.extras.hangables().find(x => x.item === h.item);
    if (!hg) { this._endBusy(0); return; }
    const d = hg.b.clone().sub(hg.a), len = d.length(); d.divideScalar(len);
    const n = new THREE.Vector3(-d.z, 0, d.x), ax = input.axes(), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    h.phase += dt;
    let handsPos;
    if (h.mode === 'hang') {
      h.pull = clamp(h.pull + ax.y * dt * 1.3, 0, 1);
      h.s = clamp(h.s + ax.x * Math.sign(d.dot(r)) * dt * 0.9, 0.15, len - 0.15);
      const P0 = hg.a.clone().addScaledVector(d, h.s);
      b.position.x = P0.x + n.x * h.side * 0.22; b.position.z = P0.z + n.z * h.side * 0.22;
      this.feetY = Math.max(0, hg.y - 2.07 + 0.5 * h.pull + Math.sin(h.phase * 2.2) * 0.012 * (1 - h.pull));
      this._faceYaw(-n.x * h.side, -n.z * h.side, dt);
      const w = 1, alt = Math.abs(ax.x) > 0.1 ? Math.sin(h.phase * 6) * 0.04 : 0;
      handsPos = { left: { pos: P0.clone().addScaledVector(r, -0.22).setY(hg.y + alt), weight: w, grip: 1 }, right: { pos: P0.clone().addScaledVector(r, 0.22).setY(hg.y - alt), weight: w, grip: 1 } };
      this.pitch += (0.25 * h.pull - this.pitch) * Math.min(1, dt * 2);
    } else {
      h.s = clamp(h.s + ax.y * h.fdir * dt * 1.4, 0.4, len - 0.4);
      const P0 = hg.a.clone().addScaledVector(d, h.s);
      b.position.x = P0.x; b.position.z = P0.z;
      this.feetY = Math.max(0, hg.y - 0.82 + Math.sin(h.phase * 1.8) * 0.01);
      this._faceYaw(d.x * h.fdir, d.z * h.fdir, dt);
      const sg = Math.sign(n.dot(r)) || 1;
      handsPos = { right: { pos: P0.clone().addScaledVector(n, 0.21 * sg).setY(hg.y + 0.03), weight: 1, grip: 1 }, left: { pos: P0.clone().addScaledVector(n, -0.21 * sg).setY(hg.y + 0.03), weight: 1, grip: 1 } };
    }
    this.busyHands = handsPos; this.vel.set(0, 0); b.velocity.x = b.velocity.z = 0;
    if (input.jumpPressed || input.dropPressed) { const f = h.mode === 'support' ? h.fdir : 0; this._endBusy(h.mode === 'support' ? 3.2 : 1.5, d.x * f * 1.6, d.z * f * 1.6); this.sound.jump(this._feetPos(), false); }
  }
  _climbPre(dt, input) {
    const c = this.climb, b = this.body, L = this.extras.ladders().find(x => x.item === c.lad);
    if (!L) { this._endBusy(0); return; }
    const ax = input.axes(), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    c.h = clamp(c.h + ax.y * dt * 1.1, 0, L.top); c.phase += Math.abs(ax.y) * dt * 5;
    c.w = clamp(c.w + ax.x * dt * 0.7 * (Math.sign(L.w.x * r.x + L.w.y * r.z) || 1), -0.3, 0.3);
    const n = L.n.clone().multiplyScalar(c.side), px = L.c.x + L.w.x * c.w + n.x * 0.36, pz = L.c.y + L.w.y * c.w + n.y * 0.36;
    b.position.x = px; b.position.z = pz; this.feetY = c.h; b.velocity.x = b.velocity.z = 0; this.vel.set(0, 0);
    this._faceYaw(-n.x, -n.y, dt, 8);
    const base = new THREE.Vector3(px - n.x * 0.3, 0, pz - n.y * 0.3);
    const hy = (k) => c.h + 1.55 + 0.17 * Math.max(0, Math.sin(c.phase + k * Math.PI));
    this.busyHands = { left: { pos: base.clone().addScaledVector(r, -0.2).setY(hy(0)), weight: 1, grip: 1 }, right: { pos: base.clone().addScaledVector(r, 0.2).setY(hy(1)), weight: 1, grip: 1 } };
    if (input.jumpPressed || input.dropPressed) { this._endBusy(2.6, n.x * 1.8, n.y * 1.8); this.sound.jump(this._feetPos(), false); }
    else if (c.h <= 0.02 && ax.y < -0.3) { this._endBusy(0, n.x * 0.8, n.y * 0.8); this.grounded = false; }
  }

  _gymPre(dt, input) {
    const gy = this.gym; gy.t += dt;
    const u = clamp(gy.t / gy.dur, 0, 1), b = this.body;
    let target = null;
    const S = gy.start;
    switch (gy.type) {
      case 'dunk': {
        const k = smooth((u - 0.05) / 0.45), j = clamp((u - 0.08) / 0.84, 0, 1);
        target = new THREE.Vector3(S.x + (gy.A.x - S.x) * k, S.y, S.z + (gy.A.z - S.z) * k);
        this.feetY = S.y + 1.15 * 4 * j * (1 - j);
        if (u > 0.5 && !gy.hang) { gy.hang = true; }
        break;
      }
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
    if (gy.t >= gy.dur && gy.type === 'dunk') { this.feetY = gy.start.y; this.grounded = true; this.vy = 0; this.dipV -= 1.2; this.sound.land(this._feetPos(), 3, false); }
    if (gy.t >= gy.dur && (gy.type !== 'salto' || this.grounded)) { this.gym = null; this.vel.set(b.velocity.x * 0.3, b.velocity.z * 0.3); b.velocity.x *= 0.3; b.velocity.z *= 0.3; this.camOffset -= 0.0; if (gy.type === 'salto') this.sound.matLand(this._feetPos(), 4); }
  }

  _gymVisual() {
    const gy = this.gym, u = clamp(gy.t / gy.dur, 0, 1);
    const out = { drop: 0, tuck: 0, rx: 0, rz: 0, crouch: 0, lean: 0, airborne: 0, pitchAdd: 0, hands: null };
    const S = gy.start; const floorY = S.y + 0.02;
    const hp = (x, z) => new THREE.Vector3(x, floorY, z);
    const add = (v, d, k) => v.clone().addScaledVector(d, k);
    switch (gy.type) {
      case 'dunk': {
        const hh = gy.hoop, ringTop = new THREE.Vector3(hh.x, hh.y + 0.3, hh.z), feet = new THREE.Vector3(this.body.position.x, this.feetY, this.body.position.z);
        const chest = feet.clone().add(new THREE.Vector3(0, 1.25, 0)).addScaledVector(gy.f, 0.3), k = smooth((u - 0.12) / 0.38);
        const mid = chest.lerp(ringTop, k); gy.ballPos = mid.clone();
        out.crouch = 0.35 * bump(u, 0.0, 0.08, 0.06); out.airborne = u > 0.08 && u < 0.92 ? 1 : 0; out.lean = 0.12 * Math.sin(Math.PI * clamp(u, 0, 1)); out.tuck = 0.25 * bump(u, 0.12, 0.35, 0.1);
        const w = Math.min(smooth(u / 0.1), 1 - smooth((u - 0.6) / 0.12));
        out.hands = { left: { pos: mid.clone().addScaledVector(gy.r, -0.13), weight: w }, right: { pos: mid.clone().addScaledVector(gy.r, 0.13), weight: w } };
        break;
      }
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
        out.rx = -Math.PI * r + wob; out.drop = -0.21 * r; out.pitchAdd = 0.38 * r; out.crouch = 0.15 * (1 - r);
        out.airborne = 0;
        const shift = 0.55 * r;
        const hx = add(S, gy.f, 0.58).setY(floorY);   // Hände bleiben am Boden stehen, Schultern wandern darüber
        out.hands = { left: { pos: hx.clone().addScaledVector(gy.r, -0.2), weight: bump(u, 0.05, 0.9, 0.1) }, right: { pos: hx.clone().addScaledVector(gy.r, 0.2), weight: bump(u, 0.05, 0.9, 0.1) } };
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
