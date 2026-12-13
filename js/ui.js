/* Factory Flow — DOM rendering, feedback and modal helpers.
 * The UI never decides puzzle rules; it only draws the session state.
 */
(function (global) {
  'use strict';

  const FF = (global.FF = global.FF || {});
  const quiz = {};

  const LEVEL_ICONS = {
    1: '🍓',
    2: '🧃',
    3: '🧼',
    4: '⚙️',
    5: '🥤',
    6: '🏭'
  };

  let busy = false;
  let bannerTimer = null;
  let modalCleanup = null;
  let lastFocus = null;
  let bodyOverflow = '';

  function $(id) {
    return document.getElementById(id);
  }

  function q(selector) {
    return document.querySelector(selector);
  }

  function refs() {
    if (quiz.board) return quiz;
    quiz.board = $('board');
    quiz.stage = q('.board-stage');
    quiz.levelGrid = $('level-grid');
    quiz.menuStats = $('menu-stats');
    quiz.continueBtn = $('btn-continue');
    quiz.levelsProgress = $('levels-progress');
    quiz.toastRoot = $('toast-root');
    quiz.modalRoot = $('modal-root');
    quiz.banner = $('board-banner');
    return quiz;
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showScreen(name) {
    document.querySelectorAll('.screen').forEach(function (screen) {
      screen.classList.toggle('is-active', screen.getAttribute('data-screen') === name);
    });
    if (name === 'game' || name === 'levels') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    const active = document.querySelector('.screen.is-active');
    if (active) active.scrollTop = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Pipe drawing                                                        */
  /* ------------------------------------------------------------------ */

  function pipePath(pipeType) {
    switch (pipeType) {
      case 'straight':
        return 'M50 3 V97';
      case 'elbow':
        return 'M50 3 V50 H97';
      case 'tee':
        return 'M50 3 V97 M50 50 H97';
      case 'cross':
        return 'M50 3 V97 M3 50 H97';
      default:
        return 'M50 3 V97';
    }
  }

  function pipeSVG(pipeType) {
    const d = pipePath(pipeType);
    return (
      '<svg class="pipe-svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
        '<path class="pipe-shadow" d="' + d + '"></path>' +
        '<path class="pipe-body" d="' + d + '"></path>' +
        '<path class="pipe-shine" d="' + d + '"></path>' +
        '<circle class="pipe-ring" cx="50" cy="50" r="8.5"></circle>' +
        '<circle class="pipe-ring" cx="50" cy="50" r="3.2" fill="#eafff9" stroke="none"></circle>' +
      '</svg>'
    );
  }

  function portHTML(mask, variant) {
    if (!mask) return '';
    const dirs = [
      { key: 'n', bit: FF.DIR_BITS.N },
      { key: 'e', bit: FF.DIR_BITS.E },
      { key: 's', bit: FF.DIR_BITS.S },
      { key: 'w', bit: FF.DIR_BITS.W }
    ];
    return dirs
      .filter(function (d) { return (mask & d.bit) !== 0; })
      .map(function (d) {
        return '<span class="port port--' + d.key + ' port--' + (variant || 'mint') + '"></span>';
      })
      .join('');
  }

  function tileLabel(kind, tile, level) {
    const pos = 'row ' + (tile.r + 1) + ', column ' + (tile.c + 1);
    if (kind === 'pipe') {
      return 'Rotate ' + tile.pipeType + ' pipe, ' + pos +
        '. Connections: ' + FF.Puzzle.maskLabel(tile.currentMask) + '. Press Enter or Space to rotate.';
    }
    if (kind === 'start') return 'Start, raw materials. ' + pos + '.';
    if (kind === 'finish') return 'Finish, packaged product. ' + pos + '.';
    if (kind === 'machine') {
      return 'Machine ' + tile.machineOrder + ': ' + tile.label + '. Visit in this order. ' + pos + '.';
    }
    if (kind === 'blocked') return 'Blocked tile. ' + pos + '.';
    return '';
  }

  function renderTile(tile, level) {
    if (!tile) {
      const empty = document.createElement('div');
      empty.className = 'tile tile--empty';
      empty.setAttribute('aria-hidden', 'true');
      return empty;
    }

    if (tile.kind === 'pipe') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tile tile--pipe';
      button.setAttribute('data-r', tile.r);
      button.setAttribute('data-c', tile.c);
      button.setAttribute('aria-label', tileLabel('pipe', tile, level));
      button.innerHTML =
        '<span class="pipe-art" style="transform: rotate(' + (tile.rotationSteps * 90) + 'deg)">' +
          pipeSVG(tile.pipeType) +
        '</span>' +
        '<span class="rotate-glyph" aria-hidden="true">↻</span>';
      return button;
    }

    const div = document.createElement('div');
    div.className = 'tile tile--' + tile.kind;
    div.setAttribute('role', 'img');
    div.setAttribute('data-r', tile.r);
    div.setAttribute('data-c', tile.c);

    if (tile.kind === 'blocked') {
      div.setAttribute('aria-label', tileLabel('blocked', tile, level));
      return div;
    }

    if (tile.kind === 'start') {
      div.innerHTML =
        portHTML(tile.currentMask, 'mint') +
        '<span class="endpoint-face">' +
          '<span class="endpoint-icon" aria-hidden="true">📦</span>' +
          '<span class="endpoint-label">START</span>' +
        '</span>';
      div.setAttribute('aria-label', tileLabel('start', tile, level));
      return div;
    }

    if (tile.kind === 'finish') {
      div.innerHTML =
        portHTML(tile.currentMask, 'coral') +
        '<span class="endpoint-face">' +
          '<span class="endpoint-icon" aria-hidden="true">🧃</span>' +
          '<span class="endpoint-label">FINISH</span>' +
        '</span>';
      div.setAttribute('aria-label', tileLabel('finish', tile, level));
      return div;
    }

    if (tile.kind === 'machine') {
      div.innerHTML =
        portHTML(tile.currentMask, 'sky') +
        '<span class="machine-order" aria-hidden="true">' + tile.machineOrder + '</span>' +
        '<span class="machine-face">' +
          '<span class="machine-icon" aria-hidden="true">' + machineIcon(tile) + '</span>' +
          '<span class="machine-label">' + escapeHTML(tile.label) + '</span>' +
        '</span>';
      div.setAttribute('aria-label', tileLabel('machine', tile, level));
      return div;
    }

    return div;
  }

  function machineIcon(tile) {
    const icons = {
      juicer: '🧃',
      washer: '🧼',
      filler: '🧴',
      grinder: '⚙️',
      packer: '📦',
      blender: '🌀',
      bottler: '🍾',
      mixer: '🥣',
      cooker: '🍲'
    };
    const id = tile.machineId || tile.id;
    return icons[id] || '⚙️';
  }

  /* ------------------------------------------------------------------ */
  /* Menu, level select, game screen                                     */
  /* ------------------------------------------------------------------ */

  function starRow(count) {
    let out = '';
    for (let i = 0; i < 3; i += 1) {
      out += i < count ? '<span>★</span>' : '<span class="off">☆</span>';
    }
    return out;
  }

  function renderMenu(save) {
    const r = refs();
    const total = FF.Storage.totalStars(save);
    const done = FF.Storage.completedCount(save);
    const maxStars = (FF.LEVELS.length * 3);

    r.menuStats.innerHTML =
      '<span class="stat-pill"><span class="star">★</span> ' + total + ' / ' + maxStars + ' stars</span>' +
      '<span class="stat-pill">🏭 ' + done + ' / ' + FF.LEVELS.length + ' lines complete</span>' +
      (FF.Storage.isPersistent() ? '' : '<span class="stat-pill">⚠ Progress is not being saved</span>');

    let continueLevel = save.lastLevel || 1;
    if (!save.levels[continueLevel] || !save.levels[continueLevel].unlocked) {
      continueLevel = 1;
      const unlocked = Object.keys(save.levels)
        .map(Number)
        .filter(function (id) { return save.levels[id].unlocked; });
      if (unlocked.length) continueLevel = Math.max.apply(null, unlocked);
    }

    if (done > 0) {
      r.continueBtn.hidden = false;
      r.continueBtn.textContent = 'Continue — Line ' + String(continueLevel).padStart(2, '0');
      r.continueBtn.setAttribute('data-level', continueLevel);
    } else {
      r.continueBtn.hidden = true;
    }
  }

  function routeText(level) {
    if (!level.machines.length) {
      return '<span class="route-empty">No machines — just connect Start to Finish.</span>';
    }
    return level.machines
      .slice()
      .sort(function (a, b) { return a.order - b.order; })
      .map(function (m) {
        return '<div class="route-step">' +
          '<span class="route-order">' + m.order + '</span>' +
          '<span class="route-icon" aria-hidden="true">' + machineIcon(m) + '</span>' +
          '<span>' + escapeHTML(m.label) + '</span>' +
        '</div>';
      })
      .join('');
  }

  function renderLevels(save) {
    const r = refs();
    const total = FF.Storage.totalStars(save);
    r.levelsProgress.textContent = '★ ' + total + ' / ' + (FF.LEVELS.length * 3);

    r.levelGrid.innerHTML = '';
    FF.LEVELS.forEach(function (level) {
      const entry = save.levels[level.id] || { unlocked: false, stars: 0, bestScore: 0 };
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'level-card' + (entry.unlocked ? '' : ' is-locked');
      card.setAttribute('data-level', level.id);
      if (!entry.unlocked) card.setAttribute('aria-disabled', 'true');

      const tags = ['<span class="mini-tag">Par ' + level.par + '</span>'];
      if (level.machines.length) {
        tags.push('<span class="mini-tag">' + level.machines.length + ' machine' + (level.machines.length > 1 ? 's' : '') + '</span>');
      }
      if (level.moveLimit) {
        tags.push('<span class="mini-tag mini-tag--coral">' + level.moveLimit + ' moves</span>');
      }

      card.innerHTML =
        '<span class="level-card__top">' +
          '<span class="level-number">LINE ' + String(level.id).padStart(2, '0') + '</span>' +
          '<span class="level-stars" aria-label="' + entry.stars + ' of 3 stars">' + starRow(entry.stars) + '</span>' +
        '</span>' +
        '<span class="level-card__icon" aria-hidden="true">' + (LEVEL_ICONS[level.id] || '🏭') + '</span>' +
        '<h3>' + escapeHTML(level.name) + '</h3>' +
        '<p>' + escapeHTML(level.tagline) + '</p>' +
        '<span class="level-card__meta">' + tags.join('') + '</span>' +
        (entry.bestScore ? '<span class="level-card__best">Best ' + entry.bestScore + '</span>' : '') +
        (entry.unlocked ? '' : '<span class="level-card__lock" aria-hidden="true">🔒</span>');

      r.levelGrid.appendChild(card);
    });
  }

  function renderGame(session, save) {
    const r = refs();
    const level = session.level;
    $('game-level-kicker').textContent = 'Line ' + String(level.id).padStart(2, '0');
    $('game-level-name').textContent = level.name;
    $('game-story').textContent = level.story;
    $('objective-par').textContent = level.par;

    const limitTag = $('objective-limit-tag');
    if (level.moveLimit) {
      limitTag.hidden = false;
      $('objective-limit').textContent = level.moveLimit;
    } else {
      limitTag.hidden = true;
    }

    $('game-machine-route').innerHTML = routeText(level);

    const entry = save.levels[level.id];
    $('game-stars').innerHTML = entry && entry.stars ? starRow(entry.stars) : '';

    r.board.style.setProperty('--cols', level.size);
    r.board.setAttribute('aria-label', level.name + ' board, ' + level.size + ' by ' + level.size);
    r.board.innerHTML = '';
    session.board.forEach(function (row) {
      row.forEach(function (tile) {
        r.board.appendChild(renderTile(tile, level));
      });
    });

    clearBanner();
    clearLeaks();
    clearHint();
    updateHUD(session);
  }

  function updateHUD(session) {
    const level = session.level;
    if (!level) return;

    $('hud-moves').textContent = session.moves;
    $('hud-target').textContent = level.par;
    $('hud-hints').textContent = session.hints;
    $('hud-score').textContent = session.scorePreview().total;

    const movesStat = $('stat-moves');
    const isDanger = session.moveLimitReached;
    movesStat.classList.toggle('is-danger', isDanger);
    $('hud-moves-sub').textContent = level.moveLimit ? 'of ' + level.moveLimit + ' allowed' : 'rotations';

    const progressWrap = $('hud-progress-wrap');
    if (level.moveLimit) {
      progressWrap.hidden = false;
      const ratio = Math.min(1, session.moves / level.moveLimit);
      $('hud-progress').style.width = (ratio * 100).toFixed(1) + '%';
      $('hud-progress-label').textContent = session.moves + ' / ' + level.moveLimit + ' moves';
      progressWrap.classList.toggle('is-danger', ratio >= 0.8);
    } else {
      progressWrap.hidden = true;
    }

    const alertBox = $('hud-alert');
    if (isDanger && session.status !== 'won') {
      alertBox.hidden = false;
      alertBox.textContent = 'Move limit reached. Press Start Production to check the line, or reset to try again.';
    } else {
      alertBox.hidden = true;
    }

    const won = session.status === 'won';
    $('btn-hint').disabled = busy || won;
    $('btn-reset').disabled = busy || won;
    $('btn-start').disabled = busy || won;
    $('btn-start').textContent = won ? '✓ Production Complete' : '▶ Start Production';
    $('hud-tip').textContent = level.moveLimit
      ? 'Target: ' + level.par + ' rotations. Finish within ' + level.moveLimit + ' moves.'
      : 'Rotate pipes until the line is leak-free and every machine is visited in order.';

    refs().board.querySelectorAll('.tile--pipe').forEach(function (el) {
      el.classList.toggle('is-locked', isDanger || won);
    });
  }

  function setBusy(value) {
    busy = !!value;
    const board = refs().board;
    board.classList.toggle('is-producing', busy);
    board.style.pointerEvents = busy ? 'none' : '';
    $('btn-hint').disabled = busy;
    $('btn-reset').disabled = busy;
    $('btn-start').disabled = busy;
    $('btn-game-back').disabled = busy;
    $('btn-game-settings').disabled = busy;
  }

  function tileEl(r, c) {
    return refs().board.querySelector('[data-r="' + r + '"][data-c="' + c + '"]');
  }

  function updateTile(tile) {
    const el = tileEl(tile.r, tile.c);
    if (!el) return;
    if (tile.kind === 'pipe') {
      const art = el.querySelector('.pipe-art');
      if (art) art.style.transform = 'rotate(' + (tile.rotationSteps * 90) + 'deg)';
      el.setAttribute('aria-label', tileLabel('pipe', tile));
    }
  }

  function afterRotate(session, tile) {
    updateTile(tile);
    clearLeaks();
    clearHint();
    updateHUD(session);
  }

  /* ------------------------------------------------------------------ */
  /* Feedback: banner, leaks, hints, toasts, shake, confetti             */
  /* ------------------------------------------------------------------ */

  function banner(text, type, duration) {
    const el = refs().banner;
    el.textContent = text;
    el.classList.remove('is-error', 'is-success');
    if (type === 'error') el.classList.add('is-error');
    if (type === 'success') el.classList.add('is-success');
    el.classList.add('is-visible');
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () {
      el.classList.remove('is-visible');
    }, duration || 3000);
  }

  function clearBanner() {
    const el = refs().banner;
    if (el) {
      el.classList.remove('is-visible', 'is-error', 'is-success');
      el.textContent = '';
    }
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
  }

  function clearLeaks() {
    refs().board.querySelectorAll('.leak-mark').forEach(function (node) { node.remove(); });
    refs().board.querySelectorAll('.is-leaking').forEach(function (node) { node.classList.remove('is-leaking'); });
  }

  function showLeaks(leaks) {
    clearLeaks();
    (leaks || []).forEach(function (leak) {
      const el = tileEl(leak.r, leak.c);
      if (!el) return;
      el.classList.add('is-leaking');
      const mark = document.createElement('span');
      mark.className = 'leak-mark leak--' + leak.dir;
      mark.setAttribute('aria-hidden', 'true');
      el.appendChild(mark);
    });
  }

  function clearHint() {
    refs().board.querySelectorAll('.is-hint').forEach(function (node) { node.classList.remove('is-hint'); });
    refs().board.querySelectorAll('.hint-arrow').forEach(function (node) { node.remove(); });
  }

  function showHint(hint) {
    clearHint();
    const el = tileEl(hint.r, hint.c);
    if (!el) return;
    el.classList.add('is-hint');
    const arrow = document.createElement('span');
    arrow.className = 'hint-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↻' + hint.clicks;
    el.appendChild(arrow);
  }

  function toast(text, type) {
    const r = refs();
    const node = document.createElement('div');
    node.className = 'toast' + (type ? ' toast--' + type : '');
    node.textContent = text;
    r.toastRoot.appendChild(node);
    setTimeout(function () {
      node.style.opacity = '0';
      node.style.transform = 'translateY(-6px)';
      setTimeout(function () { node.remove(); }, 220);
    }, 2400);
  }

  function flashBoard() {
    const board = refs().board;
    board.classList.remove('is-shaking');
    void board.offsetWidth;
    board.classList.add('is-shaking');
    setTimeout(function () { board.classList.remove('is-shaking'); }, 480);
  }

  function prefersReducedMotion() {
    return document.documentElement.classList.contains('reduce-motion') ||
      (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function confetti() {
    if (prefersReducedMotion()) return;
    const stage = refs().stage;
    if (!stage) return;
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    layer.setAttribute('aria-hidden', 'true');
    const colors = ['#6fdfc0', '#76c9f7', '#ffe38a', '#ff8c9a', '#c9b6ff'];
    for (let i = 0; i < 34; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti';
      piece.style.left = (Math.random() * 96 + 2) + '%';
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = (Math.random() * 0.35).toFixed(2) + 's';
      piece.style.setProperty('--dx', (Math.random() * 110 - 55).toFixed(0) + 'px');
      piece.style.transform = 'rotate(' + Math.round(Math.random() * 180) + 'deg)';
      layer.appendChild(piece);
    }
    stage.appendChild(layer);
    setTimeout(function () { layer.remove(); }, 2200);
  }

  function playProduction(validation, session, onDone) {
    const path = validation.path || [];
    const cells = path.map(function (cell) {
      return { r: cell.r, c: cell.c };
    });
    if (!cells.length) {
      onDone();
      return;
    }

    if (prefersReducedMotion()) {
      setTimeout(onDone, 120);
      return;
    }

    const step = Math.max(34, Math.min(90, 1200 / cells.length));
    cells.forEach(function (cell, index) {
      setTimeout(function () {
        const el = tileEl(cell.r, cell.c);
        if (!el) return;
        el.classList.add('is-flowing');
        const tile = session.board[cell.r][cell.c];
        if (tile && tile.kind === 'machine') el.classList.add('is-machine-live');
        if (tile && tile.kind === 'finish') el.classList.add('is-finish-live');
        setTimeout(function () {
          el.classList.remove('is-flowing', 'is-machine-live', 'is-finish-live');
        }, 760);
      }, index * step);
    });

    setTimeout(function () {
      confetti();
      setTimeout(onDone, 340);
    }, cells.length * step + 220);
  }

  /* ------------------------------------------------------------------ */
  /* Modals                                                              */
  /* ------------------------------------------------------------------ */

  function isModalOpen() {
    return !!refs().modalRoot.querySelector('.modal-backdrop');
  }

  function closeModal() {
    const r = refs();
    if (modalCleanup) {
      modalCleanup();
      modalCleanup = null;
    }
    r.modalRoot.innerHTML = '';
    const app = document.getElementById('app');
    if (app) app.removeAttribute('inert');
    document.body.style.overflow = bodyOverflow;
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus(); } catch (error) { /* ignore */ }
    }
    lastFocus = null;
  }

  function openModal(config) {
    const r = refs();
    closeModal();
    lastFocus = document.activeElement;
    const app = document.getElementById('app');
    if (app) app.setAttribute('inert', '');
    bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'modal-title');

    const actions = config.actions || [];
    const actionHTML = actions.map(function (action, index) {
      const variant = action.variant ? ' btn-' + action.variant : '';
      return '<button type="button" class="btn' + variant + (action.primary ? ' btn-primary' : '') + '" data-modal-action="' +
        escapeHTML(action.value || String(index)) + '">' + escapeHTML(action.label) + '</button>';
    }).join('');

    modal.innerHTML =
      '<div class="modal-head">' +
        '<div>' +
          (config.kicker ? '<div class="modal-kicker">' + escapeHTML(config.kicker) + '</div>' : '') +
          '<h2 id="modal-title">' + escapeHTML(config.title || '') + '</h2>' +
        '</div>' +
        (config.closable === false ? '' : '<button type="button" class="modal-close" data-modal-close aria-label="Close dialog">✕</button>') +
      '</div>' +
      '<div class="modal-body">' + (config.bodyHTML || '') + '</div>' +
      (actionHTML ? '<div class="modal-actions">' + actionHTML + '</div>' : '');

    backdrop.appendChild(modal);
    r.modalRoot.appendChild(backdrop);

    if (config.closable !== false) {
      backdrop.addEventListener('click', function (event) {
        if (event.target === backdrop) closeModal();
      });
      const closeBtn = modal.querySelector('[data-modal-close]');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
    }

    modal.querySelectorAll('[data-modal-action]').forEach(function (button) {
      button.addEventListener('click', function () {
        const value = button.getAttribute('data-modal-action');
        const action = actions.filter(function (item, index) {
          return (item.value || String(index)) === value;
        })[0];
        const shouldClose = !!action && action.close !== false;
        if (config.onAction) config.onAction(value, closeModal, button);
        if (shouldClose) closeModal();
      });
    });

    function onKey(event) {
      if (event.key === 'Escape' && config.closable !== false) {
        event.preventDefault();
        closeModal();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusables = modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKey, true);
    modalCleanup = function () {
      document.removeEventListener('keydown', onKey, true);
    };

    requestAnimationFrame(function () {
      backdrop.classList.add('is-open');
      const focusTarget = modal.querySelector('[data-modal-action]') || modal.querySelector('[data-modal-close]');
      if (focusTarget) focusTarget.focus();
    });

    return { backdrop: backdrop, modal: modal };
  }

  function starsHTML(count) {
    let out = '<div class="stars-display" aria-label="' + count + ' of 3 stars">';
    for (let i = 0; i < 3; i += 1) {
      out += '<span class="star' + (i < count ? ' is-on' : '') + '">' + (i < count ? '★' : '☆') + '</span>';
    }
    return out + '</div>';
  }

  function scoreRows(result) {
    return '<div class="score-card">' +
      '<div class="score-row"><span>Base</span><strong>100</strong></div>' +
      '<div class="score-row"><span>Efficiency</span><strong>+' + result.score.bonus + '</strong></div>' +
      '<div class="score-row"><span>Moves</span><strong>' + result.moves + ' / ' + result.par + ' par</strong></div>' +
      '<div class="score-row"><span>Hints</span><strong>−' + result.score.hintPenalty + '</strong></div>' +
      '<div class="score-row score-row--total"><span>Total</span><strong>' + result.score.total + '</strong></div>' +
    '</div>';
  }

  function showWinModal(options) {
    const result = options.result;
    const next = options.next;
    const actions = [];
    if (next) {
      actions.push({ label: 'Next Line →', value: 'next', primary: true, variant: 'primary' });
    }
    actions.push({ label: 'Replay', value: 'replay', variant: 'soft' });
    actions.push({
      label: 'Level Select',
      value: 'levels',
      variant: next ? 'ghost' : 'primary',
      primary: !next
    });

    const bestBadge = options.newBest
      ? '<span class="best-badge">🎉 New best score!</span>'
      : (options.entry && options.entry.bestScore
        ? '<span class="best-badge">Best: ' + options.entry.bestScore + ' pts</span>'
        : '');

    const subtitle = next
      ? 'Line ' + String(next.id).padStart(2, '0') + ' — ' + escapeHTML(next.name) + ' is now unlocked.'
      : 'That was the final line. The whole factory is flowing!';

    openModal({
      kicker: 'Production complete',
      title: 'Line Running!',
      closable: false,
      bodyHTML:
        '<div class="result-hero">' +
          '<span class="result-icon" aria-hidden="true">🎉</span>' +
          starsHTML(result.stars) +
          '<p>' + subtitle + '</p>' +
          bestBadge +
        '</div>' +
        scoreRows(result),
      actions: actions,
      onAction: function (value) {
        if (value === 'next' && next) options.onNext();
        else if (value === 'replay') options.onReplay();
        else options.onLevels();
      }
    });
  }

  const FAIL_TEXT = {
    leak: {
      title: 'Pressure Leak!',
      message: 'Seal every open pipe end. A pipe only works when both sides connect.',
      tip: 'Look for the pulsing coral markers. A T- or cross-piece needs a closed loop around it.'
    },
    disconnected: {
      title: 'Line Disconnected',
      message: 'Start and Finish are not connected.',
      tip: 'Follow the route from the raw crate and rotate the first pipe that points nowhere.'
    },
    missingMachine: {
      title: 'Machine Skipped',
      message: 'Production must pass through every machine on the line.',
      tip: 'Check the numbered machine route in the Line Brief panel.'
    },
    wrongOrder: {
      title: 'Wrong Machine Order',
      message: 'Machines must be visited in numbered order.',
      tip: 'The numbered badges show the required order. Re-route the line before the last machine.'
    }
  };

  function showFailure(options) {
    const info = FAIL_TEXT[options.reason] || {
      title: 'Line Not Ready',
      message: 'The production line is not complete yet.',
      tip: 'Rotate the pipes, then try Start Production again.'
    };

    openModal({
      kicker: 'Line stalled',
      title: info.title,
      closable: true,
      bodyHTML:
        '<div class="result-hero">' +
          '<span class="result-icon result-icon--fail" aria-hidden="true">🛠️</span>' +
          '<p>' + escapeHTML(info.message) + '</p>' +
        '</div>' +
        '<div class="fail-tip">' + escapeHTML(options.extra || info.tip) + '</div>',
      actions: [
        { label: 'Retry Line', value: 'retry', primary: true, variant: 'primary' },
        { label: 'Level Select', value: 'levels', variant: 'ghost' }
      ],
      onAction: function (value) {
        if (value === 'retry') options.onRetry();
        else options.onLevels();
      }
    });
  }

  function showTutorial() {
    openModal({
      kicker: 'How to play',
      title: 'Run the Line',
      closable: true,
      bodyHTML:
        '<div class="tutorial-steps">' +
          '<div class="tutorial-step"><span class="tutorial-num">1</span><div><h3>Rotate pipes</h3><p>Click or tap a pipe to turn it 90° clockwise. Keyboard: focus a pipe and press Enter or Space.</p></div></div>' +
          '<div class="tutorial-step"><span class="tutorial-num">2</span><div><h3>Connect Start to Finish</h3><p>Raw materials leave the crate and must reach the product box. Every port on the board must meet another port — no open ends, no leaks.</p></div></div>' +
          '<div class="tutorial-step"><span class="tutorial-num">3</span><div><h3>Visit machines in order</h3><p>Pass through machine <span class="tutorial-glyph">1</span>, then <span class="tutorial-glyph">2</span>, then <span class="tutorial-glyph">3</span>. Machines are fixed and cannot be rotated.</p></div></div>' +
          '<div class="tutorial-step"><span class="tutorial-num">4</span><div><h3>Seal the loop</h3><p>T- and cross-pipes have extra ports. They must form a closed circulation loop around the main route.</p></div></div>' +
          '<div class="tutorial-step"><span class="tutorial-num">5</span><div><h3>Start Production</h3><p>Press the big button to test the line. Match the par target for a higher score. Hints cost 10 points each.</p></div></div>' +
        '</div>',
      actions: [{ label: 'Got it', value: 'close', primary: true, variant: 'primary' }]
    });
  }

  function toggleRow(label, description, key, value, actionValue) {
    return '<div class="setting-row">' +
      '<div><strong>' + escapeHTML(label) + '</strong><span>' + escapeHTML(description) + '</span></div>' +
      '<button type="button" class="switch" role="switch" aria-label="' + escapeHTML(label) + '" aria-pressed="' + (value ? 'true' : 'false') + '" data-modal-action="' + actionValue + '"></button>' +
    '</div>';
  }

  function showSettings(options) {
    openModal({
      kicker: 'Preferences',
      title: 'Settings',
      closable: true,
      bodyHTML:
        '<div class="settings-list">' +
          toggleRow('Sound effects', 'Soft clicks and production chimes.', 'sound', options.save.settings.sound, 'toggle-sound') +
          toggleRow('Reduced motion', 'Turn off shakes, confetti and flow animation.', 'reducedMotion', options.save.settings.reducedMotion, 'toggle-motion') +
          '<div class="setting-row">' +
            '<div><strong>Reset progress</strong><span>Clears stars, best scores and unlocked lines.</span></div>' +
            '<button type="button" class="btn btn-danger" data-modal-action="reset-progress">Reset</button>' +
          '</div>' +
        '</div>' +
        '<p class="settings-note">' +
          (FF.Storage.isPersistent()
            ? 'Progress is saved automatically in this browser using LocalStorage.'
            : 'LocalStorage is unavailable, so progress will only last until you close this tab.') +
        '</p>',
      actions: [{ label: 'Done', value: 'close', variant: 'ghost' }],
      onAction: function (value, close, button) {
        if (value === 'toggle-sound') {
          const next = button.getAttribute('aria-pressed') !== 'true';
          button.setAttribute('aria-pressed', next ? 'true' : 'false');
          options.onChange('sound', next);
        } else if (value === 'toggle-motion') {
          const next = button.getAttribute('aria-pressed') !== 'true';
          button.setAttribute('aria-pressed', next ? 'true' : 'false');
          options.onChange('reducedMotion', next);
        } else if (value === 'reset-progress') {
          options.onReset();
        }
      }
    });
  }

  function showConfirm(options) {
    openModal({
      kicker: options.kicker || 'Please confirm',
      title: options.title,
      closable: true,
      bodyHTML: '<p class="panel-copy">' + escapeHTML(options.message) + '</p>',
      actions: [
        { label: options.confirmLabel || 'Confirm', value: 'confirm', primary: true, variant: options.danger ? 'danger' : 'primary' },
        { label: 'Cancel', value: 'cancel', variant: 'ghost' }
      ],
      onAction: function (value) {
        if (value === 'confirm' && options.onConfirm) options.onConfirm();
      }
    });
  }

  FF.UI = {
    init: function () {
      refs();
    },
    showScreen,
    renderMenu,
    renderLevels,
    renderGame,
    updateHUD,
    afterRotate,
    updateTile,
    setBusy,
    banner,
    clearBanner,
    showLeaks,
    clearLeaks,
    showHint,
    clearHint,
    toast,
    flashBoard,
    playProduction,
    confetti,
    openModal,
    closeModal,
    isModalOpen,
    showWinModal,
    showFailure,
    showTutorial,
    showSettings,
    showConfirm,
    prefersReducedMotion,
    escapeHTML
  };
})(typeof window !== 'undefined' ? window : globalThis);
