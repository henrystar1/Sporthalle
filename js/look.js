// Optik der Halle: Himmel/Fenster, Sonnenstrahlen, spiegelnder Parkettlack, LED-Band, Anzeigetafel, Banner.
// Alles hier ist reine Dekoration ohne Kollision. Es hängt nicht in hall.group, damit es Greifen/Zielen nicht verdeckt.
import * as THREE from 'three';
import { HALL } from './config.js';

const FONT = '"Arial Narrow", "Segoe UI", system-ui, Arial, sans-serif';
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

/** Richtung ZUR Sonne: steht im Süden und scheint durch die Oberlichter */
export const SUN_DIR = new THREE.Vector3(0.38, 1, 0.42).normalize();
export const SKYLIGHTS = { xs: [-15, -5, 5, 15], w: 3.2, len: HALL.W - 4 };
const LED_IDLE = new THREE.Color(0x35b6ff);

// ---------------------------------------------------------------- Texturen
function outdoorTexture() { // Himmel mit Wolken und Baumreihe, einmal über die ganze Fensterfront
  const [c, x] = cv(2048, 256); let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#4f93d6'); g.addColorStop(0.65, '#a9d2f0'); g.addColorStop(1, '#e8f1ee'); x.fillStyle = g; x.fillRect(0, 0, 2048, 256);
  for (let i = 0; i < 26; i++) {
    const cx = r() * 2048, cy = 25 + r() * 105, w = 45 + r() * 90;
    for (let k = 0; k < 14; k++) { const px = cx + (r() - 0.5) * w * 2, py = cy + (r() - 0.5) * 22, rr = 12 + r() * 26; const q = x.createRadialGradient(px, py, 0, px, py, rr); q.addColorStop(0, 'rgba(255,255,255,.32)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(px - rr, py - rr, rr * 2, rr * 2); }
  }
  for (const [base, h, cols] of [[214, 26, ['#7d9f93', '#86a89a']], [236, 46, ['#3f6b45', '#4c7a4b', '#588653']]]) for (let i = 0; i < 520; i++) {
    x.fillStyle = cols[i % cols.length]; x.beginPath(); x.ellipse(r() * 2048, base + r() * 22 - Math.abs(Math.sin(i * 0.7)) * h * 0.5, 10 + r() * 16, 10 + r() * h * 0.5, 0, 0, 7); x.fill();
  }
  x.fillStyle = '#3c6641'; x.fillRect(0, 240, 2048, 16);
  return tex(c);
}

function skyTexture() { // Blick durch ein Oberlicht nach oben
  const [c, x] = cv(128, 512); let s = 9; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#6fb0ea'); g.addColorStop(1, '#a6d3f6'); x.fillStyle = g; x.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 70; i++) { const px = r() * 128, py = r() * 512, rr = 20 + r() * 40, q = x.createRadialGradient(px, py, 0, px, py, rr); q.addColorStop(0, 'rgba(255,255,255,.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = q; x.fillRect(px - rr, py - rr, rr * 2, rr * 2); }
  return tex(c);
}

function bannerTexture(title, col, kind) {
  const [c, x] = cv(320, 512);
  x.fillStyle = col; x.fillRect(0, 0, 320, 512);
  x.fillStyle = 'rgba(255,255,255,.10)'; for (let i = -2; i < 6; i++) { x.beginPath(); x.moveTo(i * 90, 512); x.lineTo(i * 90 + 45, 512); x.lineTo(i * 90 + 245, 0); x.lineTo(i * 90 + 200, 0); x.fill(); }
  x.strokeStyle = x.fillStyle = '#fff'; x.lineWidth = 9; x.lineCap = 'round';
  const arc = (px, py, r, a = 0, b = 7) => { x.beginPath(); x.arc(px, py, r, a, b); x.stroke(); };
  x.save(); x.beginPath(); x.arc(160, 205, 100, 0, 7); 
  if (kind === 'turnen') { for (const px of [95, 225]) { x.beginPath(); x.moveTo(px, 60); x.lineTo(px, 200); x.stroke(); arc(px, 245, 45); } }
  else {
    x.stroke(); x.clip();
    if (kind === 'basket') { x.beginPath(); x.moveTo(160, 100); x.lineTo(160, 310); x.moveTo(55, 205); x.lineTo(265, 205); x.stroke(); arc(35, 205, 95); arc(285, 205, 95); }
    if (kind === 'volley') for (let k = 0; k < 3; k++) { x.save(); x.translate(160, 205); x.rotate(k * Math.PI * 2 / 3); arc(75, -62, 98, 1.5, 3.9); arc(100, -80, 98, 1.5, 3.9); x.restore(); }
    if (kind === 'hand') { x.beginPath(); for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5 - Math.PI / 2; x.lineTo(160 + Math.cos(a) * 40, 205 + Math.sin(a) * 40); } x.closePath(); x.fill(); for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5 - Math.PI / 2; x.beginPath(); x.moveTo(160 + Math.cos(a) * 40, 205 + Math.sin(a) * 40); x.lineTo(160 + Math.cos(a) * 100, 205 + Math.sin(a) * 100); x.stroke(); } }
  }
  x.restore();
  x.textAlign = 'center'; x.font = `800 46px ${FONT}`; x.fillText(title, 160, 405, 280); x.fillRect(120, 435, 80, 7);
  return tex(c);
}

