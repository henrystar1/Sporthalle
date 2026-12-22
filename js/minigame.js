// Minigame-Engine: Teams, Zonen, Regel-Baukasten ("wenn Ball trifft / gefangen wird → dann ..."), Vorlagen.
// Der Host (bzw. der Einzelspieler) ist die Autorität. Clients bekommen den Zustand per net.pushGame().
import * as THREE from 'three';
import { CANNON } from './phys-defs.js';

const DEFAULT_SHIRT = '#1e5aa8';
export const ZONE_TYPES = {
  team: 'Nur Team darf rein',
  ban: 'Team darf nicht rein',
  pen: 'Team ist eingesperrt',
  jail: 'Gefängnis (Ausgeschiedene)',
  start: 'Startbereich',
  free: 'Markierung',
};
const ZCOL = { team: 0xffffff, ban: 0xff4444, pen: 0xffd34d, jail: 0x777777, start: 0x55dd88, free: 0xaaaaaa };

export function emptyState() {
  return {
    phase: 'build', tpl: '', time: 0, winner: null, scores: [0, 0], msg: '',
    teams: [{ name: 'Rot', color: '#d9482b' }, { name: 'Blau', color: '#2b7fd9' }],
    zones: [], rules: [], sport: null, win: { type: 'lastTeam', score: 5, time: 0, by: 'active' },
  };
}
const R = (x0, z0, x1, z1) => ({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1) });

export class Game {
  constructor({ net, equip, extras, scene, player, camera, toast }) {
    Object.assign(this, { net, equip, extras, scene, player, camera, toast });
    this.state = emptyState(); this.spawned = []; this.corner = null; this.tool = { type: 'team', team: 0 };
    this.onChange = null; this._acc = 0; this._sig = ''; this._cool = new Map(); this._zoneObjs = new THREE.Group(); scene.add(this._zoneObjs);
    net.game = this; net.onGame = (s) => this.applyState(s); net.onPlayers = () => { this.refreshColors(); this.onChange?.(); };
    equip.onBallContact = (item, other, contact) => this.ballContact(item, other, contact);
    this._rebuildZones();
  }
  get auth() { return !this.net.isClient; }
  get phase() { return this.state.phase; }
  me() { return this.net.players.get(this.net.myId); }
  pl(id) { return this.net.players.get(id); }
  teamColor(t) { return t === 0 || t === 1 ? this.state.teams[t].color : null; }
  teamName(t) { return t === 0 || t === 1 ? this.state.teams[t].name : 'Zuschauer'; }

  // ------------------------------------------------------------------ Zustand
  applyState(s) { this.state = s; this._rebuildZones(); this.refreshColors(); this.onChange?.(); }
  /** Host: Änderungen veröffentlichen */
  changed() { if (!this.auth) return; this.net.pushGame(this.state); this._rebuildZones(); this.refreshColors(); this.onChange?.(); }
  pushPlayers() { this.net.pushPlayers?.(); this.refreshColors(); }
  refreshColors() {
    const me = this.me(); const mats = this.player.avatar?.mats;
    if (this.player.avatar) this.player.avatar.setTeamColor(me && this.teamColor(me.team));
    for (const [id, a] of this.net.avatars) { const p = this.pl(id); a.setColor(p ? this.teamColor(p.team) : null); }
  }
  say(msg) { for (const id of this.net.players.keys()) this.net.sendEvent(id, { k: 'toast', m: msg }); }

  // ------------------------------------------------------------------ Teams
  requestTeam(id, team) {
    if (!this.auth) return; const p = this.pl(id); if (!p) return;
    if (this.state.phase === 'play') return;
    p.team = team === 0 || team === 1 ? team : -1; this.pushPlayers(); this.onChange?.();
  }
  autoTeams(shuffle = true) {
    if (!this.auth) return; const ids = [...this.net.players.keys()];
    if (shuffle) for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    ids.forEach((id, i) => { this.pl(id).team = i % 2; }); this.pushPlayers(); this.onChange?.();
  }
  _members(t, status) { return [...this.net.players.values()].filter(p => p.team === t && (!status || p.status === status)); }

