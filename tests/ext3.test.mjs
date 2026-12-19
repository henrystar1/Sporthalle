import { open } from './lib.mjs';
const g = await open();
await g.frames(20);
const ev = (f, a) => g.eval(f, a);
// --- Pfosten in Hülsen, Reck, Netz (direkt über API)
await ev(() => {
  const { extras, equip } = __game;
  const posts = equip.items.filter(i => i.kind === 'post');
  extras.fixPost(posts[0], extras.sockets[4]); extras.fixPost(posts[1], extras.sockets[5]);   // x=-17: z=-7.2,-4.8
  const bar = equip.items.find(i => i.kind === 'bar'); bar.body.position.set(-17, 2.2, -6.0); bar.body.quaternion.setFromEuler(0, Math.PI / 2, 0);
  __game.barOk = extras.tryMountBar(bar);
  extras.fixPost(posts[2], extras.sockets[0]); extras.fixPost(posts[3], extras.sockets[1]);   // Volleyball z=-9.8, -0.2
  const roll = equip.items.find(i => i.kind === 'netroll'); roll.anchor = posts[2]; roll.body.position.set(0.2, 1.0, -0.2);
  __game.netOk = extras.tryNetRelease(roll);
});
await g.frames(30);
console.log('bar', await ev(() => __game.barOk), 'net', await ev(() => __game.netOk), 'items net', await ev(() => __game.equip.items.filter(i => i.kind === 'net').length));
// Ball ins Netz werfen
await ev(() => { const b = __game.equip.makeBall('volleyball', { x: -3, y: 2.0, z: -5 }); b.body.velocity.set(6, 1, 0); __game.tb = b; });
let maxx = -99, rest;
for (let i = 0; i < 60; i++) { await g.frames(2); const p = await ev(() => [__game.tb.body.position.x, __game.tb.body.velocity.x]); maxx = Math.max(maxx, p[0]); rest = p; }
console.log('Ball max x', maxx.toFixed(2), 'final x/vx', rest.map(v => v.toFixed(2)));
await g.set({ x: -3, z: -5, yaw: Math.PI / 2 + 0.0, pitch: 0 }); await g.frames(20); await g.shot('ext_net');
// Wurf gegen Wand: Vergleichs-Rückprall
// --- Hängen
await g.set({ x: -17.6, z: -6.0, yaw: -Math.PI / 2 + Math.PI, feetY: 0 });
await g.press({ jumpPressed: true }); await g.frames(4);
console.log('hang', await ev(() => !!__game.player.hang), 'feetY', await ev(() => __game.player.feetY.toFixed(2)));
await g.keys(true, 'KeyW'); await g.frames(60); await g.keys(false, 'KeyW');
console.log('pull feetY', await ev(() => __game.player.feetY.toFixed(2)));
await g.shot('ext_hang');
await g.keys(true, 'KeyA'); await g.frames(60); await g.keys(false, 'KeyA');
console.log('s', await ev(() => __game.player.hang.s.toFixed(2)));
await g.press({ jumpPressed: true }); await g.frames(60);
console.log('busy after', await ev(() => __game.player.busy));
// --- Barren Stütz
const pb = await ev(() => { const p = __game.equip.items.find(i => i.kind === 'parallel'); return [p.body.position.x, p.body.position.y, p.body.position.z]; });
console.log('parallel', pb.map(v => v.toFixed(2)));
console.log('LOGS', g.logs.slice(0, 5));
await g.browser.close();
