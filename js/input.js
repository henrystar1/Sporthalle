// Einheitliche Eingabe: PC (Tastatur/Maus mit Pointer-Lock) und iPad/Touch (virtueller Joystick, Wischen, Kontext-Buttons)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Input {
  constructor(canvas, root = document) {
    this.canvas = canvas;
    this.move = { x: 0, y: 0 };
    this.lookDX = 0; this.lookDY = 0;
    this.sprint = false; this.jumpHeld = false; this.jumpPressed = false;
    this.actionHeld = false; this.actionDown = false; this.actionUp = false;
    this.aimHeld = false;                    // rechte Maustaste / Werfen-Button
    this.rotatePressed = 0;                  // -1 / +1 (Schritte)
    this.dropPressed = false; this.unrollPressed = false; this.doorPressed = false;
    this.gymPressed = null;
    this.buildPressed = false; this.rotXPressed = 0; this.rotZPressed = 0; this.fixPressed = false; this.dribblePressed = false; this.kickPressed = false; this.loosenPressed = false; this.climbPressed = false; this.catchPressed = false; this.camPressed = false;
    this.locked = false; this.isTouch = false; this.started = false;
    this.keys = new Set();
    this.sens = 0.0022;
    this.touchSens = 0.0048;
    this.keyTurn = 1.9;                     // rad/s bei Pfeiltasten (Faktor 1)
    this.mul = { mouse: 1, touch: 1, keys: 1 };
    try { Object.assign(this.mul, JSON.parse(localStorage.getItem('sh_sens') || '{}')); } catch (_) {}
    this.touchGrab = false;
    this._joy = null; this._look = null;
    this.onFirstGesture = null;
    this._bindKeyboard(); this._bindMouse(); this._bindTouch();
  }

  // ------------------------------------------------------------------ Tastatur
  _bindKeyboard() {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      this.keys.add(e.code);
      switch (e.code) {
        case 'Space': this.jumpPressed = true; this.jumpHeld = true; e.preventDefault(); break;
        case 'KeyR': this.rotatePressed += e.shiftKey ? -1 : 1; break;
        case 'Enter': if (this.started) { if (!this.actionHeld) this.actionDown = true; this.actionHeld = true; e.preventDefault(); } break;   // = Linksklick
        case 'KeyK': this.aimHeld = true; break;                                                                                                // = Rechtsklick
        case 'Escape': if (this.isTouch) this.onMenuKey?.(); break;
        case 'KeyG': this.dropPressed = true; break;
        case 'KeyE': this.doorPressed = true; this.climbPressed = true; break;
        case 'KeyB': this.buildPressed = true; break;
        case 'KeyH': this.catchPressed = true; break;
        case 'KeyC': this.camPressed = true; break;
        case 'KeyT': this.rotXPressed += e.shiftKey ? -1 : 1; break;
        case 'KeyV': this.rotZPressed += e.shiftKey ? -1 : 1; break;
        case 'KeyQ': this.fixPressed = true; this.dribblePressed = true; this.kickPressed = true; break;
        case 'KeyX': this.loosenPressed = true; break;
        case 'KeyF': this.gymPressed = 'roll'; break;
        case 'Digit1': this.gymPressed = 'roll'; break;
        case 'Digit2': this.gymPressed = 'cartwheel'; break;
        case 'Digit3': this.gymPressed = 'handstand'; break;
        case 'Digit4': this.gymPressed = 'salto'; break;
      }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'Space') this.jumpHeld = false; if (e.code === 'Enter' && this.actionHeld) { this.actionHeld = false; this.actionUp = true; } if (e.code === 'KeyK') this.aimHeld = false; });
    addEventListener('blur', () => { this.keys.clear(); this.jumpHeld = false; this.actionHeld = false; this.aimHeld = false; });
  }

  // ------------------------------------------------------------------ Maus
  _bindMouse() {
    const c = this.canvas;
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === c; this.onLockChange?.(this.locked); });
    c.addEventListener('mousedown', (e) => {
      if (this.isTouch) return;
      this.onFirstGesture?.();
      if (!this.locked) { c.requestPointerLock?.(); return; }
      if (e.button === 0) { this.actionHeld = true; this.actionDown = true; }
      if (e.button === 2) this.aimHeld = true;
      e.preventDefault();
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.actionHeld) { this.actionHeld = false; this.actionUp = true; }
      if (e.button === 2) this.aimHeld = false;
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.lookDX += e.movementX * this.sens * this.mul.mouse; this.lookDY += e.movementY * this.sens * this.mul.mouse;
    });
    addEventListener('wheel', (e) => { if (this.locked) { this.rotatePressed += Math.sign(e.deltaY) * 0.34; e.preventDefault(); } }, { passive: false });
  }

  // ------------------------------------------------------------------ Touch
  _bindTouch() {
    const ui = document.getElementById('touch-ui'); this.ui = ui;
    const stick = document.getElementById('stick'), knob = document.getElementById('stick-knob');
    const R = 56;
    const enableTouch = () => { if (!this.isTouch) { this.isTouch = true; document.body.classList.add('touch'); } };
    if (matchMedia('(pointer: coarse)').matches) enableTouch();

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      enableTouch(); this.onFirstGesture?.();
      const left = e.clientX < innerWidth * 0.42;
      if (left && !this._joy) {
        this._joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, t0: performance.now() };
        stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)';
      } else if (!left && !this._look) {
        this._look = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() };
      }
      try { this.canvas.setPointerCapture?.(e.pointerId); } catch (_) {}
      e.preventDefault();
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') return;
      if (this._joy && e.pointerId === this._joy.id) {
        let dx = e.clientX - this._joy.ox, dy = e.clientY - this._joy.oy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        const m = clamp(Math.hypot(dx, dy) / R, 0, 1), dead = 0.12;
        const k = m < dead ? 0 : (m - dead) / (1 - dead);
        const a = Math.atan2(dx, -dy);
        this.move.x = Math.sin(a) * k; this.move.y = Math.cos(a) * k;
        this.sprint = m > 0.92;
      } else if (this._look && e.pointerId === this._look.id) {
        this.lookDX += (e.clientX - this._look.x) * this.touchSens * this.mul.touch; this.lookDY += (e.clientY - this._look.y) * this.touchSens * this.mul.touch;
        this._look.x = e.clientX; this._look.y = e.clientY;
      }
    });
    const end = (e) => {
      if (this._joy && e.pointerId === this._joy.id && e.type === 'pointerup' && performance.now() - this._joy.t0 < 280 && Math.hypot(e.clientX - this._joy.ox, e.clientY - this._joy.oy) < 14) this.tapN = { x: (e.clientX / innerWidth) * 2 - 1, y: -((e.clientY / innerHeight) * 2 - 1) };
      if (this._joy && e.pointerId === this._joy.id) { this._joy = null; this.move.x = this.move.y = 0; this.sprint = false; stick.classList.remove('on'); }
      if (this._look && e.pointerId === this._look.id) {
        const L = this._look; this._look = null;
        if (e.type === 'pointerup' && performance.now() - L.t0 < 280 && Math.hypot(e.clientX - L.x0, e.clientY - L.y0) < 14) this.tapN = { x: (e.clientX / innerWidth) * 2 - 1, y: -((e.clientY / innerHeight) * 2 - 1) };
      }
    };
    this.canvas.addEventListener('pointerup', end); this.canvas.addEventListener('pointercancel', end);

    // Kontext-Buttons
    this.buttons = {};
    for (const el of ui.querySelectorAll('[data-act]')) {
      const act = el.dataset.act; this.buttons[act] = el;
      const press = (e) => {
        e.preventDefault(); e.stopPropagation(); enableTouch(); this.onFirstGesture?.();
        el.classList.add('down');
        switch (act) {
          case 'jump': this.jumpPressed = true; this.jumpHeld = true; break;
          case 'grab': this.touchGrab = !this.touchGrab; if (this.touchGrab) { this.actionDown = true; this.actionHeld = true; } else { this.actionUp = true; this.actionHeld = false; } break;
          case 'drop': this.dropPressed = true; if (this.touchGrab) { this.touchGrab = false; this.actionHeld = false; } break;
          case 'rotate': this.rotatePressed += 1; break;
          case 'throw': this.aimHeld = true; break;
          case 'dribble': this.dribblePressed = true; break;
          case 'kick': this.kickPressed = true; break;
          case 'door': this.doorPressed = true; break;
          case 'climb': this.climbPressed = true; break;
          case 'catch': this.catchPressed = true; break;
          case 'cam': this.camPressed = true; break;
          case 'build': this.buildPressed = true; break;
          case 'rotx': this.rotXPressed += 1; break;
          case 'rotz': this.rotZPressed += 1; break;
          case 'fix': this.fixPressed = true; break;
          case 'loosen': this.loosenPressed = true; break;
          case 'unroll': this.unrollPressed = true; break;
          case 'gym': document.getElementById('gym-menu').classList.toggle('open'); break;
        }
      };
      const release = (e) => {
        e.preventDefault(); el.classList.remove('down');
        if (act === 'jump') this.jumpHeld = false;
        if (act === 'throw') this.aimHeld = false;
      };
      el.addEventListener('pointerdown', press); el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release); el.addEventListener('pointerleave', release);
    }
    for (const el of document.querySelectorAll('[data-gym]')) {
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.gymPressed = el.dataset.gym; document.getElementById('gym-menu').classList.remove('open'); });
    }
    // Greifen-Zustand von außen zurücksetzen (z. B. nach automatischem Loslassen)
    this.resetTouchGrab = () => { this.touchGrab = false; };
    // Browser-Gesten (Zoom/Scrollen) unterbinden
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (this.started && !e.target.closest?.('#lobby, #editor, .scrollable, #start, input[type=range]')) e.preventDefault(); }, { passive: false });
    // Kein versehentliches Markieren/Lupe auf dem iPad
    document.addEventListener('selectstart', (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); });
    document.addEventListener('contextmenu', (e) => { if (!e.target.closest?.('input, textarea')) e.preventDefault(); });
  }

  /** Bewegungsvektor (-1..1) aus Tastatur und Touch zusammenführen */
  axes() {
    if (this.isTouch && (this.move.x || this.move.y)) return { x: this.move.x, y: this.move.y };
    const k = this.keys;
    const x = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const y = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const len = Math.hypot(x, y) || 1;
    return { x: x / len * Math.abs(x), y: y / len * Math.abs(y) };
  }
  /** Pfeiltasten drehen die Kamera (für iPad-Tastatur ohne Maus); Faktor in den Einstellungen */
  keyLook(dt) {
    const k = this.keys, r = this.keyTurn * this.mul.keys * dt;
    const x = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0), y = (k.has('ArrowDown') ? 1 : 0) - (k.has('ArrowUp') ? 1 : 0);
    // lookDY positiv = nach unten (wie Mausbewegung nach unten)
    this.lookDX += x * r; this.lookDY += y * r * 0.8;
  }
  saveSens() { try { localStorage.setItem('sh_sens', JSON.stringify(this.mul)); } catch (_) {} }
  isSprinting() { return this.sprint || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }

  endFrame() {
    this.lookDX = this.lookDY = 0; this.jumpPressed = false; this.tapN = null;
    this.actionDown = false; this.actionUp = false;
    this.rotatePressed = 0; this.dropPressed = false; this.unrollPressed = false; this.doorPressed = false; this.gymPressed = null;
    this.buildPressed = false; this.rotXPressed = 0; this.rotZPressed = 0; this.fixPressed = false; this.dribblePressed = false; this.kickPressed = false; this.loosenPressed = false; this.climbPressed = false; this.catchPressed = false; this.camPressed = false;
  }

  /** Kontext-Buttons ein-/ausblenden: set = { grab: true, drop: false, ... } */
  setContext(set) {
    if (!this.buttons) return;
    for (const [k, el] of Object.entries(this.buttons)) {
      if (k === 'jump' || k === 'build' || k === 'cam') continue;
      el.classList.toggle('show', !!set[k]);
    }
    if (this.buttons.grab) this.buttons.grab.classList.toggle('active', this.touchGrab);
  }
}
