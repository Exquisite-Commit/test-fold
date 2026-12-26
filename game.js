// Paper Wrecker: roll a heavy ball, smash the folds. Plain canvas, no assets, nothing contacted.
"use strict";

const $ = (s) => document.querySelector(s);
const canvas = $("#c"), g = canvas.getContext("2d");
const HALF = 760, ROUND = 90, CELL = 46;
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let touchy = window.matchMedia("(pointer: coarse)").matches;

const KINDS = {
  paper: { hp: 1, points: 10, height: 20, top: "#ffd21f", side: "#c79f00" },
  card: { hp: 2, points: 25, height: 34, top: "#ff9ed8", side: "#c0639f" },
  stone: { hp: 4, points: 60, height: 50, top: "#8f9bff", side: "#4a55c9" },
};
// Seconds before a move can be used again.
const COOL = { slam: 3, charge: 5, spin: 8, swell: 14, dash: 1.5 };

let ball, blocks, bits, rings, wait, state = "start", left, score, broken, total, combo, comboLeft, shake = 0;
let zoom = 1, turn = 0, muted = false, sound = null, best = 0;
try { best = Number(localStorage.getItem("paper-wrecker-best")) || 0; } catch { /* no saved data here */ }

// ---- input state ----
const keys = new Set();
const pointers = new Map();
let mouse = null, steerBy = "keys", stick = null, pinch = null, spinning = null, padWas = [], padPush = null;
const note = (text) => { $("#input").textContent = text; };

function reset() {
  ball = { x: 0, y: 0, vx: 0, vy: 0, roll: 0, dirX: 0, dirY: -1, plow: 0, spin: 0, swell: 0, charging: false, charge: 0 };
  blocks = [];
  const add = (x, y, kind) => blocks.push({ x, y, kind, hp: KINDS[kind].hp, hit: 0 });
  // Four paper yards, a ring of card around the start, and stone towers in the corners.
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) add(sx * (300 + i * CELL), sy * (240 + j * CELL), "paper");
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) add(sx * (620 + i * CELL), sy * (620 + j * CELL), "stone");
  }
  for (let a = 0; a < 16; a++) add(Math.cos(a / 16 * Math.PI * 2) * 210, Math.sin(a / 16 * Math.PI * 2) * 210, "card");
  for (let i = -2; i <= 2; i++) {
    add(i * CELL, -560, "card"); add(i * CELL, 560, "card");
    add(-640, i * CELL, "paper"); add(640, i * CELL, "paper");
  }
  total = blocks.length;
  bits = []; rings = [];
  wait = { slam: 0, charge: 0, spin: 0, swell: 0, dash: 0 };
  left = ROUND; score = 0; broken = 0; combo = 0; comboLeft = 0; turn = 0; zoom = 1;
  mouse = null; steerBy = "keys"; stick = null; keys.clear(); pointers.clear();
  hud();
}

// ---- sound: a few synthesised blips ----
function beep(freq, time = 0.08, type = "square", level = 0.05) {
  if (muted || !sound) return;
  try {
    const o = sound.createOscillator(), v = sound.createGain(), t = sound.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq / 3, t + time);
    v.gain.setValueAtTime(level, t); v.gain.exponentialRampToValueAtTime(0.001, t + time);
    o.connect(v).connect(sound.destination); o.start(t); o.stop(t + time);
  } catch { /* sound is a nicety */ }
}

// ---- moves ----
const radius = () => ball.swell > 0 ? 46 : 27;

function use(name) {
  if (state !== "play" || wait[name] > 0) return;
  if (name === "charge") { ball.charging = true; ball.charge = 0; return; }
  wait[name] = COOL[name];
  if (name === "slam") {
    blast(ball.x, ball.y, radius() + 140, 2);
    ball.vx *= 0.3; ball.vy *= 0.3; shake = 14; beep(90, 0.3, "sawtooth", 0.12);
  } else if (name === "dash") {
    ball.vx += ball.dirX * 620; ball.vy += ball.dirY * 620; beep(420, 0.12, "triangle");
  } else if (name === "spin") {
    ball.spin = 2.5; beep(240, 0.4, "triangle", 0.08);
  } else if (name === "swell") {
    ball.swell = 5; rings.push({ x: ball.x, y: ball.y, r: 20, max: 90, life: 1 }); beep(160, 0.4, "sine", 0.12);
  }
}

