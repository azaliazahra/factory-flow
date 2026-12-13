/* Factory Flow — LocalStorage progress persistence with a safe fallback */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});
  const KEY = 'factoryFlow.save.v1';
  const VERSION = 1;

  let memory = null;
  let persistent = detectStorage();

  function detectStorage() {
    try {
      const testKey = '__ff_storage_test__';
      global.localStorage.setItem(testKey, '1');
      global.localStorage.removeItem(testKey);
      return true;
    } catch (error) {
      return false;
    }
  }

  function fresh() {
    const levels = {};
    (FF.LEVELS || []).forEach(function (level) {
      levels[level.id] = {
        unlocked: level.id === 1,
        completed: false,
        stars: 0,
        bestScore: 0,
        bestMoves: null
      };
    });
    return {
      version: VERSION,
      levels,
      settings: { sound: true, reducedMotion: false },
      lastLevel: 1
    };
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function normalize(raw) {
    const out = fresh();
    if (!raw || typeof raw !== 'object') return out;

    if (raw.levels && typeof raw.levels === 'object') {
      Object.keys(out.levels).forEach(function (id) {
        const incoming = raw.levels[id];
        if (!incoming || typeof incoming !== 'object') return;
        const entry = out.levels[id];
        entry.unlocked = id === '1' ? true : !!incoming.unlocked;
        entry.completed = !!incoming.completed;
        entry.stars = Math.round(clampNumber(incoming.stars, 0, 3, 0));
        entry.bestScore = Math.round(clampNumber(incoming.bestScore, 0, 9999, 0));
        entry.bestMoves = incoming.bestMoves == null
          ? null
          : Math.round(clampNumber(incoming.bestMoves, 0, 9999, 0));
      });
    }

    if (raw.settings && typeof raw.settings === 'object') {
      out.settings.sound = raw.settings.sound !== false;
      out.settings.reducedMotion = raw.settings.reducedMotion === true;
    }

    out.lastLevel = Math.round(clampNumber(raw.lastLevel, 1, (FF.LEVELS || []).length || 1, 1));

    // Completing a level always unlocks the next one, even if a save was edited.
    const ids = Object.keys(out.levels).map(Number).sort(function (a, b) { return a - b; });
    ids.forEach(function (id, index) {
      if (out.levels[id].completed && index < ids.length - 1) {
        out.levels[ids[index + 1]].unlocked = true;
      }
    });

    out.levels[1].unlocked = true;
    return out;
  }

  function load() {
    if (!persistent) {
      if (!memory) memory = fresh();
      return normalize(memory);
    }
    try {
      const raw = global.localStorage.getItem(KEY);
      const save = normalize(raw ? JSON.parse(raw) : null);
      memory = save;
      return save;
    } catch (error) {
      if (!memory) memory = fresh();
      return normalize(memory);
    }
  }

  function save(saveData) {
    const normalized = normalize(saveData);
    memory = normalized;
    if (persistent) {
      try {
        global.localStorage.setItem(KEY, JSON.stringify(normalized));
      } catch (error) {
        persistent = false;
      }
    }
    return normalized;
  }

  function completeLevel(saveData, levelId, stars, score, moves) {
    const data = normalize(saveData);
    const entry = data.levels[levelId];
    if (!entry) return data;

    entry.completed = true;
    entry.stars = Math.max(entry.stars, stars);
    entry.bestScore = Math.max(entry.bestScore, score);
    entry.bestMoves = entry.bestMoves == null ? moves : Math.min(entry.bestMoves, moves);
    entry.unlocked = true;

    const ids = Object.keys(data.levels).map(Number).sort(function (a, b) { return a - b; });
    const index = ids.indexOf(levelId);
    if (index >= 0 && index < ids.length - 1) {
      data.levels[ids[index + 1]].unlocked = true;
      data.lastLevel = ids[index + 1];
    } else {
      data.lastLevel = levelId;
    }
    return save(data);
  }

  function setLastLevel(saveData, levelId) {
    const data = normalize(saveData);
    data.lastLevel = levelId;
    return save(data);
  }

  function setSetting(saveData, key, value) {
    const data = normalize(saveData);
    data.settings[key] = value;
    return save(data);
  }

  function reset() {
    memory = fresh();
    if (persistent) {
      try {
        global.localStorage.removeItem(KEY);
      } catch (error) {
        persistent = false;
      }
    }
    return normalize(memory);
  }

  function totalStars(saveData) {
    const save = normalize(saveData);
    return Object.keys(save.levels).reduce(function (sum, id) {
      return sum + save.levels[id].stars;
    }, 0);
  }

  function completedCount(saveData) {
    const save = normalize(saveData);
    return Object.keys(save.levels).filter(function (id) {
      return save.levels[id].completed;
    }).length;
  }

  FF.Storage = {
    KEY,
    fresh,
    load,
    save,
    completeLevel,
    setLastLevel,
    setSetting,
    reset,
    totalStars,
    completedCount,
    isPersistent: function () { return persistent; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
