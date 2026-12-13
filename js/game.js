/* Factory Flow — game session state machine */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});

  class GameSession {
    constructor() {
      this.level = null;
      this.board = null;
      this.moves = 0;
      this.hints = 0;
      this.status = 'idle';
      this.locked = false;
      this.lastHint = null;
      this.lastValidation = null;
      this.result = null;
    }

    start(level) {
      this.level = level;
      this.board = FF.Puzzle.createBoard(level, { solved: false });
      this.moves = 0;
      this.hints = 0;
      this.status = 'playing';
      this.locked = false;
      this.lastHint = null;
      this.lastValidation = null;
      this.result = null;
      return this;
    }

    reset() {
      if (!this.level) return this;
      return this.start(this.level);
    }

    rotate(r, c) {
      if (!this.level || this.status !== 'playing' || this.locked) return null;
      const row = this.board[r];
      const tile = row ? row[c] : null;
      if (!tile || !tile.rotatable) return null;

      tile.rotationSteps += 1;
      tile.currentMask = FF.Puzzle.rotateMask(tile.baseMask, tile.rotationSteps);
      this.moves += 1;
      this.lastHint = null;

      if (this.level.moveLimit != null && this.moves >= this.level.moveLimit) {
        this.locked = true;
      }
      return tile;
    }

    useHint() {
      if (!this.level || this.status !== 'playing') return null;
      const hint = FF.Puzzle.findHint(this.board, this.level);
      if (!hint) return null;
      this.hints += 1;
      this.lastHint = hint;
      return hint;
    }

    validate() {
      if (!this.level) return { ok: false, reason: 'idle', leaks: [], path: [], order: [] };
      if (this.status === 'won') {
        const previous = this.lastValidation || { ok: true, reason: 'success', leaks: [], path: [], order: [] };
        return previous;
      }
      const validation = FF.Puzzle.validate(this.board, this.level);
      this.lastValidation = validation;
      if (validation.ok) {
        const score = FF.Scoring.calculate(this.level.par, this.moves, this.hints);
        const stars = FF.Scoring.stars(this.level.par, this.moves, this.hints);
        this.result = {
          score,
          stars,
          moves: this.moves,
          hints: this.hints,
          par: this.level.par
        };
        this.status = 'won';
        this.locked = true;
      }
      return validation;
    }

    scorePreview() {
      if (!this.level) return null;
      return FF.Scoring.calculate(this.level.par, this.moves, this.hints);
    }

    get moveLimitReached() {
      return !!(this.level && this.level.moveLimit != null && this.moves >= this.level.moveLimit);
    }

    get isTouched() {
      return this.moves > 0 || this.hints > 0;
    }
  }

  FF.GameSession = GameSession;
})(typeof window !== 'undefined' ? window : globalThis);
