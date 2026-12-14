// Canvas renderer: rooftop board, overlays, unit cards, turn order, log.
import { COLS, ROWS, TILE, OX, OY, MAP, TERRAIN, OBJECTIVE } from './data.js';
import { alive, reachable, targetsInRange, previewAttack, terrainAt, turnOrder, dist, rangeOf } from './engine.js';

export const BUTTONS = [
  { id: 'ability', x: 792, y: 596, w: 210, h: 44, label: '★ ABILITY' },
  { id: 'end', x: 1018, y: 596, w: 210, h: 44, label: 'END TURN ▸' },
  { id: 'restart', x: 792, y: 650, w: 210, h: 38, label: '↺ Restart (R)' },
  { id: 'help', x: 1018, y: 650, w: 210, h: 38, label: 'How to play (H)' },
];
const F = (s, w = 700) => `${w} ${s}px system-ui, sans-serif`;
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function text(c, s, x, y, size, color, align = 'left', weight = 700) {
  c.font = F(size, weight); c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
  c.fillText(s, x, y);
}
function wrap(c, s, x, y, w, size, color, lh = 19, weight = 600) {
  c.font = F(size, weight); const words = s.split(' '); let line = '', yy = y;
  for (const word of words) {
    if (c.measureText(line + word).width > w && line) { text(c, line, x, yy, size, color, 'left', weight); line = ''; yy += lh; }
    line += word + ' ';
  }
  if (line) text(c, line.trim(), x, yy, size, color, 'left', weight);
  return yy + lh;
}

function drawTerrain(c, x, y, ch) {
  const px = OX + x * TILE, py = OY + y * TILE;
  c.fillStyle = (x + y) % 2 ? '#2e4a3a' : '#33523f'; c.fillRect(px, py, TILE, TILE);
  c.strokeStyle = 'rgba(255,255,255,.13)'; c.strokeRect(px + .5, py + .5, TILE - 1, TILE - 1);
  const cx = px + TILE / 2, cy = py + TILE / 2;
  if (ch === 'H') { // hedge planter: cover
    c.fillStyle = '#6b4a2f'; rr(c, px + 6, py + 40, 60, 24, 5); c.fill();
    c.fillStyle = '#2f9e5f';
    for (const [dx, dy, r] of [[22, 34, 17], [38, 26, 20], [52, 36, 16]]) { c.beginPath(); c.arc(px + dx, py + dy, r, 0, 7); c.fill(); }
    c.fillStyle = '#7ee2a8'; c.beginPath(); c.arc(px + 34, py + 22, 5, 0, 7); c.fill();
  } else if (ch === 'T') { // trellis perch: high ground
    c.strokeStyle = '#c9a86a'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(px + 14, py + 62); c.lineTo(px + 14, py + 12); c.moveTo(px + 58, py + 62); c.lineTo(px + 58, py + 12);
    c.moveTo(px + 10, py + 30); c.lineTo(px + 62, py + 30); c.moveTo(px + 10, py + 50); c.lineTo(px + 62, py + 50); c.stroke(); c.lineWidth = 1;
    c.fillStyle = '#8fe388'; for (const [dx, dy] of [[18, 20], [50, 38], [30, 56]]) { c.beginPath(); c.arc(px + dx, py + dy, 6, 0, 7); c.fill(); }
    text(c, '▲', cx, py + 12, 13, '#ffe9a8', 'center', 900);
  } else if (ch === 'S') { // sun patch
    c.fillStyle = 'rgba(255,205,80,.34)'; c.fillRect(px + 3, py + 3, TILE - 6, TILE - 6);
    c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(cx, cy, 11, 0, 7); c.fill();
    c.strokeStyle = '#ffd23f'; c.lineWidth = 3;
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(cx + Math.cos(a) * 15, cy + Math.sin(a) * 15); c.lineTo(cx + Math.cos(a) * 21, cy + Math.sin(a) * 21); c.stroke(); }
    c.lineWidth = 1;
  } else if (ch === 'F') { // fountain
    c.fillStyle = '#3d7ea6'; rr(c, px + 5, py + 5, 62, 62, 14); c.fill();
    c.fillStyle = '#79c7e8'; c.beginPath(); c.arc(cx, cy, 17, 0, 7); c.fill();
    c.fillStyle = '#e8fbff'; c.beginPath(); c.arc(cx, cy - 4, 6, 0, 7); c.fill();
    text(c, '✚', cx, py + 14, 14, '#bff3ff', 'center', 900);
  } else if (ch === '*') { // thorn bed
    c.strokeStyle = '#b0526b'; c.lineWidth = 4;
    for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(px + 10 + i * 13, py + 62); c.lineTo(px + 16 + i * 13, py + 18); c.stroke(); }
    c.lineWidth = 1; text(c, '✕', cx, py + 14, 13, '#ffb3c2', 'center', 900);
  } else if (ch === ',') { // wet soil
    c.fillStyle = '#4a3826'; rr(c, px + 7, py + 16, 58, 42, 12); c.fill();
    c.strokeStyle = '#6e5638'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(px + 12, py + 28 + i * 12); c.lineTo(px + 60, py + 28 + i * 12); c.stroke(); }
  } else { // plain roof: subtle planter dots
    c.fillStyle = 'rgba(255,255,255,.06)'; c.beginPath(); c.arc(px + 14, py + 14, 3, 0, 7); c.arc(px + 58, py + 56, 3, 0, 7); c.fill();
  }
}

