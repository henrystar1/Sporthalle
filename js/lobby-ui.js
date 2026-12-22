// Lobby- und Minigame-Editor-Oberfläche (Taste L) + kleines Spiel-HUD
import { ZONE_TYPES } from './minigame.js';

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
};
const val = (v) => (/^-?\d+$/.test(v) ? Number(v) : v);
/** Auswahlfeld, das ein Feld eines Objekts bindet */
const sel = (obj, key, opts, done, cur = obj[key]) => {
  const s = h('select', { onchange: () => { obj[key] = val(s.value); done(); } }, opts.map(([v, t]) => h('option', { value: v, selected: String(v) === String(cur) }, t)));
  return s;
};
const num = (obj, key, done, step = 0.5) => h('input', { type: 'number', step, value: obj[key] ?? 0, onchange: (e) => { obj[key] = parseFloat(e.target.value) || 0; done(); } });
const TEAMV = (g) => [['any', 'egal'], [0, g.state.teams[0].name], [1, g.state.teams[1].name]];
const STAT = [['any', 'egal'], ['in', 'im Spiel'], ['out', 'raus']];

export class LobbyUI {
  constructor({ game, net, input, canvas, startGame, editor, bots }) {
    Object.assign(this, { game, net, input, canvas, startGame, editor, bots }); this.botLevel = 2;
    this.open = false; this.dirty = false;
    this.panel = $('lobby'); this.hud = $('gamehud'); this.btn = $('lobbybtn');
    this.btn.addEventListener('click', () => this.toggle());
    game.onChange = () => this.render();
    net.onStatus = () => this.render();
    addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (e.code === 'KeyL' && !e.repeat && !['INPUT', 'TEXTAREA'].includes(tag)) { this.toggle(); e.preventDefault(); }
      else if (e.code === 'Escape' && this.open) this.toggle(false);
      else if (e.code === 'KeyZ' && !e.repeat && !this.open && this.input.started && !['INPUT', 'TEXTAREA'].includes(tag)) game.placeCorner();
    });
    this.panel.addEventListener('focusout', () => setTimeout(() => { if (this.dirty && !this.panel.contains(document.activeElement)) this.render(); }, 30));
    this.acc = 0; this.render();
  }
  toggle(on = !this.open) {
    if (on === this.open) return; this.open = on; this.panel.classList.toggle('on', on); document.body.classList.toggle('lobby-open', on);
    if (on) { document.exitPointerLock?.(); this.render(true); }
    else if (!this.input.isTouch && this.input.started) this.canvas.requestPointerLock?.();
  }
  link() { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('join', this.net.code); return u.toString(); }

  // ------------------------------------------------------------------ HUD
  tick(dt) {
    this.acc += dt; if (this.acc < 0.2) return; this.acc = 0;
    const g = this.game, s = g.state, me = g.me(), el = this.hud; let html = '';
    if (s.phase === 'play') {
      const t = Math.ceil(s.time), tm = s.win.time > 0 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '';
      const cnt = (k) => g._members(k, 'in').length + '/' + g._members(k).length;
      const tc = (k) => `<b style="color:${s.teams[k].color}">${esc(s.teams[k].name)}</b> ${s.win.type === 'score' ? s.scores[k] : cnt(k)}`;
      html = `<div class="row">${tc(0)}<span class="tm">${tm || '●'}</span>${tc(1)}</div>`;
      if (me) html += `<div class="me">${me.team < 0 ? 'Zuschauer' : `Du: <b style="color:${s.teams[me.team].color}">${esc(s.teams[me.team].name)}</b>`}${me.status === 'out' ? ' · <b>RAUS</b> – triff jemanden, um frei zu kommen' : ''}</div>`;
    } else if (s.phase === 'over') html = `<div class="big">${esc(s.msg)}</div>` + (g.auth ? '<div class="me">L öffnen → „Zurück zum Aufbau“</div>' : '');
    else if (this.net.online) html = '<div class="me">Aufbauphase · L: Lobby &amp; Minigame</div>';
    if (html !== this._html) { el.innerHTML = html; this._html = html; }
    el.style.display = html ? 'block' : 'none';
  }

  // ------------------------------------------------------------------ Panel
  render(force) {
    if (!this.open) { this.dirty = false; return; }
    const ae = document.activeElement;
    if (!force && ae && this.panel.contains(ae) && ae.tagName === 'INPUT') { this.dirty = true; return; }
    this.dirty = false; const sy = this.panel.scrollTop, g = this.game, net = this.net, s = g.state, auth = g.auth, play = s.phase === 'play';
    const ch = () => g.changed();
    const kids = [];
    kids.push(h('div', { class: 'ph' }, h('b', {}, 'Lobby & Minigame'), h('button', { class: 'x', onclick: () => this.toggle(false) }, '✕')));

    // --- Verbindung
    const conn = h('section', {});
    if (net.mode === 'solo') {
      conn.append(h('p', { class: 'dim' }, 'Du spielst allein. Baue erst alles auf und eröffne dann die Lobby – deine Halle wird für alle Beitretenden übernommen.'));
      const b = h('button', { class: 'pri', onclick: async () => { b.disabled = true; b.textContent = 'Verbinde …'; try { await net.hostLobby(net.myName); this.render(true); } catch (e) { b.disabled = false; b.textContent = 'Lobby eröffnen'; this.msg(e.message || String(e)); } } }, 'Lobby eröffnen');
      conn.append(b);
    } else {
      conn.append(h('div', { class: 'code' }, net.code || ''));
      if (net.isHost) conn.append(h('div', { class: 'linkrow' }, h('input', { type: 'text', readonly: true, value: this.link(), onfocus: (e) => e.target.select() }), h('button', { onclick: () => { navigator.clipboard?.writeText(this.link()).then(() => this.msg('Link kopiert'), () => this.msg('Link markieren und kopieren')); } }, 'Kopieren')));
      if (net.isHost) conn.append(h('label', { class: 'dim', style: 'display:flex;gap:6px;align-items:center' }, h('input', { type: 'checkbox', checked: !!net.public, style: 'width:auto', onchange: (e) => net.setPublic(e.target.checked) }), 'Öffentlich (erscheint in der Lobbyliste, Beitritt ohne Code)'));
      conn.append(h('button', { class: 'ghost', onclick: () => net.leave() }, net.isHost ? 'Lobby schließen' : 'Verlassen'));
    }
    kids.push(conn);

    // --- Spieler & Teams
    const plist = h('section', {}, h('h4', {}, 'Spieler'));
    for (const p of net.list()) {
      const mine = p.id === net.myId, can = auth || mine;
      const chip = (t, label) => h('button', { class: 'chip' + (p.team === t ? ' on' : ''), disabled: !can || play, style: t >= 0 && p.team === t ? `background:${s.teams[t].color};color:#fff` : '', onclick: () => net.requestTeam === undefined ? 0 : (auth ? g.requestTeam(p.id, t) : net.requestTeam(t)) }, label);
      plist.append(h('div', { class: 'pr' }, h('span', { class: 'nm' }, p.name + (mine ? ' (du)' : '') + (p.status === 'out' ? ' ✗' : '')), chip(0, s.teams[0].name), chip(1, s.teams[1].name), chip(-1, '–')));
    }
    if (auth && net.list().length > 1) plist.append(h('button', { class: 'ghost', disabled: play, onclick: () => g.autoTeams(true) }, 'Teams zufällig mischen'));
    kids.push(plist);

    // --- Bots & Aufbau (nur Host / Einzelspieler)
    if (auth) {
      const LV = ['1 Anfänger', '2 Leicht', '3 Mittel', '4 Schwer', '5 Profi'];
      kids.push(h('details', { open: true }, h('summary', {}, `Bot-Gegner (${this.bots.count})`),
        h('div', { class: 'pr' }, 'Level', h('select', { onchange: (e) => { this.botLevel = +e.target.value; } }, LV.map((t, i) => h('option', { value: i + 1, selected: this.botLevel === i + 1 }, t))),
          h('button', { class: 'pri', onclick: () => { this.bots.add(this.botLevel); this.render(true); } }, '+ Bot')),
        ...this.bots.list.map(b => h('div', { class: 'pr' }, h('span', { class: 'nm' }, b.rec.name), h('button', { class: 'x', onclick: () => { this.bots.remove(b.rec.id); this.render(true); } }, '🗑'))),
        h('p', { class: 'dim' }, 'Bots werfen, weichen aus und fangen – je höher das Level, desto besser. Teams stellst du oben bei den Spielern ein.'),
        this.bots.count ? h('button', { class: 'ghost', onclick: () => { this.bots.removeAll(); this.render(true); } }, 'Alle Bots entfernen') : null));
      const ed = this.editor, lay = ed.layouts(), nm = h('input', { type: 'text', maxlength: 30, placeholder: 'Name des Aufbaus' });
      kids.push(h('details', {}, h('summary', {}, 'Aufbau speichern / laden'),
        h('div', { class: 'pr' }, nm, h('button', { class: 'pri', onclick: () => { if (ed.saveLayout(nm.value)) this.render(true); } }, 'Speichern')),
        ...Object.keys(lay).map(k => h('div', { class: 'pr' }, h('span', { class: 'nm' }, k), h('button', { disabled: play, onclick: () => ed.loadLayout(k) }, 'Laden'), h('button', { class: 'x', onclick: () => { ed.deleteLayout(k); this.render(true); } }, '🗑'))),
        h('p', { class: 'dim' }, 'Speichert gebaute Teile und die Position von Kästen, Matten, Bällen usw. im Browser. Zonen/Regeln gehören zur Vorlage.')));
    }

    // --- Start/Ende
    const ctl = h('section', { class: 'ctl' });
    if (auth) {
      if (s.phase === 'build') ctl.append(h('button', { class: 'pri', onclick: () => { g.start(); this.toggle(false); } }, '▶ Minigame starten'));
      if (play) ctl.append(h('button', { class: 'warn', onclick: () => g.end(-1) }, '■ Beenden'));
      if (s.phase === 'over') ctl.append(h('div', { class: 'big' }, s.msg), h('button', { class: 'pri', onclick: () => g.toBuild() }, 'Zurück zum Aufbau'));
    } else ctl.append(h('p', { class: 'dim' }, s.phase === 'play' ? 'Minigame läuft.' : s.phase === 'over' ? s.msg : 'Warte auf den Host …'));
    kids.push(ctl);

    // --- Editor (nur Host / Einzelspieler)
    if (auth) {
      const dis = play;
      kids.push(h('details', { open: true }, h('summary', {}, 'Vorlagen & Bausteine'),
        h('div', { class: 'btns' },
          ...[['voelker', 'Völkerball'], ['huehner', 'Hühnerball'], ['panther', 'Pantherball'], ['kasten', 'Kastenball'], ['handball', 'Handball'], ['basketball', 'Basketball'], ['volleyball', 'Volleyball'], ['leer', 'Leer']].map(([k, t]) => h('button', { class: s.tpl === k ? 'on' : '', disabled: dis, onclick: () => g.applyTemplate(k) }, t))),
        h('p', { class: 'dim' }, 'Vorlagen setzen Teams, Zonen, Regeln und Bälle – danach alles frei änderbar.'),
        h('div', { class: 'btns' },
          h('button', { disabled: dis, onclick: () => g.addComponent('mattenberg') }, '+ Mattenberg'), h('button', { disabled: dis, onclick: () => g.addComponent('bank') }, '+ Bank'), h('button', { disabled: dis, onclick: () => g.addComponent('huetchen') }, '+ 5 Hütchen'), h('button', { disabled: dis, onclick: () => g.addComponent('trampolin') }, '+ Trampolin'), h('button', { disabled: dis, onclick: () => g.addComponent('baelle') }, '+ 2 Volleybälle'),
          h('button', { disabled: dis, onclick: () => g.addComponent('handbaelle') }, '+ 2 Handbälle'), h('button', { disabled: dis, onclick: () => { g.clearSpawned(); g.changed(); } }, 'Bausteine entfernen')),
        h('p', { class: 'dim' }, 'Bausteine erscheinen ein paar Meter vor dir. Alles andere baust du wie gewohnt mit B im Baumodus.')));

      kids.push(h('details', {}, h('summary', {}, 'Teams'),
        ...[0, 1].map(i => h('div', { class: 'pr' }, h('input', { type: 'text', maxlength: 14, value: s.teams[i].name, onchange: (e) => { s.teams[i].name = e.target.value.trim() || 'Team ' + (i + 1); ch(); } }), h('input', { type: 'color', value: s.teams[i].color, onchange: (e) => { s.teams[i].color = e.target.value; ch(); } })))));

      // Zonen
      const tool = g.tool, zbox = h('details', { open: s.zones.length > 0 }, h('summary', {}, `Zonen (${s.zones.length})`),
        h('div', { class: 'pr' }, 'Neue Zone:', sel(tool, 'type', Object.entries(ZONE_TYPES), () => {}), sel(tool, 'team', [[0, s.teams[0].name], [1, s.teams[1].name]], () => {})),
        h('p', { class: 'dim' }, 'Schließe das Menü, ziele auf den Boden und drücke Z an zwei gegenüberliegenden Ecken (Raster 0,5 m). Oder trage Koordinaten ein (Halle: x −20…20, z −10…10).'));
      s.zones.forEach((z, i) => zbox.append(h('div', { class: 'zone' },
        h('div', { class: 'pr' }, h('input', { type: 'text', maxlength: 24, placeholder: 'Name', value: z.label || '', onchange: (e) => { z.label = e.target.value; ch(); } }), h('button', { class: 'x', disabled: dis, onclick: () => g.removeZone(i) }, '🗑')),
        h('div', { class: 'pr' }, sel(z, 'type', Object.entries(ZONE_TYPES), ch), sel(z, 'team', [[0, s.teams[0].name], [1, s.teams[1].name]], ch)),
        h('div', { class: 'pr n' }, 'x', num(z, 'x0', ch), num(z, 'x1', ch), 'z', num(z, 'z0', ch), num(z, 'z1', ch)))));
      kids.push(zbox);

      // Regeln
      const rbox = h('details', { open: s.rules.length > 0 }, h('summary', {}, `Regeln (${s.rules.length})`));
      s.rules.forEach((r, i) => {
        const card = h('div', { class: 'rule' });
        card.append(h('div', { class: 'pr' }, h('b', {}, 'Wenn'), sel(r, 'on', [['hit', 'Ball trifft'], ['catch', 'Ball wird gefangen'], ['basket', 'Ball im Korb']], ch), h('button', { class: 'x', onclick: () => g.removeRule(i) }, '🗑')));
        card.append(h('div', { class: 'pr' }, r.on === 'hit' ? 'Getroffener' : r.on === 'basket' ? 'Schütze' : 'Fänger', 'Team', sel(r, 'victim', TEAMV(g), ch), sel(r, 'victimStatus', STAT, ch)));
        card.append(h('div', { class: 'pr' }, 'Werfer', sel(r, 'thrower', [['any', 'egal'], ['other', 'anderes Team'], ['same', 'gleiches Team']], ch), sel(r, 'throwerStatus', STAT, ch)));
        card.append(h('div', { class: 'pr' }, h('b', {}, 'Dann')));
        r.actions.forEach((a, k) => {
          const A = [['out', 'ausscheiden'], ['free', 'befreien'], ['score', 'Punkt(e)'], ['teleport', 'teleportieren nach'], ['team', 'Team wechseln'], ['end', 'Spiel beenden']];
          const who = [['victim', r.on === 'hit' ? 'Getroffener' : 'Fänger'], ['thrower', 'Werfer']];
          const whoFree = [...who, ['teamVictim', 'Team des ' + (r.on === 'hit' ? 'Getroffenen' : 'Fängers')], ['teamThrower', 'Team des Werfers']];
          const row = h('div', { class: 'pr act' }, sel(a, 'a', A, () => { if (a.a === 'teleport') { a.x ??= 0; a.z ??= 0; } ch(); }));
          if (a.a === 'out' || a.a === 'score' || a.a === 'teleport' || a.a === 'team') row.append(sel(a, 'who', who, ch));
          if (a.a === 'free') row.append(sel(a, 'who', whoFree, ch), (a.who || '').startsWith('team') ? num(a, 'n', ch, 1) : '');
          if (a.a === 'score') row.append(num(a, 'n', ch, 1));
          if (a.a === 'teleport') row.append('x', num(a, 'x', ch), 'z', num(a, 'z', ch));
          if (a.a === 'team') row.append(sel(a, 'n', [[0, s.teams[0].name], [1, s.teams[1].name], ['swap', 'tauschen']], ch, a.n ?? 'swap'));
          if (a.a === 'end') row.append(sel(a, 'n', [[-1, 'unentschieden'], [0, s.teams[0].name + ' gewinnt'], [1, s.teams[1].name + ' gewinnt']], ch, a.n ?? -1));
          row.append(h('button', { class: 'x', onclick: () => { r.actions.splice(k, 1); ch(); } }, '–'));
          card.append(row);
        });
        card.append(h('button', { class: 'ghost', onclick: () => { r.actions.push({ a: 'out', who: 'victim' }); ch(); } }, '+ Aktion'));
        rbox.append(card);
      });
      rbox.append(h('button', { onclick: () => g.addRule() }, '+ Regel'));
      kids.push(rbox);

      // Sieg
      const w = s.win;
      kids.push(h('details', {}, h('summary', {}, 'Siegbedingung'),
        h('div', { class: 'pr' }, sel(w, 'type', [['lastTeam', 'Letztes Team im Spiel'], ['score', 'Punkte erreichen']], ch)),
        w.type === 'score' ? h('div', { class: 'pr' }, 'Punkte', num(w, 'score', ch, 1)) : '',
        h('div', { class: 'pr' }, 'Zeitlimit (s, 0 = keins)', num(w, 'time', ch, 30)),
        h('div', { class: 'pr' }, 'Bei Zeitende gewinnt wer mehr hat:', sel(w, 'by', [['active', 'Spieler im Spiel'], ['score', 'Punkte']], ch))));
    } else {
      kids.push(h('details', { open: true }, h('summary', {}, 'Regeln des Minigames'), h('p', { class: 'dim' }, ruleText(s))));
    }
    kids.push(h('div', { class: 'foot', id: 'lobbymsg' }));
    this.panel.replaceChildren(...kids); this.panel.scrollTop = sy;
  }
  msg(t) { const e = $('lobbymsg'); if (e) e.textContent = t; else this.game.toast(t); }
}

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function ruleText(s) {
  const T = (v) => v === 'any' ? 'egal welches Team' : s.teams[v].name;
  const AN = { out: 'scheidet aus', free: 'wird befreit', teleport: 'wird teleportiert', team: 'wechselt das Team', end: 'Spiel endet' };
  const WN = { victim: ' (Getroffener/Fänger)', thrower: ' (Werfer)', teamVictim: ' (Team des Getroffenen/Fängers)', teamThrower: ' (Team des Werfers)' };
  const acts = (r) => r.actions.map(a => (a.a === 'score' ? `+${a.n ?? 1} Punkt` : AN[a.a]) + (WN[a.who] || '')).join(', ');
  return s.rules.length ? s.rules.map(r => `${r.on === 'hit' ? 'Treffer' : r.on === 'basket' ? 'Korb' : 'Fang'}: ${T(r.victim)}, Werfer ${r.thrower === 'any' ? 'egal' : r.thrower === 'other' ? 'anderes Team' : 'gleiches Team'} → ${acts(r)}`).join('  ·  ') : 'Keine Regeln.';
}
