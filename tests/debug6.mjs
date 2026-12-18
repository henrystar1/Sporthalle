import * as P from '../js/phys-defs.js';
const { CANNON } = P;
function trial(label, { n = 3, k = 160, noPosts = false, matFric = null, zeroAll = false }) {
  const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
  const dt = P.FIXED_DT;
  const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
  if (noPosts) { cart.shapes.splice(5); cart.shapeOffsets.splice(5); cart.shapeOrientations.splice(5); cart.updateMassProperties(); cart.updateBoundingRadius(); cart.aabbNeedsUpdate = true; }
  for (let i = 0; i < n; i++) P.matBody(w, { x: 0, y: 0.405 + i*0.25 + 0.02, z: -0.05 }, 0);
  if (zeroAll) for (const c of w.contactmaterials) c.friction = 0;
  w.defaultContactMaterial.friction = 0;
  const hl = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
  let log = [];
  for (let i = 0; i < 2/dt + 1/dt; i++) {
    if (i >= 2/dt) {
      const hw = new CANNON.Vec3(); cart.pointToWorldFrame(hl, hw);
      const err = new CANNON.Vec3(0, 0, 6).vsub(hw); err.y = 0;
      cart.applyForce(err.scale(k), hw.vsub(cart.position));
    }
    w.step(dt);
  }
  console.log(label.padEnd(34), `z=${cart.position.z.toFixed(2)} v=${cart.velocity.z.toFixed(2)}`);
}
trial('3 Matten Standard', {});
trial('3 Matten ohne Griffholme', { noPosts: true });
trial('3 Matten, alle Reibung 0', { zeroAll: true });
trial('3 Matten, ohne Holme + Reibung 0', { noPosts: true, zeroAll: true });
trial('6 Matten, alle Reibung 0', { n: 6, zeroAll: true });
