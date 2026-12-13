/* Factory Flow — scoring and star rules (single source of truth) */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function efficiencyBonus(par, moves) {
    const overPar = Math.max(0, moves - par);
    return clamp(50 - 5 * overPar, 0, 50);
  }

  function calculate(par, moves, hints) {
    const base = 100;
    const bonus = efficiencyBonus(par, moves);
    const hintPenalty = 10 * Math.max(0, hints);
    const total = Math.max(0, base + bonus - hintPenalty);
    return { base, bonus, hintPenalty, total };
  }

  function stars(par, moves, hints) {
    if (hints === 0 && moves <= par + 2) return 3;
    if (hints <= 1 && moves <= par + 8) return 2;
    return 1;
  }

  function starText(count) {
    return '★★★'.slice(0, count) + '☆☆☆'.slice(0, 3 - count);
  }

  FF.Scoring = { clamp, efficiencyBonus, calculate, stars, starText };
})(typeof window !== 'undefined' ? window : globalThis);