function release() {
  if (!ball || !ball.charging) return;
  ball.charging = false;
  if (state !== "play") return;
  const power = 750 + ball.charge * 950;
  ball.vx = ball.dirX * power; ball.vy = ball.dirY * power;
  ball.plow = 0.5 + ball.charge * 0.6; wait.charge = COOL.charge; ball.charge = 0; shake = 8;
  beep(520, 0.25, "sawtooth", 0.1);
}

function blast(x, y, r, damage) {
  rings.push({ x, y, r: 20, max: r, life: 1 });
  for (const b of [...blocks]) if (Math.hypot(b.x - x, b.y - y) < r) hurt(b, damage);
}

function hurt(b, damage) {
  b.hp -= damage; b.hit = 0.15;
  const k = KINDS[b.kind];
  if (b.hp > 0) { beep(200, 0.05); return false; }
  blocks.splice(blocks.indexOf(b), 1);
  broken++; combo++; comboLeft = 1.5;
  score += k.points * Math.min(5, 1 + Math.floor(combo / 8));
  for (let i = 0; i < (calm ? 2 : 8); i++) bits.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 420, vy: (Math.random() - 0.5) * 420, life: 0.7, spin: Math.random() * 6, colour: k.top });
  beep(300 + Math.min(combo, 20) * 28, 0.09);
  if (!blocks.length) finish();
  return true;
}

// ---- steering ----
/** Screen direction to world direction, given how far the view is turned. */
const unturn = (x, y) => [x * Math.cos(-turn) - y * Math.sin(-turn), x * Math.sin(-turn) + y * Math.cos(-turn)];
const scale = () => Math.max(0.28, Math.min(innerWidth, innerHeight) / 760) * zoom;
function toWorld(sx, sy) {
  const [x, y] = unturn((sx - innerWidth / 2) / scale(), (sy - innerHeight / 2) / scale());
  return [ball.x + x, ball.y + y];
}

/** Which way the player is pushing, as a world vector no longer than 1. */
function push() {
  let x = 0, y = 0;
  if (keys.has("a") || keys.has("arrowleft")) x--;
  if (keys.has("d") || keys.has("arrowright")) x++;
  if (keys.has("w") || keys.has("arrowup")) y--;
  if (keys.has("s") || keys.has("arrowdown")) y++;
  if (x || y) { const n = Math.hypot(x, y); return unturn(x / n, y / n); }
  if (padPush) return padPush;
  if (stick) {
    const dx = stick.x - stick.x0, dy = stick.y - stick.y0, d = Math.hypot(dx, dy);
    return d < 8 ? [0, 0] : unturn(dx / Math.max(d, 56), dy / Math.max(d, 56));
  }
  if (steerBy === "mouse" && mouse) {
    const [tx, ty] = toWorld(mouse.x, mouse.y), dx = tx - ball.x, dy = ty - ball.y, d = Math.hypot(dx, dy);
    return d < radius() ? [0, 0] : [dx / Math.max(d, 180), dy / Math.max(d, 180)];
  }
  return [0, 0];
}

/** Gamepad: left stick steers, right stick turns, triggers zoom, face and shoulder buttons are the moves. */
function readPad() {
  let pad = null;
  try { pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean); } catch { return null; }
  if (!pad) return null;
  const down = pad.buttons.map((b) => b.pressed);
  // A also presses Play, so a pad alone can start a round.
  if (down[0] && !padWas[0] && (state === "start" || state === "over")) { padWas = down; begin(); return null; }
  const names = ["slam", "dash", "charge", "spin", "swell", "swell"];
  names.forEach((name, i) => {
    if (down[i] && !padWas[i]) { use(name); note(`gamepad button ${i}: ${name}`); }
    if (!down[i] && padWas[i] && name === "charge") release();
  });
  if (down[9] && !padWas[9]) togglePause();
  padWas = down;
  const axis = (i) => Math.abs(pad.axes[i] || 0) > 0.2 ? pad.axes[i] : 0;
  if (axis(2)) { turn += axis(2) * 0.04; note("gamepad right stick: turn"); }
  if (down[6] || down[7]) { setZoom(down[7] ? 1.02 : 0.98); note("gamepad trigger: zoom"); }
  if (!axis(0) && !axis(1)) return null;
  note("gamepad left stick");
  return unturn(axis(0), axis(1));
}

