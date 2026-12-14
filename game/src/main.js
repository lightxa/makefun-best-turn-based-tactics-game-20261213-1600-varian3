// Input, game loop, sound blips, and deterministic screenshot scenes.
import { TILE, OX, OY, COLS, ROWS } from './data.js';
import { createGame, unitAt, reachable, pathTo, targetsInRange, doMove, doAttack, doAbility, runEnemyPhase, alive, key } from './engine.js';
import { draw, BUTTONS } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
let g = createGame(Number(params.get('seed')) || 7);
const ui = { hoverUnit: null, path: null, cursor: null, help: false, showIntent: false };
let audio = null;
function blip(freq, dur = .09) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), gain = audio.createGain();
    o.frequency.value = freq; o.type = 'triangle';
    gain.gain.setValueAtTime(.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + dur);
    o.connect(gain).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch { /* sound is optional */ }
}
const byKind = kind => g.units.find(u => u.kind === kind);
function select(u) { g.selected = u; g.mode = 'move'; ui.path = null; if (u) blip(660, .05); render(); }
function render() { draw(ctx, g, ui); document.getElementById('status').textContent = g.log[g.log.length - 1] || ''; }

function tileFromEvent(ev) {
  const r = canvas.getBoundingClientRect();
  const x = (ev.clientX - r.left) * 1280 / r.width, y = (ev.clientY - r.top) * 720 / r.height;
  return { px: x, py: y, tx: Math.floor((x - OX) / TILE), ty: Math.floor((y - OY) / TILE) };
}
function pressTile(tx, ty) {
  if (g.over || g.phase !== 'player') return;
  const clicked = unitAt(g, tx, ty), sel = g.selected;
  if (clicked?.side === 'player' && !clicked.acted) return select(clicked);
  if (!sel || sel.acted) { if (clicked) { ui.hoverUnit = clicked; render(); } return; }
  if (clicked?.side === 'enemy' && targetsInRange(g, sel).includes(clicked)) {
    if (g.mode === 'ability') { if (doAbility(g, sel, clicked)) blip(880, .16); }
    else { doAttack(g, sel, clicked); blip(clicked.hp > 0 ? 220 : 120, .18); }
    g.mode = 'move'; advanceSelection(); return render();
  }
  if (!sel.moved && reachable(g, sel).has(key(tx, ty))) {
    doMove(g, sel, tx, ty); blip(440, .07); ui.path = null; return render();
  }
  if (clicked) { ui.hoverUnit = clicked; render(); }
}
function advanceSelection() {
  const next = alive(g, 'player').find(u => !u.acted);
  g.selected = next || null;
  if (!next && !g.over) g.log.push('All gardeners have acted — press END TURN.');
}
function endTurn() {
  if (g.over || g.phase !== 'player') return;
  ui.showIntent = true; g.banner = 'ENEMY PHASE'; render();
  setTimeout(() => {
    runEnemyPhase(g); blip(180, .2);
    g.selected = alive(g, 'player').find(u => !u.acted) || null;
    render();
    setTimeout(() => { ui.showIntent = false; render(); }, 2600);
  }, 650);
}
function pressButton(id) {
  if (id === 'restart') { g = createGame(7); ui.help = false; ui.showIntent = false; select(byKind('pruner')); }
  else if (id === 'help') { ui.help = !ui.help; render(); }
  else if (id === 'end') endTurn();
  else if (id === 'ability' && g.selected && !g.selected.acted) {
    const u = g.selected;
    if (u.kind === 'warden' || u.kind === 'pruner') { if (doAbility(g, u)) { blip(880, .16); advanceSelection(); } render(); }
    else { g.mode = g.mode === 'ability' ? 'move' : 'ability'; g.log.push(`${u.ability}: click a red-bracketed pest.`); render(); }
  }
}
canvas.addEventListener('pointermove', ev => {
  const { tx, ty } = tileFromEvent(ev);
  ui.cursor = (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS) ? { x: tx, y: ty } : null;
  ui.hoverUnit = ui.cursor ? unitAt(g, tx, ty) : null;
  const sel = g.selected;
  ui.path = sel && !sel.moved && ui.cursor ? pathTo(reachable(g, sel), tx, ty) : null;
  render();
});
canvas.addEventListener('pointerdown', ev => {
  const { px, py, tx, ty } = tileFromEvent(ev);
  if (ui.help) { ui.help = false; return render(); }
  const b = BUTTONS.find(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  if (b) return pressButton(b.id);
  if (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS) pressTile(tx, ty);
});
window.addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (k === 'r') return pressButton('restart');
  if (k === 'h') return pressButton('help');
  if (k === 'e') return endTurn();
  if (k === 'tab') {
    ev.preventDefault();
    const ready = alive(g, 'player').filter(u => !u.acted);
    const i = ready.indexOf(g.selected);
    if (ready.length) select(ready[(i + 1) % ready.length]);
    return;
  }
  ui.cursor ||= g.selected ? { x: g.selected.x, y: g.selected.y } : { x: 0, y: 0 };
  if (k === 'arrowleft') ui.cursor.x = Math.max(0, ui.cursor.x - 1);
  else if (k === 'arrowright') ui.cursor.x = Math.min(COLS - 1, ui.cursor.x + 1);
  else if (k === 'arrowup') ui.cursor.y = Math.max(0, ui.cursor.y - 1);
  else if (k === 'arrowdown') ui.cursor.y = Math.min(ROWS - 1, ui.cursor.y + 1);
  else if (k === 'enter' || k === ' ') { ev.preventDefault(); return pressTile(ui.cursor.x, ui.cursor.y); }
  else return;
  ev.preventDefault();
  ui.hoverUnit = unitAt(g, ui.cursor.x, ui.cursor.y);
  render();
});

