// Sichtbarer Ganzkörper-Avatar (Ego-Perspektive) mit Zwei-Knochen-IK für Arme und Beine
import { REGIONS } from './kit.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const _q = new THREE.Quaternion();

/** Löst Zwei-Knochen-IK: liefert die Gelenkposition (Ellenbogen/Knie). pole = Richtung, in die das Gelenk knicken soll */
export function solveTwoBone(root, target, l1, l2, pole, out = new THREE.Vector3(), reach = { v: 1 }) {
  const d = target.clone().sub(root);
  let dist = d.length();
  const maxD = (l1 + l2) * 0.999, minD = Math.abs(l1 - l2) * 1.001 + 0.001;
  const dir = d.clone().divideScalar(dist || 1);
  dist = Math.min(Math.max(dist, minD), maxD);
  reach.v = dist / (l1 + l2);
  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  // Pol senkrecht zur Achse
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (p.lengthSq() < 1e-6) p.set(0, 1, 0).addScaledVector(dir, -dir.y);
  p.normalize();
  out.copy(root).addScaledVector(dir, a).addScaledVector(p, h);
  return out;
}

const _rg = (r, fu, fv) => [(r[0] + Math.min(1, Math.max(0, fu)) * r[2]) / 1024, 1 - (r[1] + Math.min(1, Math.max(0, fv)) * r[3]) / 1024];
/** UV für Rumpf/Hose: vordere Dreiecke -> Bauch-Bereich, hintere -> Rücken-Bereich (Vorder- und Rückseite des Atlas) */
function uvFrontBack(geo, rf, rb, hw, y0, y1) {
  const g = geo.toNonIndexed(), pos = g.attributes.position, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 3) {
    const front = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) < 0;
    for (let k = 0; k < 3; k++) {
      const x = pos.getX(i + k), y = pos.getY(i + k), fv = (y1 - y) / (y1 - y0);
      const [u, v] = front ? _rg(rf, (-x + hw) / (2 * hw), fv) : _rg(rb, (x + hw) / (2 * hw), fv);
      uv[(i + k) * 2] = u; uv[(i + k) * 2 + 1] = v;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
/** UV für Gliedmaßen: Lathe-UV (u rund herum, v entlang) in den Bereich schieben */
function uvLimb(geo, r) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) { const [u, v] = _rg(r, uv.getX(i), uv.getY(i)); uv.setXY(i, u, v); }
  uv.needsUpdate = true; return geo;
}
function orientBetween(mesh, a, b) {
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  const dir = b.clone().sub(a); const len = dir.length();
  mesh.quaternion.setFromUnitVectors(UP, dir.divideScalar(len || 1));
  mesh.scale.set(1, len, 1);
}

