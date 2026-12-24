// Sportgeräte: Modelle (three.js) + Physikkörper (cannon-es) + Bestückung der Geräteräume
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as TX from './textures.js';
import * as P from './phys-defs.js';
import { HALL, BALLS } from './config.js';

const { CANNON } = P;
const std = (o) => new THREE.MeshStandardMaterial(o);
const tag = (obj, item) => { obj.traverse(o => { o.userData.item = item; }); };
const shadow = (obj, cast = true, receive = true) => { obj.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } }); return obj; };

export class Equipment {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.items = []; this.onImpact = null;
    this.mats = {};
    this._matTex = {};
    this.chrome = std({ color: 0xc9ced4, roughness: 0.25, metalness: 0.95 });
    this.rubber = std({ color: 0x15171a, roughness: 0.85 });
    this.frameMat = std({ color: 0x2f3a46, roughness: 0.5, metalness: 0.6 });
    this.noise = TX.noiseBump();
  }

  // ------------------------------------------------------------------ Verwaltung
  register(kind, body, mesh, extra = {}) {
    const item = { kind, body, mesh, id: this.items.length, held: false, ...extra };
    body.userData.item = item; tag(mesh, item);
    this.scene.add(mesh);
    this.items.push(item);
    let last = 0;
    body.addEventListener('collide', (e) => {
      if (kind === 'ball') this.onBallContact?.(item, e.body, e.contact);
      if (!this.onImpact) return;
      const now = performance.now(); if (now - last < 90) return;
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v < 0.7) return; last = now;
      this.onImpact(item, v, e.body, e.contact);
    });
    this.sync(item);
    return item;
  }
  remove(item) {
    this.world.removeBody(item.body); this.scene.remove(item.mesh);
    item.mesh.traverse(o => { if (o.geometry) o.geometry.dispose?.(); });
    const i = this.items.indexOf(item); if (i >= 0) this.items.splice(i, 1);
  }
  sync(item) {
    item.mesh.position.copy(item.body.position);
    item.mesh.quaternion.copy(item.body.quaternion);
  }
  update() { for (const it of this.items) this.sync(it); }

  // ------------------------------------------------------------------ Matte
  matMaterial(color) {
    if (!this._matTex[color]) this._matTex[color] = std({ map: TX.fabricTexture(color), roughness: 0.85, bumpMap: this.noise, bumpScale: 0.4 });
    return this._matTex[color];
  }
  makeMat(pos, yaw = 0, color = '#2a5db8') {
    const body = P.matBody(this.world, pos, yaw);
    const mesh = shadow(new THREE.Mesh(new RoundedBoxGeometry(P.MAT.hx * 2, P.MAT.hy * 2, P.MAT.hz * 2, 3, 0.035), this.matMaterial(color)));
    // Klettstreifen-Seiten (dunkler Rand) – rein optisch
    const rim = new THREE.Mesh(new THREE.BoxGeometry(P.MAT.hx * 2 + 0.002, 0.05, 0.02), std({ color: 0x15181c, roughness: 0.9 }));
    rim.position.set(0, 0.0, P.MAT.hz); mesh.add(rim);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.045), std({ color: 0x0e1114, roughness: 0.8 }));
    handle.position.set(0, 0.0, -P.MAT.hz - 0.001); mesh.add(handle);
    // Klettstreifen an den Längsseiten + Tragegriffe an beiden Enden
    const velcro = std({ color: 0x1a1d22, roughness: 0.95 });
    for (const sx of [-1, 1]) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.07, P.MAT.hz * 2 - 0.25), velcro); v.position.set(sx * (P.MAT.hx + 0.002), 0, 0); mesh.add(v); }
    for (const sz of [-1, 1]) for (const sx of [-0.25, 0.25]) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 14, Math.PI), velcro); l.position.set(sx, 0, sz * (P.MAT.hz + 0.004)); l.rotation.y = sz > 0 ? 0 : Math.PI; l.rotation.z = Math.PI / 2 * 0; mesh.add(l); }
    return this.register('mat', body, mesh, { name: 'Weichbodenmatte' });
  }

  // ------------------------------------------------------------------ Wagen
  _wheel(r) {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.045, 18), this.rubber); tire.rotation.z = Math.PI / 2; g.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.05, 12), this.chrome); hub.rotation.z = Math.PI / 2; g.add(hub);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.03), this.frameMat); fork.position.y = r + 0.02; g.add(fork);
    return g;
  }
  _cartMesh(deck, handleZ, { cage = false, color = 0x3b4756 } = {}) {
    const g = new THREE.Group();
    const wood = std({ map: TX.woodTexture('#8f6a3d'), roughness: 0.7 });
    const plate = new THREE.Mesh(new RoundedBoxGeometry(deck.x * 2, deck.y * 2, deck.z * 2, 2, 0.015), wood); g.add(plate);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(deck.x * 2 - 0.1, 0.04, deck.z * 2 - 0.1), std({ color, roughness: 0.5, metalness: 0.6 }));
    frame.position.y = -deck.y - 0.01; g.add(frame);
    const wy = -(deck.y + P.CART.wheelR);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = this._wheel(P.CART.wheelR); w.position.set(sx * (deck.x - 0.1), wy, sz * (deck.z - 0.15)); g.add(w); }
    // Griff
    const topY = deck.y + 0.76;
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.76, 10), this.chrome);
      post.position.set(sx * (deck.x - 0.05), deck.y + 0.38, handleZ); g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, (deck.x - 0.05) * 2, 12), this.rubber);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, topY, handleZ); bar.userData.handle = true; g.add(bar);
    // großzügige, unsichtbare Trefferzone um den Griff (der Holm ist nur 4 cm dick)
    const proxy = new THREE.Mesh(new THREE.BoxGeometry((deck.x - 0.05) * 2 + 0.12, 0.2, 0.26), new THREE.MeshBasicMaterial({ visible: false }));
    proxy.position.set(0, topY - 0.02, handleZ); proxy.userData.handle = true; g.add(proxy);
    g.userData.handlePoint = new THREE.Vector3(0, topY, handleZ);
    if (cage) {
      const barMat = this.chrome;
      const H = 0.72, y0 = deck.y + H / 2 + 0.0;
      const add = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), barMat); m.position.set(x, y, z); g.add(m); };
      for (const sx of [-1, 1]) { // seitliche Gitter
        for (const yy of [0.12, 0.3, 0.48, 0.66]) add(0.012, 0.012, deck.z * 2, sx * deck.x, deck.y + yy, 0);
        for (let k = -4; k <= 4; k++) add(0.012, H, 0.012, sx * deck.x, y0, k * (deck.z / 4.5));
      }
      for (const yy of [0.12, 0.3, 0.48, 0.66]) { add(deck.x * 2, 0.012, 0.012, 0, deck.y + yy, -deck.z); add(deck.x * 2, 0.012, 0.012, 0, deck.y + yy, deck.z); }
      for (let k = -3; k <= 3; k++) { add(0.012, H, 0.012, k * deck.x / 3.2, y0, -deck.z); add(0.012, H, 0.012, k * deck.x / 3.2, y0, deck.z); }
      add(deck.x * 2, 0.02, 0.02, 0, deck.y + H, -deck.z); add(deck.x * 2, 0.02, 0.02, 0, deck.y + H, deck.z);
    }
    return shadow(g);
  }
  makeMatCart(pos, yaw = 0) {
    const body = P.cartBody(this.world, pos, yaw, { mass: 48 });
    const mesh = this._cartMesh(P.CART.deckHalf, P.CART.handleZ, { color: 0x3b4756 });
    return this.register('cart', body, mesh, { name: 'Mattenwagen', handleLocal: mesh.userData.handlePoint.clone() });
  }
  makeBallCart(pos, yaw = 0) {
    const deck = { x: 0.44, y: 0.05, z: 0.56 }, handleZ = 0.64;
    const body = P.cartBody(this.world, pos, yaw, {
      mass: 28, deck, handleZ,
      extra: (b) => {
        const V = (x, y, z) => new CANNON.Vec3(x, y, z), cy = deck.y + 0.36;
        for (const sx of [-1, 1]) b.addShape(new CANNON.Box(V(0.012, 0.36, deck.z)), V(sx * deck.x, cy, 0));
        b.addShape(new CANNON.Box(V(deck.x, 0.36, 0.012)), V(0, cy, -deck.z));
        b.addShape(new CANNON.Box(V(deck.x, 0.36, 0.012)), V(0, cy, deck.z));
      },
    });
    const mesh = this._cartMesh(deck, handleZ, { cage: true, color: 0x8a2d2d });
    return this.register('cart', body, mesh, { name: 'Ballwagen', handleLocal: mesh.userData.handlePoint.clone() });
  }

  // ------------------------------------------------------------------ Bälle
  makeBall(type, pos) {
    const d = BALLS[type];
    const body = P.ballBody(this.world, type, pos);
    const mat = (this._bm ||= {})[type] ||= std({ map: this._ballTex(type).map, bumpMap: this._ballTex(type).bump, bumpScale: 2.2, roughness: { football: 0.34, volleyball: 0.5, handball: 0.58 }[type] ?? 0.68 });
    const mesh = shadow(new THREE.Mesh(new THREE.SphereGeometry(d.r, 40, 26), mat));
    return this.register('ball', body, mesh, { name: d.label, ballType: type, big: !!d.big });
  }
  _ballTex(type) { return (this._bt ||= {})[type] ||= TX.ballTexture(type); }

  // ------------------------------------------------------------------ Bodenläufer
  makeRoll(pos, yawAxis = 0) {
    // liegt waagerecht, Achse entlang x (nach Gier gedreht)
    const q = new CANNON.Quaternion(); q.setFromEuler(0, yawAxis, Math.PI / 2, 'YXZ');
    const body = P.rollBody(this.world, pos, q);
    const side = std({ map: TX.tiled(TX.runnerTexture(), 6, 1), roughness: 0.9, bumpMap: this.noise, bumpScale: 0.3 });
    const cap = std({ map: TX.rollEndTexture(), roughness: 0.9 });
    const mesh = shadow(new THREE.Mesh(new THREE.CylinderGeometry(P.ROLL.r, P.ROLL.r, P.ROLL.len, 28), [side, cap, cap]));
    // Haltegurt
    for (const z of [-0.45, 0.45]) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(P.ROLL.r + 0.004, P.ROLL.r + 0.004, 0.05, 28), std({ color: 0x15171a, roughness: 0.8 }));
      strap.position.y = z; mesh.add(strap);
    }
    return this.register('roll', body, mesh, { name: 'Bodenläufer' });
  }
  runnerVisual(len = 6) { // Mesh für ausgerollten Läufer, Ursprung in der Mitte
    const g = new THREE.Group();
    const tex = TX.tiled(TX.runnerTexture(), 1, len / 1.5);
    const flat = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.035, len, 1, 0.006), std({ map: tex, roughness: 0.9, bumpMap: this.noise, bumpScale: 0.2 }));
    flat.castShadow = true; flat.receiveShadow = true; g.add(flat);
    return g;
  }
  makeRunner(pos, yaw, len = 6) {
    const body = P.runnerBody(this.world, pos, yaw, len);
    const mesh = this.runnerVisual(len);
    return this.register('runner', body, mesh, { name: 'Bodenläufer (ausgerollt)', len });
  }

  // ------------------------------------------------------------------ Sprungkasten (5 Teile)
  makeVaultBox(pos, yaw = 0) {
    const parts = [];
    const wood = std({ map: TX.woodTexture('#c09258'), roughness: 0.65 });
    const dark = std({ color: 0x2a1c10, roughness: 0.9 });
    const leather = std({ map: TX.leatherTexture('#7a4a2a'), roughness: 0.55, bumpMap: this.noise, bumpScale: 0.3 });
    const hx = 0.6, hz = 0.3, hs = [0.1, 0.1, 0.1, 0.1];
    let y = 0;
    hs.forEach((h, i) => {
      y += h;
      const body = P.boxPartBody(this.world, { x: pos.x, y: pos.y + y - h + h + 0.005 + i * 0.002, z: pos.z }, hx, h, hz, 9, yaw);
      const g = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, h * 2, hz * 2), wood); g.add(outer);
      // Griffschlitze + Zierleiste
      for (const sz of [-1, 1]) {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.012), dark); slot.position.set(0, 0, sz * (hz + 0.001)); g.add(slot);
      }
      for (const sy of [-1, 1]) { const strip = new THREE.Mesh(new THREE.BoxGeometry(hx * 2 + 0.004, 0.012, hz * 2 + 0.004), dark); strip.position.y = sy * (h - 0.006); g.add(strip); }
      shadow(g);
      parts.push(this.register('boxpart', body, g, { name: 'Kastenteil' }));
      y += h;
    });
    // Deckel (gepolstert)
    const th = 0.07;
    const top = P.boxPartBody(this.world, { x: pos.x, y: pos.y + y + th + 0.02, z: pos.z }, hx, th, hz, 6, yaw);
    const tg = new THREE.Group();
    tg.add(new THREE.Mesh(new RoundedBoxGeometry(hx * 2, th * 2, hz * 2, 3, 0.04), leather));
    parts.push(this.register('boxpart', top, shadow(tg), { name: 'Kastendeckel' }));
    return parts;
  }

  // ------------------------------------------------------------------ Handballtor
  /** Bodenanker: gelbe Klammern an den Holmen, sichtbar solange das Tor fixiert ist */
  _goalClamps(g, hw, d) {
    const c = new THREE.Group(), y = std({ color: 0xf2c21b, roughness: 0.45, metalness: 0.3 });
    for (const s of [-1, 1]) for (const z of [-0.18, -d + 0.12]) { const a = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.09, 0.09, 2, 0.02), y); a.position.set(s * hw, 0.045, z); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), this.chrome); b.position.set(s * (hw + 0.07), 0.1, z); c.add(a, b); }
    c.visible = false; g.add(c);
    const hit = new THREE.MeshBasicMaterial({ visible: false }), z = (w, h, dd, x, yy, zz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), hit); m.position.set(x, yy, zz); g.add(m); };   // Greifzonen um Pfosten, Latte und Holme
    for (const s of [-1, 1]) { z(0.2, 2.05, 0.2, s * hw, 1.02, 0); z(0.18, 0.2, d, s * hw, 0.1, -d / 2); } z(hw * 2, 0.2, 0.2, 0, 2.0, 0);
    return c;
  }
  makeGoal(pos, yaw = 0) {
    const body = P.goalBody(this.world, pos, yaw);
    const g = new THREE.Group();
    const stripe = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 64; const x = c.getContext('2d'); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4f4f4' : '#d62828'; x.fillRect(0, i * 8, 4, 8); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; })();
    const postMat = std({ map: stripe, roughness: 0.45, metalness: 0.2 });
    const hw = P.GOAL.w / 2 + 0.04, h = P.GOAL.h, d = P.GOAL.d;
    const cyl = (r, len, x, y, z, rx, rz, mat = postMat) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m; };
    const stripeRep = (m, len) => { m.material = m.material.clone(); m.material.map = m.material.map.clone(); m.material.map.repeat.set(1, len / 1.6); m.material.map.needsUpdate = true; };
    for (const s of [-1, 1]) {
      stripeRep(cyl(0.04, h, s * hw, h / 2, 0, 0, 0), h);
      stripeRep(cyl(0.025, d, s * hw, 0.04, -d / 2, Math.PI / 2, 0), d);
    }
    stripeRep(cyl(0.04, hw * 2, 0, h + 0.0, 0, 0, Math.PI / 2), hw * 2);
    cyl(0.025, hw * 2, 0, 0.04, -d, 0, Math.PI / 2, this.chrome);
    // Netz
    const netTex = TX.netTexture({ w: 5 });
    const netMat = (rx, ry) => { const t = netTex.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.9, side: THREE.DoubleSide }); };
    const hb = h * 0.75, tilt = Math.atan2(h * 0.25, d);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hb), netMat(hw * 2 / 0.1, hb / 0.1)); back.position.set(0, hb / 2, -d); g.add(back);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, Math.hypot(h * 0.25, d)), netMat(hw * 2 / 0.1, d / 0.1));
    top.position.set(0, h * 0.875, -d / 2); top.rotation.x = -Math.PI / 2 - tilt; g.add(top);
    for (const s of [-1, 1]) {
      const shp = new THREE.Shape(); shp.moveTo(0, 0); shp.lineTo(d, 0); shp.lineTo(d, hb); shp.lineTo(0, h); shp.closePath();
      const sg = new THREE.ShapeGeometry(shp);
      const uv = sg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.1, uv.getY(i) / 0.1);
      const sd = new THREE.Mesh(sg, netMat(1, 1)); sd.rotation.y = Math.PI / 2; sd.position.set(s * hw, 0, 0); g.add(sd);
    }
    // Fuß der Torlinie vorn (Bodenmarke-Rahmen)
    shadow(g);
    g.traverse(o => { if (o.isMesh && o.material.transparent) { o.castShadow = false; o.receiveShadow = false; } });
    return this.register('goal', body, g, { name: 'Handballtor', fixable: true, floorFix: true, clamps: this._goalClamps(g, hw, d) });
  }

  // ------------------------------------------------------------------ Bestückung der Geräteräume
  stockGarages() {
    const zBack = -12.4 - HALL.garageDepth;           // Innenseite Rückwand
    const [gA, gB, gC] = HALL.garageX;
    // --- A: Mattenwagen
    const cartPositions = [[gA - 4.8, '#2a5db8'], [gA - 3.2, '#b83a2a']];
    for (const [cx, color] of cartPositions) {
      const cz = zBack + 1.2 + P.CART.deckHalf.z + 0.1 + 0.2;
      this.makeMatCart({ x: cx, y: P.CART.deckY, z: cz }, 0);
      for (let i = 0; i < 6; i++) this.makeMat({ x: cx, y: P.CART.deckY + P.CART.deckHalf.y + P.MAT.hy + i * (P.MAT.hy * 2 + 0.004) + 0.004, z: cz - 0.05 }, 0, color);
    }
    for (let i = 0; i < 4; i++) this.makeMat({ x: gA + 1.4, y: P.MAT.hy + i * (P.MAT.hy * 2 + 0.004) + 0.004, z: zBack + 1.2 }, 0, '#2c8a4a');
    // --- B: Ballwagen + Bodenläufer
    const ballCarts = [{ x: gB - 3.5, mix: ['handball', 'handball', 'handball', 'handball', 'handball', 'volleyball', 'volleyball', 'volleyball', 'volleyball'] },
                       { x: gB - 2.1, mix: ['basketball', 'basketball', 'basketball', 'basketball', 'football', 'football', 'football', 'football', 'football'] }];
    for (const bc of ballCarts) {
      const cz = zBack + 1.6;
      this.makeBallCart({ x: bc.x, y: P.CART.deckY - 0.02, z: cz }, 0);
      bc.mix.forEach((t, i) => {
        const col = i % 3, row = Math.floor(i / 3);
        this.makeBall(t, { x: bc.x - 0.27 + col * 0.27, y: 0.3 + row * 0.27, z: cz - 0.14 + (i % 2) * 0.28 });
      });
    }
    const rr = P.ROLL.r, rd = rr * 2 + 0.04, rz = zBack + 0.46, rx = gB + 4.3;   // zwei Rollen unten, eine in der Mulde darüber
    this.makeRoll({ x: rx, y: rr + 0.002, z: rz }, 0);
    this.makeRoll({ x: rx, y: rr + 0.002, z: rz + rd }, 0);
    this.makeRoll({ x: rx, y: rr + 0.002 + Math.sqrt((rr * 2 + 0.01) ** 2 - (rd / 2) ** 2) + 0.004, z: rz + rd / 2 }, 0);
    // C und Erweiterungen: siehe equipment2.js (Extras.stock)
  }
}
