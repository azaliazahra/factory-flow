/* Factory Flow — pure puzzle logic
 * No DOM access lives here. Everything is deterministic and testable.
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});
  const N = 1, E = 2, S = 4, W = 8;

  const DIRS = [
    { key: 'n', bit: N, opp: S, dr: -1, dc: 0, label: 'north' },
    { key: 'e', bit: E, opp: W, dr: 0, dc: 1, label: 'east' },
    { key: 's', bit: S, opp: N, dr: 1, dc: 0, label: 'south' },
    { key: 'w', bit: W, opp: E, dr: 0, dc: -1, label: 'west' }
  ];

  const TYPE_MASK = {
    straight: 5, // N|S
    elbow: 3,    // N|E
    tee: 7,      // N|E|S
    cross: 15
  };

  function rotateMask(mask, steps) {
    steps = ((steps % 4) + 4) % 4;
    if (steps === 0) return mask;
    return ((mask << steps) | (mask >> (4 - steps))) & 15;
  }

  function maskDirs(mask) {
    return DIRS.filter(function (d) { return (mask & d.bit) !== 0; });
  }

  function maskLabel(mask) {
    const names = maskDirs(mask).map(function (d) { return d.label; });
    if (!names.length) return 'no connections';
    if (names.length === 1) return names[0];
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  function rotationFromBase(baseMask, targetMask) {
    for (let k = 0; k < 4; k += 1) {
      if (rotateMask(baseMask, k) === targetMask) return k;
    }
    return -1;
  }

  function createBoard(level, options) {
    const solved = !!(options && options.solved);
    const size = level.size;
    const board = Array.from({ length: size }, function () {
      return Array(size).fill(null);
    });

    function place(tile, label) {
      const existing = board[tile.r][tile.c];
      if (existing) {
        throw new Error('Level ' + level.id + ' overlap at ' + tile.r + ',' + tile.c + ' (' + label + ')');
      }
      board[tile.r][tile.c] = tile;
    }

    place({
      r: level.start.r,
      c: level.start.c,
      kind: 'start',
      currentMask: level.start.mask,
      rotatable: false
    }, 'start');

    place({
      r: level.finish.r,
      c: level.finish.c,
      kind: 'finish',
      currentMask: level.finish.mask,
      rotatable: false
    }, 'finish');

    level.machines.forEach(function (m) {
      place({
        r: m.r,
        c: m.c,
        kind: 'machine',
        machineId: m.id,
        machineOrder: m.order,
        label: m.label,
        icon: m.icon,
        currentMask: m.mask,
        rotatable: false
      }, 'machine ' + m.id);
    });

    level.blocked.forEach(function (b) {
      place({
        r: b.r,
        c: b.c,
        kind: 'blocked',
        currentMask: 0,
        rotatable: false
      }, 'blocked');
    });

    level.pipes.forEach(function (p) {
      const baseMask = TYPE_MASK[p.pipeType];
      if (!baseMask) throw new Error('Unknown pipe type ' + p.pipeType);
      const solutionRotation = rotationFromBase(baseMask, p.solutionMask);
      if (solutionRotation < 0) {
        throw new Error('Level ' + level.id + ' pipe ' + p.r + ',' + p.c + ' mask is not a ' + p.pipeType);
      }
      const initialRotation = solved
        ? solutionRotation
        : ((solutionRotation - p.scrambleClicks) % 4 + 4) % 4;

      place({
        r: p.r,
        c: p.c,
        kind: 'pipe',
        pipeType: p.pipeType,
        baseMask: baseMask,
        solutionMask: p.solutionMask,
        solutionRotation: solutionRotation,
        rotationSteps: initialRotation,
        currentMask: rotateMask(baseMask, initialRotation),
        rotatable: true
      }, 'pipe');
    });

    return board;
  }

  function findKind(board, kind) {
    for (let r = 0; r < board.length; r += 1) {
      for (let c = 0; c < board[r].length; c += 1) {
        if (board[r][c] && board[r][c].kind === kind) {
          return board[r][c];
        }
      }
    }
    return null;
  }

  function cellKey(r, c) {
    return r + ',' + c;
  }

  /* Every open port on the board must meet a reciprocal port. */
  function findLeaks(board) {
    const rows = board.length;
    const cols = board[0].length;
    const leaks = [];

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const tile = board[r][c];
        if (!tile || !tile.currentMask) continue;
        for (let i = 0; i < DIRS.length; i += 1) {
          const d = DIRS[i];
          if (!(tile.currentMask & d.bit)) continue;
          const nr = r + d.dr;
          const nc = c + d.dc;
          if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) {
            leaks.push({ r, c, dir: d.key });
            continue;
          }
          const neighbor = board[nr][nc];
          if (!neighbor || !(neighbor.currentMask & d.opp)) {
            leaks.push({ r, c, dir: d.key });
          }
        }
      }
    }
    return leaks;
  }

  function machineList(board) {
    const list = [];
    board.forEach(function (row) {
      row.forEach(function (tile) {
        if (tile && tile.kind === 'machine') list.push(tile);
      });
    });
    list.sort(function (a, b) { return a.machineOrder - b.machineOrder; });
    return list;
  }

  /* Ordered BFS: state = row, column, bitmask of machines visited in order. */
  function findFlow(board) {
    const start = findKind(board, 'start');
    const finish = findKind(board, 'finish');
    if (!start || !finish) return { found: false, path: [], order: [] };

    const machines = machineList(board);
    const full = machines.length ? (1 << machines.length) - 1 : 0;
    const rows = board.length;
    const cols = board[0].length;

    const startState = { r: start.r, c: start.c, mask: 0 };
    const startKey = start.r + ',' + start.c + ',0';
    const queue = [startState];
    const seen = new Set([startKey]);
    const prev = new Map();
    let foundKey = null;

    while (queue.length) {
      const state = queue.shift();
      const tile = board[state.r][state.c];

      if (tile.kind === 'finish' && state.mask === full) {
        foundKey = state.r + ',' + state.c + ',' + state.mask;
        break;
      }
      if (tile.kind === 'finish') continue;

      for (let i = 0; i < DIRS.length; i += 1) {
        const d = DIRS[i];
        if (!(tile.currentMask & d.bit)) continue;
        const nr = state.r + d.dr;
        const nc = state.c + d.dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const next = board[nr][nc];
        if (!next || !(next.currentMask & d.opp)) continue;
        if (next.kind === 'start') continue;

        let nextMask = state.mask;
        if (next.kind === 'machine') {
          const idx = next.machineOrder - 1;
          if (nextMask & (1 << idx)) continue;              // no re-entry
          if (nextMask !== (1 << idx) - 1) continue;        // must be the next machine
          nextMask = nextMask | (1 << idx);
        }
        if (next.kind === 'finish' && nextMask !== full) continue;

        const key = nr + ',' + nc + ',' + nextMask;
        if (seen.has(key)) continue;
        seen.add(key);
        prev.set(key, state.r + ',' + state.c + ',' + state.mask);
        queue.push({ r: nr, c: nc, mask: nextMask });
      }
    }

    if (!foundKey) return { found: false, path: [], order: [] };

    const path = [];
    let cursor = foundKey;
    while (cursor) {
      const parts = cursor.split(',');
      path.push({ r: Number(parts[0]), c: Number(parts[1]) });
      cursor = prev.get(cursor);
    }
    path.reverse();

    const order = [];
    path.forEach(function (cell) {
      const tile = board[cell.r][cell.c];
      if (tile && tile.kind === 'machine' && order.indexOf(tile.machineId) === -1) {
        order.push(tile.machineId);
      }
    });

    return { found: true, path, order };
  }

  /* Reachability ignoring machine order, used only for feedback diagnostics. */
  function floodReachable(board) {
    const start = findKind(board, 'start');
    const finish = findKind(board, 'finish');
    const result = { cells: new Set(), machines: new Set(), finishReachable: false };
    if (!start) return result;

    const rows = board.length;
    const cols = board[0].length;
    const queue = [{ r: start.r, c: start.c }];
    const seen = new Set([cellKey(start.r, start.c)]);
    result.cells.add(cellKey(start.r, start.c));

    while (queue.length) {
      const cell = queue.shift();
      const tile = board[cell.r][cell.c];
      if (tile.kind === 'finish') {
        result.finishReachable = true;
        continue;
      }
      if (tile.kind === 'machine') result.machines.add(tile.machineId);

      for (let i = 0; i < DIRS.length; i += 1) {
        const d = DIRS[i];
        if (!(tile.currentMask & d.bit)) continue;
        const nr = cell.r + d.dr;
        const nc = cell.c + d.dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const next = board[nr][nc];
        if (!next || !(next.currentMask & d.opp)) continue;
        if (next.kind === 'start') continue;
        const key = cellKey(nr, nc);
        if (seen.has(key)) continue;
        seen.add(key);
        result.cells.add(key);
        queue.push({ r: nr, c: nc });
      }
    }

    if (finish) result.finishReachable = result.cells.has(cellKey(finish.r, finish.c));
    return result;
  }

  function validate(board, level) {
    const leaks = findLeaks(board);
    if (leaks.length) {
      return { ok: false, reason: 'leak', leaks, path: [], order: [] };
    }

    const flow = findFlow(board);
    if (flow.found) {
      return { ok: true, reason: 'success', leaks: [], path: flow.path, order: flow.order };
    }

    const reach = floodReachable(board);
    const finish = findKind(board, 'finish');
    if (!finish || !reach.cells.has(cellKey(finish.r, finish.c))) {
      return { ok: false, reason: 'disconnected', leaks: [], path: [], order: [] };
    }

    const all = machineList(board);
    const missing = all.filter(function (m) { return !reach.machines.has(m.machineId); });
    if (missing.length) {
      return {
        ok: false,
        reason: 'missingMachine',
        leaks: [],
        path: [],
        order: [],
        missing: missing.map(function (m) { return m.machineId; })
      };
    }

    return { ok: false, reason: 'wrongOrder', leaks: [], path: [], order: [] };
  }

  function computePar(level) {
    return level.pipes.reduce(function (sum, p) { return sum + p.scrambleClicks; }, 0);
  }

  function buildSolvedBoard(level) {
    return createBoard(level, { solved: true });
  }

  /* Return the next pipe that differs from the canonical solution. */
  function findHint(board, level) {
    const solvedBoard = buildSolvedBoard(level);
    const flow = findFlow(solvedBoard);
    const orderedCells = [];
    const seen = new Set();

    flow.path.forEach(function (cell) {
      const key = cellKey(cell.r, cell.c);
      if (!seen.has(key)) {
        seen.add(key);
        orderedCells.push(cell);
      }
    });
    level.pipes.forEach(function (p) {
      const key = cellKey(p.r, p.c);
      if (!seen.has(key)) {
        seen.add(key);
        orderedCells.push({ r: p.r, c: p.c });
      }
    });

    for (let i = 0; i < orderedCells.length; i += 1) {
      const cell = orderedCells[i];
      const tile = board[cell.r][cell.c];
      if (!tile || tile.kind !== 'pipe') continue;
      if (tile.currentMask === tile.solutionMask) continue;
      const current = ((tile.rotationSteps % 4) + 4) % 4;
      const clicks = (tile.solutionRotation - current + 4) % 4;
      return { r: tile.r, c: tile.c, clicks, tile };
    }
    return null;
  }

  FF.Puzzle = {
    rotateMask,
    maskDirs,
    maskLabel,
    rotationFromBase,
    createBoard,
    buildSolvedBoard,
    findLeaks,
    findFlow,
    floodReachable,
    validate,
    computePar,
    findHint
  };
  FF.DIRS = DIRS;
  FF.TYPE_MASK = TYPE_MASK;
  FF.DIR_BITS = { N, E, S, W };
})(typeof window !== 'undefined' ? window : globalThis);
