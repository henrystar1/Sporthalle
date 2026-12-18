import * as P from '../js/phys-defs.js';
const { CANNON } = P;
function trial({ n = 3, k = 160, fr = null, relax = null, iters = null, fixedDt = P.FIXED_DT }) {
  const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
  if (iters) w.solver.iterations = iters;
  const dt = fixedDt;
  const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
  for (let i = 0; i < n; i++) P.matBody(w, { x: 0, y: 0.405 + i*0.25 + 0.02, z: -0.05 }, 0);
  if (fr !== null) for (const cmat of w.contactmaterials) { if ((cmat.materials[0].name==='soft'&&cmat.materials[1].name==='cart')||(cmat.materials[1].name==='soft'&&cmat.materials[0].name==='cart')) cmat.friction = fr; }
  const hl = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
  for (let i = 0; i < 2/dt + 1.5/dt; i++) {
    if (i >= 2/dt) {
      const hw = new CANNON.Vec3(); cart.pointToWorldFrame(hl, hw);
      const err = new CANNON.Vec3(0, 0, 6).vsub(hw); err.y = 0;
      cart.applyForce(err.scale(k), hw.vsub(cart.position));
    }
    w.step(dt);
  }
  return `z=${cart.position.z.toFixed(2)} v=${cart.velocity.z.toFixed(2)}`;
}
console.log('Standard 3 Matten      ', trial({}));
console.log('Kraft x5               ', trial({ k: 800 }));
console.log('Reibung soft-cart 0.3  ', trial({ fr: 0.3 }));
console.log('Reibung soft-cart 0.0  ', trial({ fr: 0.0 }));
console.log('60 Iterationen         ', trial({ iters: 60 }));
console.log('dt 1/60                ', trial({ fixedDt: 1/60 }));
