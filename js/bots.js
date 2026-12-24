// Bot-Gegner (Host-seitig). Ein Bot ist ein ganz normaler "Remote-Spieler" ohne Verbindung:
// seine Pose/Kamera/Tasten werden hier von einer kleinen KI erzeugt, Greifen/Werfen/Fangen läuft über dieselbe Interaction wie bei Menschen.
import { HALL } from './config.js';
import { MAX_PLAYERS } from './net.js';

const aimingNow = (b) => b.charge > 0;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), G = 9.81;
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const LEVELS = ['Anfänger', 'Leicht', 'Mittel', 'Schwer', 'Profi'];

export class Bots {
  constructor({ net, equip, game, toast }) {
    Object.assign(this, { net, equip, game, toast }); this.list = []; this.nextId = 100;
    net.bots = this;
  }
  get count() { return this.list.length; }
  add(level = 2) {
    const net = this.net; if (net.isClient) return null;
    if (net.players.size >= MAX_PLAYERS) { this.toast('Lobby ist voll'); return null; }
    const id = this.nextId++, n = this.list.length + 1;
    const rec = { id, name: `Bot ${n} (${LEVELS[level - 1]})`, team: -1, status: 'in', score: 0, bot: true, level };
    net.players.set(id, rec); net._makeRemote(rec);
    const b = { rec, level, x: (Math.random() - 0.5) * 30, z: 8.5 + Math.random() * 2, yaw: Math.random() * 6.28, lift: 0, cd: 1 + Math.random(), phase: 'idle', t: 0, react: 0, charge: 0, chargeT: 0, wander: null, dodge: 0, vx: 0, vz: 0, sp: 0 };
    this.list.push(b);
    // Team mit weniger Spielern
    const c = [0, 1].map(t => net.list().filter(p => p.team === t).length);
    this.game.requestTeam(id, c[0] <= c[1] ? 0 : 1);
    net._bc({ t: 'players', list: net._playerList() }); net.onPlayers?.();
    return rec;
  }
  remove(id) {
    const i = this.list.findIndex(b => b.rec.id === id); if (i < 0) return;
    const rec = this.list[i].rec; this.list.splice(i, 1);
    rec.remote?.inter.release?.(); if (rec.remote) this.net.world.removeBody(rec.remote.proxy);
    this.net.players.delete(id); this.net._removeAvatar(id);
    this.net._bc({ t: 'players', list: this.net._playerList() }); this.net.onPlayers?.();
  }
  removeAll() { for (const b of [...this.list]) this.remove(b.rec.id); }
  /** Spielleitung schickt "tp" (Gefängnis, Befreiung …) */
  onEvent(rec, ev) { const b = this.list.find(q => q.rec === rec); if (b && ev.k === 'tp') { b.x = ev.x; b.z = ev.z; b.lift = ev.lift || 0; b.phase = 'idle'; } }

