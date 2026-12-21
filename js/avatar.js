// Sichtbarer Ganzkörper-Avatar (Ego-Perspektive) mit Zwei-Knochen-IK für Arme und Beine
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
    this.mats = { skin, shirt, hair, shorts };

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
    const tp = [[-0.22, 0.150], [-0.17, 0.146], [-0.10, 0.138], [0.0, 0.152], [0.08, 0.172], [0.17, 0.186], [0.25, 0.178], [0.29, 0.13], [0.315, 0.062], [0.325, 0.05]];
    const tg = new THREE.LatheGeometry([new THREE.Vector2(0.0005, -0.22), ...tp.map(([y, r]) => new THREE.Vector2(r, y)), new THREE.Vector2(0.0005, 0.325)], 28);
    const body = mk(tg, shirt); body.scale.set(1.0, 1.0, 0.62); this.torso.add(body);
    this.pelvis = new THREE.Group(); this.root.add(this.pelvis);
    const pg = new THREE.LatheGeometry([new THREE.Vector2(0.0005, -0.11), new THREE.Vector2(0.12, -0.105), new THREE.Vector2(0.158, -0.04), new THREE.Vector2(0.165, 0.03), new THREE.Vector2(0.15, 0.09), new THREE.Vector2(0.0005, 0.1)], 24);
    const pm = mk(pg, shorts); pm.scale.set(1, 1, 0.66); this.pelvis.add(pm);
    // Kopf nur für den Schatten (unsichtbar)
    const headMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.head = mk(new THREE.SphereGeometry(0.1, 12, 10), headMat); this.root.add(this.head);
    // Sichtbarer Kopf mit Gesicht (Außenansicht): Schädel als Ellipsoid, Kinn, Ohren, Augen, Brauen, Nase, Mund, Haare
    const H = this.headVis = new THREE.Group(); H.visible = false; this.root.add(H);
    const ell = (rx, ry, rz, mat, x, y, z, seg = 18) => { const m = mk(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)), mat); m.scale.set(rx, ry, rz); m.position.set(x, y, z); H.add(m); return m; };
    ell(0.078, 0.108, 0.094, skin, 0, 0.005, 0.004, 22);                 // Schädel
    ell(0.062, 0.05, 0.07, skin, 0, -0.065, -0.016, 16);                 // Kinn/Kiefer
    for (const sx of [-1, 1]) {
      ell(0.012, 0.03, 0.022, skin, sx * 0.079, -0.005, 0.01, 10);       // Ohren
      ell(0.0175, 0.0105, 0.008, white, sx * 0.032, 0.012, -0.083, 10);  // Augäpfel
      ell(0.0085, 0.0085, 0.006, iris, sx * 0.032, 0.012, -0.0895, 10);  // Iris
      ell(0.004, 0.004, 0.004, dark, sx * 0.032, 0.012, -0.0935, 6);     // Pupille
      const br = mk(new RoundedBoxGeometry(0.036, 0.007, 0.01, 2, 0.003), hair); br.position.set(sx * 0.033, 0.036, -0.085); br.rotation.z = sx * -0.12; H.add(br);
    }
    ell(0.011, 0.024, 0.018, skin, 0, -0.012, -0.092, 10);               // Nasenrücken
    ell(0.014, 0.01, 0.012, skin, 0, -0.03, -0.092, 10);                 // Nasenspitze
    ell(0.026, 0.006, 0.008, lip, 0, -0.058, -0.083, 10);                // Mund
    const cap = mk(new THREE.SphereGeometry(1, 22, 14, 0, Math.PI * 2, 0, 1.75), hair); cap.scale.set(0.083, 0.113, 0.101); cap.position.set(0, 0.012, 0.012); cap.rotation.x = -0.18; H.add(cap);   // Haare
    this.neck = mk(new THREE.CylinderGeometry(0.048, 0.057, 0.13, 14), skin); this.neck.visible = false; this.root.add(this.neck);

    // Arme: Oberarm (Haut) mit Ärmel, Unterarm, Gelenkkugeln, Hand
    const handMesh = (s) => { const g = new THREE.Group(); const palm = mk(new RoundedBoxGeometry(0.082, 0.078, 0.03, 3, 0.013), skin); const fing = mk(new RoundedBoxGeometry(0.08, 0.052, 0.024, 3, 0.011), skin); fing.position.set(0, 0.06, -0.004); fing.rotation.x = -0.2; const th = mk(new RoundedBoxGeometry(0.024, 0.056, 0.024, 3, 0.01), skin); th.position.set(s * -0.048, 0.008, -0.01); th.rotation.z = s * 0.55; g.add(palm, fing, th); return g; };
    this.arms = [-1, 1].map((s) => ({
      side: s,
      upper: limb([[0, 0.050], [0.25, 0.053], [0.7, 0.043], [1, 0.037]], skin),
      sleeve: limb([[0, 0.058], [0.5, 0.060], [1, 0.057]], shirt),
      fore: limb([[0, 0.037], [0.25, 0.041], [0.7, 0.032], [1, 0.026]], skin),
      elbowJ: mk(new THREE.SphereGeometry(0.037, 12, 10), skin),
      hand: handMesh(s),
      shoulder: mk(new THREE.SphereGeometry(0.062, 14, 12), shirt),
      elbow: V(), hand_t: V(), target: V(), blend: 0,
    }));
    for (const a of this.arms) this.root.add(a.upper, a.sleeve, a.fore, a.elbowJ, a.hand, a.shoulder);

    // Beine: Oberschenkel mit Shorts, Wade, Socken, Schuh
    this.legs = [-1, 1].map((s) => {
      const thigh = limb([[0, 0.090], [0.22, 0.094], [0.6, 0.075], [1, 0.057]], skin), shortsM = limb([[0, 0.094], [0.7, 0.098], [1, 0.103]], shorts);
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

    this.phase = 0; this.lastSpeed = 0;
    this.pose = { hip: 0.93, shoulderY: 1.43, headY: 1.68, lean: 0, crouch: 0 };
    this.state = { speed: 0, moveDirLocal: V(0, 0, -1), airborne: 0, soft: 0, gym: null };
  }

  /**
   * dt, speed (m/s), moveDir (lokal, Einheitsvektor), airborne 0..1, hands: {left:{pos,weight}, right:{...}} in Avatar-Koordinaten
   * lookPitch: Blickneigung (Rad), dip: Federung (m)
   */
  /** Außenansicht (Turnen): Kopf und Hals sichtbar */
  setThirdPerson(on) { this.headVis.visible = on; this.neck.visible = on; }
  update(dt, { speed, moveDir, airborne = 0, dip = 0, hands = {}, lookPitch = 0, pose = null, sprint = false }) {
    const L = this.L;
    // Phase des Schrittzyklus
    const freq = speed < 0.2 ? 0 : 0.9 + speed * 0.33;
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
    this.pelvis.position.set(0, hipY + 0.02 + bob, 0.03);
    this.pelvis.rotation.y = Math.sin(this.phase) * Math.min(sp, 6) * 0.025;
    this.torso.position.set(0, hipY + 0.31 + bob, 0.02 - lean * 0.2);
    this.torso.rotation.set(-lean * 1.0, -Math.sin(this.phase) * Math.min(sp, 6) * 0.04, 0);
    this.neck.position.set(0, hipY + 0.60 + bob, 0.0 - lean * 0.45);
    this.head.position.set(0, hipY + 0.73 + bob, -0.02 - lean * 0.5);
    this.headVis.position.copy(this.head.position); this.headVis.rotation.x = -lookPitch * 0.5; this.headVis.position.y += 0.005;

    // ---- Beine
    const stride = Math.min(0.5, 0.1 + sp * 0.075);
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
      const shoulder = V(a.side * 0.2, shY - lean * 0.1, 0.0 - lean * 0.2);
      // Ruhehaltung: locker neben dem Körper, Schwingen beim Laufen
      const swing = Math.sin(this.phase + (a.side < 0 ? Math.PI : 0) + Math.PI) * Math.min(0.5, 0.05 + sp * 0.07);
      const idle = V(a.side * 0.235, shY - 0.53 + Math.max(0, -lookPitch) * 0.1, -0.03 + moveDir.z * swing - (sp > 4 ? 0.12 : 0));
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