const setZoom = (by) => { zoom = Math.max(0.55, Math.min(2.2, zoom * by)); };

// ---- one step of the game ----
function step(dt) {
  left -= dt;
  if (left <= 0) { left = 0; finish(); return; }
  if (keys.has("q")) turn -= 1.8 * dt;
  if (keys.has("e")) turn += 1.8 * dt;
  for (const name in wait) wait[name] = Math.max(0, wait[name] - dt);
  for (const t of ["plow", "spin", "swell"]) ball[t] = Math.max(0, ball[t] - dt);
  comboLeft -= dt; if (comboLeft <= 0) combo = 0;

  const [px, py] = push();
  if (Math.hypot(px, py) > 0.15) { const n = Math.hypot(px, py); ball.dirX = px / n; ball.dirY = py / n; }
  if (ball.charging) { ball.charge = Math.min(1, ball.charge + dt / 1.1); ball.vx *= 1 - 3 * dt; ball.vy *= 1 - 3 * dt; }
  else { ball.vx += px * 900 * dt; ball.vy += py * 900 * dt; }
  const drag = Math.exp(-(ball.plow > 0 ? 0.4 : 1.1) * dt);
  ball.vx *= drag; ball.vy *= drag;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  ball.roll += Math.hypot(ball.vx, ball.vy) * dt / radius();

  const r = radius(), edge = HALF - r;
  if (Math.abs(ball.x) > edge) { ball.x = Math.sign(ball.x) * edge; ball.vx *= -0.6; beep(70, 0.1, "sine", 0.08); }
  if (Math.abs(ball.y) > edge) { ball.y = Math.sign(ball.y) * edge; ball.vy *= -0.6; beep(70, 0.1, "sine", 0.08); }

  for (const b of [...blocks]) {
    b.hit = Math.max(0, b.hit - dt);
    const half = CELL / 2 - 2;
    const nx = Math.max(b.x - half, Math.min(ball.x, b.x + half)), ny = Math.max(b.y - half, Math.min(ball.y, b.y + half));
    let dx = ball.x - nx, dy = ball.y - ny, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    if (!d) { dx = ball.x - b.x || 1; dy = ball.y - b.y; d = Math.hypot(dx, dy); }
    dx /= d; dy /= d;
    const into = -(ball.vx * dx + ball.vy * dy);
    let damage = into > 430 ? 2 : into > 110 ? 1 : 0;
    if (ball.plow > 0) damage = 4; else if (ball.swell > 0) damage *= 2;
    if (damage && !b.hit && hurt(b, damage)) {
      if (ball.plow <= 0) { ball.vx *= 0.85; ball.vy *= 0.85; }
      shake = Math.max(shake, 4);
      continue;
    }
    ball.x += dx * (r - Math.min(d, r)); ball.y += dy * (r - Math.min(d, r));
    // A dent, or leaning on a block, throws the ball back hard enough to hit again while you keep pushing.
    const back = damage || px * dx + py * dy < -0.3 ? Math.max(into * 1.45, into + 240) : into * 1.45;
    if (into > 0) { ball.vx += dx * back; ball.vy += dy * back; }
  }

  if (ball.spin > 0) for (const b of [...blocks]) if (!b.hit && Math.hypot(b.x - ball.x, b.y - ball.y) < r + 82) { hurt(b, 1); b.hit = 0.3; }

  for (const p of bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; p.life -= dt; p.spin += dt * 9; }
  bits = bits.filter((p) => p.life > 0);
  for (const q of rings) { q.r += (q.max - q.r) * Math.min(1, dt * 12); q.life -= dt * 2.5; }
  rings = rings.filter((q) => q.life > 0);
}

