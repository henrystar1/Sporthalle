// Halle: Boden mit Linien, Wände, Decke mit Oberlichtern, Beleuchtung, drei Geräteräume mit Sektionaltoren
import * as THREE from 'three';
import { HALL } from './config.js';
import * as TX from './textures.js';
import { SHELF, shelfX } from './gear.js';
import { SKYLIGHTS, SUN_DIR } from './look.js';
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
  const floorMat = M({ map: ft.map, bumpMap: ft.bump, bumpScale: 0.35, roughness: 0.42, metalness: 0.0 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L, W), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor'; hall.add(floor);

  // Geräteraumboden (Polyurethan, grau)
  const gfMat = M({ map: TX.garageFloorTexture(), roughness: 0.55 });
  for (const gx of HALL.garageX) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(HALL.garageW, HALL.garageDepth + 0.4), gfMat);
    g.rotation.x = -Math.PI / 2; g.position.set(gx, 0.002, hz * -1 - HALL.garageDepth / 2 - 0.2); g.receiveShadow = true; hall.add(g);
  }

  // Randstreifen / Fußleisten
  const baseMat = M({ color: 0x2c3138, roughness: 0.7 });
  add(box(L, 0.12, 0.05), baseMat, 0, 0.06, hz - 0.025);

  // ---------------------------------------------------------------- Wände
  const plaster = TX.plasterTexture(); plaster.repeat.set(10, 3);
  const plasterMat = M({ map: plaster, roughness: 0.92 });
  const slat = TX.slatTexture();
  const slatMat = (rx, ry) => M({ color: 0xd6c6b4, map: TX.tiled(slat, rx, ry), roughness: 0.62 });
  const felt = TX.feltTexture();
  const concrete = M({ map: TX.concreteTexture(), roughness: 0.95 });

  // Akustikpaneele: ein Material, je Wandstück eine Instanz-Gruppe (statt vieler Einzelobjekte)
  const panelMat = M({ map: felt, roughness: 1 }), panelGeo = new THREE.BoxGeometry(1.8, 1.5, 0.06), dummy = new THREE.Object3D();
  function addPanels(g, list) {
    const m = new THREE.InstancedMesh(panelGeo, panelMat, list.length); m.receiveShadow = true;
    list.forEach(([x, y], i) => { dummy.position.set(x, y, 0.13); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }); g.add(m);
  }

  // helper: Wandstück mit Holzverkleidung (unten bis 2,6 m), Putz darüber, Akustikpaneele im oberen Bereich
  function wallSegment(x0, x1, z, rotY = 0, { lowerH = 2.6, upperTo = H, panels = true } = {}) {
    const w = x1 - x0, g = new THREE.Group();
    g.position.set((x0 + x1) / 2, 0, z); g.rotation.y = rotY; hall.add(g);
    const lower = add(box(w, lowerH, 0.2), slatMat(w / 2, 1.6), 0, lowerH / 2, 0, { parent: g });
    const upper = add(box(w, upperTo - lowerH, 0.2), plasterMat, 0, lowerH + (upperTo - lowerH) / 2, 0, { parent: g });
    if (panels) {
      const n = Math.max(1, Math.floor(w / 2.6));
      const spacing = w / n, list = [];
      for (let i = 0; i < n; i++) for (const y of [4.4, 6.4]) list.push([-w / 2 + spacing * (i + 0.5), y]);
      addPanels(g, list);
    }
    return g;
  }

  // Südwand (z = +hz): Innenseite zeigt nach -z -> Gruppe um π drehen
  wallSegment(-hx, hx, hz + 0.1, Math.PI, { panels: false }); // Fensterband: look.js
  // Ostwand / Westwand
  const sideWall = (x, rot) => {
    const g = new THREE.Group(); g.position.set(x, 0, 0); g.rotation.y = rot; hall.add(g);
    const lower = add(box(W + 0.4, 2.6, 0.2), slatMat(W / 2, 1.6), 0, 1.3, 0, { parent: g });
    const upper = add(box(W + 0.4, H - 2.6, 0.2), plasterMat, 0, 2.6 + (H - 2.6) / 2, 0, { parent: g });
    const list = []; // Mitte bleibt frei für die Anzeigetafel
    for (const i of [0, 1, 2]) for (const s of [-1, 1]) for (const y of [4.4, 6.4]) list.push([s * (W / 2 - 1.6 - i * 2.9), y]);
    addPanels(g, list);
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
    add(box(0.14, HALL.doorH + 0.1, 0.26), baseMat, a - 0.05, HALL.doorH / 2, wz - 0.1);
    add(box(0.14, HALL.doorH + 0.1, 0.26), baseMat, b + 0.05, HALL.doorH / 2, wz - 0.1);
    add(box(b - a + 0.24, 0.14, 0.26), baseMat, (a + b) / 2, HALL.doorH + 0.04, wz - 0.1);
  }

  // ---------------------------------------------------------------- Decke, Träger, Oberlichter, Lampen
  const ceilMat = M({ color: 0xd3e2ee, roughness: 0.95 });
  const ceilingY = H;
  // Dachfläche mit Aussparungen für Oberlichter: Streifen
  const skylightXs = SKYLIGHTS.xs, skylightW = SKYLIGHTS.w, skyL = SKYLIGHTS.len;
  let prev = -hx;
  const stripes = [];
  for (const sx of skylightXs) { stripes.push([prev, sx - skylightW / 2]); prev = sx + skylightW / 2; }
  stripes.push([prev, hx]);
  for (const [a, b] of stripes) add(box(b - a, 0.2, W + 0.4), ceilMat, (a + b) / 2, ceilingY + 0.1, 0, { cast: true });
  for (const sx of skylightXs) {
    // Decke vor und hinter dem Oberlicht schließen
    const endL = (W + 0.4 - skyL) / 2;
    for (const s of [-1, 1]) add(box(skylightW, 0.2, endL), ceilMat, sx, ceilingY + 0.1, s * (skyL / 2 + endL / 2), { cast: true });
    for (const s of [-1, 1]) add(box(skylightW, 0.25, 0.12), baseMat, sx, ceilingY - 0.02, s * skyL / 2);
    // Rahmen
    for (const dx of [-skylightW / 2, skylightW / 2]) add(box(0.12, 0.25, W - 4), baseMat, sx + dx, ceilingY - 0.02, 0);
  }
  // Leimholzbinder quer
  const glulam = M({ map: TX.tiled(TX.woodTexture('#cdab80'), 6, 1), roughness: 0.6 }); glulam.map.rotation = Math.PI / 2;
  const steel = M({ color: 0x59616b, roughness: 0.55, metalness: 0.7 });
  for (let x = -hx + 2; x <= hx - 1; x += 4.4) {
    add(box(0.26, 0.6, W), glulam, x, ceilingY - 0.36, 0, { cast: true }); // Leimholzbinder
    add(box(0.3, 0.05, W), steel, x, ceilingY - 0.03, 0);
  }
  // Lampenbänder (leuchtend)
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff8ea).multiplyScalar(5) }) /* > 1: strahlt in Umgebung und Spiegelung */;
  for (const z of [-7, 0, 7]) for (let x = -18; x <= 18; x += 6) {
    add(box(2.4, 0.08, 0.35), lampMat, x, ceilingY - 0.78, z, { receive: false });
    add(box(2.5, 0.06, 0.45), steel, x, ceilingY - 0.72, z, { receive: false });
  }
  // Ballfangnetz-Rahmen (Sicherheits-Prallschutz) an Stirnseiten – Prallwand
  const pad = M({ color: 0x1f4f9a, roughness: 0.85 });
  add(box(0.06, 2.2, 6), pad, hx - 0.12, 1.1, 0);
  add(box(0.06, 2.2, 6), pad, -hx + 0.12, 1.1, 0);

  // ---------------------------------------------------------------- Geräteräume
  const gD = HALL.garageDepth, gh = HALL.garageH, gw = HALL.garageW;
  const garageDoors = [], garageLights = [], garages = [];
  HALL.garageX.forEach((gx, gi) => {
    const zc = wz - 0.2 - gD / 2;
    const g = new THREE.Group(); g.name = 'garage' + gi; hall.add(g); garages.push([]);
    // Rückwand, Seitenwände, Decke
    add(box(gw + 0.4, gh, 0.2), concrete, gx, gh / 2, wz - 0.2 - gD - 0.1, { parent: g });
    add(box(0.2, gh, gD + 0.2), concrete, gx - gw / 2 - 0.1, gh / 2, zc, { parent: g });
    add(box(0.2, gh, gD + 0.2), concrete, gx + gw / 2 + 0.1, gh / 2, zc, { parent: g });
    add(box(gw + 0.4, 0.2, gD + 0.4), ceilMat, gx, gh + 0.1, zc, { parent: g });
    // Regale an den Seiten (optische Details)
    const shelfMat = M({ color: 0x2c4b7a, roughness: 0.5, metalness: 0.5 });
    if (gi === 1) for (const sx of [-1, 1]) { // Kleingeräteraum: stabile Regale mit Böden, Vorderkante und Stützen
      const len = SHELF.z1 - SHELF.z0, zs = wz - 0.4 - gD + (SHELF.z0 + SHELF.z1) / 2, x = gx + shelfX(sx), front = x - sx * SHELF.depth / 2;
      for (const y of [...SHELF.ys, 2.4]) { add(box(SHELF.depth, 0.04, len), shelfMat, x, y, zs, { parent: g, cast: true }); add(box(0.02, 0.07, len), shelfMat, front, y + 0.015, zs, { parent: g }); if (y < 2) colliders.push(staticBox(world, x, y, zs, SHELF.depth / 2, 0.02, len / 2, world.M.wood), staticBox(world, front, y + 0.03, zs, 0.01, 0.02, len / 2, world.M.wood)); }
      for (let k = 0; k <= 4; k++) for (const e of [front, x + sx * (SHELF.depth / 2 - 0.03)]) add(box(0.04, 2.44, 0.04), steel, e, 1.22, zs - len / 2 + k * len / 4, { parent: g });
    }
    // Beleuchtung im Geräteraum
    add(box(3.5, 0.06, 0.3), lampMat, gx, gh - 0.05, zc, { receive: false, parent: g });
    for (const dz of [-gD * 0.28, gD * 0.28]) { const pl = new THREE.PointLight(0xfff9f0, 15, 11, 1.4); pl.position.set(gx, gh - 0.3, zc + dz); g.add(pl); garageLights.push(pl); }
    for (const dz of [-gD * 0.28, gD * 0.28]) add(box(3.5, 0.06, 0.3), lampMat, gx, gh - 0.05, zc + dz, { receive: false, parent: g });
    g.traverse(o => { if (o.isMesh) garages[gi].push(o); }); // Lichter bleiben immer an (sonst müssten Shader neu übersetzt werden)
    // Schilder an den Wänden und gelbe Fahrspur in der Mitte
    const plate = (t, x, z, ry, y = 2.55) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.235), new THREE.MeshBasicMaterial({ map: signTexture(t) })); m.position.set(gx + x, y, wz - 0.4 - gD + z); m.rotation.y = ry; g.add(m); garages[gi].push(m); }, wl = -gw / 2 + 0.02, wr = gw / 2 - 0.02, Q = Math.PI / 2, bk = 0.22;
    [() => { plate('Matten', -2.6, bk, 0); plate('Bänke', wr, 1.8, -Q); plate('Trampoline', wr, 6, -Q); plate('Sprungbretter', wr, 10.4, -Q); plate('Kästen', wl, 6, Q); plate('Pferd & Böcke', wl, 10.8, Q); },
      () => { plate('Bälle', -2.1, bk, 0); plate('Gymnastikbälle', 1.4, bk, 0); plate('Bodenläufer', 4.3, bk, 0); plate('Netze · Hütchen · Teller', wl, 6.6, Q, 2.75); plate('Pfosten · Seile · Stäbe', wr, 6.6, -Q, 2.75); plate('Reifen', wr, 12.6, -Q); },
      () => { plate('Tore', -3.3, bk, 0); plate('Kleintore & Stangen', 0.8, bk, 0); plate('Hürden', 3.0, bk, 0); plate('Kästen', wr, 3, -Q); plate('Schwebebalken', wr, 9.4, -Q); plate('Barren', wl, 7.4, Q); plate('Tischtennis', wl, 11, Q); }][gi]();
    const laneM = M({ color: 0xe8bd22, roughness: 0.7 }); for (const s of [-1, 1]) { const l = add(box(0.07, 0.004, gD - 4), laneM, gx + s * 2.3, 0.004, wz - 0.2 - (gD - 4) / 2, { parent: g }); garages[gi].push(l); }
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
    const panelMat = M({ color: 0x51677d, roughness: 0.42, metalness: 0.3 });
    const winMat = M({ color: 0xbfd6e4, roughness: 0.25 }); // Milchglas
    const ribMat = M({ color: 0x33414f, roughness: 0.5, metalness: 0.4 });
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
  const hemi = new THREE.HemisphereLight(0xe4eeff, 0x9c8f80, 0.42); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff8ee, 1.7); // Deckenlicht: fast senkrecht, folgt dem Spieler
  sun.position.set(3, 22, 2.4); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 17.2; sc.far = 26; // ab ca. 5 m Höhe abwärts: Dach und Binder werfen hier keinen Schatten
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  // Echte Sonne: fällt nur durch die Oberlichter (das Dach wirft den Schatten)
  const daylight = new THREE.DirectionalLight(0xffe3b8, 3.4);
  daylight.position.copy(SUN_DIR).multiplyScalar(40); daylight.castShadow = true;
  const dc = daylight.shadow.camera; dc.left = -30; dc.right = 30; dc.top = 26; dc.bottom = -26; dc.near = 10; dc.far = 70;
  daylight.shadow.bias = -0.0006; daylight.shadow.normalBias = 0.04; daylight.shadow.radius = 2;
  scene.add(daylight, daylight.target);
  // Zusätzliches weiches Fülllicht aus der Mitte der Halle
  const fill = new THREE.PointLight(0xf4f6ff, 26, 45, 1.3); fill.position.set(0, 4.6, 0); scene.add(fill);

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

  return { group: hall, floor, doors: garageDoors, garages, garageLights, sun, daylight, fill, colliders, update(dt) { for (const d of garageDoors) d.update(dt); } };
}