export class Avatar {
  constructor() {
    this.root = new THREE.Group(); this.root.name = 'avatar';
    const skin = new THREE.MeshStandardMaterial({ color: 0xd9a47c, roughness: 0.65 });
    const shirt = new THREE.MeshStandardMaterial({ color: 0x1e5aa8, roughness: 0.8 });
    const shirtFlat = new THREE.MeshStandardMaterial({ color: 0x1e5aa8, roughness: 0.8 });
    const shorts = new THREE.MeshStandardMaterial({ color: 0x1b1f27, roughness: 0.85 });
    const sock = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.9 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0xf5f5f7, roughness: 0.55 });
    const sole = new THREE.MeshStandardMaterial({ color: 0xe8c43a, roughness: 0.9 });
    const accent = new THREE.MeshStandardMaterial({ color: 0x1e5aa8, roughness: 0.6 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.9 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4 });
    const iris = new THREE.MeshStandardMaterial({ color: 0x4a6a8a, roughness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.5 });
    const lip = new THREE.MeshStandardMaterial({ color: 0xa8584e, roughness: 0.6 });
    this.mats = { skin, shirt, shirtFlat, hair, shorts, sock, shoe };

    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.frustumCulled = false; return m; };
    // Geformte Gliedmaßen: Lathe-Profile entlang +y (t=0 Wurzel … t=1 Ende), Radien in Metern
    const prof = (pts, seg = 14) => { const P = [new THREE.Vector2(0.0005, -0.5), ...pts.map(([t, r]) => new THREE.Vector2(r, t - 0.5)), new THREE.Vector2(0.0005, 0.5)]; return new THREE.LatheGeometry(P, seg); };
    const limb = (pts, mat, seg) => mk(prof(pts, seg), mat);
    this._limb = limb; this._mk = mk;

    // Maße (Meter) – realistische Proportionen (Arm inkl. Hand ≈ 0,67 m)
    this.L = { thigh: 0.435, shin: 0.415, upper: 0.31, fore: 0.285, hipW: 0.095, shoulderW: 0.2 };

    // Rumpf (Ursprung = Boden zwischen den Füßen, +z nach hinten, Blick = -z)
    // Ein geformter Oberkörper: schmale Taille, breiter Brustkorb, Schultern/Trapez laufen in den Hals
    this.torso = new THREE.Group(); this.root.add(this.torso);
    const tp = [[-0.24, 0.160], [-0.215, 0.161], [-0.17, 0.148], [-0.10, 0.138], [0.0, 0.152], [0.08, 0.172], [0.17, 0.186], [0.25, 0.178], [0.29, 0.13], [0.315, 0.062], [0.325, 0.05]];
    const tg = new THREE.LatheGeometry([new THREE.Vector2(0.0005, -0.24), ...tp.map(([y, r]) => new THREE.Vector2(r, y)), new THREE.Vector2(0.0005, 0.325)], 28);
    const body = mk(uvFrontBack(tg, REGIONS.front, REGIONS.back, 0.19, -0.24, 0.325), shirt); body.scale.set(1.0, 1.0, 0.62); this.torso.add(body);
    this.pelvis = new THREE.Group(); this.root.add(this.pelvis);
    const pg = new THREE.LatheGeometry([new THREE.Vector2(0.0005, -0.11), new THREE.Vector2(0.12, -0.105), new THREE.Vector2(0.158, -0.04), new THREE.Vector2(0.165, 0.03), new THREE.Vector2(0.15, 0.09), new THREE.Vector2(0.0005, 0.1)], 24);
    const pm = mk(uvFrontBack(pg, REGIONS.pantsF, REGIONS.pantsB, 0.165, -0.11, 0.1), shorts); pm.scale.set(1, 1, 0.68); this.pelvis.add(pm);
    // Bund: leicht hellerer Gummizug mit Kordel, sitzt unter dem Trikotsaum
    const band = new THREE.MeshStandardMaterial({ color: 0x2a303a, roughness: 0.8 }); this.mats.band = band;
    const bg = new THREE.LatheGeometry([[0.0005, 0.045], [0.152, 0.045], [0.159, 0.06], [0.159, 0.095], [0.152, 0.108], [0.0005, 0.108]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
    const bm = mk(bg, band); bm.scale.set(1, 1, 0.68); this.pelvis.add(bm);
    // Kopf nur für den Schatten (unsichtbar)
    const headMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.head = mk(new THREE.SphereGeometry(0.1, 12, 10), headMat); this.root.add(this.head);
    // Sichtbarer Kopf (Außenansicht): ein geformter Schädel mit aufgemaltem Gesicht (Textur), plastischer Nase, Ohren und Haaren
    const H = this.headVis = new THREE.Group(); H.visible = false; this.root.add(H);
    const ell = (rx, ry, rz, mat, x, y, z, seg = 18) => { const m = mk(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)), mat); m.scale.set(rx, ry, rz); m.position.set(x, y, z); H.add(m); return m; };
    this._faceCv = document.createElement('canvas'); this._faceCv.width = this._faceCv.height = 1024;
    this._faceTex = new THREE.CanvasTexture(this._faceCv); this._faceTex.colorSpace = THREE.SRGBColorSpace; this._faceTex.anisotropy = 4;
    const faceMat = new THREE.MeshStandardMaterial({ map: this._faceTex, roughness: 0.62 });
    const hg = new THREE.SphereGeometry(1, 56, 40), hp = hg.attributes.position;
    for (let i = 0; i < hp.count; i++) {   // Kopfform: Kiefer verjüngt, Kinn leicht nach vorn, Stirn gewölbt
      let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i);
      if (y < 0.1) { const k = Math.min(1, (0.1 - y) / 1.0); const f = 1 - 0.30 * k * k * (0.6 + 0.4 * (z < 0 ? 1 : 0.4)); x *= f; z *= 1 - 0.12 * k * k; if (z < 0) z -= 0.05 * k * k; y *= 1 + 0.02 * k; }
      hp.setXYZ(i, x, y, z);
    }
    hg.computeVertexNormals();
    this._skull = mk(hg, faceMat); this._skull.scale.set(0.079, 0.114, 0.096); this._skull.position.y = 0.0; H.add(this._skull);
    const noseMat = this._noseMat = new THREE.MeshStandardMaterial({ color: 0xd9a47c, roughness: 0.6 });
    for (const sx of [-1, 1]) ell(0.011, 0.029, 0.021, skin, sx * 0.078, -0.012, 0.012, 10);        // Ohren
    ell(0.0085, 0.02, 0.0135, noseMat, 0, -0.014, -0.0925, 10);                                         // Nasenrücken
    ell(0.0105, 0.0082, 0.0105, noseMat, 0, -0.031, -0.0925, 10);                                        // Nasenspitze
    for (const sx of [-1, 1]) ell(0.0058, 0.0058, 0.0075, noseMat, sx * 0.0098, -0.035, -0.0875, 8);      // Nasenflügel
    this.hairG = new THREE.Group(); H.add(this.hairG); this._hairMat = hair; this._skinMat = skin; this._mk = mk;
    this.neck = mk(new THREE.CylinderGeometry(0.048, 0.057, 0.13, 14), skin); this.neck.visible = false; this.root.add(this.neck);

    // Arme: Oberarm (Haut) mit Ärmel, Unterarm, Gelenkkugeln, Hand
    const handMesh = (s) => { const g = new THREE.Group(); const palm = mk(new RoundedBoxGeometry(0.082, 0.078, 0.03, 3, 0.013), skin); const fing = mk(new RoundedBoxGeometry(0.08, 0.052, 0.024, 3, 0.011), skin); fing.position.set(0, 0.06, -0.004); fing.rotation.x = -0.2; const th = mk(new RoundedBoxGeometry(0.024, 0.056, 0.024, 3, 0.01), skin); th.position.set(s * -0.048, 0.008, -0.01); th.rotation.z = s * 0.55; g.add(palm, fing, th); return g; };
    this.arms = [-1, 1].map((s) => ({
      side: s,
      upper: limb([[0, 0.050], [0.25, 0.053], [0.7, 0.043], [1, 0.037]], skin),
      sleeve: (() => { const m = limb([[0, 0.058], [0.5, 0.060], [1, 0.057]], shirt); uvLimb(m.geometry, s < 0 ? REGIONS.armL : REGIONS.armR); return m; })(),
      fore: limb([[0, 0.037], [0.25, 0.041], [0.7, 0.032], [1, 0.026]], skin),
      elbowJ: mk(new THREE.SphereGeometry(0.037, 12, 10), skin),
      hand: handMesh(s),
      shoulder: mk(new THREE.SphereGeometry(0.062, 14, 12), shirtFlat),
      elbow: V(), hand_t: V(), target: V(), blend: 0,
    }));
    for (const a of this.arms) this.root.add(a.upper, a.sleeve, a.fore, a.elbowJ, a.hand, a.shoulder);

    // Beine: Oberschenkel mit Shorts, Wade, Socken, Schuh
    this.legs = [-1, 1].map((s) => {
      const thigh = limb([[0, 0.090], [0.22, 0.094], [0.6, 0.075], [1, 0.057]], skin), shortsM = limb([[0, 0.094], [0.7, 0.098], [1, 0.103]], shorts); uvLimb(shortsM.geometry, s < 0 ? REGIONS.legL : REGIONS.legR);
      const shin = limb([[0, 0.053], [0.22, 0.056], [0.6, 0.044], [1, 0.034]], skin), sockM = limb([[0, 0.046], [0.7, 0.042], [1, 0.040]], sock);
      const kneeJ = mk(new THREE.SphereGeometry(0.055, 12, 10), skin);
      const foot = new THREE.Group();
      const upperShoe = mk(new RoundedBoxGeometry(0.098, 0.07, 0.27, 3, 0.03), shoe); upperShoe.position.set(0, 0.058, -0.045);
      const toeCap = mk(new THREE.SphereGeometry(0.05, 12, 8), shoe); toeCap.scale.set(1, 0.7, 1.15); toeCap.position.set(0, 0.04, -0.15);
      const soleM = mk(new RoundedBoxGeometry(0.104, 0.028, 0.295, 2, 0.012), sole); soleM.position.set(0, 0.014, -0.045);
      const stripe = mk(new THREE.BoxGeometry(0.102, 0.016, 0.11), accent); stripe.position.set(0, 0.066, -0.03);
      foot.add(upperShoe, toeCap, soleM, stripe);
      this.root.add(thigh, shortsM, shin, sockM, kneeJ, foot);
      return { side: s, thigh, shorts: shortsM, shin, sock: sockM, kneeJ, foot, knee: V(), ankle: V(), toe: V() };
    });

    this.phase = 0; this.lastSpeed = 0; this.setLook('Spieler');
    this.pose = { hip: 0.93, shoulderY: 1.43, headY: 1.68, lean: 0, crouch: 0 };
    this.state = { speed: 0, moveDirLocal: V(0, 0, -1), airborne: 0, soft: 0, gym: null };
  }

  /**
   * dt, speed (m/s), moveDir (lokal, Einheitsvektor), airborne 0..1, hands: {left:{pos,weight}, right:{...}} in Avatar-Koordinaten
   * lookPitch: Blickneigung (Rad), dip: Federung (m)
   */
  /** Außenansicht (Turnen): Kopf und Hals sichtbar */
  /** Aussehen aus einer Kennung (z. B. Name) ableiten: Hautton, Haarfarbe/-stil, Augenfarbe */
  setLook(seed = 'x') {
    let h = 2166136261; for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } const R = (n) => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; return h % n; };
    const skins = ['#f2cfae', '#e6b793', '#d49d77', '#b9805a', '#8f5a3b', '#6a4129'], hairs = ['#17110d', '#2d2018', '#4a3020', '#7a5230', '#b58b4a', '#d1b06a', '#7b2f1a', '#6b6b6b'], eyes = ['#4a6a8a', '#3f7a52', '#5a3a22', '#2f2a26', '#6b86a0'];
    this.look = { skin: skins[R(skins.length)], hair: hairs[R(hairs.length)], eye: eyes[R(eyes.length)], style: R(5), brow: R(3), stubble: R(4) === 0 };
    if (this.look.skin === skins[0] || this.look.skin === skins[1]) this.look.hair = hairs[(R(6))];
    this._applyLook();
  }
  _applyLook() {
    const L = this.look || (this.look = { skin: '#d9a47c', hair: '#3a2a1e', eye: '#4a6a8a', style: 0, brow: 1, stubble: false });
    this._skinMat.color.set(L.skin); this._noseMat.color.set(L.skin).multiplyScalar(0.9); this._hairMat.color.set(L.hair);
    this._paintFace(L);
    this.hairG.clear();
    const mk = this._mk, hair = this._hairMat, G = this.hairG;
    const cap = (sx, sy, sz, y, z, rx, ext = 1.75) => { const m = mk(new THREE.SphereGeometry(1, 56, 34, 0, Math.PI * 2, 0, ext), hair); m.scale.set(sx, sy, sz); m.position.set(0, y, z); m.rotation.x = rx; G.add(m); return m; };
    const blob = (rx, ry, rz, x, y, z) => { const m = mk(new THREE.SphereGeometry(1, 14, 10), hair); m.scale.set(rx, ry, rz); m.position.set(x, y, z); G.add(m); return m; };
    switch (L.style) {
      case 0: cap(0.0835, 0.118, 0.103, 0.005, 0.012, -0.2); blob(0.012, 0.03, 0.02, -0.077, -0.012, -0.012); blob(0.012, 0.03, 0.02, 0.077, -0.012, -0.012); break;   // kurz
      case 1: cap(0.0805, 0.1165, 0.1, 0.002, 0.008, -0.12, 1.6); break;                                                                                                   // sehr kurz
      case 2: cap(0.085, 0.122, 0.106, 0.008, 0.014, -0.25); blob(0.088, 0.1, 0.06, 0, -0.03, 0.065); blob(0.016, 0.06, 0.05, -0.078, -0.04, 0.02); blob(0.016, 0.06, 0.05, 0.078, -0.04, 0.02); break;   // halblang
      case 3: cap(0.0835, 0.118, 0.103, 0.008, 0.012, -0.35); blob(0.05, 0.022, 0.05, 0, 0.1, -0.055).rotation.x = -0.5; break;                                                           // Tolle
      default: cap(0.0835, 0.118, 0.103, 0.006, 0.012, -0.22); blob(0.03, 0.03, 0.03, 0, 0.03, 0.105); { const t = mk(new THREE.CylinderGeometry(0.014, 0.008, 0.16, 8), hair); t.position.set(0, -0.04, 0.115); t.rotation.x = 0.12; G.add(t); } break;   // Zopf
    }
  }
  _paintFace(L) {
    const cv = this._faceCv, g = cv.getContext('2d'), W = cv.width, fx = W * 0.75, rnd = (a, b) => a + (b - a) * 0.5;
    g.clearRect(0, 0, W, W); g.fillStyle = L.skin; g.fillRect(0, 0, W, W);
    const shade = (x, y, rx, ry, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry)); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); g.save(); g.translate(x, y); g.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry)); g.translate(-x, -y); g.fillStyle = gr; g.beginPath(); g.arc(x, y, Math.max(rx, ry), 0, 7); g.fill(); g.restore(); };
    const dk = 'rgba(70,35,20,A)', warm = 'rgba(200,90,80,A)', lt = 'rgba(255,240,225,A)';
    const ey = W * 0.483, ex = W * 0.056, by = W * 0.438;
    shade(fx, W * 0.40, 120, 70, lt, 0.28);                              // Stirn heller
    shade(fx - ex, ey + 4, 54, 34, dk, 0.2); shade(fx + ex, ey + 4, 54, 34, dk, 0.2);   // Augenhöhlen
    shade(fx - W * 0.062, W * 0.575, 60, 50, warm, 0.16); shade(fx + W * 0.062, W * 0.575, 60, 50, warm, 0.16);   // Wangen
    shade(fx - W * 0.026, W * 0.575, 14, 36, dk, 0.14); shade(fx + W * 0.026, W * 0.575, 14, 36, dk, 0.14);   // Nasenseiten
    shade(fx, W * 0.74, 60, 26, dk, 0.1);                                // unter der Unterlippe/Kinn
    shade(fx, W * 0.80, 90, 40, dk, 0.08);                                  // Unterkiefer
    if (L.stubble) { g.fillStyle = 'rgba(40,25,18,0.22)'; for (let i = 0; i < 2400; i++) { const x = fx + (Math.random() - 0.5) * 210, y = W * (0.62 + Math.random() * 0.2); if (Math.abs(x - fx) < 34 && y < W * 0.69) continue; g.fillRect(x, y, 2, 2); } }
    for (const sx of [-1, 1]) {
      const cx = fx + sx * ex;
      // Auge: Lidfalte, Augapfel, Iris, Pupille, Glanzlicht, Lidstrich
      g.fillStyle = 'rgba(90,50,35,0.35)'; g.beginPath(); g.ellipse(cx, ey - 12, 42, 13, 0, Math.PI, 0); g.fill();
      g.fillStyle = '#f3f0ea'; g.beginPath(); g.ellipse(cx, ey, 34, 16, 0, 0, 7); g.fill();
      g.save(); g.beginPath(); g.ellipse(cx, ey, 34, 16, 0, 0, 7); g.clip();
      g.fillStyle = L.eye; g.beginPath(); g.arc(cx + sx * -1, ey, 15.5, 0, 7); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.arc(cx, ey, 15.5, 0.1, Math.PI - 0.1); g.fill();
      g.fillStyle = '#0c0a09'; g.beginPath(); g.arc(cx, ey, 7, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.arc(cx - 5, ey - 5, 3.2, 0, 7); g.fill();
      g.fillStyle = 'rgba(40,20,10,0.4)'; g.fillRect(cx - 36, ey - 17, 72, 8);   // Oberlid wirft Schatten
      g.restore();
      g.strokeStyle = '#2a1a14'; g.lineWidth = 4.2; g.beginPath(); g.ellipse(cx, ey, 34, 16.5, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke();   // Wimpern/Oberlid
      g.lineWidth = 1.4; g.strokeStyle = 'rgba(70,35,25,0.5)'; g.beginPath(); g.ellipse(cx, ey, 33, 15.5, 0, 0.1, Math.PI - 0.1); g.stroke();
      // Augenbraue (Haarfarbe), nach außen leicht ansteigend
      g.strokeStyle = L.hair; g.lineCap = 'round'; const th = [8, 11, 14][L.brow] || 11, bx = cx + sx * 4;
      for (let k = 0; k < 3; k++) { g.lineWidth = th - k * 1.5; g.globalAlpha = 0.85 - k * 0.2; g.beginPath(); g.moveTo(bx - sx * 36, by + 9 - k * 1); g.quadraticCurveTo(bx, by - 8 - k * 1.5, bx + sx * 42, by + 7 - k * 1); g.stroke(); }
      g.globalAlpha = 1;
    }
    // Nase: Schatten unter der Spitze und Nasenlöcher
    shade(fx, W * 0.625, 34, 12, dk, 0.35);
    g.fillStyle = 'rgba(40,15,10,0.45)'; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(fx + sx * 11, W * 0.617, 5, 3, 0, 0, 7); g.fill(); }
    // Mund: Oberlippe, Unterlippe, Mundspalt, Mundwinkel
    const my = W * 0.688, lipC = this._lipColor(L.skin);
    g.fillStyle = lipC; g.beginPath(); g.moveTo(fx - 46, my); g.quadraticCurveTo(fx - 22, my - 16, fx, my - 8); g.quadraticCurveTo(fx + 22, my - 16, fx + 46, my); g.quadraticCurveTo(fx, my + 7, fx - 46, my); g.fill();
    g.fillStyle = lipC; g.beginPath(); g.moveTo(fx - 44, my + 1); g.quadraticCurveTo(fx, my + 38, fx + 44, my + 1); g.quadraticCurveTo(fx, my + 9, fx - 44, my + 1); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(fx, my + 18, 16, 4.5, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(60,20,18,0.75)'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(fx - 46, my - 1); g.quadraticCurveTo(fx, my + 8, fx + 46, my - 1); g.stroke();
    g.fillStyle = 'rgba(60,20,18,0.25)'; for (const sx of [-1, 1]) { g.beginPath(); g.arc(fx + sx * 49, my - 1, 4.5, 0, 7); g.fill(); }
    // Haaransatz an Stirn/Schläfen (weicher Verlauf)
    const gr = g.createLinearGradient(0, W * 0.27, 0, W * 0.36); gr.addColorStop(0, L.hair); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; if (L.style !== 1) g.fillRect(fx - 150, W * 0.27, 300, W * 0.09);
    this._faceTex.needsUpdate = true;
  }
  _lipColor(skin) { const c = new THREE.Color(skin); c.multiply(new THREE.Color(0.86, 0.55, 0.55)); c.lerp(new THREE.Color(0.65, 0.25, 0.25), 0.35); return '#' + c.getHexString(); }
  /** Teamfarbe (Minispiel) überschreibt das Trikot; null -> eigenes Outfit */
  setTeamColor(c) { this._team = c || null; this._applyOutfit(); }
  /** Outfit: Farben + Atlas (Canvas oder Bild); null -> Standard */
  applyKit(colors, source) {
    this._kitColors = colors || null;
    if (this._kitTex) { this._kitTex.dispose(); this._kitTex = null; }
    if (source) { const t = source.isTexture ? source : (source.tagName === 'CANVAS' ? new THREE.CanvasTexture(source) : new THREE.Texture(source)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; this._kitTex = t; }
    this._applyOutfit();
  }
  _applyOutfit() {
    const m = this.mats, kc = this._kitColors, t = this._kitTex;
    const set = (mat, col, map) => { const had = !!mat.map; mat.map = map || null; mat.color.set(map ? '#ffffff' : col); if (had !== !!mat.map) mat.needsUpdate = true; };
    const shirtCol = this._team || kc?.shirt || '#1e5aa8';
    set(m.shirt, shirtCol, this._team ? null : t);
    m.shirtFlat.color.set(shirtCol);
    set(m.shorts, kc?.pants || '#1b1f27', t); m.band.color.set(kc?.pants || '#1b1f27').offsetHSL(0, 0, 0.07);
    m.sock.color.set(kc?.socks || '#f2f2f2'); m.shoe.color.set(kc?.shoes || '#f5f5f7');
  }
  setThirdPerson(on) { this.headVis.visible = on; this.neck.visible = on; }
  update(dt, { speed, moveDir, airborne = 0, dip = 0, hands = {}, lookPitch = 0, pose = null, sprint = false }) {
    const L = this.L;
    // Phase des Schrittzyklus
    const freq = speed < 0.2 ? 0 : 0.8 + speed * 0.21;
    this.phase += dt * freq * Math.PI * 2;
    this.lastSpeed += (speed - this.lastSpeed) * Math.min(1, dt * 8);
    const sp = this.lastSpeed;

    // Hängen/Handstand erkennen: Beine gestreckt, Spitzfuß
    this.root.updateWorldMatrix(true, false);
    const upY = this.root.matrixWorld.elements[5];   // y-Komponente der lokalen y-Achse in Weltkoordinaten
    const hl = hands.left, hr = hands.right;
    const shYn = 0.93 + 0.5;
    const overhead = !!(hl && hr && hl.weight > 0.5 && hr.weight > 0.5 && hl.pos.y > shYn + 0.25 && hr.pos.y > shYn + 0.25);
    const stretch = overhead || upY < -0.5;   // Klimmzug/Hang oder Handstand
    this.stretchK = (this.stretchK || 0) + ((stretch ? 1 : 0) - (this.stretchK || 0)) * Math.min(1, dt * 10);
    const sk = this.stretchK;

    // ---- Oberkörper
    const hipY = 0.93 + dip - (pose?.crouch || 0) - airborne * 0.06 * (1 - sk);
    const lean = (pose?.lean ?? 0) + Math.min(sp, 6) * 0.018;
    const bob = Math.abs(Math.sin(this.phase)) * Math.min(sp, 6) * 0.012;
    const pv = V(0, hipY + 0.02 + bob, 0.03);
    this.pelvis.position.copy(pv);
    this.pelvis.rotation.y = Math.sin(this.phase) * Math.min(sp, 6) * 0.025;
    // Reichweiten-Neigung: Der Oberkörper lehnt sich zu weit entfernten Griffpunkten, statt dass die Arme länger werden
    const reachMax = (L.upper + L.fore) * 0.985;
    const rotL = (th, o) => V(o.x, o.y * Math.cos(th) + o.z * Math.sin(th), -o.y * Math.sin(th) + o.z * Math.cos(th));
    let need = 0;
    const act = ['left', 'right'].map((k, i) => ({ h: hands[k], sx: i ? 0.2 : -0.2 })).filter(o => o.h && o.h.weight > 0.3);
    if (act.length && !stretch) {
      for (let th = lean; th < lean + 0.28; th += 0.04) {
        let ok = true;
        for (const o of act) { const sh = pv.clone().add(rotL(th, V(o.sx, 0.48, 0))); if (sh.distanceTo(o.h.pos) > reachMax) { ok = false; break; } }
        need = th; if (ok) break;
      }
      need = Math.max(0, need - lean);
    }
    this.reachLean = (this.reachLean || 0) + (need - (this.reachLean || 0)) * Math.min(1, dt * 9);
    const th = lean + this.reachLean;
    const at = (o) => pv.clone().add(rotL(th, o));
    this.torso.position.copy(at(V(0, 0.29, -0.01))); this.torso.rotation.set(-th, -Math.sin(this.phase) * Math.min(sp, 6) * 0.04, 0);
    this.neck.position.copy(at(V(0, 0.58, 0))); this.neck.rotation.x = -th;
    this.head.position.copy(at(V(0, 0.71, -0.02)));
    this.headVis.position.copy(this.head.position); this.headVis.rotation.x = -lookPitch * 0.5 - th * 0.4; this.headVis.position.y += 0.005;

    // ---- Beine
    const stride = Math.min(0.58, 0.1 + sp * 0.1);
    const lift = Math.min(0.30, 0.04 + sp * 0.035);
    const legLen = (L.thigh + L.shin) * 0.996;
    for (const lg of this.legs) {
      const ph = this.phase + (lg.side > 0 ? Math.PI : 0);
      const fwd = Math.sin(ph) * stride, up = Math.max(0, Math.cos(ph)) * lift * (sp > 0.2 ? 1 : 0);
      const ankle = V(lg.side * L.hipW, 0.085, 0);
      if (sp > 0.15) { ankle.x += moveDir.x * fwd; ankle.z += moveDir.z * fwd; ankle.y += up; }
      if (pose?.footOverride) pose.footOverride(lg, ankle);
      // Sprung: Beine anziehen
      const air = airborne * (1 - sk);
      ankle.y += air * 0.22; ankle.z -= air * 0.12;
      // Hang/Handstand: Beine gestreckt, leicht hinter dem Körper, Füße zusammen
      if (sk > 0.001) {
        const hang = V(lg.side * 0.05, hipY - legLen, 0.07);
        ankle.lerp(hang, sk);
      }
      lg.ankle.copy(ankle);
      const hip = V(lg.side * L.hipW, hipY, 0.0);
      solveTwoBone(hip, ankle, L.thigh, L.shin, V(0, 0.15, -1), lg.knee);
      const hemP = hip.clone().lerp(lg.knee, 0.5);
      orientBetween(lg.thigh, hip, lg.knee); orientBetween(lg.shorts, hip, hemP);
      orientBetween(lg.shin, lg.knee, ankle);
      orientBetween(lg.sock, lg.knee.clone().lerp(ankle, 0.5), ankle);
      lg.kneeJ.position.copy(lg.knee);
      // Fuß zeigt in Laufrichtung des Körpers (-z), kippt beim Abheben
      lg.foot.position.set(ankle.x, ankle.y - 0.085, ankle.z);
      const toeUp = (sp > 0.15 ? Math.sin(ph + Math.PI / 2) * 0.35 * Math.min(1, sp / 3) : 0) + air * -0.35 + (pose?.toe || 0) - sk * 0.9;
      lg.foot.rotation.set(toeUp, 0, 0);
    }

    // ---- Arme
    const shY = hipY + 0.50 + bob;
    const maxReach = L.upper + L.fore;
    for (const a of this.arms) {
      const key = a.side < 0 ? 'left' : 'right';
      const shoulder = at(V(a.side * 0.2, 0.48, 0));
      // Ruhehaltung: locker neben dem Körper, Schwingen beim Laufen
      const swing = Math.sin(this.phase + (a.side < 0 ? Math.PI : 0) + Math.PI) * Math.min(0.26, 0.03 + sp * 0.04);
      const idle = shoulder.clone().add(V(a.side * 0.035, -0.53 + Math.max(0, -lookPitch) * 0.1, -0.03 + moveDir.z * swing - (sp > 4 ? 0.12 : 0)));
      if (sp > 4) idle.y += 0.12;      // beim Rennen Arme anwinkeln
      let target = idle;
      const h = hands[key];
      a.blend += (((h && h.weight > 0) ? 1 : 0) - a.blend) * Math.min(1, dt * 14);
      if (h && a.blend > 0.001) target = idle.clone().lerp(h.pos, a.blend);
      a.target.copy(target);
      const pole = V(a.side * 0.9, -0.6, 0.55);
      if (h && a.blend > 0.5) { if (h.pole) pole.copy(h.pole); else if (overhead) pole.set(a.side * 0.8, -1, 0.35); }
      solveTwoBone(shoulder, target, L.upper, L.fore, pole, a.elbow);
      // Hand sitzt am erreichbaren Ende des Unterarms (Arme werden nie länger)
      const toT = target.clone().sub(a.elbow); const tl = toT.length() || 1; const end = V();
      if (tl <= L.fore * 1.001) end.copy(target); else end.copy(a.elbow).addScaledVector(toT, L.fore / tl);
      orientBetween(a.upper, shoulder, a.elbow);
      orientBetween(a.sleeve, shoulder, shoulder.clone().lerp(a.elbow, 0.5));
      orientBetween(a.fore, a.elbow, end);
      a.elbowJ.position.copy(a.elbow);
      a.shoulder.position.copy(shoulder);
      a.hand.position.copy(end);
      // Handausrichtung entlang des Unterarms
      const fdir = end.clone().sub(a.elbow).normalize();
      a.hand.quaternion.setFromUnitVectors(UP, fdir);
      if (h && h.grip) a.hand.rotateY(h.grip);
      a.hand.position.addScaledVector(fdir, 0.035);
    }
  }

  setVisible(v) { this.root.visible = v; }
}