// ---- drawing ----
function draw(now) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = "#15101f"; g.fillRect(0, 0, w, h);
  const s = scale(), jolt = calm ? 0 : shake;
  shake *= 0.85;
  g.save();
  g.translate(w / 2 + (Math.random() - 0.5) * jolt, h / 2 + (Math.random() - 0.5) * jolt);
  g.scale(s, s); g.rotate(turn); g.translate(-ball.x, -ball.y);

  g.fillStyle = "#2b2438"; g.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
  g.strokeStyle = "#3a3150"; g.lineWidth = 2; g.beginPath();
  for (let v = -HALF; v <= HALF; v += 95) { g.moveTo(v, -HALF); g.lineTo(v, HALF); g.moveTo(-HALF, v); g.lineTo(HALF, v); }
  g.stroke();
  g.strokeStyle = "#ffd21f"; g.lineWidth = 14; g.strokeRect(-HALF - 7, -HALF - 7, HALF * 2 + 14, HALF * 2 + 14);

  for (const q of rings) { g.globalAlpha = Math.max(0, q.life); g.strokeStyle = "#ddf23f"; g.lineWidth = 12; g.beginPath(); g.arc(q.x, q.y, q.r, 0, 7); g.stroke(); }
  g.globalAlpha = 1;

  // "Up" on screen, in world terms, so blocks keep standing upright while the view turns.
  const [ux, uy] = unturn(0, -1);
  const depth = (o) => o.x * Math.sin(turn) + o.y * Math.cos(turn);
  const things = [...blocks, ball].sort((a, b) => depth(a) - depth(b));
  for (const o of things) o === ball ? drawBall(now) : drawBlock(o, ux, uy);

  for (const p of bits) {
    g.save(); g.translate(p.x, p.y); g.rotate(p.spin); g.globalAlpha = Math.min(1, p.life * 2);
    g.fillStyle = p.colour; g.beginPath(); g.moveTo(-9, -7); g.lineTo(10, -2); g.lineTo(-2, 10); g.fill(); g.restore();
  }
  g.restore();

  if (stick) {
    g.strokeStyle = "#ffffff88"; g.lineWidth = 3; g.beginPath(); g.arc(stick.x0, stick.y0, 46, 0, 7); g.stroke();
    g.fillStyle = "#ffffff66"; g.beginPath(); g.arc(stick.x, stick.y, 18, 0, 7); g.fill();
  }
  if (combo >= 8 && state === "play") {
    g.fillStyle = "#ddf23f"; g.font = "700 20px system-ui, sans-serif"; g.textAlign = "center";
    g.fillText(`x${Math.min(5, 1 + Math.floor(combo / 8))}  combo ${combo}`, w / 2, 76);
  }
}

function drawBlock(b, ux, uy) {
  const k = KINDS[b.kind], half = CELL / 2 - 2, high = k.height * (0.45 + 0.55 * b.hp / k.hp);
  const base = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([x, y]) => [b.x + x, b.y + y]);
  const top = base.map(([x, y]) => [x + ux * high, y + uy * high]);
  const shape = (points, fill) => { g.fillStyle = fill; g.beginPath(); points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); };
  const normals = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  normals.forEach(([nx, ny], i) => {
    if (nx * ux + ny * uy < -0.01) shape([base[i], base[(i + 1) % 4], top[(i + 1) % 4], top[i]], k.side);
  });
  shape(top, b.hit ? "#fff" : k.top);
  g.strokeStyle = k.side; g.lineWidth = 2; g.beginPath(); g.moveTo(...top[0]); g.lineTo(...top[2]); g.stroke(); // the fold
}

