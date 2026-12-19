import { open } from './lib.mjs';
const g = await open();
await g.frames(20);
const ev = (f, a) => g.eval(f, a);
// --- Pfosten greifen und in Hülse setzen
await ev(() => { const p = __game.equip.items.filter(i => i.kind === 'post')[0]; __game.P0 = p; p.body.position.set(3, 0.045, 4); p.body.quaternion.setFromEuler(Math.PI / 2, 0, 0); p.body.velocity.set(0,0,0); });
await g.frames(20);
const px = await ev(() => __game.P0.body.position.x); await g.set({ x: px, z: 5.9, yaw: 0, pitch: -0.9 });
await g.frames(5);
console.log('hover', await ev(() => __game.inter.hover?.item?.kind), 'dist', await ev(() => __game.inter.hover?.dist?.toFixed(2)));
await g.press({ actionDown: true, actionHeld: true }); await g.frames(3);
await ev(() => { __game.input.actionHeld = true; });
console.log('held', await ev(() => __game.inter.held?.item?.kind));
{ const x0 = await ev(() => __game.player.body.position.x); for (let i = 1; i <= 20; i++) { await g.set({ x: x0 * (1 - i / 20), z: 5.9 + 5.1 * i / 20, yaw: 0, pitch: 0 }); await g.frames(3); } }
await g.frames(30);
console.log('post up', await ev(() => { const b = __game.P0.body; const u = b.quaternion.vmult(new __game.P.CANNON.Vec3(0, 1, 0)); return [b.position.x.toFixed(2), b.position.y.toFixed(2), b.position.z.toFixed(2), u.y.toFixed(2)]; }));
await ev(() => { __game.input.actionHeld = false; __game.input.actionUp = true; });
await g.frames(6);
console.log('fixed', await ev(() => [__game.P0.fixed, __game.P0.body.position.x, __game.P0.body.position.z]));
// --- kleiner Kasten tragen
await ev(() => { const b = __game.equip.items.find(i => i.kind === 'smallbox'); __game.SB = b; b.body.position.set(6, 0.2, 4); b.body.velocity.set(0,0,0); b.body.quaternion.set(0,0,0,1); });
await g.frames(20);
await g.set({ x: 6, z: 5.3, yaw: 0, pitch: -0.7 }); await g.frames(5);
await g.press({ actionDown: true, actionHeld: true }); await g.frames(3); await ev(() => { __game.input.actionHeld = true; });
await g.keys(true, 'KeyW'); await g.frames(60); await g.keys(false, 'KeyW');
console.log('carry', await ev(() => [__game.inter.held?.carry, __game.SB.body.position.y.toFixed(2), (__game.SB.body.position.z - __game.player.body.position.z).toFixed(2)]));
await g.shot('ext_carry');
await ev(() => { __game.input.actionHeld = false; __game.input.actionUp = true; }); await g.frames(10);
// --- Gym: Seitenansicht
await ev(() => { const m = __game.equip.items.find(i => i.kind === 'mat'); m.body.position.set(-6, 0.13, 6); m.body.quaternion.set(0,0,0,1); m.body.velocity.set(0,0,0); });
await g.frames(30);
await g.set({ x: -6, z: 6.6, yaw: 0, pitch: 0 }); await g.frames(10);
await g.press({ gymPressed: 'roll' }); await g.frames(14);
console.log('gym', await ev(() => [!!__game.player.gym, __game.player.camFree, __game.player.sideK.toFixed(2)]));
await g.shot('ext_gymside');
await g.frames(80);
await g.press({ gymPressed: 'cartwheel' }); await g.frames(14); await g.shot('ext_gymside2');
await g.frames(120);
console.log('after', await ev(() => [!!__game.player.gym, __game.player.camFree, __game.camera.parent === __game.player.camHolder]));
console.log('LOGS', g.logs.slice(0, 5));
await g.browser.close();
