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
    const limb = (r, mat) => { const g = new THREE.CylinderGeometry(r, r * 0.9, 1, 12); return mk(g, mat); };

    // Maße (Meter)
    this.L = { thigh: 0.44, shin: 0.44, upper: 0.36, fore: 0.34, hipW: 0.1, shoulderW: 0.2 };

    // Rumpf (Ursprung = Boden zwischen den Füßen, +z nach hinten, Blick = -z)
    // Brustkorb breiter als Taille (V-Form), Schulterpartie leicht gewölbt
    this.torso = new THREE.Group(); this.root.add(this.torso);
    const chest = mk(new RoundedBoxGeometry(0.36, 0.30, 0.21, 4, 0.1), shirt); chest.position.set(0, 0.10, 0);
    const belly = mk(new RoundedBoxGeometry(0.325, 0.27, 0.195, 4, 0.09), shirt); belly.position.set(0, -0.10, 0.005);
    const traps = mk(new THREE.CylinderGeometry(0.075, 0.12, 0.06, 14), shirt); traps.position.set(0, 0.275, 0.0);
    this.torso.add(chest, belly, traps);
    this.pelvis = mk(new RoundedBoxGeometry(0.335, 0.20, 0.20, 3, 0.07), shorts); this.root.add(this.pelvis);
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
    this.neck = mk(new THREE.CylinderGeometry(0.052, 0.06, 0.12, 12), skin); this.neck.visible = false; this.root.add(this.neck);

    // Arme
    this.arms = [-1, 1].map((s) => ({
      side: s,
      upper: limb(0.048, shirt), fore: limb(0.038, skin),
      hand: (() => { const g = new THREE.Group(); const palm = mk(new RoundedBoxGeometry(0.088, 0.08, 0.032, 3, 0.014), skin); palm.position.y = 0.0; const fing = mk(new RoundedBoxGeometry(0.084, 0.055, 0.026, 3, 0.012), skin); fing.position.set(0, 0.062, -0.004); fing.rotation.x = -0.18; const th = mk(new RoundedBoxGeometry(0.026, 0.06, 0.026, 3, 0.011), skin); th.position.set(s * -0.05, 0.008, -0.01); th.rotation.z = s * 0.55; g.add(palm, fing, th); return g; })(),
      shoulder: mk(new THREE.SphereGeometry(0.058, 12, 10), shirt),
      elbow: V(), hand_t: V(), target: V(), blend: 0,
    }));
    for (const a of this.arms) this.root.add(a.upper, a.fore, a.hand, a.shoulder);

    // Beine
    this.legs = [-1, 1].map((s) => {
      const thigh = limb(0.085, shorts), shin = limb(0.052, skin), sockM = limb(0.055, sock);
      const foot = new THREE.Group();
      const upperShoe = mk(new RoundedBoxGeometry(0.105, 0.075, 0.28, 3, 0.03), shoe); upperShoe.position.set(0, 0.06, -0.04);
      const soleM = mk(new RoundedBoxGeometry(0.11, 0.03, 0.30, 2, 0.012), sole); soleM.position.set(0, 0.015, -0.04);
      const stripe = mk(new THREE.BoxGeometry(0.108, 0.018, 0.12), accent); stripe.position.set(0, 0.07, -0.02);
      foot.add(upperShoe, soleM, stripe);
      this.root.add(thigh, shin, sockM, foot);
      return { side: s, thigh, shin, sock: sockM, foot, knee: V(), ankle: V(), toe: V() };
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
    const hipY = 0.93 + dip - (pose?.crouch || 0) - airborne * 0.06;
    const lean = (pose?.lean ?? 0) + Math.min(sp, 6) * 0.018;
    const bob = Math.abs(Math.sin(this.phase)) * Math.min(sp, 6) * 0.012;

    // ---- Oberkörper
    const chest = V(0, hipY + 0.40 + bob, -0.12 * 0 + 0.0);
    this.pelvis.position.set(0, hipY - 0.02 + bob, 0.03);
    this.torso.position.set(0, hipY + 0.31 + bob, 0.02 - lean * 0.2);
    this.torso.rotation.x = -lean * 1.0;
    this.neck.position.set(0, hipY + 0.585 + bob, 0.0 - lean * 0.45);
    this.head.position.set(0, hipY + 0.72 + bob, -0.02 - lean * 0.5);
    this.headVis.position.copy(this.head.position); this.headVis.rotation.x = -lookPitch * 0.5; this.headVis.position.y += 0.005;

    // ---- Beine
    const stride = Math.min(0.5, 0.1 + sp * 0.075);
    const lift = Math.min(0.30, 0.04 + sp * 0.035);
    for (const lg of this.legs) {
      const ph = this.phase + (lg.side > 0 ? Math.PI : 0);
      const fwd = Math.sin(ph) * stride, up = Math.max(0, Math.cos(ph)) * lift * (sp > 0.2 ? 1 : 0);
      const ankle = V(lg.side * L.hipW, 0.085, 0);
      if (sp > 0.15) { ankle.x += moveDir.x * fwd; ankle.z += moveDir.z * fwd; ankle.y += up; }
      if (pose?.footOverride) pose.footOverride(lg, ankle);
      // Sprung: Beine anziehen
      ankle.y += airborne * 0.22; ankle.z -= airborne * 0.12;
      lg.ankle.copy(ankle);
      const hip = V(lg.side * L.hipW, hipY, 0.0);
      solveTwoBone(hip, ankle, L.thigh, L.shin, V(0, 0.15, -1), lg.knee);
      orientBetween(lg.thigh, hip, lg.knee);
      orientBetween(lg.shin, lg.knee, ankle); lg.shin.scale.x = lg.shin.scale.z = 1;
      orientBetween(lg.sock, lg.knee.clone().lerp(ankle, 0.35), ankle); lg.sock.scale.x = lg.sock.scale.z = 1.0;
      // Fuß zeigt in Laufrichtung des Körpers (-z), kippt beim Abheben
      lg.foot.position.set(ankle.x, ankle.y - 0.085, ankle.z);
      const toeUp = (sp > 0.15 ? Math.sin(ph + Math.PI / 2) * 0.35 * Math.min(1, sp / 3) : 0) + airborne * -0.35 + (pose?.toe || 0);
      lg.foot.rotation.set(toeUp, 0, 0);
    }

    // ---- Arme
    const shY = hipY + 0.50 + bob;
    for (const a of this.arms) {
      const key = a.side < 0 ? 'left' : 'right';
      const shoulder = V(a.side * 0.215, shY - lean * 0.1, 0.0 - lean * 0.2);
      // Ruhehaltung: leicht angewinkelt nach vorn, Schwingen beim Laufen
      const swing = Math.sin(this.phase + (a.side < 0 ? Math.PI : 0) + Math.PI) * Math.min(0.5, 0.05 + sp * 0.07);
      const idle = V(a.side * 0.245, shY - 0.46 + Math.max(0, -lookPitch) * 0.12, -0.12 + moveDir.z * swing - (sp > 4 ? 0.12 : 0));
      if (sp > 4) idle.y += 0.12;      // beim Rennen Arme anwinkeln
      let target = idle;
      const h = hands[key];
      a.blend += (((h && h.weight > 0) ? 1 : 0) - a.blend) * Math.min(1, dt * 14);
      if (h && a.blend > 0.001) target = idle.clone().lerp(h.pos, a.blend);
      a.target.copy(target);
      const pole = V(a.side * 0.9, -0.6, 0.55);
      if (h && a.blend > 0.5 && h.pole) pole.copy(h.pole);
      solveTwoBone(shoulder, target, L.upper, L.fore, pole, a.elbow);
      orientBetween(a.upper, shoulder, a.elbow);
      orientBetween(a.fore, a.elbow, target);
      a.shoulder.position.copy(shoulder); a.shoulder.scale.setScalar(1.0);
      a.hand.position.copy(target);
      // Handausrichtung: Handfläche zeigt zum Griffpunkt entlang des Unterarms
      const fdir = target.clone().sub(a.elbow).normalize();
      a.hand.quaternion.setFromUnitVectors(UP, fdir);
      if (h && h.grip) a.hand.rotateY(h.grip);
      a.hand.position.addScaledVector(fdir, 0.035);
    }
  }

  setVisible(v) { this.root.visible = v; }
}
