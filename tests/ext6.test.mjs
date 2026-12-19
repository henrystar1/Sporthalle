import { open } from './lib.mjs';
const g = await open('&q=low');
await g.frames(20);
const ev = (f, a) => g.eval(f, a);
console.log('quality', await ev(() => __game.qname));
const cnt = () => ev(() => Object.fromEntries(['bigbox','bbtrolley','boxpart','goal','bigmat'].map(k => [k, __game.equip.items.filter(i => i.kind === k).length])));
console.log('start', JSON.stringify(await cnt()));
// Kasten lockern
await ev(() => { const b = __game.equip.items.find(i => i.kind === 'bigbox'); b.body.position.set(0, 0.17, 5); b.body.velocity.set(0,0,0); });
await g.frames(20);
await ev(() => __game.extras.loosenBigBox(__game.equip.items.find(i => i.kind === 'bigbox')));
await g.frames(60);
console.log('loose', JSON.stringify(await cnt()));
console.log('parts y', JSON.stringify(await ev(() => __game.equip.items.filter(i => i.kind === 'boxpart').map(i => +i.body.position.y.toFixed(2)))));
await ev(() => __game.extras.tightenBigBox(__game.equip.items.find(i => i.kind === 'bbtrolley')));
await g.frames(10);
console.log('tight', JSON.stringify(await cnt()));
// Tor abhängen: Tor vom Wagen losreissen (Mount lösen) und wieder einhängen
const r = await ev(() => { const cart = __game.equip.items.find(i => i.name === 'Torwagen'); const goal = cart.mounts[0].item; const had = !!goal.mount; __game.extras.unmount(goal); goal.body.position.x += 0.4; return { had, after: !!goal.mount, cart: cart.body.position.toArray(), goal }; });
await g.frames(10);
const re = await ev(() => { const cart = __game.equip.items.find(i => i.name === 'Torwagen'); const goal = cart.mounts[0].item; const ok = __game.extras.tryMount(cart.mounts[0].item || __game.equip.items.find(i=>i.kind==='goal' && !i.mount)); return ok; });
console.log('goal unmounted ok', r.had, r.after, 'remount', re);
// Torwagen ziehen: Goals fahren mit
const d = await ev(async () => { const cart = __game.equip.items.find(i => i.name === 'Torwagen'); const gl = cart.mounts.map(m => m.item); return gl.every(Boolean); });
console.log('goals mounted', d);
// Korbtreffer
await ev(() => { const b = __game.equip.makeBall('basketball', { x: 12.425, y: 4.2, z: 0 }); b.body.velocity.set(0, 0, 0); __game.tb = b; });
await g.frames(40);
console.log('score', await ev(() => __game.extras.score));
await g.shot('ext_low');
console.log('LOGS', g.logs.slice(0, 5));
await g.browser.close();
