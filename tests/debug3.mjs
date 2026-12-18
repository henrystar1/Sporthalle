import * as P from '../js/phys-defs.js';
const { CANNON } = P;
function trial(nMats, casters) {
  const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
  const dt = P.FIXED_DT;
  const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
  for (let i = 0; i < nMats; i++) P.matBody(w, { x: 0, y: 0.405 + i*0.25 + 0.02, z: -0.05 }, 0);
  const hl = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
  for (let i = 0; i < 2/dt + 1/dt; i++) {
    if (i >= 2/dt) {
      const hw = new CANNON.Vec3(); cart.pointToWorldFrame(hl, hw);
      const err = new CANNON.Vec3(0, 0, 6).vsub(hw); err.y = 0;
      cart.applyForce(err.scale(160), hw.vsub(cart.position));
    }
    if (casters) P.applyCasters(cart);
    w.step(dt);
  }
  return `${nMats} Matten, casters=${casters}: z=${cart.position.z.toFixed(2)} v=${cart.velocity.z.toFixed(2)}`;
}
for (const c of [false, true]) for (const n of [0, 1, 3, 6]) console.log(trial(n, c));