  // ------------------------------------------------------------------ KI
  _rect(b) {
    const s = this.game.state, p = b.rec, M = 0.5;
    const zs = s.zones.filter(z => z.team === p.team && (p.status === 'in' ? (z.type === 'pen' || z.type === 'team') : z.type === 'jail'));
    if (zs.length) { const z = zs[0]; return [z.x0 + M, z.x1 - M, z.z0 + M, z.z1 - M]; }
    if (p.status === 'out') return [b.x - 0.01, b.x + 0.01, b.z - 0.01, b.z + 0.01];
    return [-HALL.L / 2 + 1.5, HALL.L / 2 - 1.5, -HALL.W / 2 + 1.2, HALL.W / 2 - 1.2];
  }
  _enemies(b) { return this.net.list().filter(p => p.team >= 0 && p.team !== b.rec.team && p.status === 'in').map(p => ({ p, pos: this._posOf(p) })).filter(e => e.pos); }
  _posOf(p) {
    if (p.id === this.net.myId) { const q = this.net.player.body.position; return { x: q.x, z: q.z, vx: this.net.player.body.velocity.x, vz: this.net.player.body.velocity.z }; }
    const r = p.remote; if (r?.proxy) { const q = r.proxy.position; return { x: q.x, z: q.z, vx: r.proxy.velocity.x, vz: r.proxy.velocity.z }; }
    return null;
  }
  update(dt) {
    if (!this.list.length) return;
    const play = this.game.state.phase === 'play';
    for (const b of this.list) this._think(b, dt, play);
  }
  /** KI für Handball / Basketball / Volleyball */
  _sportAI(b, c) {
    const { rec, r, held, rect, skill } = c, sp = this.game.state.sport, me = rec.team, ax = me === 0 ? 1 : -1, ex = this.net.extras;
    const out = { goal: null, speed: 2.9 + 2.3 * skill, look: null, aim: false, tap: false, catchNow: false, bump: null };
    const gb = this.game.spawned.filter(i => i.kind === 'ball' && !i.held && this.equip.items.includes(i)), balls = gb.length ? gb : c.balls;
    const mates = this.list.filter(q => q.rec.team === me && q.rec.status === 'in');
    const rank = (fx, fz) => mates.filter(q => Math.hypot(fx - q.x, fz - q.z) < Math.hypot(fx - b.x, fz - b.z) - 0.01).length;   // 0 = ich bin der Nächste
    const idx = mates.indexOf(b);
    if (sp.kind === 'volley') {
      const ball = balls[0] || this.equip.items.find(i => i.kind === 'ball'); if (!ball) return out;
      const p = ball.body.position, v = ball.body.velocity; let tx = p.x, tz = p.z; const disc = v.y * v.y + 2 * G * (p.y - 0.9);
      if (disc > 0 && p.y > 0.5) { const t = (v.y + Math.sqrt(disc)) / G; tx += v.x * t; tz += v.z * t; }
      const own = me === 0 ? tx < -0.4 : tx > 0.4;
      out.look = { x: p.x, z: p.z, y: p.y };
      if (own && rank(tx, tz) === 0) {
        out.goal = { x: clamp(tx, rect[0], rect[1]), z: clamp(tz, rect[2], rect[3]) }; out.speed = 4.3 + 1.7 * skill;
        if (Math.hypot(p.x - b.x, p.z - b.z) < 2.3 && p.y < 2.5) {
          b.vbTarget ??= { x: ax * (3 + Math.random() * 4.5), z: (Math.random() - 0.5) * 6 };
          out.look = { x: b.vbTarget.x, z: b.vbTarget.z, y: 2 }; out.bump = ball;
        } else b.vbTarget = null;
      } else {   // Grundaufstellung: eigene Feldhälfte, versetzt
        const slot = Math.max(0, idx); out.goal = { x: -ax * (3 + (slot % 2) * 3), z: ((slot % 3) - 1) * 2.6 }; out.speed *= 0.6;
        out.goal.x = clamp(out.goal.x, rect[0], rect[1]);
      }
      return out;
    }
    const hoop = sp.kind === 'basketball' ? ex.hoops.find(h => Math.sign(h.x) === ax) : null;
    const T = sp.kind === 'handball' ? { x: ax * 19.5, y: 1.1, z: 0 } : hoop ? { x: hoop.x, y: hoop.y + 0.05, z: hoop.z } : { x: ax * 12.4, y: 3.1, z: 0 };
    const ownGoalX = sp.kind === 'handball' ? -ax * 19.5 : -ax * 12.4, shootD = sp.kind === 'handball' ? 8 : 5.2;
    if (held) {
      if (!b.hadBall) { b.hadBall = true; b.dribSet = false; b.t = 0; }
      if (sp.steps && !b.dribSet && !held.dribbling && b.charge <= 0) { r.input.dribblePressed = true; b.dribSet = true; }
      const dx = T.x - b.x, dz = T.z - b.z, d = Math.hypot(dx, dz) || 1;
      out.look = { x: T.x, z: T.z, y: T.y }; b.arcHigh = sp.kind === 'basketball';
      if (b.charge > 0) { out.aim = true; b.charge -= c.dt; if (b.charge <= 0) { out.aim = false; b.cd = 1.4 + Math.random() * 1.0; b.lockT = 0.3; } return out; }
      if (d > shootD + 0.5) { out.goal = { x: T.x - dx / d * (shootD - 0.2), z: T.z - dz / d * (shootD - 0.2) }; out.speed = 3.4 + 2.2 * skill; return out; }
      const err = Math.abs(wrap(Math.atan2(-dx, -dz) - b.yaw));
      if (b.cd <= 0 && err < 0.2) {
        b.aimErr = (Math.random() - 0.5) * (sp.kind === 'handball' ? 0.14 - 0.025 * c.L : 0.05 - 0.008 * c.L);
        let cc;
        if (b.arcHigh) { const dy = T.y - 1.5, vv = Math.sqrt(G * (dy + Math.sqrt(dy * dy + d * d))) * 1.25; cc = clamp((vv - 4.5) / 15, 0.12, 1); }
        else cc = clamp((d * 0.5 + 6 - 4.5) / 15, 0.35, 0.95);
        b.charge0 = cc * 1.05; b.charge = b.charge0; out.aim = true;
      }
      return out;
    }
    b.hadBall = false;
    const carrier = this.equip.items.find(i => i.kind === 'ball' && i.holder);
    const loose = balls.filter(i => { const p = i.body.position, v = i.body.velocity; return p.y < 0.9 && Math.hypot(v.x, v.y, v.z) < 3 && p.x >= rect[0] - 1.4 && p.x <= rect[1] + 1.4 && p.z >= rect[2] - 1.4 && p.z <= rect[3] + 1.4; });
    const carrierTeam = carrier ? this.net.players.get(carrier.holder.pid)?.team : undefined;
    if (!carrier && loose.length) {
      const ball = loose[0], p = ball.body.position; b.claim = ball;
      if (rank(p.x, p.z) === 0) { out.goal = { x: clamp(p.x, rect[0], rect[1]), z: clamp(p.z, rect[2], rect[3]) }; out.speed = 4.2 + 1.8 * skill; out.look = { x: p.x, z: p.z, y: p.y }; if (Math.hypot(p.x - b.x, p.z - b.z) < 1.5) out.tap = true; return out; }
    }
    if (carrier && carrierTeam !== undefined && carrierTeam !== me) {   // Gegner hat den Ball: abfangen / Weg zum Tor zustellen
      const cp = carrier.body.position;
      out.look = { x: cp.x, z: cp.z, y: 1.2 };
      if (rank(cp.x, cp.z) === 0) {
        out.goal = { x: cp.x, z: cp.z }; out.speed = 4.0 + 1.8 * skill;
        const dd = Math.hypot(cp.x - b.x, cp.z - b.z);
        if (dd < 1.4 && carrier.dribbling && cp.y < 1.1 && b.cd <= 0 && c.L >= 2 && Math.random() < 0.06 * c.L) { r.input.kickPressed = true; r.input.actionDown = true; b.cd = 1.2; }
      } else { const f = 0.55; out.goal = { x: cp.x + (ownGoalX - cp.x) * f, z: cp.z * (1 - f) + (idx - 1) * 2.2 }; out.speed *= 0.8; }
      out.goal.x = clamp(out.goal.x, rect[0], rect[1]); out.goal.z = clamp(out.goal.z, rect[2], rect[3]);
      return out;
    }
    // Mitspieler hat den Ball (oder nichts zu tun): freilaufen im Angriff
    const slot = Math.max(0, idx);
    out.goal = { x: clamp(T.x - ax * (shootD + 3 + (slot % 2) * 3), rect[0], rect[1]), z: clamp(((slot % 3) - 1) * 4.5, rect[2], rect[3]) }; out.speed *= 0.65;
    if (carrier) { const cp = carrier.body.position; out.look = { x: cp.x, z: cp.z, y: 1.3 }; }
    return out;
  }
  _think(b, dt, play) {
    const rec = b.rec, r = rec.remote, L = b.level, skill = (L - 1) / 4, inter = r.inter, held = inter.held && inter.held.mode === 'ball' ? inter.held.item : null;
    const rect = this._rect(b), inR = (x, z) => x >= rect[0] && x <= rect[1] && z >= rect[2] && z <= rect[3];
    let goal = null, speed = 2.3 + 1.9 * skill, look = null, aim = false, tap = false, catchNow = false;
    b.cd -= dt; b.lockT = (b.lockT || 0) - dt; if (b.lockT <= 0 && b.aimErr !== undefined && b.charge <= 0 && !aimingNow(b)) b.aimErr = undefined; b.react -= dt; b.dodge -= dt;
    const balls = this.equip.items.filter(i => i.kind === 'ball' && !i.big && !i.held && !i.noPick);
    let bumpBall = null;
    if (play && this.game.state.sport) {
      const o = this._sportAI(b, { rec, r, inter, held, rect, balls, L, skill, dt });
      goal = o.goal; speed = o.speed; look = o.look; aim = o.aim; tap = o.tap; catchNow = o.catchNow; bumpBall = o.bump;
    } else if (play) {
      const foes = this._enemies(b);
      // Fliegt ein gegnerischer Ball auf mich zu?
      let threat = null;
      for (const it of balls) {
        const v = it.body.velocity, sp = Math.hypot(v.x, v.y, v.z); if (sp < 4 || !it.live || it.thrower === rec.id) continue;
        const dx = b.x - it.body.position.x, dz = b.z - it.body.position.z, d = Math.hypot(dx, dz); if (d > 9 || d < 0.6) continue;
        const along = (v.x * dx + v.z * dz) / (d || 1); if (along < 3) continue;
        const miss = Math.abs(v.x * dz - v.z * dx) / (Math.hypot(v.x, v.z) || 1); if (miss < 0.9) { if (!threat || d < threat.d) threat = { it, d, miss, v }; }
      }
      if (threat && rec.status === 'in') {
        if (b.react < 0 && b.dodge <= 0 && !held) b.react = Math.max(0.05, 0.75 - 0.17 * L);
        if (!held && Math.random() < dt * (0.5 + L)) { /* Reaktion */ }
        look = { x: threat.it.body.position.x, z: threat.it.body.position.z, y: threat.it.body.position.y };
        if (L >= 3 && threat.d < 3.4 && Math.random() < (0.35 + 0.1 * L) * dt * 20) catchNow = true;      // fangen
        else if (L >= 2 && b.dodge <= 0 && threat.d < 6.5 && Math.random() < dt * (1.2 + 1.2 * L)) { b.dodge = 0.55; const s = Math.sign(threat.v.x * (b.z - threat.it.body.position.z) - threat.v.z * (b.x - threat.it.body.position.x)) || 1; b.dvx = -threat.v.z * s; b.dvz = threat.v.x * s; const l = Math.hypot(b.dvx, b.dvz) || 1; b.dvx /= l; b.dvz /= l; }
      }
      if (b.dodge > 0 && b.dvx !== undefined) { goal = { x: b.x + b.dvx * 3, z: b.z + b.dvz * 3 }; speed = 3.2 + 1.6 * skill; }
      else if (held && rec.status !== undefined) {
        // Ziel wählen und werfen
        let tgt = foes.sort((a, c) => Math.hypot(a.pos.x - b.x, a.pos.z - b.z) - Math.hypot(c.pos.x - b.x, c.pos.z - b.z))[0], ty = 1.45;
        const towers = (this.game._towers || []).filter(t => !t.down && t.team !== rec.team);
        if (b.goTower === undefined) b.goTower = Math.random() < 0.5;
        if (towers.length && (b.goTower || !tgt)) { const t = towers.sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0]; tgt = { pos: { x: t.x, z: t.z, vx: 0, vz: 0 } }; ty = 0.9; }
        if (tgt) {
          const d0 = Math.hypot(tgt.pos.x - b.x, tgt.pos.z - b.z), lead = L >= 2 ? Math.min(0.9, d0 / 13) * (0.25 + 0.18 * L) : 0, tx = tgt.pos.x + tgt.pos.vx * lead, tz = tgt.pos.z + tgt.pos.vz * lead, dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
          look = { x: tx, z: tz, y: ty }; b.aimErr ??= (Math.random() - 0.5) * (0.5 - 0.1 * L);
          const want = Math.atan2(-dx, -dz), err = Math.abs(wrap(want - b.yaw));
          if (d > 11) goal = { x: b.x + dx / d * 2, z: b.z + dz / d * 2 }, speed *= 0.8; // näher ran
          if (b.charge > 0) { aim = true; b.charge -= dt; if (b.charge <= 0) { aim = false; b.cd = 1.2 - 0.18 * L + Math.random() * 0.8; b.lockT = 0.25; b.goTower = undefined; } }
          else if (b.cd <= 0 && err < 0.2 && d < 18 && d > 1.2) { b.charge = Math.max(0.25, 0.4 + d / 40) * (1 - 0.15 * skill); b.charge0 = b.charge; aim = true; b.shotD = d; b.shotDy = ty - 1.55; }
        } else if (b.charge > 0) { aim = false; b.charge = 0; }
        if (!goal) { // Position halten / leicht pendeln
          if (!b.wander || Math.hypot(b.wander.x - b.x, b.wander.z - b.z) < 0.5 || b.t > 2.5) { b.t = 0; b.wander = { x: rect[0] + Math.random() * (rect[1] - rect[0]), z: rect[2] + Math.random() * (rect[3] - rect[2]) }; }
          goal = b.wander; speed *= 0.5;
        }
      } else if (rec.status === 'in' || rec.status === 'out') {
        // Ball suchen: nächster liegender Ball in meinem erlaubten Bereich
        let best = null, bd = 1e9;
        const mates = this.list.filter(q => q !== b && q.rec.team === rec.team && q.rec.status === rec.status && !(q.rec.remote?.inter.held));
        const claimed = new Set();   // jeder Ball gehört dem nächsten freien Mitspieler -> nicht alle laufen zum selben Punkt
        for (const it of balls) {
          const p = it.body.position, d0 = Math.hypot(p.x - b.x, p.z - b.z);
          if (mates.some(q => Math.hypot(p.x - q.x, p.z - q.z) < d0 - 0.4 && q.claim === it)) claimed.add(it);
        }
        for (const it of balls) {
          const p = it.body.position, v = it.body.velocity; if (p.y > 0.9 || Math.hypot(v.x, v.y, v.z) > 4.5) continue;
          if (!((rec.status === 'in' || rec.status === 'out') && p.x >= rect[0] - 1.4 && p.x <= rect[1] + 1.4 && p.z >= rect[2] - 1.4 && p.z <= rect[3] + 1.4)) continue;
          if (claimed.has(it)) continue;
          const d = Math.hypot(p.x + v.x * 0.3 - b.x, p.z + v.z * 0.3 - b.z); if (d < bd) { bd = d; best = it; }
        }
        b.claim = best;
        if (best) {
          const p = best.body.position; goal = { x: clamp(p.x, rect[0], rect[1]), z: clamp(p.z, rect[2], rect[3]) };
          if (Math.hypot(p.x - b.x, p.z - b.z) < 1.6) { look = { x: p.x, z: p.z, y: p.y }; tap = true; }
        } else if (foes.length) {   // Abwehrposition: Gegner im Blick, an der Mittellinie pendeln
          const f = foes[0]; look = { x: f.pos.x, z: f.pos.z, y: 1.2 };
          if (!b.wander || Math.hypot(b.wander.x - b.x, b.wander.z - b.z) < 0.5 || b.t > 2) { b.t = 0; b.wander = { x: rect[0] + Math.random() * (rect[1] - rect[0]), z: rect[2] + Math.random() * (rect[3] - rect[2]) }; }
          goal = b.wander; speed *= 0.55;
        }
      }
      if (rec.status === 'out' && !goal) { /* wartet im Gefängnis */ }
    }
    b.t += dt;
    // Bewegung
    let mvx = 0, mvz = 0;
    if (goal) { const dx = goal.x - b.x, dz = goal.z - b.z, d = Math.hypot(dx, dz); if (d > 0.15) { mvx = dx / d; mvz = dz / d; } }
    const k = Math.min(1, dt * 8); b.vx += (mvx * speed - b.vx) * k; b.vz += (mvz * speed - b.vz) * k;
    let nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
    if (!inR(nx, nz) && rect[1] - rect[0] > 0.1) { nx = clamp(nx, rect[0], rect[1]); nz = clamp(nz, rect[2], rect[3]); }
    else if (rect[1] - rect[0] <= 0.1) { nx = b.x; nz = b.z; }
    b.x = nx; b.z = nz; b.sp = Math.hypot(b.vx, b.vz);
    // Blick
    let tyaw = b.sp > 0.3 ? Math.atan2(-b.vx, -b.vz) : b.yaw, pitch = 0;
    if (look) {
      const dx = look.x - b.x, dz = look.z - b.z, d = Math.hypot(dx, dz) || 0.01; tyaw = Math.atan2(-dx, -dz) + (aim || b.charge > 0 || b.lockT > 0 ? (b.aimErr || 0) : 0);
      if ((held || b.lockT > 0) && (aim || b.charge > 0 || b.lockT > 0)) {   // Wurfparabel
        const cc = clamp((b.charge0 ?? 0.6) / 1.05, 0.12, 1), vv = 4.5 + 15 * cc, dy = (look.y ?? 1.1) - 1.5, disc = vv ** 4 - G * (G * d * d + 2 * dy * vv * vv);
        pitch = disc > 0 ? Math.atan((vv * vv + (b.arcHigh ? 1 : -1) * Math.sqrt(disc)) / (G * d)) - 0.17 : 0.3;
      } else pitch = Math.atan2((look.y ?? 1.1) - 1.6, d);
    }
    const turn = (2.6 + 2.0 * skill) * dt, dy = wrap(tyaw - b.yaw); b.yaw += clamp(dy, -turn * 2.2, turn * 2.2);
    // Pose / Kamera / Eingabe an die Remote-Struktur übergeben
    const eyeY = 1.6 + b.lift, cy = Math.cos(pitch);
    r.pose = { p: [b.x, b.lift, b.z], ry: b.yaw, by: b.yaw, rx: 0, rz: 0, sp: b.sp, md: [0, -1], air: 0, dip: 0, pit: pitch, cr: 0, ln: 0, spr: b.sp > 4 ? 1 : 0, ed: 0, h: null };
    r.camv = [b.x, eyeY, b.z, -Math.sin(b.yaw) * cy, Math.sin(pitch), -Math.cos(b.yaw) * cy];
    r.f = { actionHeld: false, aimHeld: aim }; r.last = performance.now();
    r.proxy.velocity.set(b.vx, 0, b.vz);
    if (tap) {
      r.input.tapO = [0, 0];
      if (!inter.held && b.cd <= 0.5) {   // Ball in Reichweite direkt aufheben (zuverlässiger als Zielen auf den Boden)
        let nb = null, nd = 1.7;
        for (const it of this.equip.items) { if (it.kind !== 'ball' || it.big || it.held || it.noPick) continue; const p = it.body.position, d = Math.hypot(p.x - b.x, p.z - b.z); if (p.y < 1.2 && d < nd) { nd = d; nb = it; } }
        if (nb) { inter._takeBall(nb); b.cd = 0.4 + Math.random() * 0.5; b.t = 0; }
      }
    }
    if (bumpBall && b.cd <= 0 && Math.abs(wrap((look ? Math.atan2(-(look.x - b.x), -(look.z - b.z)) : b.yaw) - b.yaw)) < 0.35) {   // Volleyball: Ball schlagen
      inter.camPos.set(b.x, eyeY, b.z); inter.camDir.set(r.camv[3], r.camv[4], r.camv[5]); inter._bumpT = 0; inter._bump(bumpBall); b.cd = 0.7;
    }
    if (catchNow) r.input.catchPressed = true;
    if (held && !aim && b.charge <= 0 && !play) { /* Ball im Spielstopp halten */ }
    // Bälle im Leerlauf (kein Spiel): ablegen, damit sie nicht ewig gehalten werden
    if (!play && held && (b.t % 4) < dt) r.input.dropPressed = true;
  }
}
