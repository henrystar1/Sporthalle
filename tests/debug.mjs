import * as P from '../js/phys-defs.js';
const { CANNON } = P;
const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
const cart = P.cartBody(w, { x: 0, y: 0.4, z: 0 }, 0);
for (let i = 0; i < 240; i++) w.step(P.FIXED_DT);
console.log('sleepState', cart.sleepState, 'mass', cart.mass, 'invMass', cart.invMass, 'type', cart.type);
cart.wakeUp();
cart.applyForce(new CANNON.Vec3(0, 0, 800), new CANNON.Vec3(0, 0.8, 1.1));
console.log('force vor step', cart.force.toString());
w.step(P.FIXED_DT);
console.log('v nach step', cart.velocity.toString(), 'sleep', cart.sleepState);
for (let i = 0; i < 120; i++) { cart.wakeUp(); cart.applyForce(new CANNON.Vec3(0, 0, 800), new CANNON.Vec3(0, 0.8, 1.1)); w.step(P.FIXED_DT); }
console.log('nach 1 s v', cart.velocity.toString(), 'pos', cart.position.toString());
