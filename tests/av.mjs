import { open } from './lib.mjs';
const t = await open(''); const { page, frames, set, shot } = t;
await page.evaluate(async () => { const { Avatar } = await import('/js/avatar.js'); const G = __game; const a = new Avatar(); a.setThirdPerson(true); window._a = a;
  a.root.position.set(0, 0, -2.2); a.root.rotation.y = Math.PI; // schaut zum Spieler (+z)
  a.update(0.016, { speed: 0, moveDir: new G.THREE.Vector3(0, 0, -1), hands: {}, lookPitch: 0 }); G.scene.add(a.root);
  const b = new Avatar(); b.setThirdPerson(true); b.root.position.set(1.2, 0, -2.6); b.root.rotation.y = Math.PI * 0.8; b.mats.shirt.color.set('#d9482b'); b.mats.hair.color.set('#c9a24a'); b.update(0.016, { speed: 0, moveDir: new G.THREE.Vector3(0, 0, -1), hands: {}, lookPitch: 0 }); G.scene.add(b.root); });
await set({ x: 0, z: 0, yaw: 0, pitch: 0.02 }); await frames(30);
await page.screenshot({ path: 'shots/av_front.png' });
await set({ x: 0.2, z: -0.7, yaw: 0, pitch: 0.1 }); await frames(30);
await page.screenshot({ path: 'shots/av_face.png', clip: { x: 160, y: 60, width: 440, height: 260 } });
console.log(t.logs.join('\n') || 'ok'); await t.browser.close();