  // ------------------------------------------------------------------ Ablauf
  start() {
    if (!this.auth || this.state.phase === 'play') return;
    const all = [...this.net.players.values()];
    for (const p of all.filter(p => p.team < 0)) { p.team = this._members(0).length <= this._members(1).length ? 0 : 1; }
    for (const p of all) p.status = 'in';
    const s = this.state; s.scores = [0, 0]; s.time = s.win.time || 0; s.winner = null; s.phase = 'play'; s.msg = '';
    for (const p of all) this._toStart(p);
    this._resetTowers();
    this.pushPlayers(); this.changed(); this.say('Los geht\u2019s!');
  }
  end(winner = -1) {
    if (!this.auth || this.state.phase !== 'play') return;
    const s = this.state; s.phase = 'over'; s.winner = winner;
    s.msg = winner >= 0 ? `Team ${s.teams[winner].name} gewinnt!` : 'Unentschieden';
    this.changed(); this.say(s.msg);
  }
  toBuild() {
    if (!this.auth) return; const s = this.state; s.phase = 'build'; s.winner = null; s.msg = '';
    for (const p of this.net.players.values()) p.status = 'in';
    this.pushPlayers(); this.changed();
  }
  _timeout() {
    const s = this.state, by = s.win.by || (s.win.type === 'score' ? 'score' : 'active'); let a, b;
    if (by === 'score') { a = s.scores[0]; b = s.scores[1]; } else { a = this._members(0, 'in').length; b = this._members(1, 'in').length; }
    this.end(a === b ? -1 : a > b ? 0 : 1);
  }
  checkWin() {
    const s = this.state; if (s.phase !== 'play') return;
    if (s.win.type === 'score') for (let t = 0; t < 2; t++) if (s.scores[t] >= s.win.score) return this.end(t);
    if (s.win.type === 'score') return;
    if (!this._members(0).length || !this._members(1).length) return;   // nur mit zwei besetzten Teams
    const a = this._members(0, 'in').length, b = this._members(1, 'in').length;
    if (!a && !b) this.end(-1); else if (!a) this.end(1); else if (!b) this.end(0);
  }