function drawUnit(c, u, g, ui) {
  const px = OX + u.x * TILE, py = OY + u.y * TILE, cx = px + 36, cy = py + 34;
  const spent = u.side === 'player' && u.acted;
  c.globalAlpha = spent ? .45 : 1;
  c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(cx, py + 62, 24, 7, 0, 0, 7); c.fill();
  // distinct silhouettes per class
  c.fillStyle = u.color; c.strokeStyle = u.side === 'player' ? '#eafff2' : '#2b0f14'; c.lineWidth = 3;
  c.beginPath();
  if (u.kind === 'warden') { rr(c, cx - 20, cy - 22, 40, 44, 8); }
  else if (u.kind === 'sprinkler') { c.moveTo(cx, cy - 26); c.lineTo(cx + 22, cy + 20); c.lineTo(cx - 22, cy + 20); c.closePath(); }
  else if (u.kind === 'beekeeper') { c.arc(cx, cy, 23, 0, 7); }
  else if (u.kind === 'pruner') { c.moveTo(cx, cy - 27); c.lineTo(cx + 20, cy); c.lineTo(cx, cy + 27); c.lineTo(cx - 20, cy); c.closePath(); }
  else if (u.kind === 'slug') { c.ellipse(cx, cy + 6, 27, 17, 0, 0, 7); }
  else if (u.kind === 'wasp' || u.kind === 'hornet') { c.ellipse(cx, cy, 17, 25, .5, 0, 7); }
  else { c.arc(cx, cy, 21, 0, 7); }
  c.fill(); c.stroke(); c.lineWidth = 1;
  if (u.kind === 'wasp' || u.kind === 'hornet' || u.kind === 'beekeeper') { // wings / veil
    c.fillStyle = 'rgba(255,255,255,.65)';
    c.beginPath(); c.ellipse(cx - 24, cy - 14, 15, 7, -.6, 0, 7); c.ellipse(cx + 24, cy - 14, 15, 7, .6, 0, 7); c.fill();
  }
  text(c, u.icon, cx, cy + 1, 24, '#14231a', 'center', 900);
  if (g.selected === u) { c.strokeStyle = '#ffe45e'; c.lineWidth = 4; rr(c, px + 3, py + 3, TILE - 6, TILE - 6, 10); c.stroke(); c.lineWidth = 1; }
  // HP bar + name
  c.fillStyle = 'rgba(0,0,0,.55)'; rr(c, px + 6, py + 56, 60, 13, 4); c.fill();
  c.fillStyle = u.hp / u.max > .4 ? '#69e58a' : '#ff5964'; rr(c, px + 8, py + 58, 56 * Math.max(0, u.hp / u.max), 9, 3); c.fill();
  text(c, `${u.hp}`, cx, py + 63, 10, '#fff', 'center', 900);
  text(c, u.name.split(' ')[0].toUpperCase(), cx, py + 10, 10, 'rgba(255,255,255,.92)', 'center', 900);
  if (u.slow) text(c, 'SLOWED', cx, py + 20, 9, '#ffe9a8', 'center', 900);
  if (u.guard) text(c, '🛡', px + 60, py + 14, 14, '#fff', 'center');
  c.globalAlpha = 1;
}

