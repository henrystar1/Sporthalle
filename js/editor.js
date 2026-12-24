// Bau-Editor: Spieler wird unsichtbar und fliegt als freie Kamera; ein durchsichtiges Vorschaubild des gewählten Bauteils
// folgt dem Fadenkreuz, Klick setzt es. Bauteile werden vom Host erzeugt (also bei allen sichtbar).
import * as THREE from 'three';
import * as P from './phys-defs.js';
import * as CANNON from 'cannon-es';
import { HALL } from './config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MAX_BUILT = 250;

export class Editor {
  constructor({ scene, camera, player, world, equip, extras, net, game, input, inter, toast }) {
    Object.assign(this, { scene, camera, player, world, equip, extras, net, game, input, inter, toast });
    const E = () => this.equip, X = () => this.extras;
    this.catalog = [
      { id: 'smallbox', label: 'Kleiner Kasten', make: (p, y) => X().makeSmallBox(p, y) },
      { id: 'bigbox4', label: 'Großer Kasten', make: (p, y) => X().makeBigBox(p, y, { segs: 4 }) },
      { id: 'bigbox3', label: 'Kasten (3 Teile)', make: (p, y) => X().makeBigBox(p, y, { segs: 3 }) },
      { id: 'bigbox2', label: 'Kasten (2 Teile)', make: (p, y) => X().makeBigBox(p, y, { segs: 2 }) },
      { id: 'bench', label: 'Bank', make: (p, y) => X().makeBench(p, y) },
      { id: 'mat', label: 'Matte', make: (p, y) => E().makeMat(p, y, '#2a5db8') },
      { id: 'bigmat', label: 'Weichboden', make: (p, y) => X().makeBigMat(p, y) },
      { id: 'beam', label: 'Schwebebalken', make: (p, y) => X().makeBeam(p, y) },
      { id: 'parallel', label: 'Barren', make: (p, y) => X().makeParallel(p, y) },
      { id: 'goal', label: 'Tor', make: (p, y) => E().makeGoal(p, y) },
      { id: 'cone', label: 'Hütchen', make: (p, y) => X().makeCone(p, 0, 0) },
      { id: 'trampoline', label: 'Trampolin', make: (p, y) => X().makeTrampoline(p, y) },
      ...[['springboard', 'Sprungbrett'], ['buck', 'Bock'], ['horse', 'Pferd'], ['hurdle', 'Hürde'], ['pole', 'Slalomstange'], ['ring', 'Reifen'], ['disc', 'Markierungsteller'], ['minigoal', 'Kleintor']].map(([id, label]) => ({ id, label, make: (p, y) => X().makeGear(id, p, y, {}) })),
      { id: 'ttable', label: 'Tischtennisplatte', make: (p, y) => X().makeGear('ttable', p, y, { open: true }) },
      { id: 'medizinball', label: 'Medizinball', make: (p) => E().makeBall('medizinball', p) },
      { id: 'gymnastikball', label: 'Gymnastikball', make: (p) => E().makeBall('gymnastikball', p) },
      { id: 'volleyball', label: 'Volleyball', make: (p) => E().makeBall('volleyball', p) },
      { id: 'handball', label: 'Handball', make: (p) => E().makeBall('handball', p) },
      { id: 'basketball', label: 'Basketball', make: (p) => E().makeBall('basketball', p) },
    ];
    this.stockMax = Math.max(-1, ...equip.items.map(i => i.nid ?? -1));
    this.active = false; this.sel = 0; this.rot = 0; this.snap = 0.25;
    this.fp = new THREE.Vector3(); this.yaw = 0; this.pitch = -0.25;
    this.ghosts = new Map(); this.ghostRoot = new THREE.Group(); this.ghostRoot.visible = false; scene.add(this.ghostRoot);
    this.btnUp = false; this.btnDown = false; this._rmb = false; this.target = null;
    this.bar = document.getElementById('editor'); this._buildBar();
    net.onSpawn = (id, m) => this._hostSpawn(id, m); net.onDelete = (id, m) => this._hostDelete(id, m);
    addEventListener('keydown', (e) => this._key(e));
    addEventListener('wheel', (e) => { if (this.active && this.input.locked) { this.select(this.sel + Math.sign(e.deltaY)); e.preventDefault(); } }, { passive: false });
  }

