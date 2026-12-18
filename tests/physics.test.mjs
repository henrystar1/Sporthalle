import * as P from '../js/phys-defs.js';
const { CANNON } = P;
const w = P.createWorld();
P.addFloorAndWalls(w, 44, 24);
const dt = P.FIXED_DT;
const step = (n) => { for (let i = 0; i < n; i++) w.step(dt); };

// Wagen mit 6 Matten gestapelt
const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
const mats = [];
for (let i = 0; i < 6; i++) {
  const m = P.matBody(w, { x: 0, y: P.CART.deckY + P.CART.deckHalf.y + 0.125 + i * 0.25 + 0.02, z: -0.05 }, 0);
  // Wagen steht erst nach dem Absetzen auf Boden -> Position Wagen relativ anpassen
  mats.push(m);
}
let maxDrift = 0;
const run = (sec, f) => { for (let i = 0; i < sec / dt; i++) { f && f(i * dt); cart.wakeUp(); P.applyCasters(cart); w.step(dt); } };

run(2);
console.log('Wagen y nach Absetzen', cart.position.y.toFixed(3), 'Matte oben y', mats[5].position.y.toFixed(3));
const topRel0 = mats[5].position.vsub(cart.position);

// Wagen am Griff ziehen: Kraft am Griffpunkt, Zugrichtung +z (Griff) -> rückwärts ziehen = Spieler geht rückwärts
const handleLocal = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
let speedMax = 0;
run(4, () => {
  const hw = new CANNON.Vec3(); cart.pointToWorldFrame(handleLocal, hw);
  const target = new CANNON.Vec3(0, hw.y, 6 + 0); // Zielpunkt
  const err = target.vsub(hw); err.y = 0;
  const f = err.scale(160); // Federzug
  const vh = cart.getVelocityAtWorldPoint(hw, new CANNON.Vec3());
  f.vsub(vh.scale(60), f); f.y = 0;
  cart.applyForce(f, hw.vsub(cart.position));
  speedMax = Math.max(speedMax, cart.velocity.length());
});
const topRel1 = mats[5].position.vsub(cart.position);
console.log('Wagen pos', cart.position.toString(), 'v', cart.velocity.length().toFixed(2), 'vmax', speedMax.toFixed(2));
console.log('Oberste Matte relativ verschoben:', topRel1.vsub(topRel0).length().toFixed(3), 'm');
console.log('Matten oben noch auf dem Wagen?', mats.every(m => m.position.y > 0.2));
let ok = mats[5].position.y > 1.2;
// Kurve: seitliches Rollen des Wagens soll stark gedämpft sein
cart.quaternion.setFromEuler(0,0,0); cart.velocity.set(2, 0, 0); run(0.6);
console.log('Seitengeschwindigkeit nach 0.6 s:', cart.velocity.x.toFixed(2), '(soll deutlich <2)');

// Ball springt
const ball = P.ballBody(w, 'basketball', { x: 8, y: 2, z: 8 });
let bounces = [], last = ball.velocity.y;
for (let i = 0; i < 4 / dt; i++) { w.step(dt); if (last < 0 && ball.velocity.y > 0) bounces.push(ball.position.y.toFixed(2)); last = ball.velocity.y; }
console.log('Basketball: Höhe nach Aufprall(en)', bounces.slice(0, 3).join(', '), '(Start 2.0 m)');

// Matte auf Boden: Weichboden
console.log(ok ? 'STAPEL OK' : 'STAPEL INSTABIL');
