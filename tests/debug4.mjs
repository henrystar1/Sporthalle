import * as P from '../js/phys-defs.js';
const { CANNON } = P;
const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
const dt = P.FIXED_DT;
const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
const mats = [];
for (let i = 0; i < 3; i++) mats.push(P.matBody(w, { x: 0, y: 0.405 + i*0.25 + 0.02, z: -0.05 }, 0));
const eul = q => { const e = new CANNON.Vec3(); q.toEuler(e); return `(${(e.x*57.3).toFixed(1)}°, ${(e.y*57.3).toFixed(1)}°, ${(e.z*57.3).toFixed(1)}°)`; };
const hl = new CANNON.Vec3(0, 0.8, P.CART.handleZ);
for (let i = 0; i < 3/dt; i++) {
  if (i >= 2/dt) {
    const hw = new CANNON.Vec3(); cart.pointToWorldFrame(hl, hw);
    const err = new CANNON.Vec3(0, 0, 6).vsub(hw); err.y = 0;
    cart.applyForce(err.scale(160), hw.vsub(cart.position));
  }
  w.step(dt);
  if (i === 2/dt - 1 || i === 2/dt + 20 || i === 2/dt + 60 || i === 3/dt - 1) {
    console.log('t', (i*dt).toFixed(2), 'cart y', cart.position.y.toFixed(3), 'z', cart.position.z.toFixed(3), 'vz', cart.velocity.z.toFixed(3), 'rot', eul(cart.quaternion));
    console.log('   mats z', mats.map(m => m.position.z.toFixed(2)).join(' '), 'y', mats.map(m => m.position.y.toFixed(3)).join(' '));
  }
}
console.log('contacts', w.contacts.length);
const pairs = {}; for (const c of w.contacts) { const k = (c.bi.userData?.kind||'floor')+'-'+(c.bj.userData?.kind||'floor'); pairs[k]=(pairs[k]||0)+1; }
console.log(pairs);