export function draw(c, g, ui) {
  const grad = c.createLinearGradient(0, 0, 0, 720);
  grad.addColorStop(0, '#17293d'); grad.addColorStop(.55, '#1d3a34'); grad.addColorStop(1, '#14261f');
  c.fillStyle = grad; c.fillRect(0, 0, 1280, 720);
  // skyline behind the roof
  c.fillStyle = 'rgba(10,18,30,.8)';
  for (const [x, w, h] of [[0, 90, 70], [110, 60, 46], [760, 80, 60], [1080, 120, 52], [1220, 60, 78]]) c.fillRect(x, 92 - h, w, h);
  c.fillStyle = '#ffe9a8'; for (let i = 0; i < 26; i++) c.fillRect((i * 173) % 1280, 18 + (i * 37) % 56, 3, 4);
  text(c, '🌙 SKYPLOT DEFENDERS', 24, 34, 34, '#f4fff6', 'left', 900);
  text(c, 'Turn-based tactics on the last rooftop garden', 26, 64, 16, '#bfe3cf', 'left', 600);
  text(c, `ROUND ${Math.min(g.round, 8)} / 8`, 744, 32, 24, '#ffe45e', 'right', 900);
  text(c, g.phase === 'player' ? 'YOUR TURN' : 'ENEMY PHASE', 744, 60, 16, g.phase === 'player' ? '#69e58a' : '#ff8b96', 'right', 900);

  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrain(c, x, y, MAP[y][x]);
  // board frame
  c.strokeStyle = '#c9a86a'; c.lineWidth = 4; c.strokeRect(OX - 3, OY - 3, COLS * TILE + 6, ROWS * TILE + 6); c.lineWidth = 1;

  const sel = g.selected;
  if (sel && sel.hp > 0 && g.phase === 'player' && !g.over) {
    if (!sel.moved) for (const t of reachable(g, sel).values()) {
      c.fillStyle = 'rgba(80,180,255,.30)'; rr(c, OX + t.x * TILE + 4, OY + t.y * TILE + 4, TILE - 8, TILE - 8, 9); c.fill();
      c.fillStyle = '#bfe6ff'; c.beginPath(); c.arc(OX + t.x * TILE + 36, OY + t.y * TILE + 36, 6, 0, 7); c.fill();
    }
    for (const t of targetsInRange(g, sel)) {
      const px = OX + t.x * TILE, py = OY + t.y * TILE;
      c.strokeStyle = '#ff5964'; c.lineWidth = 5;
      for (const [dx, dy, sx, sy] of [[4, 4, 1, 1], [68, 4, -1, 1], [4, 68, 1, -1], [68, 68, -1, -1]]) {
        c.beginPath(); c.moveTo(px + dx + sx * 16, py + dy); c.lineTo(px + dx, py + dy); c.lineTo(px + dx, py + dy + sy * 16); c.stroke();
      }
      c.lineWidth = 1;
    }
    if (ui.path?.length > 1) {
      c.strokeStyle = '#ffe45e'; c.lineWidth = 5; c.setLineDash([9, 7]); c.beginPath();
      ui.path.forEach((p, i) => { const px = OX + p.x * TILE + 36, py = OY + p.y * TILE + 36; i ? c.lineTo(px, py) : c.moveTo(px, py); });
      c.stroke(); c.setLineDash([]); c.lineWidth = 1;
    }
  }
  // Moonbloom objective
  {
    const px = OX + g.bloom.x * TILE, py = OY + g.bloom.y * TILE, cx = px + 36, cy = py + 34;
    c.fillStyle = 'rgba(255,240,180,.25)'; c.beginPath(); c.arc(cx, cy, 33, 0, 7); c.fill();
    c.fillStyle = '#f7e8ff';
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; c.beginPath(); c.ellipse(cx + Math.cos(a) * 17, cy + Math.sin(a) * 17, 13, 8, a, 0, 7); c.fill(); }
    c.fillStyle = '#ffe45e'; c.beginPath(); c.arc(cx, cy, 11, 0, 7); c.fill();
    text(c, '🌸 MOONBLOOM', cx, py + 9, 11, '#fff3c4', 'center', 900);
    c.fillStyle = 'rgba(0,0,0,.55)'; rr(c, px + 6, py + 56, 60, 13, 4); c.fill();
    c.fillStyle = '#ffd23f'; rr(c, px + 8, py + 58, 56 * Math.max(0, g.bloom.hp / g.bloom.max), 9, 3); c.fill();
    text(c, `${Math.max(0, g.bloom.hp)}/${g.bloom.max}`, cx, py + 63, 10, '#241a00', 'center', 900);
  }
  // enemy intent arrows
  if (ui.showIntent) for (const e of alive(g, 'enemy')) {
    const preyName = g.intent[e.name]; if (!preyName) continue;
    const prey = preyName === 'Moonbloom' ? g.bloom : g.units.find(u => u.name === preyName);
    if (!prey) continue;
    c.strokeStyle = 'rgba(255,89,100,.85)'; c.lineWidth = 3; c.setLineDash([6, 6]); c.beginPath();
    c.moveTo(OX + e.x * TILE + 36, OY + e.y * TILE + 36); c.lineTo(OX + prey.x * TILE + 36, OY + prey.y * TILE + 36); c.stroke();
    c.setLineDash([]); c.lineWidth = 1;
  }
  for (const u of alive(g)) drawUnit(c, u, g, ui);
  if (ui.cursor) { c.strokeStyle = '#fff'; c.lineWidth = 3; rr(c, OX + ui.cursor.x * TILE + 2, OY + ui.cursor.y * TILE + 2, TILE - 4, TILE - 4, 10); c.stroke(); c.lineWidth = 1; }

  drawPanel(c, g, ui);
  if (g.banner) {
    c.fillStyle = 'rgba(80,10,20,.72)'; rr(c, 180, 330, 420, 64, 14); c.fill();
    text(c, '⚔ ' + g.banner + ' ⚔', 390, 363, 34, '#ffd7db', 'center', 900);
  }
  if (g.over) {
    c.fillStyle = 'rgba(8,16,12,.78)'; rr(c, 130, 250, 520, 220, 20); c.fill();
    c.strokeStyle = g.over === 'win' ? '#69e58a' : '#ff5964'; c.lineWidth = 4; rr(c, 130, 250, 520, 220, 20); c.stroke(); c.lineWidth = 1;
    text(c, g.over === 'win' ? '🌸 VICTORY!' : '🥀 DEFEAT', 390, 305, 52, g.over === 'win' ? '#a9f5bc' : '#ffb3c2', 'center', 900);
    text(c, g.over === 'win' ? 'The Moonbloom opens over the sleeping city.' : 'The pests feast under a bare moon.', 390, 352, 19, '#eafff2', 'center', 600);
    text(c, `Pests defeated ${g.kills}/6   ·   Moonbloom ${Math.max(0, g.bloom.hp)}/${g.bloom.max} HP   ·   Round ${Math.min(g.round, 8)}`, 390, 392, 18, '#ffe9a8', 'center', 800);
    text(c, 'Press R or Restart to defend the roof again', 390, 432, 17, '#bfe3cf', 'center', 700);
  }
  if (ui.help) {
    c.fillStyle = 'rgba(8,16,12,.92)'; rr(c, 240, 120, 800, 480, 20); c.fill();
    text(c, 'HOW TO PLAY', 640, 160, 34, '#ffe45e', 'center', 900);
    const lines = [
      'Click a gardener: blue tiles = MOVE range, red brackets = ATTACK range.',
      'Hover a pest to preview damage, hit chance, and why. Click to strike.',
      'Each gardener moves once and acts once per round. Tab cycles, E ends turn.',
      'Hedge = cover (-20% to be hit). Trellis = high ground (+1 range).',
      'Sun patch +2 damage. Fountain heals neighbours. Thorns hurt. Soil slows.',
      'Abilities combine: slow with honey, splash with rain, whirl with shears,',
      'then hold the line with Shield Wall while the Moonbloom blooms.',
      'Win: defeat all 6 pests by the end of Round 8. Lose: Moonbloom or party falls.',
    ];
    lines.forEach((l, i) => text(c, l, 640, 215 + i * 42, 20, '#eafff2', 'center', 600));
    text(c, 'Press H or click to close', 640, 565, 17, '#bfe3cf', 'center', 700);
  }
}

