/* Factory Flow — level configuration
 * All solution masks are the canonical solved orientation for each tile.
 * scrambleClicks = number of clockwise clicks needed to reach the solution.
 * par = sum of scrambleClicks, and is asserted by the test harness.
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});
  const N = 1, E = 2, S = 4, W = 8;

  function pipe(r, c, pipeType, solutionMask, scrambleClicks) {
    return { r, c, pipeType, solutionMask, scrambleClicks };
  }

  function machine(id, label, icon, order, r, c, mask) {
    return { id, label, icon, order, r, c, mask };
  }

  const LEVELS = [
    {
      id: 1,
      name: 'First Production',
      tagline: 'Wake up the line and connect the very first batch.',
      story: 'A tiny jam line needs its first pipe run. Rotate the pipes and get the raw crate to the packing table.',
      size: 5,
      par: 4,
      moveLimit: null,
      start: { r: 2, c: 0, mask: E },
      finish: { r: 2, c: 3, mask: S },
      machines: [],
      blocked: [],
      pipes: [
        pipe(2, 1, 'elbow', 12, 1),
        pipe(3, 1, 'elbow', 3, 1),
        pipe(3, 2, 'straight', 10, 1),
        pipe(3, 3, 'elbow', 9, 1)
      ]
    },
    {
      id: 2,
      name: 'Fruit Juice Factory',
      tagline: 'Squeeze the good stuff through the juicer.',
      story: 'Fresh fruit is waiting at the loading bay. Guide it through the Juicer and out to the juice counter.',
      size: 6,
      par: 10,
      moveLimit: null,
      start: { r: 0, c: 0, mask: E },
      finish: { r: 5, c: 5, mask: W },
      machines: [machine('juicer', 'Juicer', 'juice', 1, 2, 2, 5)],
      blocked: [],
      pipes: [
        pipe(0, 1, 'elbow', 12, 1),
        pipe(1, 1, 'elbow', 3, 1),
        pipe(1, 2, 'elbow', 12, 2),
        pipe(3, 2, 'elbow', 3, 1),
        pipe(3, 3, 'elbow', 12, 1),
        pipe(4, 3, 'elbow', 3, 2),
        pipe(4, 4, 'elbow', 12, 1),
        pipe(5, 4, 'elbow', 3, 1)
      ]
    },
    {
      id: 3,
      name: 'Multiple Machines',
      tagline: 'Wash first, fill second. Order matters!',
      story: 'The washer and filler are both offline. Rebuild the line and make sure every crate visits them in the right order.',
      size: 7,
      par: 11,
      moveLimit: null,
      start: { r: 0, c: 0, mask: E },
      finish: { r: 6, c: 5, mask: W },
      machines: [
        machine('washer', 'Washer', 'wash', 1, 2, 2, 5),
        machine('filler', 'Filler', 'fill', 2, 5, 4, 5)
      ],
      blocked: [],
      pipes: [
        pipe(0, 1, 'elbow', 12, 1),
        pipe(1, 1, 'elbow', 3, 1),
        pipe(1, 2, 'elbow', 12, 2),
        pipe(3, 2, 'elbow', 3, 1),
        pipe(3, 3, 'elbow', 12, 1),
        pipe(4, 3, 'elbow', 3, 2),
        pipe(4, 4, 'elbow', 12, 1),
        pipe(6, 4, 'elbow', 3, 2)
      ]
    },
    {
      id: 4,
      name: 'Broken Conveyor',
      tagline: 'Dodge the debris and close the cooling loop.',
      story: 'A conveyor has collapsed and a pressure bypass is open. Route around the blockers and seal every pipe end.',
      size: 7,
      par: 13,
      moveLimit: null,
      start: { r: 0, c: 0, mask: E },
      finish: { r: 6, c: 4, mask: E },
      machines: [
        machine('grinder', 'Grinder', 'grind', 1, 2, 3, 5),
        machine('packer', 'Packer', 'pack', 2, 5, 5, 5)
      ],
      blocked: [
        { r: 2, c: 2 },
        { r: 5, c: 0 },
        { r: 5, c: 1 },
        { r: 5, c: 2 }
      ],
      pipes: [
        pipe(0, 1, 'straight', 10, 1),
        pipe(0, 2, 'elbow', 12, 2),
        pipe(1, 2, 'elbow', 3, 1),
        pipe(1, 3, 'elbow', 12, 1),
        pipe(3, 3, 'tee', 7, 2),
        pipe(4, 3, 'elbow', 3, 1),
        pipe(3, 4, 'elbow', 12, 1),
        pipe(4, 4, 'tee', 11, 2),
        pipe(4, 5, 'elbow', 12, 1),
        pipe(6, 5, 'elbow', 9, 1)
      ]
    },
    {
      id: 5,
      name: 'Limited Moves',
      tagline: 'Every twist counts. Finish before the shift ends.',
      story: 'The blender and bottler are online, but the maintenance window is closing. Solve the line before you run out of moves.',
      size: 7,
      par: 17,
      moveLimit: 23,
      start: { r: 1, c: 0, mask: E },
      finish: { r: 6, c: 3, mask: E },
      machines: [
        machine('blender', 'Blender', 'blend', 1, 1, 3, 10),
        machine('bottler', 'Bottler', 'bottle', 2, 5, 4, 5)
      ],
      blocked: [],
      pipes: [
        pipe(1, 1, 'straight', 10, 1),
        pipe(1, 2, 'straight', 10, 1),
        pipe(1, 4, 'straight', 10, 1),
        pipe(1, 5, 'elbow', 12, 1),
        pipe(2, 5, 'elbow', 9, 2),
        pipe(2, 4, 'tee', 14, 2),
        pipe(2, 3, 'elbow', 6, 1),
        pipe(3, 4, 'elbow', 9, 2),
        pipe(3, 3, 'tee', 7, 1),
        pipe(4, 3, 'elbow', 3, 1),
        pipe(4, 4, 'elbow', 12, 2),
        pipe(6, 4, 'elbow', 9, 2)
      ]
    },
    {
      id: 6,
      name: 'Master Factory',
      tagline: 'Three machines, one cross-junction, zero wasted moves.',
      story: 'The master line is a tangle of pipes and old bypasses. Route raw mix through all three machines, seal the loop, and hit the target.',
      size: 8,
      par: 18,
      moveLimit: 24,
      start: { r: 0, c: 0, mask: E },
      finish: { r: 7, c: 3, mask: E },
      machines: [
        machine('mixer', 'Mixer', 'mix', 1, 0, 2, 10),
        machine('cooker', 'Cooker', 'cook', 2, 2, 3, 5),
        machine('packer', 'Packer', 'pack', 3, 6, 4, 5)
      ],
      blocked: [
        { r: 5, c: 0 },
        { r: 6, c: 0 },
        { r: 6, c: 6 },
        { r: 7, c: 6 },
        { r: 7, c: 7 },
        { r: 6, c: 7 }
      ],
      pipes: [
        pipe(0, 1, 'straight', 10, 1),
        pipe(0, 3, 'elbow', 12, 2),
        pipe(1, 3, 'straight', 5, 1),
        pipe(3, 3, 'cross', 15, 0),
        pipe(4, 3, 'straight', 5, 3),
        pipe(5, 3, 'tee', 11, 1),
        pipe(5, 2, 'elbow', 3, 1),
        pipe(4, 2, 'straight', 5, 3),
        pipe(3, 2, 'elbow', 6, 1),
        pipe(3, 4, 'elbow', 12, 1),
        pipe(4, 4, 'straight', 5, 1),
        pipe(5, 4, 'tee', 13, 2),
        pipe(7, 4, 'elbow', 9, 1)
      ]
    }
  ];

  // Basic sanity checks at load time (fail loudly during development).
  const seenIds = new Set();
  LEVELS.forEach(function (level) {
    if (seenIds.has(level.id)) throw new Error('Duplicate level id ' + level.id);
    seenIds.add(level.id);
    const sum = level.pipes.reduce(function (total, p) { return total + p.scrambleClicks; }, 0);
    if (sum !== level.par) {
      throw new Error('Level ' + level.id + ' par mismatch: config ' + level.par + ', scramble sum ' + sum);
    }
    if (level.moveLimit != null && level.moveLimit < level.par) {
      throw new Error('Level ' + level.id + ' move limit is below par');
    }
  });

  FF.N = N;
  FF.E = E;
  FF.S = S;
  FF.W = W;
  FF.LEVELS = LEVELS;
  FF.LEVEL_BY_ID = LEVELS.reduce(function (map, level) {
    map[level.id] = level;
    return map;
  }, {});
})(typeof window !== 'undefined' ? window : globalThis);
