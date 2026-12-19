import { open } from './lib.mjs';
const g = await open();
await g.frames(20);
await g.set({ x: -19, z: 5.5, yaw: Math.PI / 2, pitch: 0.0 }); await g.frames(40); await g.shot('ext_wallbars');
// Element schwenken
await g.eval(() => { __game.extras.swings[1].target = 1.4; });
await g.frames(120); await g.shot('ext_swing');
// Klettern
await g.set({ x: -21.2, z: 4.5, yaw: Math.PI / 2 });
await g.eval(() => { __game.extras.swings[0].target = 0; });
await g.frames(60);
await g.press({ climbPressed: true }); await g.frames(3);
const st = await g.eval(() => !!__game.player.climb);
await g.keys(true, 'KeyW'); await g.frames(80); await g.keys(false, 'KeyW');
const h = await g.eval(() => __game.player.feetY);
await g.shot('ext_climb');
console.log('climb', st, 'feetY', h.toFixed(2));
await g.press({ jumpPressed: true }); await g.frames(80);
console.log('after jump busy', await g.eval(() => __game.player.busy), 'grounded', await g.eval(() => __game.player.grounded));
console.log('LOGS', g.logs.slice(0, 5));
await g.browser.close();