// Screenshot scenes: real game states, staged deterministically for the dossier.
function stageShot(name) {
  if (name === 'start') { // cover: ranges, move tiles and attack preview at once
    const sage = byKind('sprinkler'); sage.x = 5; sage.y = 5;
    select(sage);
    ui.hoverUnit = byKind('slug'); ui.cursor = { x: 5, y: 2 };
    ui.path = pathTo(reachable(g, sage), 5, 3);
    g.log = ['Round 1: Sprinkler Sage lines up the Slug.', 'Blue = move · red brackets = attack range · hover = preview.'];
  } else if (name === 'play') { // mid-battle: damage, slow, intent, log
    g.round = 3;
    Object.assign(byKind('warden'), { x: 4, y: 5, hp: 15 });
    Object.assign(byKind('pruner'), { x: 6, y: 4, hp: 12 });
    Object.assign(byKind('beekeeper'), { x: 3, y: 6, hp: 11 });
    Object.assign(byKind('aphid'), { x: 3, y: 3, hp: 4, slow: 1 });
    Object.assign(byKind('beetle'), { x: 7, y: 4, hp: 9 });
    Object.assign(byKind('hornet'), { x: 6, y: 2, hp: 13 });
    byKind('mite').hp = 0; byKind('wasp').hp = 0; g.kills = 2; g.bloom.hp = 13;
    g.intent = { Aphid: 'Moonbloom', Slug: 'Moonbloom', Beetle: 'Pruner', 'Hornet Matriarch': 'Sprinkler Sage' };
    ui.showIntent = true;
    select(byKind('pruner'));
    ui.hoverUnit = byKind('beetle'); ui.cursor = { x: 7, y: 4 };
    g.log = ['Beekeeper honey-slows the Aphid: move -2.', 'Hornet Matriarch stings Sprinkler Sage for 6.', 'Round 3: Pruner can whirl two adjacent pests!'];
  } else if (name === 'enemy') {
    g.round = 2; g.phase = 'enemy'; g.banner = 'ENEMY PHASE';
    Object.assign(byKind('wasp'), { x: 4, y: 2 });
    Object.assign(byKind('aphid'), { x: 3, y: 2 });
    g.intent = { Aphid: 'Moonbloom', Wasp: 'Beekeeper', Slug: 'Moonbloom', Beetle: 'Pruner', Mite: 'Moonbloom', 'Hornet Matriarch': 'Sprinkler Sage' };
    ui.showIntent = true; g.selected = null;
    g.log = ['Enemy intent arrows show every pest target.', 'Aphid and Slug hunt the Moonbloom. Hold the hedge line!'];
  } else if (name === 'end') {
    g.round = 6; g.kills = 6; g.bloom.hp = 9;
    alive(g, 'enemy').forEach(e => e.hp = 0);
    Object.assign(byKind('warden'), { x: 4, y: 5, hp: 9 });
    Object.assign(byKind('pruner'), { x: 6, y: 4, hp: 7 });
    g.over = 'win'; g.selected = null;
    g.log = ['Pruner defeats the Hornet Matriarch — defeated!', 'Every pest defeated. The Moonbloom opens!'];
  }
  render();
}
const shot = params.get('shot');
if (shot) stageShot(shot); else select(byKind('pruner'));
render();