// ---------------------------------------------------------------- Spiegelnder Boden
class FloorReflection {
  constructor(floor, scale) {
    this.floor = floor; this.scale = scale; this.cam = new THREE.PerspectiveCamera(); this.size = new THREE.Vector2();
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.u = { tRefl: { value: this.rt.texture }, uReflM: { value: new THREE.Matrix4() }, uReflPx: { value: new THREE.Vector2() }, uReflK: { value: 0.5 } };
    floor.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uReflM; varying vec4 vRefl;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvRefl = uReflM * modelMatrix * vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRefl; uniform float uReflK; uniform vec2 uReflPx; varying vec4 vRefl;')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directSpecular *= uReflK * 0.7; reflectedLight.indirectSpecular *= uReflK;')   // Glanzflecken der Lampen folgen dem Regler
        .replace('#include <opaque_fragment>', `
          float reflF = uReflK * (0.05 + 0.5 * pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0));
          vec2 ruv = vRefl.xy / vRefl.w + (diffuseColor.g - 0.35) * 0.006;   // jede Diele spiegelt minimal anders
          vec3 refl = vec3(0.0);                                            // weicher Lackglanz, senkrecht stärker verwischt
          for (int i = -3; i <= 3; i++) refl += textureLod(tRefl, ruv + vec2(float(i & 1) * 1.6, float(i) * 3.0) * uReflPx, 1.7).rgb;
          outgoingLight = mix(outgoingLight, refl / 7.0, reflF);
          #include <opaque_fragment>`);
    };
    floor.material.needsUpdate = true;
  }
  render(renderer, scene, camera) {
    const c = this.cam, e = camera.matrixWorld.elements;
    if (e[13] < 0.03) return;
    const w = renderer.getDrawingBufferSize(this.size), rw = Math.max(16, w.x * this.scale | 0), rh = Math.max(16, w.y * this.scale | 0);
    if (this.rt.width !== rw || this.rt.height !== rh) { this.rt.setSize(rw, rh); this.u.uReflPx.value.set(1 / rw, 1 / rh); }
    // Kamera an der Ebene y = 0 spiegeln
    c.position.set(e[12], -e[13], e[14]); c.up.set(e[4], -e[5], e[6]); c.lookAt(e[12] - e[8], -(e[13] - e[9]), e[14] - e[10]);
    c.near = camera.near; c.far = camera.far; c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrixInverse.copy(camera.projectionMatrixInverse); c.updateMatrixWorld();
    this.u.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; this.floor.visible = false;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null);
    this.floor.visible = true; renderer.shadowMap.autoUpdate = auto;
  }
}

