// Multiplayer (Peer-to-Peer über WebRTC/PeerJS). Der Host simuliert die gesamte Physik und alle Interaktionen,
// Clients bewegen ihren eigenen Spieler lokal und schicken Pose + Eingaben. Die Welt wird als Schnappschuss (20 Hz) gespiegelt.
import * as THREE from 'three';
import * as P from './phys-defs.js';
import { Avatar } from './avatar.js';
import { GYM_TYPES } from './motion.js';
import { Interaction } from './interaction.js';

const { CANNON } = P;
export const NET_VERSION = 1;
const DIR_ID = 'shalle-dir-v1';   // Verzeichnis-Peer für öffentliche Lobbys
const CID = Math.random().toString(36).slice(2) + Date.now().toString(36);   // eindeutige Kennung dieses Browser-Tabs (gegen Doppel-Einträge)
const TICK = 1 / 30;
const r3 = (v) => Math.round(v * 1000) / 1000;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EDGE = ['actionDown', 'actionUp', 'dropPressed', 'unrollPressed', 'doorPressed', 'buildPressed', 'fixPressed', 'loosenPressed', 'catchPressed', 'kickPressed', 'dribblePressed'];
const NUM = ['rotatePressed', 'rotXPressed', 'rotZPressed'];
const HELD = ['actionHeld', 'aimHeld'];

const MAKERS = {
  equip: ['makeBall', 'makeMat', 'makeRoll', 'makeRunner', 'makeGoal', 'makeBallCart', 'makeMatCart'],
  extras: ['makePost', 'makeBar', 'makeNetRoll', '_finishNet', 'removeNet', 'makeBigBox', '_spawnTrolley', '_spawnPart', 'loosenBigBox', 'tightenBigBox', 'makeSmallBox', 'makeBigMat', 'makeBeam', 'makeParallel', 'makeBench', 'makeCone', 'makeTrampoline', 'makeGear', 'toggleTable'],
};

export const MAX_PLAYERS = 12;

/** Mitspieler-Avatar mit Namensschild (Pose wird interpoliert) */
class RemoteAvatar {
  constructor(scene, name, color) {
    this.scene = scene;
    this.avatar = new Avatar(); this.avatar.setThirdPerson(true); this.avatar.setLook(name || 'Gast');
    this.rig = new THREE.Group(); this.pivot = new THREE.Group(); this.inner = new THREE.Group(); this.avatarYaw = new THREE.Group();
    this.pivotH = 0.93;
    this.rig.add(this.pivot); this.pivot.add(this.inner); this.pivot.position.y = this.pivotH; this.inner.position.y = -this.pivotH;
    this.avatarYaw.add(this.avatar.root); this.avatarYaw.position.z = 0.17; this.inner.add(this.avatarYaw);
    scene.add(this.rig);
    this.pose = null; this.cur = null;
    this.setName(name); this.setColor(color);
  }
  setColor(c) { this.avatar.setTeamColor(c); }
  setKit(k) {
    if (!k) { this.avatar.applyKit(null, null); return; }
    const im = new Image(); im.onload = () => this.avatar.applyKit(k.colors, im); im.src = k.atlas;
  }
  setName(name) {
    if (this.tag) { this.rig.remove(this.tag); this.tag.material.map.dispose(); this.tag.material.dispose(); }
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
    x.font = '600 30px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = 'rgba(10,14,20,.55)'; const w = Math.min(250, x.measureText(name).width + 28); x.beginPath(); x.roundRect(128 - w / 2, 10, w, 44, 22); x.fill();
    x.fillStyle = '#fff'; x.fillText(name, 128, 33);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    this.tag.scale.set(0.9, 0.225, 1); this.tag.position.y = 2.15; this.tag.renderOrder = 5; this.rig.add(this.tag);
  }
  setPose(p) {
    if (!p || p === this.pose) return; this.pose = p; this.buf ||= [];
    const now = performance.now(); this.buf.push({ t: now, p }); if (this.buf.length > 10) this.buf.shift();
    if (!this.cur) this.cur = JSON.parse(JSON.stringify(p));
  }
  update(dt) {
    const p = this.pose, c = this.cur; if (!p) return;
    // Snapshot-Interpolation: ~100 ms hinter der Echtzeit, dadurch gleichmäßige Bewegung statt Ruckeln
    const T = performance.now() - 100, B = this.buf; let a = B[0], b = B[0], f = 0;
    for (let i = B.length - 1; i >= 0; i--) { if (B[i].t <= T) { a = B[i]; b = B[i + 1] || B[i]; break; } a = B[i]; b = B[i]; }
    if (b !== a) f = Math.min(1, Math.max(0, (T - a.t) / Math.max(1, b.t - a.t)));
    const A = a.p, Bp = b.p, L = (x, y) => x + (y - x) * f;
    for (let i = 0; i < 3; i++) c.p[i] = L(A.p[i], Bp.p[i]);
    if (Math.hypot(A.p[0] - Bp.p[0], A.p[2] - Bp.p[2]) > 4) for (let i = 0; i < 3; i++) c.p[i] = Bp.p[i];   // Teleport
    c.ry = A.ry + wrap(Bp.ry - A.ry) * f; c.by = A.by + wrap(Bp.by - A.by) * f;
    for (const key of ['rx', 'rz', 'sp', 'air', 'dip', 'pit', 'cr', 'ln']) c[key] = L(A[key], Bp[key]);
    c.md = Bp.md; c.spr = Bp.spr; c.gt = f < 0.5 ? A.gt : Bp.gt; c.gu = A.gt === Bp.gt ? L(A.gu || 0, Bp.gu || 0) : (f < 0.5 ? A.gu : Bp.gu);
    this.rig.visible = !p.ed; this.ed = !!p.ed;
    this.rig.position.set(c.p[0], c.p[1], c.p[2]); this.rig.rotation.y = c.ry;
    this.pivot.rotation.set(c.rx, 0, c.rz); this.avatarYaw.rotation.y = c.by - c.ry;
    this.rig.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.avatar.root.matrixWorld).invert();
    const hand = (h) => h ? { weight: h[3], grip: h[4], pos: new THREE.Vector3(h[0], h[1], h[2]).applyMatrix4(inv) } : null;
    const hh = p.h || [];
    const md = new THREE.Vector3(c.md[0], 0, c.md[1]);
    this.avatar.update(dt, { speed: c.sp, moveDir: md, airborne: c.air, dip: c.dip, hands: { left: hand(hh[0]), right: hand(hh[1]) }, lookPitch: c.pit, pose: { crouch: c.cr, lean: c.ln }, sprint: !!c.spr, gym: c.gt ? { type: GYM_TYPES[c.gt], u: c.gu || 0 } : null });
  }
  dispose() { this.scene.remove(this.rig); }
}

