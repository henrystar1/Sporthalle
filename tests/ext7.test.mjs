import { open } from './lib.mjs';
const g = await open(); await g.frames(20);
const ev = (f, a) => g.eval(f, a);
await ev(() => {
  const { extras, equip } = __game; const posts = equip.items.filter(i => i.kind === 'post');
  extras.fixPost(posts[2], extras.sockets[0]); extras.fixPost(posts[3], extras.sockets[1]);
  const roll = equip.items.find(i => i.kind === 'netroll'); roll.anchor = posts[2]; roll.body.position.set(0.2, 1.0, -0.2); extras.tryNetRelease(roll);
});
await g.frames(5);
await g.set({ x: 2, z: -5, yaw: Math.PI / 2, pitch: 0 }); await g.frames(5);
console.log('hover', await ev(() => __game.inter.hover?.item?.kind));
console.log(await ev(() => { try { const pk = __game.inter._pick(); __game.inter.grab(pk); return 'ok ' + pk.item.kind; } catch (e) { return 'ERR ' + e.message + e.stack.split('\n').slice(0,3).join('|'); } })); console.log(await ev(() => JSON.stringify({ held: __game.inter.held?.item?.kind, nets: __game.equip.items.filter(i=>i.kind==='net').length, rolls: __game.equip.items.filter(i=>i.kind==='netroll').map(r=>!!r.anchor), toast: document.getElementById('toast')?.textContent }))); await g.frames(4);
console.log('held', await ev(() => __game.inter.held?.item?.kind), 'nets', await ev(() => __game.equip.items.filter(i => i.kind === 'net').length), 'anchor', await ev(() => !!__game.inter.held?.item?.anchor));
await ev(() => { __game.input.actionHeld = false; __game.input.actionUp = true; }); await g.frames(10);
await g.shot('ext_netroll'); 
console.log('LOGS', g.logs.slice(0, 5));
await g.browser.close();
