/* Factory Flow — automated level and rule checks.
 * Runs in the browser (tests/tests.html) and prints a result table.
 */
(function (global) {
  'use strict';

  const FF = global.FF;
  const results = [];

  function check(name, condition, detail) {
    results.push({ name, ok: !!condition, detail: detail || '' });
  }

  function eachLevel(fn) {
    FF.LEVELS.forEach(function (level) {
      try {
        fn(level);
      } catch (error) {
        check('Level ' + level.id + ' threw an error', false, error && error.message ? error.message : String(error));
      }
    });
  }

  function rotateTile(tile) {
    tile.rotationSteps = ((tile.rotationSteps + 1) % 4 + 4) % 4;
    tile.currentMask = FF.Puzzle.rotateMask(tile.baseMask, tile.rotationSteps);
  }

  function solveWithHints(board, level) {
    let moves = 0;
    let guard = 0;
    while (guard < 200) {
      guard += 1;
      const hint = FF.Puzzle.findHint(board, level);
      if (!hint) break;
      const tile = board[hint.r][hint.c];
      for (let i = 0; i < hint.clicks; i += 1) {
        rotateTile(tile);
        moves += 1;
      }
    }
    return { moves, guard };
  }

  /* ------------------------------------------------------------------ */
  /* Rotation and scoring rules                                          */
  /* ------------------------------------------------------------------ */

  (function rotationTests() {
    const masks = [0, 3, 5, 7, 10, 12, 13, 15];
    masks.forEach(function (mask) {
      let value = mask;
      for (let i = 0; i < 4; i += 1) value = FF.Puzzle.rotateMask(value, 1);
      check('Rotation ×4 restores mask ' + mask, value === mask);
    });

    const score = FF.Scoring.calculate(10, 10, 0);
    check('Score at par is 150', score.total === 150, JSON.stringify(score));
    check('Score at par+10 is 100', FF.Scoring.calculate(10, 20, 0).total === 100);
    check('Score floor is 0', FF.Scoring.calculate(10, 10, 40).total === 0);
    check('3 stars at par', FF.Scoring.stars(10, 10, 0) === 3);
    check('3 stars at par+2', FF.Scoring.stars(10, 12, 0) === 3);
    check('2 stars at par+3', FF.Scoring.stars(10, 13, 0) === 2);
    check('1 star at par+9', FF.Scoring.stars(10, 19, 0) === 1);
  })();

  /* ------------------------------------------------------------------ */
  /* Level structure                                                     */
  /* ------------------------------------------------------------------ */

  eachLevel(function (level) {
    const prefix = 'L' + level.id + ': ';
    const cells = new Set();
    let overlap = false;

    function claim(r, c) {
      const key = r + ',' + c;
      if (r < 0 || r >= level.size || c < 0 || c >= level.size) overlap = true;
      if (cells.has(key)) overlap = true;
      cells.add(key);
    }

    claim(level.start.r, level.start.c);
    claim(level.finish.r, level.finish.c);
    level.machines.forEach(function (m) { claim(m.r, m.c); });
    level.blocked.forEach(function (b) { claim(b.r, b.c); });
    level.pipes.forEach(function (p) { claim(p.r, p.c); });

    check(prefix + 'no overlapping or out-of-bounds cells', !overlap);

    const orders = level.machines.map(function (m) { return m.order; }).sort(function (a, b) { return a - b; });
    const sequential = orders.every(function (order, index) { return order === index + 1; });
    check(prefix + 'machine order is 1..N', sequential, orders.join(','));

    const sum = FF.Puzzle.computePar(level);
    check(prefix + 'par matches scramble sum', sum === level.par, 'config ' + level.par + ' / sum ' + sum);

    if (level.moveLimit != null) {
      check(prefix + 'move limit is at least par', level.moveLimit >= level.par);
    }
  });

  /* ------------------------------------------------------------------ */
  /* Canonical solution                                                  */
  /* ------------------------------------------------------------------ */

  eachLevel(function (level) {
    const prefix = 'L' + level.id + ': ';
    const solved = FF.Puzzle.createBoard(level, { solved: true });
    const leaks = FF.Puzzle.findLeaks(solved);
    const flow = FF.Puzzle.findFlow(solved);

    check(prefix + 'canonical board has zero leaks', leaks.length === 0, leaks.length + ' leaks');
    check(prefix + 'canonical board reaches Finish', flow.found);

    const expectedOrder = level.machines
      .slice()
      .sort(function (a, b) { return a.order - b.order; })
      .map(function (m) { return m.id; });
    check(
      prefix + 'canonical route visits machines in order',
      JSON.stringify(flow.order) === JSON.stringify(expectedOrder),
      'got ' + JSON.stringify(flow.order)
    );

    const reachable = FF.Puzzle.floodReachable(solved);
    const unreachable = level.pipes.filter(function (p) {
      return !reachable.cells.has(p.r + ',' + p.c);
    });
    check(prefix + 'every pipe is part of the solved network', unreachable.length === 0,
      unreachable.map(function (p) { return p.r + ',' + p.c; }).join(' '));

    /* The canonical solve must require exactly par clicks. */
    const playing = FF.Puzzle.createBoard(level, { solved: false });
    const solve = solveWithHints(playing, level);
    const validation = FF.Puzzle.validate(playing, level);
    check(prefix + 'hint route solves the board', validation.ok, validation.reason);
    check(prefix + 'hint route uses exactly par rotations', solve.moves === level.par,
      solve.moves + ' vs par ' + level.par);
  });

  /* ------------------------------------------------------------------ */
  /* Initial scramble                                                   */
  /* ------------------------------------------------------------------ */

  eachLevel(function (level) {
    const prefix = 'L' + level.id + ': ';
    const initial = FF.Puzzle.createBoard(level, { solved: false });
    const validation = FF.Puzzle.validate(initial, level);
    check(prefix + 'initial scramble is not already solved', !validation.ok,
      validation.ok ? 'solved at start' : '');
    const changed = initial.some(function (row) {
      return row.some(function (tile) {
        return tile && tile.kind === 'pipe' && tile.currentMask !== tile.solutionMask;
      });
    });
    check(prefix + 'at least one pipe starts rotated', changed);
  });

  /* ------------------------------------------------------------------ */
  /* Storage behaviour (with a safe backup/restore)                      */
  /* ------------------------------------------------------------------ */

  (function storageTests() {
    let backup = null;
    try {
      backup = global.localStorage.getItem(FF.Storage.KEY);
      global.localStorage.removeItem(FF.Storage.KEY);
    } catch (error) { /* storage may be blocked */ }

    try {
      let data = FF.Storage.load();
      check('Storage: line 1 starts unlocked', data.levels[1].unlocked === true);
      check('Storage: line 2 starts locked', data.levels[2].unlocked === false);
      data = FF.Storage.completeLevel(data, 1, 3, 150, 4);
      check('Storage: completion marks the line complete', data.levels[1].completed === true);
      check('Storage: completion unlocks the next line', data.levels[2].unlocked === true);
      check('Storage: best score is kept', data.levels[1].bestScore === 150);
      data = FF.Storage.completeLevel(data, 1, 2, 90, 9);
      check('Storage: best score never decreases', data.levels[1].bestScore === 150);
      check('Storage: best stars never decrease', data.levels[1].stars === 3);
      check('Storage: best moves keep the minimum', data.levels[1].bestMoves === 4);
      data = FF.Storage.setSetting(data, 'sound', false);
      check('Storage: settings can be changed', data.settings.sound === false);
      check('Storage: total stars counts correctly', FF.Storage.totalStars(data) === 3);
    } finally {
      try {
        if (backup == null) FF.Storage.reset();
        else FF.Storage.save(JSON.parse(backup));
      } catch (error) {
        FF.Storage.reset();
      }
    }
  })();

  /* ------------------------------------------------------------------ */
  /* Output                                                              */
  /* ------------------------------------------------------------------ */

  const failed = results.filter(function (item) { return !item.ok; });
  const passed = results.length - failed.length;
  const output = [];

  output.push('FACTORY FLOW — LEVEL VALIDATION');
  output.push('================================');
  output.push(passed + ' passed, ' + failed.length + ' failed, ' + results.length + ' total');
  output.push('');
  results.forEach(function (item) {
    output.push((item.ok ? 'PASS  ' : 'FAIL  ') + item.name + (item.detail ? '  [' + item.detail + ']' : ''));
  });

  if (failed.length) {
    output.push('');
    output.push('FAILURES:');
    failed.forEach(function (item) {
      output.push(' - ' + item.name + (item.detail ? ' (' + item.detail + ')' : ''));
    });
  }

  const text = output.join('\n');
  global.__FF_TEST_RESULTS__ = { passed, failed: failed.length, total: results.length, results };
  document.title = failed.length ? 'FAIL ' + failed.length + ' / ' + results.length : 'PASS ' + passed + ' / ' + results.length;

  const pre = document.getElementById('results');
  if (pre) pre.textContent = text;
  if (global.console) console.log(text);
})(typeof window !== 'undefined' ? window : globalThis);
