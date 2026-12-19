import { open } from './lib.mjs';
const g = await open();
await g.frames(30);
const info = await g.eval(() => ({ n: __game.equip.items.length, kinds: Object.entries(__game.equip.items.reduce((a, i) => (a[i.kind] = (a[i.kind] || 0) + 1, a), {})), q: __game.qname }));
console.log(JSON.stringify(info));
await g.openDoors();
// Garage C ansehen
await g.set({ x: 13, z: -9, yaw: 0, pitch: -0.1 }); await g.frames(40); await g.shot('ext_garageC');
await g.set({ x: -13, z: -9, yaw: 0, pitch: -0.1 }); await g.frames(40); await g.shot('ext_garageA');
await g.set({ x: 0, z: -9, yaw: 0, pitch: -0.1 }); await g.frames(40); await g.shot('ext_garageB');
await g.set({ x: -17, z: 0, yaw: Math.PI / 2, pitch: 0.1 }); await g.frames(40); await g.shot('ext_wallbars');
await g.set({ x: 5, z: 0, yaw: -Math.PI / 2, pitch: 0.3 }); await g.frames(40); await g.shot('ext_hoop');
console.log('LOGS', g.logs.slice(0, 5));
await g.browser.close();
