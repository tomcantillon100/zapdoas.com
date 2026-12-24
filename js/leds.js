// leds.js
// The 5 by 5 light patterns. "#" is a light that is on.

const read = (rows) => rows.split(' ').flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0)));

export const DIGITS = [
  '.###. #...# #...# #...# .###.',
  '..#.. .##.. ..#.. ..#.. .###.',
  '####. ....# .###. #.... #####',
  '####. ....# .###. ....# ####.',
  '#..#. #..#. ##### ...#. ...#.',
  '##### #.... ####. ....# ####.',
  '.###. #.... ####. #...# .###.',
  '##### ....# ...#. ..#.. ..#..',
  '.###. #...# .###. #...# .###.',
  '.###. #...# .#### ....# .###.',
].map(read);

export const ICONS = {
  heart: read('.#.#. ##### ##### .###. ..#..'),
  tick:  read('..... ....# ...#. #.#.. .#...'),
  x: read('#...# .#.#. ..#.. .#.#. #...#'),
  y: read('#...# .#.#. ..#.. ..#.. ..#..'),
  z: read('##### ...#. ..#.. .#... #####'),
  blank: read('..... ..... ..... ..... .....'),
  all:   read('##### ##### ##### ##### #####'),
};

// Narrow digits, so two of them fit side by side (used above 9 reps).
const SLIM = [
  '### #.# #.# #.# ###', '.#. ##. .#. .#. ###', '### ..# ### #.. ###', '### ..# ### ..# ###',
  '#.# #.# ### ..# ..#', '### #.. ### ..# ###', '### #.. ### #.# ###', '### ..# .#. .#. .#.',
  '### #.# ### #.# ###', '### #.# ### ..# ###',
];

// Lights for any whole number: { cols, cells }, always 5 rows tall.
export function numberCells(n) {
  if (n < 10) return { cols: 5, cells: DIGITS[n] };
  const parts = String(n).split('').map((d) => SLIM[+d].split(' '));
  const rows = [0, 1, 2, 3, 4].map((r) => parts.map((p) => p[r]).join('.'));
  return { cols: rows[0].length, cells: rows.flatMap((r) => [...r].map((c) => (c === '#' ? 1 : 0))) };
}
