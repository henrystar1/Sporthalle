import * as P from '../js/phys-defs.js';
const w = P.createWorld(); P.addFloorAndWalls(w, 44, 24);
for (const t of ['handball','volleyball','basketball','football']) {
  const b = P.ballBody(w, t, { x: Math.random()*5, y: 1.8, z: 3 });
  let last = 0, apex = [], prevV = 0, minY = 9;
  for (let i = 0; i < 5/P.FIXED_DT; i++) {
    w.step(P.FIXED_DT);
    if (prevV > 0 && b.velocity.y <= 0) apex.push(+(b.position.y - 0.0).toFixed(2));
    prevV = b.velocity.y;
  }
  console.log(t.padEnd(11), 'Scheitel nach Aufprall 1-3 (Mittelpunkt):', apex.slice(0,3).join(' / '));
  w.removeBody(b);
}