// ---------------------------------------------------------------- Kontaktschatten (weiche Flecken am Boden, auf jeder Grafikstufe)
const NO_CONTACT = new Set(['goal', 'net', 'swing', 'bar', 'post', 'ring', 'minigoal']);
class ContactShadows {
  constructor(parent, max = 320) {
    const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); this.max = max;
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('info', this.info);   // halbe Breite, halbe Tiefe, Weichheit, Stärke
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      vertexShader: 'attribute vec4 info; varying vec2 vP; varying vec4 vI; void main(){ vI = info; vP = position.xz * (info.xy + info.z); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; varying vec4 vI; void main(){ float r = min(min(vI.x, vI.y), vI.z); vec2 q = abs(vP) - vI.xy + r; float d = length(max(q, 0.0)) - r; float a = 1.0 - smoothstep(-vI.z * 0.6, vI.z, d); gl_FragColor = vec4(0.03, 0.02, 0.015, a * vI.w); }',
    }), max);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; parent.add(this.mesh);
    this.m = new THREE.Matrix4(); this.r = new THREE.Matrix4(); this.e = new THREE.Vector3(); this.c = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.n = 0;
  }
  _put(x, z, ux, uz, hx, hz, soft, a) {
    if (this.n >= this.max || a < 0.02) return; const X = hx + soft, Z = hz + soft;
    this.m.set(ux * X, 0, -uz * Z, x, 0, 1, 0, 0.004, uz * X, 0, ux * Z, z, 0, 0, 0, 1); this.mesh.setMatrixAt(this.n, this.m); this.info.setXYZW(this.n++, hx, hz, soft, a);
  }
  update(items, player, players) {
    this.n = 0; const minZ = -HALL.W / 2 + 0.2;
    for (const it of items) {
      const p = it.body.position; if (p.z < minZ || p.y > 3 || NO_CONTACT.has(it.kind)) continue;
      if (it._csUuid !== it.mesh.uuid) { // Größe einmalig bestimmen (unabhängig von der aktuellen Drehung)
        const o = it.mesh, q = o.quaternion.clone(), pos = o.position.clone(); o.quaternion.identity(); o.position.set(0, 0, 0); o.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(o); it._csC = b.getCenter(new THREE.Vector3()); it._csH = b.getSize(new THREE.Vector3()).multiplyScalar(0.5); it._csUuid = o.uuid; o.quaternion.copy(q); o.position.copy(pos); o.updateMatrixWorld(true);
      }
      const h = it._csH, q = this.q.copy(it.body.quaternion), R = this.r.makeRotationFromQuaternion(q).elements, c = this.c.copy(it._csC).applyQuaternion(q);
      const bottom = p.y + c.y - Math.abs(R[1]) * h.x - Math.abs(R[5]) * h.y - Math.abs(R[9]) * h.z, k = 1 - Math.max(0, bottom) / 1.6; if (k <= 0) continue;
      if (it.kind === 'ball') { this._put(p.x, p.z, 1, 0, h.x * 0.5, h.x * 0.5, 0.1 + (1 - k) * 0.3, 0.75 * k * k); continue; }
      // Ausrichtung am Boden: die waagerechteste Achse von x/z gibt die Richtung vor
      let ux = R[0], uz = R[2]; if (Math.hypot(ux, uz) < 0.5) { ux = R[10]; uz = -R[8]; } const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
      const ext = (ax, az) => Math.abs(R[0] * ax + R[2] * az) * h.x + Math.abs(R[4] * ax + R[6] * az) * h.y + Math.abs(R[8] * ax + R[10] * az) * h.z;
      this._put(p.x + c.x, p.z + c.z, ux, uz, ext(ux, uz), ext(-uz, ux), 0.24 + (1 - k) * 0.4, (it.kind === 'ttable' || it.kind === 'hurdle' ? 0.35 : 0.72) * k * k);
    }
    const person = (x, y, z) => { const k = 1 - Math.max(0, y) / 1.8; if (k > 0 && z > minZ) this._put(x, z, 1, 0, 0.13, 0.13, 0.26 + (1 - k) * 0.3, 0.7 * k); };
    if (player.rig.visible) person(player.body.position.x, player.feetY, player.body.position.z);
    for (const q of players.values()) { const r = q.remote; if (r?.rig?.visible) person(r.rig.position.x, r.rig.position.y, r.rig.position.z); }
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.info.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- Dekoration + Laufzeit
export function buildLook(scene, hall, Q) {
  const deco = new THREE.Group(); deco.name = 'deco'; scene.add(deco);
  const hx = HALL.L / 2, hz = HALL.W / 2, H = HALL.H;
  const std = (o) => new THREE.MeshStandardMaterial(o), basic = (o) => new THREE.MeshBasicMaterial(o);
  const plane = (w, h, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; deco.add(m); return m; };
  const dummy = new THREE.Object3D();
  const inst = (geo, mat, list) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((p, i) => { dummy.position.set(p[0], p[1], p[2]); dummy.scale.set(p[3] ?? 1, p[4] ?? 1, p[5] ?? 1); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }); deco.add(m); return m; };
  const unit = new THREE.BoxGeometry(1, 1, 1), frameMat = std({ color: 0x232b35, roughness: 0.45, metalness: 0.5 });

  // Fensterband in der Südwand
  const y0 = 4.5, y1 = 7.3, wy = (y0 + y1) / 2, len = HALL.L - 2.4;
  plane(len, y1 - y0, basic({ map: outdoorTexture(), color: new THREE.Color(1.25, 1.25, 1.25) }), 0, wy, hz - 0.01, Math.PI);
  const bars = [[0, y0, hz - 0.08, len + 0.2, 0.12, 0.2], [0, y1, hz - 0.08, len + 0.2, 0.12, 0.2], [0, y0 + 1.95, hz - 0.04, len, 0.05, 0.08]];
  for (let i = 0; i <= 16; i++) bars.push([-len / 2 + i * len / 16, wy, hz - 0.06, i % 2 ? 0.06 : 0.16, y1 - y0, i % 2 ? 0.1 : 0.16]);
  inst(unit, frameMat, bars);

  // Oberlichter: Himmel + Sprossen
  const skyT = skyTexture(), skyM = basic({ map: skyT, color: new THREE.Color(1.5, 1.5, 1.5) }), sb = [];
  for (const sx of SKYLIGHTS.xs) { const m = plane(SKYLIGHTS.w, SKYLIGHTS.len, skyM, sx, H + 0.19, 0); m.rotation.x = Math.PI / 2; for (let k = 0; k <= 8; k++) sb.push([sx, H + 0.1, -SKYLIGHTS.len / 2 + k * SKYLIGHTS.len / 8, SKYLIGHTS.w, 0.12, 0.07]); sb.push([sx, H + 0.1, 0, 0.07, 0.12, SKYLIGHTS.len]); }
  inst(unit, frameMat, sb).castShadow = true;
  // Dach außerhalb der Halle (von innen unsichtbar): hält die Sonne von den Geräteräumen fern
  const roof = inst(unit, frameMat, [[0, H + 0.4, -hz - 7.6, 70, 0.1, 15], [0, H + 0.4, hz + 7.6, 70, 0.1, 15], [-hx - 7, H + 0.4, 0, 14, 0.1, 26], [hx + 7, H + 0.4, 0, 14, 0.1, 26]]); roof.castShadow = true;

  // LED-Band über der Holzverkleidung (an der Nordwand zwischen den Toren)
  const led = basic({ color: LED_IDLE.clone() }), ly = 2.68, edges = [-hx, ...HALL.garageX.flatMap(x => [x - HALL.doorW / 2 - 0.14, x + HALL.doorW / 2 + 0.14]), hx];
  const strips = [[0, ly, hz - 0.03, HALL.L, 0.05, 0.05], [-hx + 0.03, ly, 0, 0.05, 0.05, HALL.W], [hx - 0.03, ly, 0, 0.05, 0.05, HALL.W]];
  for (let i = 0; i < edges.length; i += 2) strips.push([(edges[i] + edges[i + 1]) / 2, ly, -hz + 0.03, edges[i + 1] - edges[i], 0.05, 0.05]);
  inst(unit, led, strips);

  // Schriftzug und Banner an der Nordwand
  const [tc, tx] = cv(1024, 160); tx.fillStyle = '#17324f'; tx.font = `800 138px ${FONT}`; tx.textAlign = 'center'; tx.textBaseline = 'middle'; tx.fillText('SPORTHALLE', 512, 86, 1000);
  plane(6.2, 0.97, std({ map: tex(tc), transparent: true, roughness: 0.7 }), 0, 5.4, -hz + 0.02);
  [['HANDBALL', '#c8372d', 'hand', -14.3], ['BASKETBALL', '#d9691e', 'basket', -11.7], ['VOLLEYBALL', '#1f5fae', 'volley', 11.7], ['TURNEN', '#1f8a62', 'turnen', 14.3]].forEach(([t, c, k, x]) => {
    plane(1.95, 3.1, std({ map: bannerTexture(t, c, k), roughness: 0.9 }), x, 5.75, -hz + 0.05); inst(unit, frameMat, [[x, 7.33, -hz + 0.06, 2.1, 0.06, 0.08], [x, 4.18, -hz + 0.06, 2.05, 0.05, 0.07]]);
  });

  // Anzeigetafeln an den Stirnseiten (Uhr, im Spiel: Teams, Stand, Zeit)
  const [bc, bx] = cv(1024, 400), boardT = tex(bc), boardM = basic({ map: boardT, color: new THREE.Color(1.3, 1.3, 1.3) });
  for (const s of [-1, 1]) { plane(5.1, 2, boardM, s * (hx - 0.17), 5.75, 0, -s * Math.PI / 2); inst(unit, frameMat, [[s * (hx - 0.08), 5.75, 0, 0.16, 2.2, 5.3]]); }
  let boardKey = '', boardT0 = 0, lastScore = null, flash = 0; const flashCol = new THREE.Color();
  const fit = (t, x, y, w, f, col, al = 'center') => { bx.font = f; bx.fillStyle = col; bx.textAlign = al; bx.fillText(t, x, y, w); };
  function drawBoard(b) {
    const key = JSON.stringify(b); if (key === boardKey) return; boardKey = key;
    bx.fillStyle = '#070b11'; bx.fillRect(0, 0, 1024, 400); bx.textBaseline = 'middle';
    if (b.teams) {
      b.teams.forEach((t, i) => { const x = i ? 804 : 220; bx.fillStyle = t.color; bx.fillRect(x - 190, 22, 380, 74); fit(t.name, x, 61, 350, `800 50px ${FONT}`, '#fff'); fit(String(t.n), x, 250, 340, `800 260px ${FONT}`, '#ffd24a'); });
      fit(b.time || ':', 512, 235, 200, `800 ${b.time ? 84 : 170}px ${FONT}`, '#ff5b4a');
    } else { fit(b.clock, 512, 175, 960, `800 270px ${FONT}`, '#ffd24a'); fit(b.sub, 512, 350, 960, `700 50px ${FONT}`, '#5fc3ff'); }
    // LED-Punktraster
    bx.fillStyle = 'rgba(7,11,17,.5)'; for (let i = 0; i < 1024; i += 5) bx.fillRect(i, 0, 1.4, 400); for (let i = 0; i < 400; i += 5) bx.fillRect(0, i, 1024, 1.4);
    boardT.needsUpdate = true;
  }

  // Sichtbare Sonnenstrahlen und Staub (nur Hoch)
  let dust = null; const beamM = Q.beams && new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; void main(){ float e = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x); float s = 0.75 + 0.25 * sin(vUv.x * 50.3); gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * e * s * pow(max(vUv.y, 0.0001), 1.3) * 0.045, 1.0); }',
  });
  if (Q.beams) {
    const k = H / SUN_DIR.y, ox = -SUN_DIR.x * k, oz = -SUN_DIR.z * k, l = SKYLIGHTS.len / 2;
    const pos = [], uv = [], idx = [];
    for (const sx of SKYLIGHTS.xs) for (const d of [-1.5, -0.5, 0.5, 1.5]) { const n = pos.length / 3, x = sx + d; pos.push(x, H, -l, x, H, l, x + ox, 0, -l + oz, x + ox, 0, l + oz); uv.push(0, 1, 1, 1, 0, 0, 1, 0); idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, beamM); m.renderOrder = 2; deco.add(m);
    const N = 260, a = new Float32Array(N * 3); for (let i = 0; i < N; i++) { const t = Math.random(), sx = SKYLIGHTS.xs[i % 4]; a[i * 3] = sx + (Math.random() - 0.5) * 3 + ox * t; a[i * 3 + 1] = H * (1 - t); a[i * 3 + 2] = (Math.random() - 0.5) * SKYLIGHTS.len + oz * t; }
    dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3)), new THREE.PointsMaterial({ color: 0xffe9c4, size: 0.018, transparent: true, opacity: 0.5, depthWrite: false })); deco.add(dust);
  }

  const contacts = new ContactShadows(deco);
  const refl = Q.refl ? new FloorReflection(hall.floor, Q.refl) : null; if (!refl) hall.floor.material.roughness = 0.75;
  const hidden = []; let time = 0, tick = 0; const camP = new THREE.Vector3();

  return {
    deco,
    /** Stärke der Bodenspiegelung, 0 … 1 (0 = aus) */
    setReflection(k) { if (refl) refl.u.uReflK.value = k; }, hasReflection: !!refl,
    contact(items, player, players) { contacts.update(items, player, players); },
    flash(col) { flashCol.set(col); flash = 1; },
    update(dt, game) {
      time += dt;
      if (dust) { dust.position.x = Math.sin(time * 0.11) * 0.5; dust.position.y = Math.sin(time * 0.17) * 0.25; }
      const s = game.state, play = s.phase !== 'build' && s.teams?.length === 2;
      if (play && s.win?.type === 'score') { if (lastScore) s.scores.forEach((v, i) => { if (v > lastScore[i]) this.flash(s.teams[i].color); }); lastScore = [...s.scores]; } else lastScore = null;
      flash = Math.max(0, flash - dt * 0.6);
      led.color.copy(LED_IDLE).lerp(flashCol, Math.min(1, flash * 2)).multiplyScalar(1.3 + flash * (1 + Math.sin(time * 18)));
      if (time < boardT0) return; boardT0 = time + 0.25;
      if (play) {
        const n = (i) => s.win.type === 'score' ? s.scores[i] : game._members(i, 'in').length, t = Math.max(0, Math.ceil(s.time || 0));
        drawBoard({ teams: s.teams.map((t, i) => ({ name: t.name, color: t.color, n: n(i) })), time: s.win.time ? `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}` : '' });
      } else { const d = new Date(), z = (v) => String(v).padStart(2, '0'); drawBoard({ clock: `${z(d.getHours())}:${z(d.getMinutes())}`, sub: 'WILLKOMMEN IN DER SPORTHALLE' }); }
    },
    /** Zeichnet ein Bild. Geräte hinter geschlossenen Toren werden nur fürs Zeichnen ausgeblendet (Greifen/Netz merken davon nichts). */
    render(renderer, camera, items) {
      if (Q.dayLive) hall.daylight.shadow.needsUpdate = (tick++ & 1) === 0;   // Sonnenschatten jedes zweite Bild
      camera.getWorldPosition(camP); const inside = camP.z < -hz + 0.3;
      const open = hall.doors.map((d, i) => d.t > 0.002 || (inside && Math.abs(camP.x - HALL.garageX[i]) < HALL.garageW / 2 + 0.6));
      const hide = (o) => { if (o.visible) { o.visible = false; hidden.push(o); } };
      hall.garages.forEach((g, i) => { if (!open[i]) g.forEach(hide); });
      for (const it of items) { const p = it.body.position; if (p.z < -hz - 0.9) { const i = HALL.garageX.findIndex(x => Math.abs(p.x - x) < HALL.garageW / 2 + 0.3); if (i >= 0 && !open[i]) hide(it.mesh); } }
      if (refl && !inside && refl.u.uReflK.value > 0.01) {
        const n = hidden.length;   // in der Spiegelung reichen Halle und Geräte im Feld
        for (const it of items) if (it.body.position.z < -hz - 0.9) hide(it.mesh);
        refl.render(renderer, scene, camera);
        while (hidden.length > n) hidden.pop().visible = true;
      }
      renderer.render(scene, camera);
      while (hidden.length) hidden.pop().visible = true;
    },
  };
}
