import { open } from './lib.mjs';
const g = await open();
await g.frames(20);
const ev = (f, a) => g.eval(f, a);
await ev(() => {
  const { extras, equip } = __game;
  const posts = equip.items.filter(i => i.kind === 'post');
  extras.fixPost(posts[2], extras.sockets[0]); extras.fixPost(posts[3], extras.sockets[1]);
  const roll = equip.items.find(i => i.kind === 'netroll'); roll.anchor = posts[2]; roll.body.position.set(0.2, 1.0, -0.2);
  extras.tryNetRelease(roll);
});
async function shoot(label, mk) {
  await ev(mk); let maxx = -99, minx = 99;
  for (let i = 0; i < 50; i++) { await g.frames(2); const x = await ev(() => __game.tb.body.position.x); maxx = Math.max(maxx, x); minx = Math.min(minx, x); }
  console.log(label, 'max x', maxx.toFixed(2), 'min x after', minx.toFixed(2), 'final', (await ev(() => __game.tb.body.position.x)).toFixed(2));
}
await shoot('net', () => { const b = __game.equip.makeBall('volleyball', { x: -3, y: 2.0, z: -5 }); b.body.velocity.set(6, 3, 0); __game.tb = b; });
await shoot('wand', () => { const b = __game.equip.makeBall('volleyball', { x: -3, y: 2.0, z: 5 }); b.body.velocity.set(-6, 3, 0); b.body.position.set(-18, 2, 5); __game.tb = b; });
// Barren
await ev(() => { const p = __game.equip.items.find(i => i.kind === 'parallel'); __game.pp = p; p.body.position.set(0, 1.452, 5); p.body.quaternion.setFromEuler(0, 0, 0); });
await g.frames(30);
await g.set({ x: 0, z: 4.0, yaw: 0, feetY: 0 });
await g.press({ jumpPressed: true }); await g.frames(4);
console.log('support', await ev(() => __game.player.hang?.mode), await ev(() => __game.player.feetY.toFixed(2)));
await g.keys(true, 'KeyW'); await g.frames(50); await g.keys(false, 'KeyW');
await g.shot('ext_support');
console.log('z', await ev(() => __game.player.body.position.z.toFixed(2)));
await g.press({ jumpPressed: true }); await g.frames(70);
console.log('busy', await ev(() => __game.player.busy), 'grounded', await ev(() => __game.player.grounded));
// Balken: Aufspringen
await ev(() => { const b = __game.equip.items.find(i => i.kind === 'beam'); b.body.position.set(5, 0.7, 5); b.body.quaternion.setFromEuler(0, 0, 0); });
await g.frames(30);
await g.set({ x: 5, z: 7.0, yaw: 0, feetY: 0 });
await g.keys(true, 'KeyW'); await g.press({ jumpPressed: true }); await g.frames(25); await g.keys(false, 'KeyW');
console.log('beam feetY', await ev(() => __game.player.feetY.toFixed(2)), await ev(() => __game.player.body.position.z.toFixed(2)));
await g.shot('ext_beam');
console.log('LOGS', g.logs.slice(0, 5));
await g.browser.close();