function drawBall(now) {
  const r = radius();
  g.fillStyle = "#0006"; g.beginPath(); g.ellipse(ball.x + 6, ball.y + 8, r, r * 0.85, 0, 0, 7); g.fill();
  if (ball.spin > 0) {
    g.strokeStyle = "#ddf23f"; g.lineWidth = 12; g.lineCap = "round";
    for (let i = 0; i < 3; i++) { const a = now / 90 + i * 2.094; g.beginPath(); g.arc(ball.x, ball.y, r + 60, a, a + 0.9); g.stroke(); }
  }
  g.fillStyle = ball.plow > 0 ? "#ff4b27" : "#2a33f2"; g.beginPath(); g.arc(ball.x, ball.y, r, 0, 7); g.fill();
  g.strokeStyle = "#fff"; g.lineWidth = 3; g.stroke();
  const a = Math.atan2(ball.dirY, ball.dirX), roll = (ball.roll % 2) - 1;
  g.fillStyle = "#fff9";
  for (const side of [-0.45, 0.45]) {
    g.beginPath();
    g.arc(ball.x + Math.cos(a) * roll * r * 0.7 - Math.sin(a) * side * r, ball.y + Math.sin(a) * roll * r * 0.7 + Math.cos(a) * side * r, r * 0.14, 0, 7);
    g.fill();
  }
  if (ball.charging) {
    g.strokeStyle = "#ff9ed8"; g.lineWidth = 8;
    g.beginPath(); g.arc(ball.x, ball.y, r + 16, -1.57, -1.57 + ball.charge * 6.283); g.stroke();
    g.beginPath(); g.moveTo(ball.x, ball.y); g.lineTo(ball.x + ball.dirX * (60 + ball.charge * 160), ball.y + ball.dirY * (60 + ball.charge * 160)); g.stroke();
  }
}

// ---- screens ----
function hud() {
  $("#time").textContent = Math.ceil(left);
  $("#score").textContent = score;
  $("#pct").textContent = `${Math.round(broken / total * 100)}%`;
  for (const b of document.querySelectorAll("#moves button")) {
    const name = b.dataset.move;
    b.style.setProperty("--ready", `${Math.round(100 - wait[name] / COOL[name] * 100)}%`);
    b.classList.toggle("held", name === "charge" && ball.charging);
  }
}

const DESKTOP = [["Mouse", "ball follows it"], ["WASD / arrows", "steer"], ["Click or 1", "slam"], ["Hold 2", "charge, let go to launch"], ["3", "spin blades"], ["4", "swell big and heavy"],
  ["Space", "dash"], ["Wheel", "zoom"], ["Right-drag, Q / E", "turn the view"], ["P / M", "pause / mute"], ["Gamepad", "sticks, buttons, triggers"]];
const TOUCH = [["Drag", "steer"], ["Slam", "break all around"], ["Hold Charge", "let go to launch"], ["Spin / Swell", "blades / big and heavy"], ["Dash", "a quick burst"], ["Two fingers", "twist to turn, pinch to zoom"]];

