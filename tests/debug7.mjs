import * as P from '../js/phys-defs.js';
const { CANNON } = P;
function trial(label, keep) {
  const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
  const dt = P.FIXED_DT;
  const orig = new Map(w.contactmaterials.map(c => [c, c.friction]));
  for (const c of w.contactmaterials) { const nm = [c.materials[0].name, c.materials[1].name].sort().join('-'); c.friction = (keep && nm === keep) ? orig.get(c) : 0; }
  w.defaultContactMaterial.friction = 0;
  const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
  const mats = []; for (let i = 0; i < 3; i++) mats.push(P.matBody(w, { x: 0, y: 0.405 + i*0.25 + 0.02, z: -0.05 }, 0));
  const hl = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
  for (let i = 0; i < 3/dt; i++) {
    if (i >= 2/dt) { const hw = new CANNON.Vec3(); cart.pointToWorldFrame(hl, hw); const err = new CANNON.Vec3(0,0,6).vsub(hw); err.y = 0; cart.applyForce(err.scale(160), hw.vsub(cart.position)); }
    w.step(dt);
  }
  console.log(label.padEnd(28), `Wagen z=${cart.position.z.toFixed(2)} v=${cart.velocity.z.toFixed(2)} | Matte oben relativ z=${(mats[2].position.z-cart.position.z).toFixed(2)}`);
}
trial('nichts', null);
trial('nur cart-floor', 'cart-floor');
trial('nur cart-soft', 'cart-soft');
trial('nur soft-soft', 'soft-soft');
trial('nur floor-soft', 'floor-soft');
console.log([...new Set(P.createWorld().contactmaterials.map(c => [c.materials[0].name,c.materials[1].name].sort().join('-')))].join(', '));