  // ------------------------------------------------------------------ Ein-/Ausstieg
  enter() {
    if (this.active) return; const p = this.player;
    this.inter.release?.(); this.active = true; p.editor = true;
    this._mask = p.body.collisionFilterMask; p.body.collisionFilterMask = 0; p.rig.visible = false; p.body.velocity.set(0, 0, 0);
    const eye = new THREE.Vector3(); this.camera.getWorldPosition(eye);
    this.yaw = p.yaw; this.pitch = -0.3;
    this.fp.set(eye.x + Math.sin(p.yaw) * 3.2, Math.min(HALL.H - 0.5, eye.y + 1.4), eye.z + Math.cos(p.yaw) * 3.2);
    this.scene.attach(this.camera); this.camera.rotation.order = 'YXZ';
    document.body.classList.add('editor'); this.bar.classList.add('on'); this.ghostRoot.visible = true; this.select(this.sel);
    this.toast('Bau-Editor: WASD fliegen · Leertaste hoch · Shift runter · Klick setzt · Q/E/R drehen · X löschen');
  }
  exit() {
    if (!this.active) return; const p = this.player; this.active = false; p.editor = false;
    p.body.collisionFilterMask = this._mask ?? -9; p.rig.visible = true;
    p.camHolder.add(this.camera); this.camera.position.set(0, 0, 0); this.camera.rotation.order = 'XYZ'; this.camera.rotation.set(0, 0, 0);
    p.yaw = this.yaw; p.pitch = 0;
    document.body.classList.remove('editor'); this.bar.classList.remove('on'); this.ghostRoot.visible = false;
  }