class NetInput { // Eingabe eines entfernten Spielers (Host-seitig)
  constructor() { this.isTouch = false; this.touchGrab = false; this.locked = true; this.started = true; this.keys = new Set(); this.move = { x: 0, y: 0 }; this.resetEdges(); this.actionHeld = false; this.aimHeld = false; }
  resetEdges() { for (const k of EDGE) this[k] = false; for (const k of NUM) this[k] = 0; this.jumpPressed = false; this.climbPressed = false; this.gymPressed = null; this.tapO = null; }
  resetTouchGrab() {}
  setContext() {}
  axes() { return { x: 0, y: 0 }; }
}

export class Net {
  constructor(ctx) {
    Object.assign(this, ctx);   // scene, world, equip, extras, hall, player, inter, input, camera, toast, sound
    this.mode = 'solo'; this.myId = 0; this.myName = 'Spieler';
    this.peer = null; this.conns = new Map(); this.conn = null;
    this.players = new Map();   // id -> { id, name, team, status, score, remote?: {...} }
    this.avatars = new Map();   // id -> RemoteAvatar
    this.kits = new Map(); this.myKit = null;
    this.byNid = new Map(); this.log = []; this.recording = true; this.replaying = false; this._depth = 0; this._pendingNids = [];
    this.lastSent = new Map(); this.tickAcc = 0; this.fullAcc = 0; this.tick = 0;
    this.pending = {}; this.sendAcc = 0;
    this.game = null; this.onStatus = null; this.onGame = null; this.onPlayers = null;
    this.myHands = null; this.myHeld = false; this.myCharge = 0; this.remoteTrail = null;
    this.stockCount = this.equip.items.length;
    this.equip.items.forEach((it, i) => { it.nid = i; this.byNid.set(i, it); });
    this._nid = this.equip.items.length;
    this._instrument();
    this.player.body.userData = { ...(this.player.body.userData || {}), playerId: 0 };
    this.players.set(0, { id: 0, name: this.myName, team: -1, status: 'in', score: 0 });
    this.inter.pid = 0; this._hookInteraction(this.inter);
  }

  get isHost() { return this.mode === 'host'; }
  get isClient() { return this.mode === 'client'; }
  get online() { return this.mode !== 'solo'; }
  get hasBots() { return !!this.bots?.count; }

