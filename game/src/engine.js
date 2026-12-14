// Rules engine: movement, combat preview, abilities, enemy AI, win and lose.
import { COLS, ROWS, MAP, TERRAIN, BLOOM, freshUnits } from './data.js';

export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const terrainAt = (x, y) => TERRAIN[MAP[y][x]];
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

export function createGame(seed = 7) {
  let s = seed >>> 0 || 7;
  const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  return {
    units: freshUnits(), bloom: { ...BLOOM }, round: 1, phase: 'player',
    selected: null, mode: 'move', log: ['Round 1: your gardeners act first. Click a gardener!'],
    over: null, kills: 0, rng, banner: '', intent: {},
  };
}
export const alive = (g, side) => g.units.filter(u => u.hp > 0 && (!side || u.side === side));
export const unitAt = (g, x, y) => alive(g).find(u => u.x === x && u.y === y);
export const turnOrder = g => alive(g).slice().sort((a, b) => b.speed - a.speed || a.name.localeCompare(b.name));

// Dijkstra over terrain costs; occupied tiles block, fountains and the bloom are walls.
export function reachable(g, u) {
  const budget = Math.max(1, u.move - (u.slow ? 2 : 0));
  const best = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, from: null }]]);
  const queue = [...best.values()];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const t = terrainAt(x, y);
      if (t.fountain || (x === g.bloom.x && y === g.bloom.y)) continue;
      const occ = unitAt(g, x, y);
      if (occ && occ !== u) continue;
      const cost = cur.cost + (u.fly ? 1 : t.cost);
      if (cost > budget) continue;
      const old = best.get(key(x, y));
      if (!old || cost < old.cost) { const n = { x, y, cost, from: cur }; best.set(key(x, y), n); queue.push(n); }
    }
  }
  best.delete(key(u.x, u.y));
  return best;
}
export function pathTo(reach, x, y) {
  const path = []; let n = reach.get(key(x, y));
  while (n) { path.unshift({ x: n.x, y: n.y }); n = n.from; }
  return path;
}
export const rangeOf = u => u.rMax + (terrainAt(u.x, u.y).high ? 1 : 0);
export function targetsInRange(g, u, from = u) {
  const rMax = u.rMax + (terrainAt(from.x, from.y).high ? 1 : 0);
  return alive(g, u.side === 'player' ? 'enemy' : 'player')
    .filter(t => { const d = dist(from, t); return d >= u.rMin && d <= rMax; });
}

// The preview the player sees before committing: damage, hit chance, and WHY.
export function previewAttack(g, u, t) {
  const reasons = [];
  let dmg = u.dmg, hit = 90;
  if (terrainAt(u.x, u.y).sun) { dmg += 2; reasons.push('Sun patch +2 dmg'); }
  if (terrainAt(u.x, u.y).high) { hit += 10; reasons.push('High ground +10% hit'); }
  if (terrainAt(t.x, t.y).cover) { hit -= 20; reasons.push('Hedge cover -20% hit'); }
  if (t.kind === 'slug') { dmg = Math.max(1, dmg - 2); reasons.push('Slug armour -2 dmg'); }
  if (t.guard) { dmg = Math.ceil(dmg / 2); reasons.push('Shield Wall halves dmg'); }
  return { dmg, hit: Math.max(35, Math.min(100, hit)), reasons };
}
function strike(g, u, t, fixed) {
  const p = fixed ? { dmg: fixed, hit: 100, reasons: [] } : previewAttack(g, u, t);
  if (g.rng() * 100 > p.hit) { g.log.push(`${u.name} missed ${t.name} (${p.hit}% to hit${p.reasons.length ? ': ' + p.reasons.join(', ') : ''}).`); return 'miss'; }
  t.hp -= p.dmg;
  g.log.push(`${u.name} hits ${t.name} for ${p.dmg}${t.hp <= 0 ? ' — defeated!' : ` (${Math.max(0, t.hp)}/${t.max} HP)`}.`);
  if (t.hp <= 0 && t.side === 'enemy') g.kills++;
  return 'hit';
}
export function doMove(g, u, x, y) {
  u.x = x; u.y = y; u.moved = true;
  g.log.push(`${u.name} moves to ${terrainAt(x, y).name.toLowerCase()}.`);
}
export function doAttack(g, u, t) { strike(g, u, t); u.acted = true; u.moved = true; checkEnd(g); }