  // ------------------------------------------------------------------ Auswahl / Vorschau
  select(i) {
    const n = this.catalog.length; this.sel = ((i % n) + n) % n; const c = this.catalog[this.sel];
    for (const g of this.ghostRoot.children) g.visible = false;
    const g = this._ghost(this.sel); g.visible = true;
    for (const b of this.bar.querySelectorAll('.chip')) b.classList.toggle('on', b.dataset.i === String(this.sel));
    const l = this.bar.querySelector('.lbl'); if (l) l.textContent = c.label;
  }
  _ghost(i) {
    if (this.ghosts.has(i)) return this.ghosts.get(i).group;
    const net = this.net, prev = net.replaying; net.replaying = true; let it, group = new THREE.Group(), down = 0.1;
    try {
      it = this.catalog[i].make({ x: 0, y: 60, z: 0 }, 0);
      it.body.updateAABB(); down = it.body.position.y - it.body.aabb.lowerBound.y;
      const saved = []; it.mesh.traverse(o => { saved.push([o, o.userData]); o.userData = {}; }); const m = it.mesh.clone(true); for (const [o, u] of saved) o.userData = u; m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1);
      m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; const mm = (Array.isArray(o.material) ? o.material : [o.material]).map(x => { const c = x.clone(); c.transparent = true; c.opacity = 0.5; c.depthWrite = false; if (c.emissive) { c.emissive = new THREE.Color(0x2a6a3a); c.emissiveIntensity = 0.6; } return c; }); o.material = Array.isArray(o.material) ? mm : mm[0]; } });
      group.add(m);
    } finally { if (it) this.equip.remove(it); net.replaying = prev; }
    group.visible = false; this.ghostRoot.add(group); this.ghosts.set(i, { group, down }); return group;
  }

  // ------------------------------------------------------------------ Eingabe
  _key(e) {
    if (!this.active || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName) || e.repeat) return;
    if (/^Digit[1-9]$/.test(e.code)) this.select(+e.code.slice(5) - 1);
    else if (e.code === 'Digit0') this.select(9);
    else if (e.code === 'KeyQ') this.rotate(-15); else if (e.code === 'KeyE') this.rotate(15);
    else if (e.code === 'KeyR') this.rotate(e.shiftKey ? -90 : 90);
    else if (e.code === 'BracketLeft') this.select(this.sel - 1); else if (e.code === 'BracketRight') this.select(this.sel + 1);
  }
  rotate(deg) { this.rot = (this.rot + deg * Math.PI / 180) % (Math.PI * 2); }
  _buildBar() {
    const bar = this.bar; bar.innerHTML = '';
    const chips = document.createElement('div'); chips.className = 'chips';
    this.catalog.forEach((c, i) => { const b = document.createElement('button'); b.className = 'chip'; b.dataset.i = i; b.textContent = c.label; b.addEventListener('click', () => this.select(i)); chips.append(b); });
    const row = document.createElement('div'); row.className = 'acts';
    const mk = (txt, cls, fn, hold) => { const b = document.createElement('button'); b.textContent = txt; b.className = cls || ''; if (hold) { b.addEventListener('pointerdown', (e) => { hold(true); b.setPointerCapture?.(e.pointerId); e.preventDefault(); }); b.addEventListener('pointerup', () => hold(false)); b.addEventListener('pointercancel', () => hold(false)); } else b.addEventListener('click', fn); row.append(b); return b; };
    mk('◀', '', () => this.select(this.sel - 1)); const l = document.createElement('span'); l.className = 'lbl'; row.append(l); mk('▶', '', () => this.select(this.sel + 1));
    mk('⟲', '', () => this.rotate(-45)); mk('⟳', '', () => this.rotate(45));
    mk('▲', 'hold', null, (v) => { this.btnUp = v; }); mk('▼', 'hold', null, (v) => { this.btnDown = v; });
    mk('Setzen', 'pri', () => this.place()); mk('Löschen', 'warn', () => this.remove()); mk('Fertig', '', () => this.exit());
    bar.append(chips, row);
  }

  // ------------------------------------------------------------------ Strahl / Platzieren
  _ray(mask = P.GROUP.DYN | P.GROUP.BALL | P.GROUP.LOW) {
    const o = this.camera.position, d = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const res = new CANNON.RaycastResult(), ray = new CANNON.Ray(new CANNON.Vec3(o.x, o.y, o.z), new CANNON.Vec3(o.x + d.x * 40, o.y + d.y * 40, o.z + d.z * 40));
    ray.intersectWorld(this.world, { mode: CANNON.Ray.CLOSEST, skipBackfaces: true, collisionFilterMask: mask, result: res });
    return { res: res.hasHit ? res : null, o, d };
  }
  _spot() {
    const { res, o, d } = this._ray(), down = this.ghosts.get(this.sel)?.down ?? 0.1; let x, y, z;
    if (res) {
      const n = res.hitNormalWorld, h = res.hitPointWorld;
      if (n.y > 0.55) { x = h.x; z = h.z; y = h.y + down; } else { x = h.x + n.x * 0.55; z = h.z + n.z * 0.55; y = Math.max(down, h.y); }
    } else if (d.y < -0.05) { const t = -o.y / d.y; x = o.x + d.x * t; z = o.z + d.z * t; y = down; }
    else { x = o.x + d.x * 8; z = o.z + d.z * 8; y = down; }
    const s = this.snap; x = Math.round(x / s) * s; z = Math.round(z / s) * s;
    x = clamp(x, -HALL.L / 2 + 0.4, HALL.L / 2 - 0.4); z = clamp(z, -(12.4 + HALL.garageDepth) + 0.4, HALL.W / 2 - 0.4);
    return { x, y: y + 0.01, z, body: res?.body };
  }
  place() {
    const s = this._spot(); const c = this.catalog[this.sel];
    this.net.requestSpawn({ kind: c.id, x: +s.x.toFixed(3), y: +s.y.toFixed(3), z: +s.z.toFixed(3), yaw: +this.rot.toFixed(4) });
  }
  remove() {
    const { res } = this._ray(); const it = res && this.equip.items.find(i => i.body === res.body);
    if (!it) { this.toast('Nichts zum Löschen im Fadenkreuz'); return; }
    this.net.requestDelete({ nid: it.nid });
  }
  // Host
  _hostSpawn(id, m) {
    if (id !== 0) { this.net._sendTo(id, { t: 'ev', k: 'toast', m: 'Nur der Host kann bauen' }); return; }
    const c = this.catalog.find(x => x.id === m.kind); if (!c) return;
    const built = this.equip.items.filter(i => i.ed).length; if (built >= MAX_BUILT) { this.net._sendTo(id, { t: 'ev', k: 'toast', m: 'Zu viele Bauteile' }); if (id === 0) this.toast('Zu viele Bauteile'); return; }
    const it = c.make({ x: m.x, y: m.y, z: m.z }, m.yaw || 0); if (it) { it.ed = true; it.edId = c.id; this.net.sound?.grab?.(new THREE.Vector3(m.x, m.y, m.z)); }
  }
  _hostDelete(id, m) {
    if (id !== 0) return; const it = this.net.byNid.get(m.nid); if (!it || !it.ed) { if (id === 0) this.toast('Nur selbst gebaute Teile lassen sich löschen'); else this.net._sendTo(id, { t: 'ev', k: 'toast', m: 'Nur gebaute Teile lassen sich löschen' }); return; }
    this.equip.remove(it);
  }

  // ------------------------------------------------------------------ Aufbau speichern / laden (localStorage, nur Host)
  layouts() { try { return JSON.parse(localStorage.getItem('sh_layouts') || '{}'); } catch (_) { return {}; } }
  _store(o) { try { localStorage.setItem('sh_layouts', JSON.stringify(o)); return true; } catch (_) { this.toast('Speichern nicht möglich'); return false; } }
  saveLayout(name) {
    name = (name || '').trim().slice(0, 30); if (!name) { this.toast('Bitte einen Namen eingeben'); return false; }
    const r4 = (v) => Math.round(v * 10000) / 10000, pose = (b) => [r4(b.position.x), r4(b.position.y), r4(b.position.z), r4(b.quaternion.x), r4(b.quaternion.y), r4(b.quaternion.z), r4(b.quaternion.w)];
    const MOVE = new Set(['cart', 'mat', 'ball', 'bigmat', 'bigbox', 'smallbox', 'beam', 'parallel', 'bench', 'goal', 'bbtrolley', 'boxpart']);
    const data = { v: 2, t: Date.now(), stock: [], ed: [] };
    for (const it of this.equip.items) {
      if (it.ed && it.edId) data.ed.push([it.edId, ...pose(it.body)]);
      else if (it.nid !== undefined && it.nid <= this.stockMax && (MOVE.has(it.kind) || it.gear || it.kind === 'cone' || it.kind === 'trampoline')) data.stock.push([it.nid, it.kind, ...pose(it.body)]);
    }
    const all = this.layouts(); all[name] = data; if (!this._store(all)) return false;
    this.toast(`Aufbau „${name}“ gespeichert (${data.ed.length} gebaute Teile)`); return true;
  }
  loadLayout(name) {
    const d = this.layouts()[name]; if (!d || this.net.isClient) return false;
    for (const it of [...this.equip.items]) if (it.ed) this.equip.remove(it);
    const set = (b, a) => { b.position.set(a[0], a[1], a[2]); b.quaternion.set(a[3], a[4], a[5], a[6]); b.velocity.set(0, 0, 0); b.angularVelocity.set(0, 0, 0); b.wakeUp?.(); };
    // Aufbauten aus der Zeit vor den größeren Geräteräumen: was damals im Raum stand, bleibt am neuen Platz
    for (const a of d.stock) { if ((d.v || 1) < 2 && a[4] < -12.4) continue; const it = this.net.byNid.get(a[0]); if (it && it.kind === a[1]) { this.inter.release?.(); set(it.body, a.slice(2)); } }
    for (const a of d.ed) { const c = this.catalog.find(x => x.id === a[0]); if (!c) continue; const it = c.make({ x: a[1], y: a[2], z: a[3] }, 0); if (it) { it.ed = true; it.edId = c.id; set(it.body, a.slice(1)); } }
    this.toast(`Aufbau „${name}“ geladen`); return true;
  }
  deleteLayout(name) { const all = this.layouts(); delete all[name]; this._store(all); }

  // ------------------------------------------------------------------ Frame
  update(dt) {
    const inp = this.input, p = this.player;
    this.yaw -= inp.lookDX; this.pitch = clamp(this.pitch - inp.lookDY, -1.5, 1.5);
    const ax = inp.axes(), cp = Math.cos(this.pitch);
    const f = new THREE.Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp), r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const up = (inp.jumpHeld || this.btnUp ? 1 : 0) - (inp.keys.has('ShiftLeft') || inp.keys.has('ShiftRight') || this.btnDown ? 1 : 0);
    const sp = 7 * (inp.keys.has('ControlLeft') ? 3 : 1);
    this.fp.addScaledVector(f, ax.y * sp * dt).addScaledVector(r, ax.x * sp * dt); this.fp.y += up * sp * dt;
    this.fp.set(clamp(this.fp.x, -HALL.L / 2 + 0.3, HALL.L / 2 - 0.3), clamp(this.fp.y, 0.35, HALL.H - 0.3), clamp(this.fp.z, -(12.4 + HALL.garageDepth) + 0.3, HALL.W / 2 - 0.3));
    this.camera.position.copy(this.fp); this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    p.body.velocity.set(0, 0, 0); p.body.position.y = p.feetY;
    // Vorschau
    const s = this._spot(), g = this.ghosts.get(this.sel);
    if (g) { this.ghostRoot.position.set(s.x, s.y, s.z); this.ghostRoot.rotation.y = this.rot; }
    // Klicks
    if (inp.actionDown) this.place();
    if (inp.aimHeld && !this._rmb) this.remove(); this._rmb = inp.aimHeld;
    if (inp.loosenPressed) this.remove();
  }
}
