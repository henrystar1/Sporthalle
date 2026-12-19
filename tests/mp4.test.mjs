import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-features=WebRtcHideLocalIpsWithMdns'] });
const logs = [];
async function mk(name) { const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('console', m => { if (m.type() === 'error') logs.push(name + ': ' + m.text()); }); page.on('pageerror', e => logs.push(name + ' PE: ' + e.message + (e.stack||'').split('\n').slice(0,3).join('|')));
  await page.goto('http://localhost:8765/index.html?auto&free&lowres&q=low&peerhost=localhost&peerport=9000&peersecure=0'); await page.waitForFunction(() => window.__game); return page; }
const frames = (p, n) => p.evaluate(n => new Promise(r => { let c = 0; const f = () => (++c >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const ok = (c, m) => console.log((c ? 'OK   ' : 'FAIL ') + m);
const A = await mk('host'), B = await mk('client');
const code = await A.evaluate(() => __game.net.hostLobby('Hanna')); await B.evaluate((c) => __game.net.joinLobby(c, 'Ben'), code);
await frames(A, 20);
// Client steht bei (5,0) blickt nach -x? yaw: Blickrichtung = (-sin yaw, -cos yaw)
await B.evaluate(() => { const p = __game.player; p.body.position.x = 5; p.body.position.z = 0; p.yaw = Math.PI / 2; p.pitch = -0.63; });
await A.evaluate(() => { __game.player.body.position.x = -8; __game.player.body.position.z = 6; });
await A.evaluate(() => { const b = __game.equip.makeBall('volleyball', { x: 3.0, y: 0.2, z: 0 }); window._nid = b.nid; return b.nid; });
await frames(A, 40); await frames(B, 40);
const nid = await A.evaluate(() => window._nid);
// Client greift
await B.evaluate(() => { __game.input.actionDown = true; __game.input.actionHeld = true; }); await frames(B, 3);
await B.evaluate(() => { __game.input.actionDown = false; }); await frames(B, 30); await frames(A, 10);
const held = await A.evaluate((n) => [!!__game.net.byNid.get(n).held, __game.net.players.get(1).remote.inter.held?.item?.nid ?? __game.net.players.get(1).remote.inter.held?.nid], nid);
const heldB = await B.evaluate(() => __game.net.myHeld);
ok(held[0] && heldB, 'Client hält Ball (Host-Interaktion) ' + held + ' / client-sicht ' + heldB);
// Zielen + werfen
await B.evaluate(() => { __game.input.aimHeld = true; __game.input.actionHeld = false; }); await frames(B, 40);
const trail = await B.evaluate(() => !!__game.net.remoteTrail?.pts);
ok(trail, 'Flugbahn-Vorschau beim Client');
await B.evaluate(() => { __game.input.aimHeld = false; __game.input.actionUp = true; }); await frames(B, 3); await B.evaluate(() => { __game.input.actionUp = false; });
await frames(A, 30);
const th = await A.evaluate((n) => { const b = __game.net.byNid.get(n); return [b.thrower, b.live, b.body.velocity.length(), b.body.position.x]; }, nid);
ok(th[0] === 1 && th[2] > 1 || th[3] < 2.5, 'Ball geworfen: thrower=' + th[0] + ' v=' + th[2].toFixed(1) + ' x=' + th[3].toFixed(1));
// Fangen: Host fängt vom Client geworfenen Ball
await A.evaluate(() => { __game.game.applyTemplate('leer'); const g = __game.game; g.state.rules = [{ on: 'catch', victim: 'any', thrower: 'other', victimStatus: 'in', throwerStatus: 'any', actions: [{ a: 'score', who: 'victim', n: 1 }] }]; g.state.win.type = 'score'; g.state.win.score = 9; g.requestTeam(0, 0); g.requestTeam(1, 1); g.start(); });
await frames(A, 20);
await A.evaluate(() => { const p = __game.player, ball = __game.equip.makeBall('volleyball', { x: 0, y: 1.2, z: 0 }); p.body.position.set(0, p.body.position.y, 3); p.yaw = 0; p.pitch = 0; ball.thrower = 1; ball.live = true; ball.body.position.set(0, 1.5, 1.4); ball.body.velocity.set(0, 0, 1.5); __game.input.catchPressed = true; window._cb = ball; });
await frames(A, 20);
const sc = await A.evaluate(() => [__game.game.state.scores.join(), !!window._cb.held]);
ok(sc[0] === '1,0' && sc[1], 'Fangen (C) zählt: ' + sc);
// Solo-Regression: HUD
console.log(logs.join('\n') || 'keine Konsolenfehler');
await browser.close();
