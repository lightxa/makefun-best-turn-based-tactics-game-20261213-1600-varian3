// Skyplot Defenders: the rooftop, its terrain, and every gardener and pest.
export const COLS = 10, ROWS = 8, TILE = 72, OX = 24, OY = 92;

export const TERRAIN = {
  '.': { name: 'Roof tiles', cost: 1, note: 'Open ground' },
  'H': { name: 'Hedge planter', cost: 2, cover: 20, note: 'COVER: attackers -20% to hit' },
  'T': { name: 'Trellis perch', cost: 1, high: true, note: 'HIGH GROUND: +1 range, +10% to hit' },
  'S': { name: 'Sun patch', cost: 1, sun: true, note: 'SUNLIT: +2 damage dealt' },
  'F': { name: 'Fountain', cost: 99, fountain: true, note: 'Impassable. Adjacent allies heal 3' },
  '*': { name: 'Thorn bed', cost: 1, thorn: true, note: 'HAZARD: end turn here, take 2' },
  ',': { name: 'Wet soil', cost: 2, note: 'SLOW: costs 2 movement' },
};
export const MAP = [
  '....TT....',
  '.H..~~..H.',
  '..S....S..',
  '.H..FF..H.',
  '....**....',
  '..,,..,,..',
  '.H..TT..H.',
  '....SS....',
].map(r => r.replaceAll('~', '.'));

export const BLOOM = { x: 4, y: 4, hp: 24, max: 24, name: 'Moonbloom' };

const P = (kind, name, x, y, hp, move, rMin, rMax, dmg, speed, icon, color, ability, abilityNote) =>
  ({ kind, name, side: 'player', x, y, hp, max: hp, move, rMin, rMax, dmg, speed, icon, color, ability, abilityNote, acted: false, moved: false, cd: 0, slow: 0, guard: 0 });
const E = (kind, name, x, y, hp, move, rMin, rMax, dmg, speed, icon, color, trait) =>
  ({ kind, name, side: 'enemy', x, y, hp, max: hp, move, rMin, rMax, dmg, speed, icon, color, trait, acted: false, moved: false, cd: 0, slow: 0, guard: 0, fly: kind === 'wasp' || kind === 'hornet' });

export function freshUnits() {
  return [
    P('warden', 'Moss Warden', 3, 6, 22, 4, 1, 1, 7, 5, 'W', '#57c785', 'Shield Wall', 'Guard: take half damage until next round'),
    P('sprinkler', 'Sprinkler Sage', 6, 6, 15, 3, 2, 3, 5, 6, 'S', '#4db8e8', 'Rain Arc', 'Splash: hit target and neighbours for 3'),
    P('beekeeper', 'Beekeeper', 2, 7, 14, 3, 2, 3, 4, 7, 'B', '#f2c94c', 'Honey Trap', 'Deal 2 and SLOW: enemy move -2 next turn'),
    P('pruner', 'Pruner', 7, 7, 17, 5, 1, 1, 6, 9, 'P', '#e88bb0', 'Shears Whirl', 'Hit every adjacent enemy for 4'),
    E('aphid', 'Aphid', 2, 1, 9, 4, 1, 1, 4, 8, 'a', '#9be15d', 'Fast nibbler: hunts the Moonbloom'),
    E('mite', 'Mite', 7, 1, 8, 4, 1, 2, 3, 7, 'm', '#c9a0e8', 'Spits from range 2'),
    E('wasp', 'Wasp', 4, 0, 11, 5, 1, 1, 5, 10, 'w', '#ffd23f', 'Flies: ignores terrain cost'),
    E('slug', 'Slug', 5, 2, 20, 2, 1, 1, 6, 3, 's', '#7fd1c0', 'Armoured: takes 2 less damage'),
    E('beetle', 'Beetle', 8, 2, 16, 3, 1, 1, 6, 4, 'b', '#e07a5f', 'Charges the nearest gardener'),
    E('hornet', 'Hornet Matriarch', 6, 0, 18, 4, 1, 2, 6, 6, 'H', '#ff5964', 'Boss: stings from range 2'),
  ];
}
export const OBJECTIVE = 'Defeat all 6 pests before Round 8 ends. Keep the Moonbloom alive!';