  // ------------------------------------------------------------------ Instrumentierung (Erzeuger werden mitgeschrieben)
  _ser(v) {
    if (v && v.body && v.kind && v.nid !== undefined) return { $i: v.nid };
    if (v && v.x !== undefined && v.w !== undefined) return { $q: [v.x, v.y, v.z, v.w] };
    if (v && v.x !== undefined && v.z !== undefined && v.item !== undefined) return { $s: this.extras.sockets.indexOf(v) };
    if (Array.isArray(v)) return v.map(x => this._ser(x));
    if (v && typeof v === 'object') { if (v.x !== undefined) return { x: r3(v.x), y: r3(v.y ?? 0), z: r3(v.z) }; const o = {}; for (const k in v) o[k] = this._ser(v[k]); return o; }
    return v;
  }
  _de(v) {
    if (v && typeof v === 'object') {
      if (v.$i !== undefined) return this.byNid.get(v.$i);
      if (v.$q) return new CANNON.Quaternion(...v.$q);
      if (v.$s !== undefined) return this.extras.sockets[v.$s];
      if (Array.isArray(v)) return v.map(x => this._de(x));
      const o = {}; for (const k in v) o[k] = this._de(v[k]); return o;
    }
    return v;
  }
  _instrument() {
    const net = this, E = this.equip;
    const origReg = E.register.bind(E);
    E.register = function (...a) {
      const it = origReg(...a);
      if (net._pendingNids.length) it.nid = net._pendingNids.shift(); else it.nid = net._nid++;
      net.byNid.set(it.nid, it);
      if (net.isClient) net._mirror(it);
      return it;
    };
    const origRm = E.remove.bind(E);
    E.remove = function (it) {
      origRm(it); net.byNid.delete(it.nid); net.lastSent.delete(it.nid);
      if (net._depth === 0 && net.recording && !net.replaying) net._emitLog({ t: 'rm', nid: it.nid });
    };
    for (const [oname, names] of Object.entries(MAKERS)) {
      const obj = oname === 'equip' ? E : this.extras;
      for (const m of names) {
        const orig = obj[m]; if (typeof orig !== 'function') continue;
        obj[m] = function (...args) {
          if (net.replaying || !net.recording || net.isClient) return orig.apply(this, args);
          const before = new Set(E.items); net._depth++;
          let r; try { r = orig.apply(this, args); } finally { net._depth--; }
          if (net._depth === 0) {
            const made = E.items.filter(i => !before.has(i)).map(i => i.nid), gone = [...before].filter(i => !E.items.includes(i)).map(i => i.nid);
            if (made.length || gone.length) net._emitLog({ t: 'mk', o: oname, m, a: args.map(a => net._ser(a)), made, gone });
          }
          return r;
        };
      }
    }
  }
  _emitLog(ev) { this.log.push(ev); this._bc(ev); }
  _mirror(it) { // Client: Körper werden vom Host bewegt
    const b = it.body; if (b.type === CANNON.Body.STATIC) return;
    b.type = CANNON.Body.KINEMATIC; b.mass = 0; b.updateMassProperties(); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.allowSleep = false;
  }
  _replay(ev) {
    if (ev.t === 'rm') { const it = this.byNid.get(ev.nid); if (it) { this.replaying = true; this.equip.remove(it); this.replaying = false; } return; }
    if (ev.t !== 'mk') return;
    const obj = ev.o === 'equip' ? this.equip : this.extras;
    const args = ev.a.map(a => this._de(a));
    if (args.some(a => a === undefined)) return;
    this.replaying = true; this._pendingNids = [...ev.made];
    try { obj[ev.m](...args); } catch (e) { console.error('replay', ev.m, e); }
    this._pendingNids = []; this.replaying = false;
    for (const nid of ev.gone) { const it = this.byNid.get(nid); if (it) { this.replaying = true; this.equip.remove(it); this.replaying = false; } }
  }