function controls() {
  const html = `<h3>Controls: ${touchy ? "touch" : "keyboard and mouse"}</h3><dl>${(touchy ? TOUCH : DESKTOP).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
  for (const box of document.querySelectorAll(".controls")) box.innerHTML = html;
  for (const hint of document.querySelectorAll("#moves small")) hint.hidden = touchy;
}

function show(name) {
  state = name;
  $("#start").hidden = name !== "start";
  $("#paused").hidden = name !== "paused";
  $("#over").hidden = name !== "over";
  $("#hud").hidden = $("#moves").hidden = name !== "play";
  $("#last").hidden = name === "over";
  $("#last").classList.toggle("low", name !== "play"); // below the menu, not behind it
  keys.clear(); pointers.clear(); stick = pinch = spinning = null;
  if (ball) ball.charging = false;
}

function begin() {
  try { sound ||= new AudioContext(); sound.resume(); } catch { sound = null; }
  reset(); show("play"); window.focus(); document.activeElement?.blur();
}

function togglePause() {
  if (state === "play") show("paused");
  else if (state === "paused") { show("play"); document.activeElement?.blur(); }
}

function finish() {
  if (state !== "play") return;
  const record = score > best;
  if (record) { best = score; try { localStorage.setItem("paper-wrecker-best", String(best)); } catch { /* no saved data here */ } }
  $("#result").textContent = blocks.length ? "Time!" : "Every fold flattened!";
  $("#detail").textContent = `Score ${score}. Broke ${broken} of ${total}.${record ? " New best this visit." : ` Best: ${best}.`}`;
  show("over");
}

const toggleMute = () => { muted = !muted; $("#mute").textContent = muted ? "Sound off" : "Sound on"; $("#mute").blur(); };

// ---- events ----
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  // Stop the page behind the game from scrolling. Outside play, Space still presses a focused button.
  if (/^(arrow|page)|^(home|end)$/.test(k) || (k === " " && (state === "play" || e.target.tagName !== "BUTTON"))) e.preventDefault();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  note(`key ${k === " " ? "Space" : e.key}`);
  if (e.repeat) return;
  if (k === "m") return toggleMute();
  if (k === "p" || k === "escape") return togglePause();
  if (state !== "play") return;
  keys.add(k); steerBy = "keys";
  const move = { 1: "slam", 2: "charge", 3: "spin", 4: "swell", " ": "dash" }[k];
  if (move) use(move);
});
addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === " " && state === "play") e.preventDefault(); // or a focused button is pressed too
  if (k === "2") release();
});

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
// Zoom during a round, anywhere in the frame. On the menus the wheel scrolls the page as usual.
addEventListener("wheel", (e) => {
  if (state !== "play") return;
  e.preventDefault();
  setZoom(e.deltaY < 0 ? 1.08 : 1 / 1.08);
  note(`wheel: zoom ${zoom.toFixed(2)}`);
}, { passive: false });

const two = () => {
  const [a, b] = [...pointers.values()];
  return { gap: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) };
};

canvas.addEventListener("pointerdown", (e) => {
  e.preventDefault(); window.focus();
  try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
  if (e.pointerType === "mouse") {
    mouse = { x: e.clientX, y: e.clientY };
    if (e.button === 2) { spinning = e.clientX; note("right button: drag to turn"); }
    else if (e.button === 0) { steerBy = "mouse"; note("click: slam"); use("slam"); }
    return;
  }
  if (!touchy) { touchy = true; controls(); }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) { stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; steerBy = "touch"; note("touch drag"); }
  else if (pointers.size === 2) { stick = null; pinch = two(); note("two fingers"); }
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse") {
    mouse = { x: e.clientX, y: e.clientY };
    if (spinning !== null && e.buttons & 2) { turn += (e.clientX - spinning) * 0.01; spinning = e.clientX; note("right-drag: turn"); }
    else { steerBy = "mouse"; note("mouse move"); }
    return;
  }
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (stick && stick.id === e.pointerId) { stick.x = e.clientX; stick.y = e.clientY; note("touch drag"); }
  else if (pinch && pointers.size === 2) {
    const now = two();
    setZoom(now.gap / Math.max(1, pinch.gap));
    turn += Math.atan2(Math.sin(now.angle - pinch.angle), Math.cos(now.angle - pinch.angle));
    pinch = now; note("two fingers: turn and zoom");
  }
});
for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, (e) => {
  if (e.pointerType === "mouse") { spinning = null; return; }
  pointers.delete(e.pointerId);
  if (stick && stick.id === e.pointerId) stick = null;
  if (pointers.size < 2) pinch = null;
});

for (const button of document.querySelectorAll("#moves button")) {
  const name = button.dataset.move;
  button.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (e.pointerType !== "mouse" && !touchy) { touchy = true; controls(); }
    try { button.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    note(`button: ${name}`); use(name);
  });
  if (name === "charge") for (const type of ["pointerup", "pointercancel"]) button.addEventListener(type, release);
  // Enter or Space on a focused button arrives as a click with no pointer.
  button.addEventListener("click", (e) => { if (!e.detail) { use(name); release(); } });
}

$("#play").addEventListener("click", begin);
$("#again").addEventListener("click", begin);
$("#restart").addEventListener("click", begin);
$("#resume").addEventListener("click", togglePause);
$("#pause").addEventListener("click", togglePause);
$("#mute").addEventListener("click", toggleMute);
addEventListener("blur", () => { if (state === "play") show("paused"); });
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") show("paused"); });
addEventListener("gamepadconnected", () => note("gamepad connected"));

// ---- loop ----
let last = 0;
function frame(now) {
  // Game time follows the real clock in small steps, so a slow screen doesn't mean slow motion.
  let dt = Math.min(0.25, (now - last) / 1000 || 0);
  last = now;
  padPush = readPad(); // every frame, so its buttons work whatever else is held
  if (state === "play") {
    for (; dt > 0 && state === "play"; dt -= 1 / 60) step(Math.min(dt, 1 / 60));
    hud();
  }
  draw(now);
  requestAnimationFrame(frame);
}
reset(); controls(); show("start");
requestAnimationFrame(frame);