function drawPanel(c, g, ui) {
  const X = 768, W = 488;
  c.fillStyle = 'rgba(10,22,17,.88)'; rr(c, X, 84, W, 500, 16); c.fill();
  c.strokeStyle = 'rgba(201,168,106,.6)'; rr(c, X, 84, W, 500, 16); c.stroke();
  text(c, '🎯 OBJECTIVE', X + 20, 108, 17, '#ffe45e', 'left', 900);
  wrap(c, OBJECTIVE, X + 20, 132, W - 40, 16, '#eafff2', 21);
  // turn order strip
  text(c, 'TURN ORDER (speed)', X + 20, 182, 14, '#9fd8b4', 'left', 900);
  turnOrder(g).forEach((u, i) => {
    const x = X + 20 + i * 45, y = 196;
    c.fillStyle = u.color; c.beginPath(); c.arc(x + 18, y + 18, 17, 0, 7); c.fill();
    if (g.selected === u) { c.strokeStyle = '#ffe45e'; c.lineWidth = 3; c.beginPath(); c.arc(x + 18, y + 18, 20, 0, 7); c.stroke(); c.lineWidth = 1; }
    text(c, u.icon, x + 18, y + 19, 16, '#14231a', 'center', 900);
    text(c, `${u.speed}`, x + 18, y + 46, 11, u.side === 'player' ? '#69e58a' : '#ff8b96', 'center', 900);
  });
  // selected / hovered card
  const u = ui.hoverUnit || g.selected;
  let y = 268;
  if (u) {
    c.fillStyle = 'rgba(255,255,255,.07)'; rr(c, X + 16, y - 18, W - 32, 118, 12); c.fill();
    c.fillStyle = u.color; c.beginPath(); c.arc(X + 48, y + 22, 24, 0, 7); c.fill();
    text(c, u.icon, X + 48, y + 23, 24, '#14231a', 'center', 900);
    text(c, u.name, X + 84, y + 8, 24, '#fff', 'left', 900);
    text(c, u.side === 'player' ? 'GARDENER' : 'PEST', X + W - 28, y + 8, 13, u.side === 'player' ? '#69e58a' : '#ff8b96', 'right', 900);
    text(c, `HP ${Math.max(0, u.hp)}/${u.max}   MOVE ${u.move}${u.slow ? ' (slowed)' : ''}   RANGE ${u.rMin}–${rangeOf(u)}   DMG ${u.dmg}   SPD ${u.speed}`, X + 84, y + 36, 16, '#ffe9a8', 'left', 800);
    const t = terrainAt(u.x, u.y);
    text(c, `On ${t.name}: ${t.note}`, X + 28, y + 64, 15, '#bfe3cf', 'left', 600);
    if (u.side === 'player') text(c, `★ ${u.ability}${u.cd ? ` (ready in ${u.cd})` : ' READY'} — ${u.abilityNote}`, X + 28, y + 86, 15, '#ffd7ec', 'left', 700);
    else text(c, u.trait + (g.intent[u.name] ? `  ·  Intent: ${g.intent[u.name]}` : ''), X + 28, y + 86, 15, '#ffc9ce', 'left', 600);
    y += 118;
  } else {
    text(c, 'Click a gardener to see move + attack ranges.', X + 20, y + 20, 17, '#bfe3cf', 'left', 600);
    y += 60;
  }
  // attack preview
  const sel = g.selected, hov = ui.hoverUnit;
  if (sel && hov && hov.side === 'enemy' && targetsInRange(g, sel).includes(hov)) {
    const p = previewAttack(g, sel, hov);
    c.fillStyle = 'rgba(120,20,32,.85)'; rr(c, X + 16, y - 6, W - 32, 62, 12); c.fill();
    text(c, `⚔ PREVIEW: ${sel.name} → ${hov.name}`, X + 28, y + 12, 17, '#ffd7db', 'left', 900);
    text(c, `${p.dmg} damage · ${p.hit}% to hit${p.reasons.length ? ' · ' + p.reasons.join(' · ') : ' · clear shot'}`, X + 28, y + 38, 16, '#fff', 'left', 700);
    y += 66;
  } else if (sel && !sel.acted) {
    text(c, sel.moved ? 'Click a red-bracketed pest, or use ★ ABILITY.' : 'Blue = move · red brackets = attack · hover = preview', X + 20, y + 8, 15, '#9fd8b4', 'left', 600);
    y += 34;
  }
  // terrain legend
  text(c, 'TERRAIN', X + 20, y + 6, 13, '#9fd8b4', 'left', 900);
  const legend = [['H', 'Hedge cover'], ['T', 'Trellis +range'], ['S', 'Sun +2 dmg'], ['F', 'Fountain heal'], ['*', 'Thorns -2'], [',', 'Soil slow']];
  legend.forEach(([ch, label], i) => {
    const lx = X + 20 + (i % 3) * 156, ly = y + 26 + Math.floor(i / 3) * 24;
    text(c, `${ch === ',' ? '≋' : ch === '*' ? '✕' : ch} ${label}`, lx, ly, 13, '#d8f3e2', 'left', 700);
  });
  y += 82;
  // log
  text(c, 'BATTLE LOG', X + 20, y, 13, '#9fd8b4', 'left', 900);
  g.log.slice(-4).forEach((line, i) => wrap(c, '• ' + line, X + 20, y + 20 + i * 21, W - 40, 14, i === 3 ? '#fff' : '#a9c8b4', 17, 600));
  // buttons
  for (const b of BUTTONS) {
    const active = b.id === 'ability' && g.mode === 'ability';
    c.fillStyle = b.id === 'end' ? '#2f9e5f' : active ? '#b0526b' : 'rgba(255,255,255,.12)';
    rr(c, b.x, b.y, b.w, b.h, 12); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.35)'; rr(c, b.x, b.y, b.w, b.h, 12); c.stroke();
    const label = b.id === 'ability' && sel ? `★ ${sel.ability.toUpperCase()}` : b.label;
    text(c, label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.h > 40 ? 18 : 15, '#fff', 'center', 900);
  }
  text(c, 'Mouse: select / move / attack · Arrows+Enter · Tab cycle · E end turn', X + 20, 706, 13, '#7fae90', 'left', 600);
}