export function doAbility(g, u, t) {
  if (u.cd > 0 || u.acted) return false;
  if (u.kind === 'warden') { u.guard = 1; g.log.push('Moss Warden raises Shield Wall: half damage taken.'); }
  else if (u.kind === 'pruner') {
    const near = alive(g, 'enemy').filter(e => dist(u, e) === 1);
    if (!near.length) { g.log.push('Shears Whirl needs an adjacent pest.'); return false; }
    near.forEach(e => strike(g, u, e, 4));
  } else {
    if (!t || !targetsInRange(g, u).includes(t)) return false;
    if (u.kind === 'sprinkler') { strike(g, u, t, 3); alive(g, 'enemy').filter(e => e !== t && dist(e, t) === 1).forEach(e => strike(g, u, e, 3)); g.log.push('Rain Arc splashes the neighbours!'); }
    if (u.kind === 'beekeeper') { strike(g, u, t, 2); if (t.hp > 0) { t.slow = 1; g.log.push(`${t.name} is honey-slowed: move -2.`); } }
  }
  u.cd = 3; u.acted = true; u.moved = true; checkEnd(g); return true;
}

function endOfTurnTerrain(g, u) {
  if (u.hp <= 0) return;
  if (terrainAt(u.x, u.y).thorn) { u.hp -= 2; g.log.push(`${u.name} ends on thorns: -2 HP.`); }
  const nearFountain = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) => inBoard(u.x+dx, u.y+dy) && terrainAt(u.x+dx, u.y+dy).fountain);
  if (nearFountain && u.side === 'player' && u.hp > 0) { u.hp = Math.min(u.max, u.hp + 3); g.log.push(`${u.name} drinks from the fountain: +3 HP.`); }
}

// Enemy AI: each pest picks a target (bloom or gardener), walks its best
// reachable tile toward it, and strikes if in range. Intent is shown first.
export function enemyIntent(g, e) {
  const gardeners = alive(g, 'player');
  const prey = (e.kind === 'aphid' || e.kind === 'slug' || e.kind === 'mite') ? g.bloom
    : gardeners.slice().sort((a, b) => dist(e, a) - dist(e, b))[0];
  return prey;
}
export function runEnemyPhase(g) {
  g.phase = 'enemy'; g.banner = 'ENEMY PHASE';
  for (const e of turnOrder(g).filter(u => u.side === 'enemy')) {
    if (e.hp <= 0 || g.over) continue;
    const prey = enemyIntent(g, e);
    if (!prey) break;
    g.intent[e.name] = prey.name;
    const inRange = t => { const d = dist(e, t); return d >= e.rMin && d <= e.rMax; };
    if (!inRange(prey)) {
      const spots = [...reachable(g, e).values()];
      spots.sort((a, b) => dist(a, prey) - dist(b, prey) || a.cost - b.cost);
      const spot = spots.find(s => dist(s, prey) < dist(e, prey)) || spots[0];
      if (spot) { e.x = spot.x; e.y = spot.y; }
    }
    if (inRange(prey)) {
      if (prey === g.bloom) { g.bloom.hp -= e.dmg; g.log.push(`${e.name} gnaws the Moonbloom for ${e.dmg} (${Math.max(0, g.bloom.hp)}/${g.bloom.max})!`); }
      else strike(g, e, prey);
    } else g.log.push(`${e.name} scuttles toward the ${prey.name}.`);
    endOfTurnTerrain(g, e);
    checkEnd(g);
  }
  if (g.over) return;
  g.round++;
  for (const u of alive(g)) { u.acted = false; u.moved = false; if (u.cd > 0) u.cd--; if (u.side === 'player') u.guard = 0; }
  alive(g, 'player').forEach(u => endOfTurnTerrain(g, u));
  alive(g, 'enemy').forEach(e => { e.slow = 0; });
  g.phase = 'player'; g.banner = '';
  g.log.push(`Round ${g.round}: gardeners to act.`);
  if (g.round > 8) { g.over = 'lose'; g.log.push('Dawn breaks with pests still feeding. The garden falls.'); }
  checkEnd(g);
}
export function checkEnd(g) {
  if (g.over) return;
  if (!alive(g, 'enemy').length) { g.over = 'win'; g.log.push('Every pest defeated. The Moonbloom opens!'); }
  else if (g.bloom.hp <= 0) { g.over = 'lose'; g.log.push('The Moonbloom has been eaten bare.'); }
  else if (!alive(g, 'player').length) { g.over = 'lose'; g.log.push('All gardeners are down.'); }
}
