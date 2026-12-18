import * as P from '../js/phys-defs.js';
const { CANNON } = P;
const dt = P.FIXED_DT;
function scene(n) {
  const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
  const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
  const mats = []; for (let i = 0; i < n; i++) mats.push(P.matBody(w, { x: 0, y: 0.405 + i*0.25 + 0.02, z: -0.05 }, 0));
  for (let i = 0; i < 1.5/dt; i++) { P.applyCasters(cart); w.step(dt); }
  return { w, cart, mats };
}
const handle = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
function pull(S, target, sec, k = 160, c = 60) {
  const { w, cart } = S; let vmax = 0;
  for (let i = 0; i < sec/dt; i++) {
    const hw = new CANNON.Vec3(); cart.pointToWorldFrame(handle, hw);
    const err = target.vsub(hw); err.y = 0;
    const f = err.scale(k); const vh = cart.getVelocityAtWorldPoint(hw, new CANNON.Vec3());
    f.vsub(vh.scale(c), f); f.y = 0;
    cart.applyForce(f, hw.vsub(cart.position)); P.applyCasters(cart); w.step(dt);
    vmax = Math.max(vmax, cart.velocity.length());
  }
  return vmax;
}
let fails = 0; const check = (n, ok, extra='') => { console.log((ok ? 'OK    ' : 'FEHLER') + ' ' + n + ' ' + extra); if (!ok) fails++; };

for (const n of [0, 3, 6]) {
  const S = scene(n); const top0 = n ? S.mats[n-1].position.vsub(S.cart.position) : null;
  const vmax = pull(S, new CANNON.Vec3(0, 0.8, 6), 5);
  const d = n ? S.mats[n-1].position.vsub(S.cart.position).vsub(top0).length() : 0;
  check(`${n} Matten: Wagen folgt dem Zug`, S.cart.position.z > 3.5, `z=${S.cart.position.z.toFixed(2)} vmax=${vmax.toFixed(2)} m/s`);
  check(`${n} Matten: Stapel bleibt auf dem Wagen`, d < 0.15, `Verschiebung ${d.toFixed(3)} m`);
  check(`${n} Matten: Wagen kippt nicht`, S.cart.position.y < 0.3 && S.cart.quaternion.x*S.cart.quaternion.x + S.cart.quaternion.z*S.cart.quaternion.z < 0.002);
}
{ // Lenken: Griff seitlich ziehen -> Wagen dreht
  const S = scene(6); pull(S, new CANNON.Vec3(0, 0.8, 4), 3); pull(S, new CANNON.Vec3(3.5, 0.8, 5), 4);
  const e = new CANNON.Vec3(); S.cart.quaternion.toEuler(e);
  check('Lenken durch seitliches Ziehen', Math.abs(e.y) > 0.3, `Gier ${(e.y*57.3).toFixed(0)}°`);
}
{ // seitlicher Schlupf
  const S = scene(6); S.cart.velocity.set(2, 0, 0);
  for (let i = 0; i < 0.6/dt; i++) { P.applyCasters(S.cart); S.w.step(dt); }
  check('Seitwärtsrollen wird gedämpft', Math.abs(S.cart.velocity.x) < 0.7, `vx=${S.cart.velocity.x.toFixed(2)} (Start 2.0)`);
}
{ // Auslaufen
  const S = scene(6); S.cart.velocity.set(0, 0, 2);
  let t = 0; for (; t < 15 && S.cart.velocity.length() > 0.05; t += dt) { P.applyCasters(S.cart); S.w.step(dt); }
  check('Wagen rollt aus (nicht ewig, nicht sofort)', t > 1.5 && t < 12, `${t.toFixed(1)} s`);
}
{ // Matte vom Boden ziehen: Matte schleift
  const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
  const m = P.matBody(w, { x: 0, y: 0.2, z: 0 }, 0);
  for (let i = 0; i < 1/dt; i++) w.step(dt);
  for (let i = 0; i < 3/dt; i++) { const err = new CANNON.Vec3(4, 0, 0).vsub(m.position); err.y = 0; m.applyForce(err.scale(300).vsub(m.velocity.scale(80)), new CANNON.Vec3(0, 0.1, 0)); w.step(dt); }
  check('Matte lässt sich über den Boden schleifen', m.position.x > 2.5, `x=${m.position.x.toFixed(2)}`);
}
console.log(fails ? `\n${fails} Prüfung(en) fehlgeschlagen` : '\nAlle Prüfungen bestanden');
process.exit(fails ? 1 : 0);