  // ------------------------------------------------------------------ Verbindungsaufbau
  _peerOpts() {
    const q = new URLSearchParams(location.search), o = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };
    if (q.get('peerhost')) Object.assign(o, { host: q.get('peerhost'), port: +(q.get('peerport') || 9000), path: '/', secure: q.get('peersecure') === '1' });
    return o;
  }
  static makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
  hostLobby(name, tries = 0) {
    if (this.mode === 'host' && this.code) { if (name) { this.myName = name; this.players.get(0).name = name; } return Promise.resolve(this.code); }   // Lobby besteht schon: gleicher Code
    if (this.mode === 'client') return Promise.reject(new Error('Du bist bereits in einer Lobby'));
    return new Promise((resolve, reject) => {
      if (typeof Peer === 'undefined') return reject(new Error('PeerJS nicht geladen'));
      this.myName = name || 'Host'; this.players.get(0).name = this.myName;
      if (this._hostingP) return this._hostingP.then(resolve, reject);
      const code = this._lastCode && tries === 0 ? this._lastCode : Net.makeCode(); const peer = new Peer('shalle-' + code, this._peerOpts());
      peer.on('open', () => { this.peer = peer; this.code = code; this._lastCode = code; this.mode = 'host'; this.recording = true; this._startHost(); resolve(code); });
      peer.on('error', (e) => { if (e.type === 'unavailable-id' && tries < 5) { peer.destroy(); this.hostLobby(name, tries + 1).then(resolve, reject); } else reject(e); });
    });
  }
  _startHost() {
    this.peer.on('connection', (conn) => {
      conn.on('open', () => { /* wartet auf hello */ });
      conn.on('data', (m) => this._hostMsg(conn, m));
      conn.on('close', () => this._dropPeer(conn));
      conn.on('error', () => this._dropPeer(conn));
    });
    this.onStatus?.('host');
  }
  joinLobby(code, name) {
    if (this.mode !== 'solo') return Promise.reject(new Error('Du bist bereits in einer Lobby'));
    return new Promise((resolve, reject) => {
      if (typeof Peer === 'undefined') return reject(new Error('PeerJS nicht geladen'));
      this.myName = name || 'Gast'; code = (code || '').trim().toUpperCase();
      const peer = new Peer(undefined, this._peerOpts()); this.peer = peer;
      const fail = (e) => { try { peer.destroy(); } catch (_) {} reject(e instanceof Error ? e : new Error(e?.type || 'Verbindung fehlgeschlagen')); };
      const to = setTimeout(() => fail(new Error('Zeitüberschreitung – Code falsch oder Host nicht erreichbar')), 15000);
      peer.on('error', (e) => { clearTimeout(to); fail(e.type === 'peer-unavailable' ? new Error('Lobby nicht gefunden') : e); });
      peer.on('open', () => {
        const conn = peer.connect('shalle-' + code, { reliable: true, serialization: 'json' }); this.conn = conn;
        conn.on('open', () => { clearTimeout(to); this.mode = 'client'; this.code = code; this._startClient(); conn.send({ t: 'hello', name: this.myName, v: NET_VERSION, cid: CID }); });
        conn.on('data', (m) => this._clientMsg(m, resolve, reject));
        conn.on('close', () => { if (this.mode === 'client') { this.toast('Verbindung zum Host getrennt'); this.onStatus?.('closed'); this.mode = 'solo'; } });
      });
    });
  }
  _startClient() {
    this.recording = false; this.inter.viewOnly = true; this.inter.pid = -1;
    for (const it of this.equip.items) this._mirror(it);
    this.extras.isClient = true;
    this.onStatus?.('client');
  }

  // ------------------------------------------------------------------ Host: Nachrichten
  _bc(m, except = null) { for (const [id, p] of this.players) if (p.conn && p.conn.open && id !== except) p.conn.send(m); }
  _sendTo(id, m) { const p = this.players.get(id); if (p?.conn?.open) p.conn.send(m); }
  _hostMsg(conn, m) {
    if (m.t === 'hello') {
      if (m.v !== NET_VERSION) { conn.send({ t: 'deny', why: 'Versionen passen nicht zusammen' }); return setTimeout(() => conn.close(), 300); }
      if (this.players.size >= MAX_PLAYERS) { conn.send({ t: 'deny', why: 'Lobby ist voll (max. ' + MAX_PLAYERS + ')' }); return setTimeout(() => conn.close(), 300); }
      if (conn.__pid !== undefined) return;   // doppeltes Hallo auf derselben Verbindung
      if (m.cid) for (const [oid, o] of this.players) if (oid !== 0 && o.cid === m.cid) { const oc = o.conn; o.conn = null; this._dropPeer({ __pid: oid }, true); try { oc?.close(); } catch (_) {} }   // gleicher Tab verbindet neu → alten Eintrag ersetzen
      let id = 1; while (this.players.has(id)) id++;
      const rec = { id, name: (m.name || 'Gast').slice(0, 16), team: -1, status: 'in', score: 0, conn, cid: m.cid };
      conn.__pid = id; this._makeRemote(rec); this.players.set(id, rec);
      conn.send({ t: 'welcome', id, log: this.log, players: this._playerList(), game: this.game?.state, doors: this.hall.doors.map(d => d.target) });
      if (this.myKit) this.kits.set(0, this.myKit);
      for (const [kid, k] of this.kits) conn.send({ t: 'kit', id: kid, kit: k });
      this._bc({ t: 'players', list: this._playerList() }); this.onPlayers?.(); this.toast(rec.name + ' ist beigetreten');
      return;
    }
    const rec = this.players.get(conn.__pid); if (!rec) return;
    if (m.t === 's') {
      { const R = rec.remote, now = performance.now(), d = (now - R.last) / 1000; if (R.pose && d > 0.01 && d < 0.5) { const k = 0.5; R.proxy.velocity.x += ((m.pose.p[0] - R.pose.p[0]) / d - R.proxy.velocity.x) * k; R.proxy.velocity.z += ((m.pose.p[2] - R.pose.p[2]) / d - R.proxy.velocity.z) * k; } }
      rec.remote.pose = m.pose; rec.remote.camv = m.cam; rec.remote.f = m.f; rec.remote.last = performance.now();
      if (m.f.tapO) rec.remote.input.tapO = m.f.tapO;
      for (const k of EDGE) if (m.f[k]) rec.remote.input[k] = true;
      for (const k of NUM) rec.remote.input[k] += m.f[k] || 0;
      for (const k of HELD) rec.remote.input[k] = !!m.f[k];
    } else if (m.t === 'team') { this.game?.requestTeam(rec.id, m.team); }
    else if (m.t === 'kit') { this.kits.set(rec.id, m.kit); this._bc({ t: 'kit', id: rec.id, kit: m.kit }); this.avatars.get(rec.id)?.setKit(m.kit); }
    else if (m.t === 'spawn') this.onSpawn?.(rec.id, m);
    else if (m.t === 'del') this.onDelete?.(rec.id, m);
  }
  _playerList() { return [...this.players.values()].map(p => ({ id: p.id, name: p.name, team: p.team, status: p.status, score: p.score })); }
  _makeRemote(rec) {
    const proxy = new CANNON.Body({ type: CANNON.Body.KINEMATIC, mass: 0 });
    for (const y of [0.35, 0.9, 1.4]) proxy.addShape(new CANNON.Sphere(0.3), new CANNON.Vec3(0, y, 0));
    proxy.collisionResponse = true; proxy.collisionFilterGroup = 16; proxy.collisionFilterMask = P.GROUP.DYN | P.GROUP.BALL;   // Mitspieler sind fest (Hitbox)
    proxy.userData = { playerId: rec.id }; this.world.addBody(proxy);
    const input = new NetInput(), cam = new THREE.Object3D();
    const dummy = { body: proxy, yaw: 0, pitch: 0, feetY: 0, grounded: true, gym: null, busy: false, onSoft: false, speedScale: 1, extras: this.extras };
    const inter = new Interaction({ scene: new THREE.Scene(), camera: cam, world: this.world, equip: this.equip, hall: this.hall, player: dummy, sound: this.sound, input, toast: (t) => this._sendTo(rec.id, { t: 'ev', k: 'toast', m: t }), extras: this.extras });
    inter.pid = rec.id; this._hookInteraction(inter);
    rec.remote = { proxy, input, cam, dummy, inter, pose: null, f: {}, last: performance.now() };
    this._ensureAvatar(rec);
  }
  _hookInteraction(inter) { inter.sport = () => this.game?.state?.sport || null; inter.onThrow = (ball) => { ball.thrower = inter.pid; ball.live = true; inter.throwAt = performance.now(); }; inter.onCatch = (ball) => this.game?.onCatch(ball, inter.pid); }
  _dropPeer(conn, quiet) {
    const id = conn.__pid; const rec = this.players.get(id); if (!rec) return; if (rec.conn && conn.__pid !== undefined && rec.conn !== conn && !quiet) return;
    if (rec.remote) { rec.remote.inter.release?.(); this.world.removeBody(rec.remote.proxy); }
    this.players.delete(id); this._removeAvatar(id);
    this._bc({ t: 'players', list: this._playerList() }); if (!quiet) this.toast(rec.name + ' hat die Lobby verlassen'); this.onPlayers?.();
  }
  _ensureAvatar(rec) {
    if (this.avatars.has(rec.id)) return this.avatars.get(rec.id);
    const a = new RemoteAvatar(this.scene, rec.name, this.game?.teamColor(rec.team)); this.avatars.set(rec.id, a);
    const k = this.kits.get(rec.id); if (k) a.setKit(k);
    return a;
  }
  /** Eigenes Outfit (kitForNet) an alle schicken */
  setMyKit(k) {
    this.myKit = k;
    if (this.isClient) this.conn?.send({ t: 'kit', kit: k });
    else if (this.mode === 'host') { this.kits.set(0, k); this._bc({ t: 'kit', id: 0, kit: k }); }
  }
  requestSpawn(m) { if (this.isClient) this.conn.send({ t: 'spawn', ...m }); else this.onSpawn?.(0, m); }
  requestDelete(m) { if (this.isClient) this.conn.send({ t: 'del', ...m }); else this.onDelete?.(0, m); }
  _removeAvatar(id) { const a = this.avatars.get(id); if (a) { a.dispose(); this.avatars.delete(id); } }

  // ------------------------------------------------------------------ Client: Nachrichten
  _clientMsg(m, resolve, reject) {
    switch (m.t) {
      case 'deny': this.mode = 'solo'; this.onStatus?.('closed'); reject?.(new Error(m.why)); break;
      case 'welcome':
        this.myId = m.id; this.inter.pid = m.id; this.player.body.userData.playerId = m.id;
        this.recording = false;
        for (const ev of m.log) this._replay(ev);
        m.doors.forEach((t, i) => { const d = this.hall.doors[i]; if (d) { d.target = t; } });
        this._setPlayers(m.players); if (m.game) this.onGame?.(m.game);
        if (this.myKit) this.conn.send({ t: 'kit', kit: this.myKit });
        resolve?.(m.id); break;
      case 'kit': if (m.id !== this.myId) { this.kits.set(m.id, m.kit); this.avatars.get(m.id)?.setKit(m.kit); } break;
      case 'players': this._setPlayers(m.list); break;
      case 'mk': case 'rm': this._replay(m); break;
      case 'snap': this._applySnap(m); break;
      case 'game': this.onGame?.(m.g); break;
      case 'ev': this._clientEvent(m); break;
      case 'trail': this.remoteTrail = m; break;
    }
  }
  _setPlayers(list) {
    const seen = new Set();
    for (const p of list) {
      seen.add(p.id); const old = this.players.get(p.id) || {};
      this.players.set(p.id, { ...old, ...p });
      if (p.id !== this.myId) { const a = this._ensureAvatar(p); a.setColor(this.game?.teamColor(p.team)); if (old.name && old.name !== p.name) { a.setName(p.name); a.avatar.setLook(p.name); } }
    }
    for (const id of [...this.players.keys()]) if (!seen.has(id)) { this.players.delete(id); this._removeAvatar(id); }
    this.onPlayers?.();
  }
  _clientEvent(m) {
    if (m.k === 'toast') this.toast(m.m);
    else if (m.k === 'tp') { const b = this.player.body; b.position.x = m.x; b.position.z = m.z; if (m.lift) this.player.feetY += m.lift; b.velocity.set(0, 0, 0); if (m.yaw !== undefined) this.player.yaw = m.yaw; this.player.vel.set(0, 0); }
    else if (m.k === 'hoop') this.extras.hoopHit(m.i);
    else if (m.k === 'snd') this.sound.impact?.({ kind: m.kind }, m.v, { userData: { sfx: m.sfx } }, m.pos);
  }
  _applySnap(m) {
    for (const r of m.its) {
      const it = this.byNid.get(r[0]); if (!it) continue;
      it.net = it.net || { p: new THREE.Vector3(), q: new THREE.Quaternion(), init: false };
      it.net.p.set(r[1], r[2], r[3]); it.net.q.set(r[4], r[5], r[6], r[7]);
      it.fixed = !!r[8]; it.anchor = r[9] >= 0 ? this.byNid.get(r[9]) : null; it.held = !!r[10];
      if (!it.net.init) { it.body.position.set(r[1], r[2], r[3]); it.body.quaternion.set(r[4], r[5], r[6], r[7]); it.net.init = true; }
    }
    m.sw?.forEach((a, i) => { const s = this.extras.swings[i]; if (s) s.target = a; });
    m.dr?.forEach((t, i) => { const d = this.hall.doors[i]; if (d) d.target = t; });
    for (const p of m.pl) {
      const rec = this.players.get(p.id); if (rec) { rec.team = p.team; rec.status = p.st; }
      if (p.id === this.myId) { this.myHands = p.pose?.h || null; this.myHeld = !!p.held; this.myCharge = p.ch || 0; continue; }
      const a = this.avatars.get(p.id); if (a) a.setPose(p.pose);
    }
  }

  // ------------------------------------------------------------------ Frame-Update
  collectInput(input) {
    if (!this.isClient) return;
    for (const k of EDGE) if (input[k]) this.pending[k] = true;
    for (const k of NUM) if (input[k]) this.pending[k] = (this.pending[k] || 0) + input[k];
    if (input.tapN) this.pending.tapO = this.inter.ndcOffset(input.tapN);
    this.pending.actionHeld = input.actionHeld; this.pending.aimHeld = input.aimHeld;
  }
  update(dt) {
    if (!this.online && !this.hasBots) return;
    if (this.isClient) this._clientUpdate(dt); else this._hostUpdate(dt);
    this._separate(dt);
    const cp = this.player.body.position;
    for (const [id, a] of this.avatars) {   // weit entfernte Avatare nur mit reduzierter Rate animieren (spart CPU bei vielen Spielern)
      const c = a.cur; if (!c) { a.update(dt); continue; }
      const far = Math.hypot(c.p[0] - cp.x, c.p[2] - cp.z) > 16; a._acc = (a._acc || 0) + dt;
      if (!far || a._acc >= 0.05) { a.update(a._acc); a._acc = 0; }
    }
  }
  /** Weiche Körpertrennung: Mitspieler sind fest, ohne dass die Physik den eigenen Körper ruckeln lässt */
  _separate(dt) {
    const p = this.player; if (p.editor || p.gym) return; const b = p.body, R = 0.62;
    for (const [id, a] of this.avatars) {
      const c = a.cur; if (!c || a.ed || Math.abs(c.p[1] - p.feetY) > 1.5) continue;
      const dx = b.position.x - c.p[0], dz = b.position.z - c.p[2], d = Math.hypot(dx, dz); if (d >= R) continue;
      const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0, push = (R - d) * 0.5;
      b.position.x += nx * push; b.position.z += nz * push;
      const vn = p.vel.x * nx + p.vel.y * nz; if (vn < 0) { p.vel.x -= vn * nx; p.vel.y -= vn * nz; }   // Geschwindigkeit in den Mitspieler hinein entfernen
    }
  }
  _myPose(withHands) {
    const p = this.player, b = p.body, pose = p.poseOut; if (!pose) return null;
    return { p: [r3(p.rig.position.x), r3(p.rig.position.y), r3(p.rig.position.z)], ry: r3(p.yaw), by: r3(p.bodyYaw), rx: r3(p.pivot.rotation.x), rz: r3(p.pivot.rotation.z), sp: r3(pose.speed), md: [r3(pose.md.x), r3(pose.md.z)], air: r3(pose.airborne), dip: r3(pose.dip), pit: r3(pose.pitch), cr: r3(pose.crouch), ln: r3(pose.lean), spr: pose.sprint ? 1 : 0, gt: pose.move ? GYM_TYPES.indexOf(pose.move.type) : 0, gu: pose.move ? r3(pose.move.u) : 0, ed: p.editor ? 1 : 0, h: withHands ? pose.handsW : null };
  }
  _clientUpdate(dt) {
    // eigene Kamera/Hände vom Host (Interaktion läuft dort)
    const it = this.inter; it.netHands = this._handsFromHost(); it.netHeld = this.myHeld; it.netCharge = this.myCharge;
    for (const it2 of this.equip.items) {  // Spiegel-Körper zum letzten Schnappschuss ziehen
      const n = it2.net; if (!n) continue; const b = it2.body, k = Math.min(1, dt * 18);
      b.position.x += (n.p.x - b.position.x) * k; b.position.y += (n.p.y - b.position.y) * k; b.position.z += (n.p.z - b.position.z) * k;
      b.quaternion.x += (n.q.x - b.quaternion.x) * k; b.quaternion.y += (n.q.y - b.quaternion.y) * k; b.quaternion.z += (n.q.z - b.quaternion.z) * k; b.quaternion.w += (n.q.w - b.quaternion.w) * k; b.quaternion.normalize();
    }
    this.sendAcc += dt;
    if (this.sendAcc >= TICK && this.conn?.open) {
      this.sendAcc = 0;
      this.inter._camera?.();
      const cp = this.inter.camPos, cd = this.inter.camDir;
      this.conn.send({ t: 's', pose: this._myPose(false), cam: [r3(cp.x), r3(cp.y), r3(cp.z), r3(cd.x), r3(cd.y), r3(cd.z)], f: this.pending });
      this.pending = {};
    }
    this.game?.update?.(dt);
  }
  _handsFromHost() {
    const h = this.myHands; if (!h) return null;
    const mk = (a) => a && { pos: new THREE.Vector3(a[0], a[1], a[2]), weight: a[3], grip: a[4] };
    return { left: mk(h[0]), right: mk(h[1]) };
  }
  _hostUpdate(dt) {
    // Remote-Spieler: Proxy + Interaktion
    for (const [id, rec] of this.players) {
      const r = rec.remote; if (!r || !r.pose || !r.camv) continue;
      const p = r.pose, c = r.camv;
            const noBall = (r.inter.held && r.inter.held.mode === 'ball') || performance.now() - (r.inter.throwAt || 0) < 400; r.proxy.collisionFilterMask = p.ed ? 0 : (P.GROUP.DYN | (noBall ? 0 : P.GROUP.BALL)); r.proxy.position.set(p.p[0], p.p[1] - 0.2, p.p[2]); r.dummy.yaw = p.ry; r.dummy.pitch = p.pit; r.dummy.feetY = p.p[1] - 1.65;
      r.cam.position.set(c[0], c[1], c[2]);
      const target = new THREE.Vector3(c[0] + c[3], c[1] + c[4], c[2] + c[5]);
      r.cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(target, r.cam.position, new THREE.Vector3(0, 1, 0)));
      r.cam.updateMatrixWorld(true);
      r.input.actionHeld = !!r.f.actionHeld; r.input.aimHeld = !!r.f.aimHeld;
      const res = r.inter.update(dt);
      r.input.resetEdges();
      const hands = r.inter.hands || {};
      const hw = (h) => h ? [r3(h.pos.x), r3(h.pos.y), r3(h.pos.z), r3(h.weight ?? 1), h.grip ?? 0] : null;
      p.h = [hw(hands.left), hw(hands.right)];
      r.held = !!r.inter.held; r.charge = r.inter.held?.charge || 0;
      // Vorschau der Flugbahn an den Spieler zurückgeben
      if (r.inter.aiming && r.inter.trail.visible) {
        const a = r.inter.trail.geometry.attributes.position.array, pts = []; for (let i = 0; i < 90; i += 3) pts.push(r3(a[i * 3]), r3(a[i * 3 + 1]), r3(a[i * 3 + 2]));
        this._sendTo(id, { t: 'trail', pts, ring: [r3(r.inter.ring.position.x), r3(r.inter.ring.position.y), r3(r.inter.ring.position.z)], ch: r3(r.charge), mk: r.inter.mark ? [r3(r.inter.mark.p.x), r3(r.inter.mark.p.y), r3(r.inter.mark.p.z), r3(r.inter.mark.n.x), r3(r.inter.mark.n.y), r3(r.inter.mark.n.z)] : null, sc: r.inter.scoreIdx, as: r.inter.assisted ? 1 : 0 }); r.trailOn = true;
      } else if (r.trailOn) { r.trailOn = false; this._sendTo(id, { t: 'trail', pts: null }); }
      if (r.inter.held) rec.heldAt = performance.now();
      for (const o of r.inter.trail ? [r.inter.trail, r.inter.ring, r.inter.ring2, r.inter.hitMark] : []) o.visible = false;
    }
    // Avatare der Clients
    for (const [id, rec] of this.players) if (rec.remote?.pose) this.avatars.get(id)?.setPose(rec.remote.pose);
    this.game?.update?.(dt);
    this.tickAcc += dt; this.fullAcc += dt;
    if (this.tickAcc >= TICK) { this.tickAcc = 0; this._broadcastSnap(this.fullAcc > 3); if (this.fullAcc > 3) this.fullAcc = 0; }
  }
  _broadcastSnap(full) {
    if (![...this.players.values()].some(p => p.conn)) return;
    const its = [];
    for (const it of this.equip.items) {
      const b = it.body, q = b.quaternion, last = this.lastSent.get(it.nid);
      const fx = it.fixed ? 1 : 0, an = it.anchor ? it.anchor.nid : -1, hd = it.held ? 1 : 0;
      const cur = [r3(b.position.x), r3(b.position.y), r3(b.position.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), fx, an, hd];
      if (!full && last && last.every((v, i) => Math.abs(v - cur[i]) < 0.0009)) continue;
      this.lastSent.set(it.nid, cur); its.push([it.nid, ...cur]);
    }
    const pl = [];
    const own = this.player.poseOut ? this._myPose(true) : null;
    if (own) pl.push({ id: 0, pose: own, team: this.players.get(0).team, st: this.players.get(0).status, held: !!this.inter.held, ch: this.inter.held?.charge || 0 });
    for (const [id, rec] of this.players) if (rec.remote?.pose) pl.push({ id, pose: rec.remote.pose, team: rec.team, st: rec.status, held: rec.remote.held, ch: rec.remote.charge });
    const m = { t: 'snap', its, pl, dr: this.hall.doors.map(d => d.target), sw: this.extras.swings.map(s => r3(s.target)) };
    // jeder Client bekommt seine eigenen Hände (aus der Host-Interaktion)
    for (const [id, rec] of this.players) if (rec.conn?.open) rec.conn.send(m);
  }
  /** Host: Spielzustand an alle senden */
  pushGame(state) { this._bc({ t: 'game', g: state }); }
  pushPlayers() { this._bc({ t: 'players', list: this._playerList() }); this.onPlayers?.(); }
  sendEvent(id, ev) { const rr = this.players.get(id); if (rr?.bot) return this.bots?.onEvent(rr, ev); if (id === 0) this._clientEventLocal(ev); else this._sendTo(id, { t: 'ev', ...ev }); }
  _clientEventLocal(ev) { this._clientEvent({ t: 'ev', ...ev }); }
  /** Client: Team wünschen */
  requestTeam(team) { if (this.isClient) this.conn?.send({ t: 'team', team }); else this.game?.requestTeam(0, team); }
  /** Spieler-Aufzählung inkl. Host (id 0) */
  list() { return [...this.players.values()]; }
  // ------------------------------------------------------------------ Öffentliche Lobbys (Verzeichnis-Peer)
  setPublic(on) {
    this.public = !!on; clearInterval(this._dirT); this._dirT = null;
    if (on && this.mode === 'host') { this._dirTick(); this._dirT = setInterval(() => this._dirTick(), 6000); }
    else { this.dir?.lobbies.delete(this.code); try { this._dirConn?.close(); } catch (_) {} this._dirConn = null; }
  }
  _dirInfo() { return { code: this.code, name: this.myName, n: this.players.size, max: MAX_PLAYERS, tpl: this.game?.state?.sport?.kind || '', phase: this.game?.state?.phase || 'build' }; }
  _dirList() { const now = Date.now(); for (const [k, v] of this.dir.lobbies) if (now - v.ts > 20000) this.dir.lobbies.delete(k); return [...this.dir.lobbies.values()]; }
  _dirTick() {
    if (!this.public || this.mode !== 'host' || !this.peer) return;
    if (this.dir) { this.dir.lobbies.set(this.code, { ...this._dirInfo(), ts: Date.now() }); return; }
    if (this._dirConn?.open) { this._dirConn.send({ t: 'reg', ...this._dirInfo() }); return; }
    if (this._dirBusy && Date.now() - this._dirBusy < 6000) return; this._dirBusy = Date.now();
    const c = this.peer.connect(DIR_ID, { reliable: true, serialization: 'json' });
    c.on('open', () => { this._dirConn = c; this._dirBusy = 0; c.send({ t: 'reg', ...this._dirInfo() }); });
    c.on('close', () => { if (this._dirConn === c) this._dirConn = null; });
    const onErr = (e) => { if (e.type === 'peer-unavailable' && String(e.message).includes(DIR_ID)) { this.peer.off('error', onErr); this._claimDir(); } };
    this.peer.on('error', onErr); setTimeout(() => this.peer?.off('error', onErr), 8000);
  }
  _claimDir() {
    const dp = new Peer(DIR_ID, this._peerOpts());
    dp.on('open', () => {
      this.dir = { peer: dp, lobbies: new Map() }; this._dirBusy = 0;
      dp.on('connection', (c) => c.on('data', (m) => { if (m.t === 'reg') this.dir?.lobbies.set(m.code, { code: m.code, name: m.name, n: m.n, max: m.max, tpl: m.tpl, phase: m.phase, ts: Date.now() }); else if (m.t === 'list') c.send({ t: 'list', lobbies: this._dirList() }); }));
      this._dirTick();
    });
    dp.on('error', (e) => { if (e.type === 'unavailable-id') { try { dp.destroy(); } catch (_) {} } });
  }
  /** Liste öffentlicher Lobbys holen (leer, wenn niemand eine eröffnet hat) */
  listLobbies() {
    if (this.dir) return Promise.resolve(this._dirList());
    return new Promise((res) => {
      if (typeof Peer === 'undefined') return res([]);
      const p = new Peer(undefined, this._peerOpts()); let done = false;
      const fin = (v) => { if (done) return; done = true; clearTimeout(to); try { p.destroy(); } catch (_) {} res(v); }, to = setTimeout(() => fin([]), 10000);
      p.on('error', () => fin([]));
      p.on('open', () => { const c = p.connect(DIR_ID, { reliable: true, serialization: 'json' }); c.on('open', () => c.send({ t: 'list' })); c.on('data', (m) => { if (m.t === 'list') fin(m.lobbies || []); }); });
    });
  }
  leave() { try { this.peer?.destroy(); } catch (_) {} location.href = location.pathname; }
}
