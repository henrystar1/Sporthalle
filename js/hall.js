// Halle: Boden mit Linien, Wände, Decke mit Oberlichtern, Beleuchtung, drei Geräteräume mit Sektionaltoren
import * as THREE from 'three';
import { HALL } from './config.js';
import * as TX from './textures.js';
import { staticBox, GROUP, CANNON } from './phys-defs.js';

const M = (opts) => new THREE.MeshStandardMaterial(opts);

export function buildHall(scene, world) {
  const hall = new THREE.Group(); hall.name = 'hall'; scene.add(hall);
  const { L, W, H } = HALL;
  const hx = L / 2, hz = W / 2;
  const colliders = [];
  const shadowCasters = [];

  const add = (geo, mat, x, y, z, { cast = false, receive = true, parent = hall } = {}) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = receive; parent.add(m); return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // ---------------------------------------------------------------- Boden
  const ft = TX.floorTextures();
  const floorMat = M({ map: ft.map, bumpMap: ft.bump, bumpScale: 0.35, roughness: 0.52, metalness: 0.0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor'; hall.add(floor);

  // Geräteraumboden (Polyurethan, grau)
  const gfMat = M({ map: TX.garageFloorTexture(), roughness: 0.55 });
  for (const gx of HALL.garageX) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(7.2, HALL.garageDepth + 0.4), gfMat);
    g.rotation.x = -Math.PI / 2; g.position.set(gx, 0.002, hz * -1 - HALL.garageDepth / 2 - 0.2); g.receiveShadow = true; hall.add(g);
  }

  // Randstreifen / Fußleisten
  const baseMat = M({ color: 0x2c3138, roughness: 0.7 });
  add(box(L, 0.12, 0.05), baseMat, 0, 0.06, hz - 0.025);

  // ---------------------------------------------------------------- Wände
  const plaster = TX.plasterTexture(); plaster.repeat.set(10, 3);
  const plasterMat = M({ map: plaster, roughness: 0.92 });
  const slat = TX.slatTexture();
  const slatMat = (rx, ry) => M({ map: TX.tiled(slat, rx, ry), roughness: 0.62 });
  const felt = TX.feltTexture();
  const feltMat = M({ map: felt, roughness: 1 });
  const concrete = M({ map: TX.concreteTexture(), roughness: 0.95 });

  // helper: Wandstück mit Holzverkleidung (unten bis 2,6 m), Putz darüber, Akustikpaneele im oberen Bereich
  function wallSegment(x0, x1, z, rotY = 0, { lowerH = 2.6, upperTo = H, panels = true } = {}) {
    const w = x1 - x0, g = new THREE.Group();
    g.position.set((x0 + x1) / 2, 0, z); g.rotation.y = rotY; hall.add(g);
    const lower = add(box(w, lowerH, 0.2), slatMat(w / 2, 1.6), 0, lowerH / 2, 0, { parent: g });
    const upper = add(box(w, upperTo - lowerH, 0.2), plasterMat, 0, lowerH + (upperTo - lowerH) / 2, 0, { parent: g });
    if (panels) {
      const n = Math.max(1, Math.floor(w / 2.6));
      const pw = 1.8, spacing = w / n;
      for (let i = 0; i < n; i++) {
        const pmat = M({ map: feltTexClone(felt), roughness: 1 });
        add(box(pw, 1.5, 0.06), pmat, -w / 2 + spacing * (i + 0.5), 4.4, 0.13, { parent: g });
        add(box(pw, 1.5, 0.06), pmat, -w / 2 + spacing * (i + 0.5), 6.4, 0.13, { parent: g });
      }
    }
    return g;
  }
  function feltTexClone(t) { const c = t.clone(); c.needsUpdate = true; return c; }

  // Südwand (z = +hz): Innenseite zeigt nach -z -> Gruppe um π drehen
  wallSegment(-hx, hx, hz + 0.1, Math.PI);
  // Ostwand / Westwand
  const sideWall = (x, rot) => {
    const g = new THREE.Group(); g.position.set(x, 0, 0); g.rotation.y = rot; hall.add(g);
    const lower = add(box(W + 0.4, 2.6, 0.2), slatMat(W / 2, 1.6), 0, 1.3, 0, { parent: g });
    const upper = add(box(W + 0.4, H - 2.6, 0.2), plasterMat, 0, 2.6 + (H - 2.6) / 2, 0, { parent: g });
    for (let i = 0; i < 8; i++) for (const y of [4.4, 6.4]) {
      add(box(1.8, 1.5, 0.06), M({ map: feltTexClone(felt), roughness: 1 }), -W / 2 + 1.4 + i * 2.9, y, 0.13, { parent: g });
    }
    return g;
  };
  sideWall(hx + 0.1, -Math.PI / 2);
  sideWall(-hx - 0.1, Math.PI / 2);

  // Nordwand mit Toröffnungen
  const wz = -hz; // Wandinnenfläche
  const openings = HALL.garageX.map(x => [x - HALL.doorW / 2, x + HALL.doorW / 2]);
  const cuts = [-hx, ...openings.flat(), hx];
  for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i], b = cuts[i + 1];
    if (b - a > 0.05) wallSegment(a, b, wz - 0.1, 0, { panels: b - a > 3 });
  }
  // Sturz über den Toren
  for (const [a, b] of openings) {
    add(box(b - a, H - HALL.doorH, 0.2), plasterMat, (a + b) / 2, HALL.doorH + (H - HALL.doorH) / 2, wz - 0.1);
    // Torrahmen
    add(box(0.12, HALL.doorH + 0.1, 0.26), baseMat, a - 0.06, HALL.doorH / 2, wz - 0.1);
    add(box(0.12, HALL.doorH + 0.1, 0.26), baseMat, b + 0.06, HALL.doorH / 2, wz - 0.1);
    add(box(b - a + 0.24, 0.12, 0.26), baseMat, (a + b) / 2, HALL.doorH + 0.05, wz - 0.1);
  }

  // Sprossenwände an der Westwand
  const barMat = M({ color: 0xc89a5c, roughness: 0.6 });
  const wb = new THREE.Group(); wb.position.set(-hx + 0.08, 0, 4); hall.add(wb);
  for (let k = 0; k < 3; k++) {
    for (const [x, z] of [[0, -k * 1.1 - 0.0]]) {
      for (const s of [0, 0.9]) add(box(0.05, 2.6, 0.07), barMat, 0.02, 1.3, -k * 1.0 + s - 0.45, { parent: wb });
      for (let i = 0; i < 18; i++) {
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.95, 8), barMat);
        r.rotation.x = Math.PI / 2; r.position.set(0.075, 0.15 + i * 0.14, -k * 1.0); r.castShadow = true; wb.add(r);
      }
    }
  }

  // ---------------------------------------------------------------- Decke, Träger, Oberlichter, Lampen
  const ceilMat = M({ color: 0xdedcd6, roughness: 0.95 });
  const ceilingY = H;
  // Dachfläche mit Aussparungen für Oberlichter: Streifen
  const skylightXs = [-15, -5, 5, 15];
  const skylightW = 3.2;
  let prev = -hx;
  const stripes = [];
  for (const sx of skylightXs) { stripes.push([prev, sx - skylightW / 2]); prev = sx + skylightW / 2; }
  stripes.push([prev, hx]);
  for (const [a, b] of stripes) add(box(b - a, 0.2, W + 0.4), ceilMat, (a + b) / 2, ceilingY + 0.1, 0);
  // Oberlicht-Glas (leuchtend)
  const skyMat = new THREE.MeshBasicMaterial({ color: 0xcfe6ff });
  for (const sx of skylightXs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(skylightW, W - 4), skyMat);
    m.rotation.x = Math.PI / 2; m.position.set(sx, ceilingY + 0.15, 0); hall.add(m);
    // Rahmen
    for (const dx of [-skylightW / 2, skylightW / 2]) add(box(0.12, 0.25, W - 4), baseMat, sx + dx, ceilingY - 0.02, 0);
  }
  // Stahlträger quer
  const steel = M({ color: 0x59616b, roughness: 0.55, metalness: 0.7 });
  for (let x = -hx + 2; x <= hx - 1; x += 4.4) {
    add(box(0.35, 0.55, W), steel, x, ceilingY - 0.45, 0, { cast: false });
    add(box(0.12, 0.7, W), steel, x, ceilingY - 0.4, 0);
  }
  // Lampenbänder (leuchtend)
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff3dd });
  for (const z of [-7, 0, 7]) for (let x = -18; x <= 18; x += 6) {
    add(box(2.4, 0.08, 0.35), lampMat, x, ceilingY - 0.78, z, { receive: false });
    add(box(2.5, 0.06, 0.45), steel, x, ceilingY - 0.72, z, { receive: false });
  }
  // Ballfangnetz-Rahmen (Sicherheits-Prallschutz) an Stirnseiten – Prallwand
  const pad = M({ color: 0x1f4f9a, roughness: 0.85 });
  add(box(0.06, 2.2, 6), pad, hx - 0.12, 1.1, 0);
  add(box(0.06, 2.2, 6), pad, -hx + 0.12, 1.1, 0);

  // ---------------------------------------------------------------- Geräteräume
  const gD = HALL.garageDepth, gh = HALL.garageH, gw = 7.2;
  const garageDoors = [];
  HALL.garageX.forEach((gx, gi) => {
    const zc = wz - 0.2 - gD / 2;
    const g = new THREE.Group(); g.name = 'garage' + gi; hall.add(g);
    // Rückwand, Seitenwände, Decke
    add(box(gw + 0.4, gh, 0.2), concrete, gx, gh / 2, wz - 0.2 - gD - 0.1, { parent: g });
    add(box(0.2, gh, gD + 0.2), concrete, gx - gw / 2 - 0.1, gh / 2, zc, { parent: g });
    add(box(0.2, gh, gD + 0.2), concrete, gx + gw / 2 + 0.1, gh / 2, zc, { parent: g });
    add(box(gw + 0.4, 0.2, gD + 0.4), ceilMat, gx, gh + 0.1, zc, { parent: g });
    // Regale an den Seiten (optische Details)
    const shelfMat = M({ color: 0x2c4b7a, roughness: 0.5, metalness: 0.5 });
    for (const sx of [-1, 1]) for (const y of [0.9, 1.8, 2.6]) {
      add(box(0.45, 0.04, gD - 1.2), shelfMat, gx + sx * (gw / 2 - 0.23), y, zc - 0.2, { parent: g });
    }
    // Beleuchtung im Geräteraum
    add(box(3.5, 0.06, 0.3), lampMat, gx, gh - 0.05, zc, { receive: false, parent: g });
    const pl = new THREE.PointLight(0xfff0d8, 8, 9, 1.6); pl.position.set(gx, gh - 0.3, zc); g.add(pl);
    // Beschriftung
    const label = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.4), new THREE.MeshBasicMaterial({ map: signTexture(['Mattenwagen', 'Bälle & Bodenläufer', 'Kästen & Tore'][gi]), transparent: true }));
    label.position.set(gx, HALL.doorH + 0.5, wz + 0.005); hall.add(label);

    // ---- Sektionaltor
    const door = makeSectionalDoor(gx, wz, gi);
    hall.add(door.group);
    garageDoors.push(door);

    // ---- Kollision Geräteraum
    colliders.push(staticBox(world, gx, gh / 2, wz - 0.2 - gD - 0.1, gw / 2 + 0.2, gh / 2, 0.1));
    colliders.push(staticBox(world, gx - gw / 2 - 0.1, gh / 2, zc, 0.1, gh / 2, gD / 2 + 0.1));
    colliders.push(staticBox(world, gx + gw / 2 + 0.1, gh / 2, zc, 0.1, gh / 2, gD / 2 + 0.1));
    colliders.push(staticBox(world, gx, gh + 0.1, zc, gw / 2 + 0.2, 0.1, gD / 2 + 0.2));
  });

  function signTexture(text) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 80; const x = c.getContext('2d');
    x.fillStyle = 'rgba(25,32,42,0.92)'; x.fillRect(0, 0, 512, 80);
    x.fillStyle = '#f2f4f7'; x.font = '600 38px system-ui, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 42);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function makeSectionalDoor(gx, wallZ, index) {
    const group = new THREE.Group(); group.position.set(gx, 0, wallZ - 0.02); // +z = Halle
    const n = 8, ph = HALL.doorH / n, w = HALL.doorW - 0.04;
    const R = 0.35, Lv = HALL.doorH - R, arcLen = Math.PI * R / 2;
    const panelMat = M({ color: 0xdadde1, roughness: 0.45, metalness: 0.25 });
    const winMat = M({ color: 0x9fc4de, roughness: 0.1, metalness: 0.0, transparent: true, opacity: 0.55 });
    const ribMat = M({ color: 0x9aa1a8, roughness: 0.5, metalness: 0.4 });
    const panels = [];
    for (let i = 0; i < n; i++) {
      const p = new THREE.Group();
      const body = new THREE.Mesh(box(w, ph - 0.01, 0.045), i === n - 2 ? winMat : panelMat);
      body.castShadow = true; body.receiveShadow = true; p.add(body);
      const rib = new THREE.Mesh(box(w, 0.025, 0.055), ribMat); rib.position.y = ph / 2 - 0.02; p.add(rib);
      group.add(p); panels.push(p);
      p.traverse(o => { o.userData.door = index; });
    }
    const door = {
      group, panels, t: 0, target: 0, speed: 1 / 3.2, index, x: gx, moving: false,
      body: null, blocked: false,
      path(s) { // Position/Winkel entlang der Führungsschiene (Koordinaten: y, z relativ zur Wand)
        if (s <= Lv) return { y: s, z: 0, a: 0 };
        if (s <= Lv + arcLen) { const th = (s - Lv) / R; return { y: Lv + R * Math.sin(th), z: -(R - R * Math.cos(th)), a: th }; }
        const d = s - Lv - arcLen; return { y: Lv + R, z: -R - d, a: Math.PI / 2 };
      },
      apply() {
        const shift = this.t * (Lv + arcLen + 0.12);
        for (let i = 0; i < n; i++) {
          const s = i * ph + ph / 2 + shift; const p = this.path(s);
          panels[i].position.set(0, p.y, p.z); panels[i].rotation.x = -p.a;
        }
        // Kollision nur solange Tor die Öffnung versperrt
        const shouldBlock = this.t < 0.74;
        if (shouldBlock !== !this.blocked) { /* Zustand unverändert */ }
        if (this.body) { this.body.position.y = shouldBlock ? HALL.doorH / 2 : -50; this.body.aabbNeedsUpdate = true; }
      },
      toggle() { this.target = this.target > 0.5 ? 0 : 1; },
      update(dt) {
        const d = this.target - this.t;
        this.moving = Math.abs(d) > 1e-4;
        if (this.moving) { this.t += Math.sign(d) * Math.min(Math.abs(d), dt * this.speed * (0.35 + Math.min(1, 1.6 * Math.min(this.t + 0.05, 1.05 - this.t)))); this.apply(); }
      },
    };
    door.body = staticBox(world, gx, HALL.doorH / 2, wallZ, HALL.doorW / 2, HALL.doorH / 2, 0.06);
    door.apply();
    return door;
  }

  // ---------------------------------------------------------------- Beleuchtung
  const hemi = new THREE.HemisphereLight(0xe8f1ff, 0xb59a74, 0.85); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.1);
  sun.position.set(6, 22, 5); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 50;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  // Zusätzliches weiches Fülllicht aus der Mitte der Halle
  const fill = new THREE.PointLight(0xfff0dd, 70, 40, 1.4); fill.position.set(0, ceilingY - 1.2, 0); scene.add(fill);

  // ---------------------------------------------------------------- Hallenkollision
  colliders.push(staticBox(world, 0, 0.5 * H, hz + 0.25, hx + 0.5, 0.5 * H, 0.25));
  colliders.push(staticBox(world, hx + 0.25, 0.5 * H, 0, 0.25, 0.5 * H, hz + 0.5));
  colliders.push(staticBox(world, -hx - 0.25, 0.5 * H, 0, 0.25, 0.5 * H, hz + 0.5));
  // Nordwand-Segmente
  for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i], b = cuts[i + 1];
    if (b - a > 0.05) colliders.push(staticBox(world, (a + b) / 2, H / 2, wz - 0.1, (b - a) / 2, H / 2, 0.1));
  }
  for (const [a, b] of openings) colliders.push(staticBox(world, (a + b) / 2, HALL.doorH + (H - HALL.doorH) / 2, wz - 0.1, (b - a) / 2, (H - HALL.doorH) / 2, 0.1));
  colliders.push(staticBox(world, 0, H + 0.1, 0, hx + 0.5, 0.1, hz + 0.5)); // Decke

  return { group: hall, doors: garageDoors, sun, fill, colliders, update(dt) { for (const d of garageDoors) d.update(dt); } };
}
