import * as P from '../js/phys-defs.js';
const { CANNON } = P;
const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
const dt = P.FIXED_DT;
const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
const mats = [];
for (let i = 0; i < 6; i++) mats.push(P.matBody(w, { x: 0, y: 0.22+0.06+0.125 + i*0.25 + 0.02, z: -0.05 }, 0));
for (let i = 0; i < 2/dt; i++) { P.applyCasters(cart); w.step(dt); }
console.log('sleep cart', cart.sleepState, 'mats', mats.map(m=>m.sleepState).join(''));
const hl = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
for (let i = 0; i < 1/dt; i++) {
  cart.wakeUp();
  const hw = new CANNON.Vec3(); cart.pointToWorldFrame(hl, hw);
  const err = new CANNON.Vec3(0, 0, 6).vsub(hw); err.y = 0;
  const f = err.scale(160);
  cart.applyForce(f, hw.vsub(cart.position));
  P.applyCasters(cart);
  if (i % 30 === 0) console.log(i, 'F', cart.force.toString(), 'v', cart.velocity.z.toFixed(3), 'z', cart.position.z.toFixed(3));
  w.step(dt);
}