  // ------------------------------------------------------------------ Zonen
  _zoneOf(p, types) { return this.state.zones.filter(z => types.includes(z.type) && z.team === p.team); }
  _pt(z) { return { x: z.x0 + 0.6 + Math.random() * Math.max(0.1, z.x1 - z.x0 - 1.2), z: z.z0 + 0.6 + Math.random() * Math.max(0.1, z.z1 - z.z0 - 1.2) }; }
  tp(p, x, z, lift = 0) { this.net.sendEvent(p.id, { k: 'tp', x, z, lift }); }
  _toStart(p) { const z = this._zoneOf(p, ['start'])[0] || this._zoneOf(p, ['team', 'pen'])[0]; if (z) { const c = this._pt(z); this.tp(p, c.x, c.z); } }
  _toJail(p) { const z = this._zoneOf(p, ['jail'])[0]; if (z) { const c = this._pt(z); this.tp(p, c.x, c.z, 0.5); } }
  _enforce() {
    const me = this.me(); if (!me || me.team < 0 || me.status === undefined) return;
    const b = this.player.body, m = 0.38; let x = b.position.x, z = b.position.z, hit = false;
    for (const q of this.state.zones) {
      if (q.team !== me.team && q.type !== 'team') continue;
      const inside = q.round ? Math.hypot(x - q.cx, z - q.cz) < q.r : (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
      if (me.status === 'in') {
        const out = (q.type === 'team' && q.team !== me.team) || (q.type === 'ban' && q.team === me.team);
        if (out && inside && q.round) { const dx = x - q.cx, dz = z - q.cz, l = Math.hypot(dx, dz) || 1; x = q.cx + dx / l * (q.r + m); z = q.cz + dz / l * (q.r + m); hit = true; }
        else if (out && inside) { const d = [x - q.x0, q.x1 - x, z - q.z0, q.z1 - z], k = d.indexOf(Math.min(...d)); if (k === 0) x = q.x0 - m; else if (k === 1) x = q.x1 + m; else if (k === 2) z = q.z0 - m; else z = q.z1 + m; hit = true; }
        if (q.type === 'pen' && q.team === me.team && !inside) { x = Math.min(Math.max(x, q.x0 + m), q.x1 - m); z = Math.min(Math.max(z, q.z0 + m), q.z1 - m); hit = true; }
      } else if (q.type === 'jail' && q.team === me.team && !inside) { x = Math.min(Math.max(x, q.x0 + m), q.x1 - m); z = Math.min(Math.max(z, q.z0 + m), q.z1 - m); hit = true; }
    }
    if (hit) { b.position.x = x; b.position.z = z; b.velocity.x *= 0.2; b.velocity.z *= 0.2; }
  }
  /** Taste Z: Fadenkreuz-Punkt auf dem Boden als Zonenecke setzen (zwei Ecken = ein Rechteck) */
  placeCorner() {
    if (!this.auth) { this.toast('Nur der Host baut Zonen'); return; }
    const o = new THREE.Vector3(), d = new THREE.Vector3(); this.camera.getWorldPosition(o); this.camera.getWorldDirection(d);
    if (d.y > -0.02) { this.toast('Zum Boden zielen'); return; }
    const t = -o.y / d.y, sn = (v) => Math.round(v * 2) / 2, x = sn(o.x + d.x * t), z = sn(o.z + d.z * t);
    if (!this.corner) { this.corner = { x, z }; this.toast('Ecke 1 gesetzt – Z an der gegenüberliegenden Ecke'); this._rebuildZones(); return; }
    const c = this.corner; this.corner = null;
    if (Math.abs(c.x - x) < 0.5 || Math.abs(c.z - z) < 0.5) { this.toast('Zone zu schmal'); this._rebuildZones(); return; }
    this.addZone({ type: this.tool.type, team: this.tool.team, ...R(c.x, c.z, x, z) });
    this.toast('Zone angelegt: ' + ZONE_TYPES[this.tool.type]);
  }
  addZone(z) { this.state.zones.push({ id: Math.random().toString(36).slice(2, 7), label: '', ...z }); this.changed(); }
  removeZone(i) { this.state.zones.splice(i, 1); this.changed(); }
  _rebuildZones() {
    const sig = JSON.stringify([this.state.zones, this.state.teams.map(t => t.color), this.corner, this.state.sport]);
    if (sig === this._sig) { this._zoneObjs.visible = true; return; } this._sig = sig;
    const g = this._zoneObjs; for (const o of [...g.children]) { g.remove(o); o.traverse?.(n => { n.geometry?.dispose(); n.material?.map?.dispose(); n.material?.dispose(); }); }
    for (const z of this.state.zones) {
      const w = z.x1 - z.x0, d = z.z1 - z.z0, col = z.type === 'team' || z.type === 'ban' || z.type === 'pen' || z.type === 'jail' || z.type === 'start' ? (this.teamColor(z.team) || '#ffffff') : '#cccccc';
      const grp = new THREE.Group(); grp.position.set((z.x0 + z.x1) / 2, 0, (z.z0 + z.z1) / 2); grp.userData.zone = true;
      if (z.round) {   // Kreis (z. B. Torraum): Halbkreis/Kreis um (cx, cz)
        grp.position.set(z.cx, 0, z.cz);
        const fill = new THREE.Mesh(new THREE.CircleGeometry(z.r, 48), new THREE.MeshBasicMaterial({ color: z.type === 'ban' ? 0xff4444 : col, transparent: true, opacity: 0.2, depthWrite: false }));
        fill.rotation.x = -Math.PI / 2; fill.position.y = 0.025; fill.renderOrder = 2; grp.add(fill);
        const ring = new THREE.Mesh(new THREE.RingGeometry(z.r - 0.06, z.r, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.renderOrder = 3; grp.add(ring); g.add(grp); continue;
      }
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: z.type === 'ban' ? 0.2 : 0.16, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2; fill.position.y = 0.025; fill.renderOrder = 2; grp.add(fill);
      const pts = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, zz]) => new THREE.Vector3(x, 0.03, zz));
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: z.type === 'ban' ? 0xff5555 : z.type === 'jail' ? 0x999999 : new THREE.Color(col).lerp(new THREE.Color(0xffffff), 0.4), transparent: true, opacity: 0.9 }));
      line.renderOrder = 3; grp.add(line);
      if (z.type === 'ban' || z.type === 'jail' || z.type === 'pen') {   // dezente Gitterstreifen
        const n = Math.max(2, Math.round(w / 1.0)), sp = [];
        for (let i = 1; i < n; i++) { const x = -w / 2 + (w * i) / n; sp.push(new THREE.Vector3(x, 0.03, -d / 2), new THREE.Vector3(x, 0.03, d / 2)); }
        const ln = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(sp), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 })); ln.renderOrder = 3; grp.add(ln);
      }
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d');
      x.font = '600 26px system-ui, sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(255,255,255,.95)'; x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 5;
      x.fillText((z.label || ZONE_TYPES[z.type]).slice(0, 26), 128, 40);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: 0.85 })); sp.scale.set(2.6, 0.65, 1); sp.position.y = 0.45; sp.userData.label = true; grp.add(sp);
      g.add(grp);
    }
    const nt = this.state.sport?.net;
    if (nt) {   // Volleyballnetz (nur Optik – die Physik liegt beim Host)
      const cv = document.createElement('canvas'); cv.width = cv.height = 32; const c = cv.getContext('2d'); c.strokeStyle = 'rgba(245,245,245,.9)'; c.lineWidth = 2; c.strokeRect(0, 0, 32, 32);
      const tx = new THREE.CanvasTexture(cv); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(nt.hw * 2 / 0.1, (nt.top - nt.bot) / 0.1);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(nt.hw * 2, nt.top - nt.bot), new THREE.MeshBasicMaterial({ map: tx, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
      mesh.rotation.y = Math.PI / 2; mesh.position.set(nt.x, (nt.top + nt.bot) / 2, 0); g.add(mesh);
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, nt.hw * 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); tape.position.set(nt.x, nt.top, 0); g.add(tape);
      for (const sz of [-1, 1]) { const po = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, nt.top + 0.1, 12), new THREE.MeshStandardMaterial({ color: 0x2b333c, metalness: 0.6, roughness: 0.4 })); po.position.set(nt.x, (nt.top + 0.1) / 2, sz * (nt.hw + 0.15)); g.add(po); }
    }
    if (this.corner) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 10), new THREE.MeshBasicMaterial({ color: 0xffcc33, transparent: true, opacity: 0.8 })); m.position.set(this.corner.x, 0.8, this.corner.z); g.add(m);
    }
  }

  // ------------------------------------------------------------------ Treffer / Fangen / Regeln
  ballContact(item, other, contact) {
    if (!this.auth) return;
    const pid = other?.userData?.playerId;
    if (pid === undefined) { if (item.live && item.thrower !== undefined) item.live = false; return; }
    if (!item.live || item.thrower === pid || this.state.phase !== 'play') return;
    const v = item.body.velocity; if (Math.hypot(v.x, v.y, v.z) < 2.5) return;
    const key = item.nid + ':' + pid, now = performance.now(); if (now - (this._cool.get(key) || 0) < 600) return; this._cool.set(key, now);
    item.live = false; this.fire('hit', pid, item.thrower);
  }
  onCatch(ball, pid) {
    if (!this.auth) return; const live = ball.live, th = ball.thrower; ball.live = false;
    if (!live || th === undefined || th === pid || this.state.phase !== 'play') return;
    this.say(`${this.pl(pid)?.name || '?'} fängt den Ball!`); this.fire('catch', pid, th);
  }
  onBasket(ball, i) {
    if (this.state.sport?.kind === 'basketball') {   // Korb rechts (x>0) gehört Team Blau, Rot trifft dort
      if (!this.auth || this.state.phase !== 'play') return; const h = this.extras.hoops[i]; if (!h) return;
      this._scorePoint(h.x > 0 ? 0 : 1, 'Korb!'); return;
    }
    if (!this.auth || this.state.phase !== 'play' || ball.thrower === undefined) return;
    this.say(`${this.pl(ball.thrower)?.name || '?'} trifft den Korb!`); this.fire('basket', ball.thrower, ball.thrower);
  }
  fire(on, vid, tid) {
    if (this.state.phase !== 'play') return;
    const V = this.pl(vid), T = this.pl(tid); if (!V || V.team < 0) return;
    const hits = this.state.rules.filter(r => {
      if (r.on !== on) return false;
      if (r.victim !== 'any' && V.team !== r.victim) return false;
      if (r.thrower === 'same' && !(T && T.team === V.team)) return false;
      if (r.thrower === 'other' && !(T && T.team >= 0 && T.team !== V.team)) return false;
      if (r.victimStatus && r.victimStatus !== 'any' && V.status !== r.victimStatus) return false;
      if (r.throwerStatus && r.throwerStatus !== 'any' && (!T || T.status !== r.throwerStatus)) return false;
      return true;
    });
    if (!hits.length) return;
    const ctx = { V, T, vt: V.team, tt: T ? T.team : -1 };
    for (const r of hits) for (const a of r.actions) this._act(a, ctx);
    this.pushPlayers(); this.changed(); this.checkWin();
  }
  _act(a, { V, T, vt, tt }) {
    const who = a.who === 'thrower' ? T : V, n = a.n ?? 1;
    switch (a.a) {
      case 'out': if (who && who.status === 'in') { who.status = 'out'; this.say(`${who.name} ist raus`); this._toJail(who); } break;
      case 'free': {
        if (a.who === 'teamVictim' || a.who === 'teamThrower') {
          const team = a.who === 'teamVictim' ? vt : tt; let k = n;
          for (const p of this._members(team, 'out')) { if (k-- <= 0) break; this._free(p); }
        } else if (who && who.status === 'out') this._free(who);
        break;
      }
      case 'score': if (who && who.team >= 0) this.state.scores[who.team] += n; break;
      case 'teleport': if (who) this.tp(who, a.x ?? 0, a.z ?? 0); break;
      case 'team': if (who) { who.team = a.n === 'swap' ? 1 - who.team : (a.n === 0 || a.n === 1 ? a.n : who.team); this._toStart(who); } break;
      case 'end': this.end(a.n === 0 || a.n === 1 ? a.n : -1); break;
    }
  }
  _free(p) { p.status = 'in'; this.say(`${p.name} ist wieder drin`); const z = this._zoneOf(p, ['start', 'team', 'pen'])[0]; if (z) { const c = this._pt(z); this.tp(p, c.x, c.z); } }

  // ------------------------------------------------------------------ Regeln bearbeiten
  newRule() { return { on: 'hit', victim: 'any', thrower: 'other', victimStatus: 'in', throwerStatus: 'any', actions: [{ a: 'out', who: 'victim' }] }; }
  addRule(r) { this.state.rules.push(r || this.newRule()); this.changed(); }
  removeRule(i) { this.state.rules.splice(i, 1); this.changed(); }

  // ------------------------------------------------------------------ Vorlagen & Bausteine
  clearSpawned() { this._towers = []; if (this.state) this.state.towers = []; for (const it of this.spawned) if (this.equip.items.includes(it)) this.equip.remove(it); this.spawned = []; for (const b of this._bodies || []) this.equip.world.removeBody(b); this._bodies = []; }
  addBalls(n = 2, type = 'volleyball', x = 0, z = 0) { if (!this.auth) return; for (let i = 0; i < n; i++) this.spawned.push(this.equip.makeBall(type, { x: x + (i - (n - 1) / 2) * 0.5, y: 1.0 + i * 0.25, z })); }
  addBench(x = 0, z = 0, yaw = 0) { if (!this.auth) return; this.spawned.push(this.extras.makeBench({ x, y: 0.22, z }, yaw)); }
  addTower(team, x, z) {
    if (!this.auth) return; const E = this.extras;
    const box = E.makeSmallBox({ x, y: 0.205, z }, 0), cone = E.makeCone({ x, y: 0.56, z }, 1), ball = this.equip.makeBall('basketball', { x, y: 0.88, z });
    ball.noPick = true; this.spawned.push(box, cone, ball);
    (this._towers ||= []).push({ team, x, z, box, cone, ball, down: false }); (this.state.towers ||= []).push({ team, x, z, down: false });
  }
  _resetTowers() {
    for (const [i, t] of (this._towers || []).entries()) {
      t.down = false; if (this.state.towers[i]) this.state.towers[i].down = false; t.ball.noPick = true;
      for (const [it, y] of [[t.box, 0.205], [t.cone, 0.56], [t.ball, 0.88]]) { const b = it.body; b.position.set(t.x, y, t.z); b.quaternion.set(0, 0, 0, 1); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); }
    }
  }
  /** Ball vom Kasten gefallen -> Gegner-Team (Angreifer) befreit alle Gefangenen und bekommt einen Punkt */
  _towerUpdate() {
    const s = this.state; if (!this._towers?.length || s.phase !== 'play') return;
    for (const [i, t] of this._towers.entries()) {
      if (t.down) continue; const p = t.ball.body.position;
      if (t.ball.held || Math.hypot(p.x - t.x, p.z - t.z) > 0.3 || p.y < 0.7) {
        t.down = true; t.ball.noPick = false; if (s.towers[i]) s.towers[i].down = true;
        const att = 1 - t.team; s.scores[att]++;
        for (const p2 of this._members(att, 'out')) this._free(p2);
        this.say(`Turm von ${s.teams[t.team].name} gefallen – ${s.teams[att].name} ist frei! (${s.scores[att]}/3)`); this.changed();
        if (s.scores[att] >= 3) this.end(att);
      }
    }
  }
  addMattenberg(x = 0, z = 0) {
    if (!this.auth) return; const col = '#2a5db8', E = this.equip, h = 0.25;
    const layers = [[-1, 0, 1], [-0.5, 0.5], [0]];
    layers.forEach((xs, li) => xs.forEach(dx => this.spawned.push(E.makeMat({ x: x + dx, y: 0.14 + li * (h + 0.005), z }, 0, col))));
  }
  _aheadPoint() { const p = this.player, yaw = p.yaw || 0, b = p.body.position; return { x: Math.max(-18, Math.min(18, b.x - Math.sin(yaw) * 3.5)), z: Math.max(-8, Math.min(8, b.z - Math.cos(yaw) * 3.5)) }; }
  applyTemplate(name) {
    if (!this.auth || this.state.phase === 'play') return;
    const s = this.state, K = (on, o) => ({ on, victim: 'any', thrower: 'other', victimStatus: 'in', throwerStatus: 'any', actions: [], ...o });
    this.clearSpawned(); this.corner = null; s.sport = null;
    const A = '#d9482b', B = '#2b7fd9';
    s.tpl = name; s.scores = [0, 0]; s.winner = null; s.msg = '';
    if (name === 'leer') { s.zones = []; s.rules = []; s.win = { type: 'lastTeam', score: 5, time: 0, by: 'active' }; s.teams = [{ name: 'Rot', color: A }, { name: 'Blau', color: B }]; }
    if (name === 'voelker' || name === 'panther') {
      s.teams = [{ name: 'Rot', color: A }, { name: 'Blau', color: B }];
      s.zones = [
        { type: 'pen', team: 0, label: 'Feld Rot', ...R(-16, -10, -0.5, 10) }, { type: 'pen', team: 1, label: 'Feld Blau', ...R(0.5, -10, 16, 10) },
        { type: 'jail', team: 0, label: 'Gefängnis Rot', ...R(16.5, -9.5, 19.5, 9.5) }, { type: 'jail', team: 1, label: 'Gefängnis Blau', ...R(-19.5, -9.5, -16.5, 9.5) },
      ].map(z => ({ id: Math.random().toString(36).slice(2, 7), ...z }));
      s.rules = [
        K('hit', { actions: [{ a: 'out', who: 'victim' }] }),
        K('hit', { throwerStatus: 'out', actions: [{ a: 'free', who: 'thrower' }] }),
        K('catch', { actions: [{ a: 'out', who: 'thrower' }, { a: 'free', who: 'teamVictim', n: 1 }] }),
      ];
      s.win = { type: 'lastTeam', score: 5, time: 600, by: 'active' };
      this.addBalls(2, 'volleyball', 0, 0);
      if (name === 'panther') {
        this.addMattenberg(0, 0);
        // Pantherball: schon ein Treffer befreit den (ausgeschiedenen) Werfer, ein Korbtreffer befreit das ganze Team
        s.rules = [
          K('hit', { actions: [{ a: 'out', who: 'victim' }] }),
          K('hit', { throwerStatus: 'out', actions: [{ a: 'free', who: 'thrower' }] }),
          K('basket', { thrower: 'same', victimStatus: 'any', actions: [{ a: 'free', who: 'teamVictim', n: 99 }] }),
        ];
      }
    }
    if (name === 'kasten') {
      // Kastenball: wie Völkerball, aber jedes Team verteidigt 3 Kästen mit Hütchen und Basketball. Fällt ein Ball runter, sind alle Gefangenen des Gegners (= Werfer-Team) frei.
      s.teams = [{ name: 'Rot', color: A }, { name: 'Blau', color: B }];
      s.zones = [
        { type: 'pen', team: 0, label: 'Feld Rot', ...R(-16, -10, -0.5, 10) }, { type: 'pen', team: 1, label: 'Feld Blau', ...R(0.5, -10, 16, 10) },
        { type: 'jail', team: 0, label: 'Gefängnis Rot', ...R(16.5, -9.5, 19.5, 9.5) }, { type: 'jail', team: 1, label: 'Gefängnis Blau', ...R(-19.5, -9.5, -16.5, 9.5) },
      ].map(z => ({ id: Math.random().toString(36).slice(2, 7), ...z }));
      s.rules = [
        K('hit', { actions: [{ a: 'out', who: 'victim' }] }),
        K('hit', { throwerStatus: 'out', actions: [{ a: 'free', who: 'thrower' }] }),
        K('catch', { actions: [{ a: 'out', who: 'thrower' }, { a: 'free', who: 'teamVictim', n: 1 }] }),
      ];
      s.win = { type: 'lastTeam', score: 3, time: 600, by: 'active' };
      this.addBalls(3, 'volleyball', 0, 0);
      for (const t of [0, 1]) for (const z of [-6, 0, 6]) this.addTower(t, t === 0 ? -13 : 13, z);
    }
    if (name === 'huehner') {
      // Zwei Hälften, man wirft sich ab. Getroffene gehen auf die Bank im gegnerischen Feld; fängt man dort einen direkten Ball, ist man wieder frei.
      s.teams = [{ name: 'Rot', color: A }, { name: 'Blau', color: B }];
      s.zones = [
        { type: 'pen', team: 0, label: 'Feld Rot', ...R(-16, -10, -0.5, 10) }, { type: 'pen', team: 1, label: 'Feld Blau', ...R(0.5, -10, 16, 10) },
        { type: 'jail', team: 0, label: 'Bank Rot (im Feld Blau)', ...R(13.9, -1.5, 15.1, 1.5) }, { type: 'jail', team: 1, label: 'Bank Blau (im Feld Rot)', ...R(-15.1, -1.5, -13.9, 1.5) },
      ].map(z => ({ id: Math.random().toString(36).slice(2, 7), ...z }));
      s.rules = [
        K('hit', { actions: [{ a: 'out', who: 'victim' }] }),
        K('catch', { victimStatus: 'out', thrower: 'any', actions: [{ a: 'free', who: 'victim' }] }),
      ];
      s.win = { type: 'lastTeam', score: 5, time: 600, by: 'active' };
      this.addBench(14.5, 0, Math.PI / 2); this.addBench(-14.5, 0, Math.PI / 2);
      this.addBalls(2, 'volleyball', 0, 0);
    }
    if (name === 'handball' || name === 'basketball' || name === 'volleyball') this._sportTemplate(name, A, B, K);
    this.changed();
  }
  /** Sport-Vorlagen: Handball (3 Schritte, Torraum-Kreis), Basketball (2 Schritte, Körbe), Volleyball (Netz, Pritschen) */
  _sportTemplate(name, A, B, K) {
    const s = this.state, id = (z) => ({ id: Math.random().toString(36).slice(2, 7), ...z });
    s.teams = [{ name: 'Rot', color: A }, { name: 'Blau', color: B }]; s.rules = [];
    const circle = (team, cx, cz, r, label) => id({ type: 'ban', team, label, round: true, cx, cz, r, ...R(cx - r, cz - r, cx + r, cz + r) });
    if (name === 'handball') {
      const X = 19.5, Z = 10;
      s.zones = [id({ type: 'pen', team: 0, label: 'Spielfeld', ...R(-X, -Z, X, Z) }), id({ type: 'pen', team: 1, label: 'Spielfeld', ...R(-X, -Z, X, Z) }),
        id({ type: 'start', team: 0, label: 'Start Rot', ...R(-9, -4, -3, 4) }), id({ type: 'start', team: 1, label: 'Start Blau', ...R(3, -4, 9, 4) }),
        circle(0, X, 0, 6, 'Torraum (Kreis)'), circle(1, -X, 0, 6, 'Torraum (Kreis)')];   // Angreifer dürfen nicht in den gegnerischen Kreis
      s.sport = { kind: 'handball', steps: 3, steal: true, noHold: false, goals: [{ team: 1, x0: X - 0.2, x1: X + 1.0, z0: -1.5, z1: 1.5 }, { team: 0, x0: -X - 1.0, x1: -X + 0.2, z0: -1.5, z1: 1.5 }] };
      for (const sx of [1, -1]) this.spawned.push(this.equip.makeGoal({ x: sx * X, y: 0.05, z: 0 }, -sx * Math.PI / 2));
      s.win = { type: 'score', score: 15, time: 600, by: 'score' };
      this.addBalls(1, 'handball', 0, 0);
    } else if (name === 'basketball') {
      const X = 14, Z = 7.5;
      s.zones = [id({ type: 'pen', team: 0, label: 'Spielfeld', ...R(-X, -Z, X, Z) }), id({ type: 'pen', team: 1, label: 'Spielfeld', ...R(-X, -Z, X, Z) }),
        id({ type: 'start', team: 0, label: 'Start Rot', ...R(-8, -3, -3, 3) }), id({ type: 'start', team: 1, label: 'Start Blau', ...R(3, -3, 8, 3) })];
      s.sport = { kind: 'basketball', steps: 2, steal: true, noHold: false };
      s.win = { type: 'score', score: 21, time: 420, by: 'score' };
      this.addBalls(1, 'basketball', 0, 0);
    } else {
      s.zones = [id({ type: 'pen', team: 0, label: 'Feld Rot', ...R(-9, -4.5, -0.35, 4.5) }), id({ type: 'pen', team: 1, label: 'Feld Blau', ...R(0.35, -4.5, 9, 4.5) }),
        id({ type: 'start', team: 0, label: 'Start Rot', ...R(-7, -2, -3, 2) }), id({ type: 'start', team: 1, label: 'Start Blau', ...R(3, -2, 7, 2) })];
      s.sport = { kind: 'volley', steps: 0, steal: false, noHold: true, net: { x: 0, hw: 4.7, top: 2.43, bot: 1.0 } };
      s.win = { type: 'score', score: 11, time: 480, by: 'score' };
      const nb = new CANNON.Body({ type: CANNON.Body.STATIC, material: this.equip.world.M.soft }); nb.addShape(new CANNON.Box(new CANNON.Vec3(0.03, 0.715, 4.7))); nb.position.set(0, 1.715, 0);
      nb.userData = { surface: 'soft', sfx: 'mat' }; this.equip.world.addBody(nb); this._bodies = [...(this._bodies || []), nb];
      this.addBalls(1, 'volleyball', -5, 0);
    }
  }
  _scorePoint(team, msg) {
    const s = this.state; if (s.phase !== 'play') return;
    s.scores[team] += s.sport?.kind === 'basketball' ? 2 : 1; this.say(`${msg} – Punkt ${s.teams[team].name}!`); this.changed(); this.checkWin();
  }
  /** Bälle, die ruhig außerhalb aller Felder liegen (z. B. hinter dem gegnerischen Gefängnis), kommen nach 6 s zurück in die Mitte */
  _lostBalls(dt) {
    const s = this.state; if (s.sport || !s.zones.length) return;
    const pens = s.zones.filter(z => z.type === 'pen' || z.type === 'team');
    if (!pens.length) return;
    for (const it of this.spawned) {
      if (it.kind !== 'ball' || !this.equip.items.includes(it)) continue;
      const p = it.body.position, v = it.body.velocity;
      const inside = it.held || pens.some(z => p.x >= z.x0 - 0.3 && p.x <= z.x1 + 0.3 && p.z >= z.z0 - 0.3 && p.z <= z.z1 + 0.3);
      if (inside || Math.hypot(v.x, v.y, v.z) > 0.8) { it._lost = 0; continue; }
      it._lost = (it._lost || 0) + dt;
      if (it._lost > 6) { it._lost = 0; this._resetBall(it, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 6); }
    }
  }
  _resetBall(it, x, z) { const b = it.body; b.position.set(x, this.state.sport?.kind === 'volley' ? 0.2 : 1.6, z); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); it.live = false; it.thrower = undefined; it._air = false; it._cd = performance.now() + 1500; }
  _sportUpdate() {
    const sp = this.state.sport; if (!sp || this.state.phase !== 'play') return;
    const now = performance.now();
    for (const it of this.equip.items) {
      if (it.kind !== 'ball' || it.held || now < (it._cd || 0)) continue; const p = it.body.position, r = it.body.shapes[0]?.radius || 0.11;
      if (sp.goals) for (const g of sp.goals) if (p.x > g.x0 && p.x < g.x1 && p.z > g.z0 && p.z < g.z1 && p.y < 2.1) {
        this._scorePoint(1 - g.team, 'Tor!'); this._resetBall(it, 0, 0); break;
      }
      if (sp.kind === 'volley') {
        if (p.y > 0.5) it._air = true;
        else if (it._air && p.y <= r + 0.05) {
          it._air = false; const inC = Math.abs(p.x) < 9 && Math.abs(p.z) < 4.5, th = this.pl(it.thrower)?.team;
          let win = -1; if (inC) win = p.x < 0 ? 1 : 0; else if (th === 0 || th === 1) win = 1 - th;
          if (win >= 0) { this._scorePoint(win, inC ? 'Ball am Boden' : 'Aus'); this._resetBall(it, win === 0 ? -5 : 5, 0); }
        }
      }
    }
  }
  _unused() {
  }
  addComponent(kind) {
    if (!this.auth) return; const p = this._aheadPoint();
    if (kind === 'mattenberg') this.addMattenberg(p.x, p.z); else if (kind === 'baelle') this.addBalls(2, 'volleyball', p.x, p.z);
    else if (kind === 'handbaelle') this.addBalls(2, 'handball', p.x, p.z);
    else if (kind === 'trampolin') this.spawned.push(this.extras.makeTrampoline({ x: p.x, y: 0.25, z: p.z }, 0));
    else if (kind === 'huetchen') { for (let i = 0; i < 5; i++) this.spawned.push(this.extras.makeCone({ x: p.x + (i - 2) * 0.5, y: 0.2, z: p.z }, 0)); }
    else if (kind === 'bank') this.addBench(p.x, p.z, this.player.yaw || 0);
    this.changed();
  }

  // ------------------------------------------------------------------ Frame
  update(dt) {
    const s = this.state;
    if (s.phase === 'play') {
      if (s.win.time > 0 && s.time > 0) { s.time = Math.max(0, s.time - dt); if (this.auth && s.time <= 0) this._timeout(); }
      this._enforce();
      if (this.auth) { this._sportUpdate(); this._lostBalls(dt); this._towerUpdate(); }
    }
    if (this.auth) {
      for (const it of this.equip.items) if (it.kind === 'ball' && it.live && it.held) it.live = false;
      this._acc += dt; if (this._acc > 1) { this._acc = 0; if (this.net.online) this.net.pushGame(s); }
    }
    const show = s.phase !== 'play' || true; this._zoneObjs.visible = show;
    for (const g of this._zoneObjs.children) for (const c of g.children) if (c.userData.label) c.visible = s.phase !== 'play';
  }
}
