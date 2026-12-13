/* Factory Flow — boot, routing and event wiring */
(function (global) {
  'use strict';

  const FF = global.FF;
  const UI = FF.UI;

  let save = null;
  let session = null;
  let busy = false;

  function $(id) {
    return document.getElementById(id);
  }

  function activeScreen() {
    const screen = document.querySelector('.screen.is-active');
    return screen ? screen.getAttribute('data-screen') : 'menu';
  }

  function applySettings() {
    FF.Audio.setEnabled(save.settings.sound);
    document.documentElement.classList.toggle('reduce-motion', !!save.settings.reducedMotion);
  }

  /* ------------------------------------------------------------------ */
  /* Navigation                                                          */
  /* ------------------------------------------------------------------ */

  function showMenu() {
    UI.closeModal();
    UI.renderMenu(save);
    UI.showScreen('menu');
  }

  function showLevels() {
    UI.closeModal();
    UI.renderLevels(save);
    UI.showScreen('levels');
    FF.Audio.play('click');
  }

  function startLevel(levelId) {
    const level = FF.LEVEL_BY_ID[levelId];
    if (!level) return;

    const entry = save.levels[levelId];
    if (!entry || !entry.unlocked) {
      UI.toast('Finish the previous line to unlock this one.', 'error');
      return;
    }

    UI.closeModal();
    UI.clearBanner();
    busy = false;
    UI.setBusy(false);

    session = new FF.GameSession().start(level);
    save = FF.Storage.setLastLevel(save, levelId);
    UI.showScreen('game');
    UI.renderGame(session, save);

    FF.Audio.play('click');
  }

  /* ------------------------------------------------------------------ */
  /* Gameplay actions                                                    */
  /* ------------------------------------------------------------------ */

  function rotateTile(r, c) {
    if (!session || busy || session.status !== 'playing') return;
    if (session.moveLimitReached) {
      UI.banner('Move limit reached. Press Start Production or reset the line.', 'error');
      FF.Audio.play('error');
      return;
    }

    const tile = session.rotate(r, c);
    if (!tile) return;

    UI.afterRotate(session, tile);
    FF.Audio.play('rotate');

    if (session.moveLimitReached) {
      UI.banner('Move limit reached. Press Start Production to check the line.', 'error');
      FF.Audio.play('error');
    }
  }

  function handleHint() {
    if (!session || busy || session.status === 'won') return;
    const hint = session.useHint();
    if (!hint) {
      UI.banner('Nothing to fix — every pipe is in its solved orientation.', 'success');
      return;
    }
    UI.showHint(hint);
    UI.updateHUD(session);
    UI.banner('Hint: rotate the glowing pipe ' + hint.clicks + ' time' + (hint.clicks === 1 ? '' : 's') + ' clockwise. −10 points.', 'error');
    UI.toast('Hint used: −10 points', 'hint');
    FF.Audio.play('hint');
  }

  function doReset() {
    if (!session) return;
    session.reset();
    busy = false;
    UI.setBusy(false);
    UI.renderGame(session, save);
    UI.toast('Line reset. Try a fresh route!', 'success');
    FF.Audio.play('click');
  }

  function handleReset() {
    if (!session || busy || session.status === 'won') return;
    if (!session.isTouched) {
      doReset();
      return;
    }
    UI.showConfirm({
      kicker: 'Reset line',
      title: 'Restart this puzzle?',
      message: 'Moves and hints will be cleared. Your best score is safe.',
      confirmLabel: 'Reset line',
      danger: true,
      onConfirm: doReset
    });
  }

  function reasonBanner(validation) {
    switch (validation.reason) {
      case 'leak':
        return 'Pressure leak — ' + validation.leaks.length + ' open pipe end' + (validation.leaks.length === 1 ? '' : 's') + '. Seal every port!';
      case 'disconnected':
        return 'Start and Finish are not connected yet.';
      case 'missingMachine':
        return 'The route skips a machine. Visit all machines in order.';
      case 'wrongOrder':
        return 'Machines are out of order. Follow the numbered route.';
      default:
        return 'The line is not ready. Keep rotating!';
    }
  }

  function retryCurrentLevel() {
    doReset();
  }

  function handleProduction() {
    if (!session || busy || session.status === 'won') return;

    const validation = session.validate();

    if (validation.ok) {
      busy = true;
      UI.setBusy(true);
      UI.clearLeaks();
      UI.clearHint();
      UI.updateHUD(session);

      const level = session.level;
      const previousBest = save.levels[level.id].bestScore || 0;
      save = FF.Storage.completeLevel(
        save,
        level.id,
        session.result.stars,
        session.result.score.total,
        session.result.moves
      );
      const entry = save.levels[level.id];
      const newBest = session.result.score.total > previousBest;
      const next = FF.LEVEL_BY_ID[level.id + 1] || null;

      UI.playProduction(validation, session, function () {
        busy = false;
        UI.setBusy(false);
        UI.updateHUD(session);
        FF.Audio.play('success');
        UI.showWinModal({
          level: level,
          result: session.result,
          entry: entry,
          newBest: newBest,
          next: next,
          onNext: function () { if (next) startLevel(next.id); },
          onReplay: function () { startLevel(level.id); },
          onLevels: showLevels
        });
      });
      return;
    }

    UI.showLeaks(validation.leaks);
    UI.flashBoard();
    UI.updateHUD(session);
    FF.Audio.play('error');

    if (session.moveLimitReached) {
      UI.banner('Out of moves — the line is still leaking.', 'error', 2200);
      UI.showFailure({
        reason: validation.reason,
        extra: 'You have used all ' + session.level.moveLimit + ' moves. Reset the line to try a different route.',
        onRetry: retryCurrentLevel,
        onLevels: showLevels
      });
      return;
    }

    UI.banner(reasonBanner(validation), 'error', 3600);
  }

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */

  function openSettings() {
    UI.showSettings({
      save: save,
      onChange: function (key, value) {
        save = FF.Storage.setSetting(save, key, value);
        applySettings();
        FF.Audio.play('click');
        UI.toast(key === 'sound'
          ? (value ? 'Sound on' : 'Sound off')
          : (value ? 'Reduced motion on' : 'Reduced motion off'), 'success');
      },
      onReset: function () {
        UI.showConfirm({
          kicker: 'Reset progress',
          title: 'Erase all progress?',
          message: 'Stars, best scores and unlocked lines will be removed. This cannot be undone.',
          confirmLabel: 'Erase everything',
          danger: true,
          onConfirm: function () {
            save = FF.Storage.reset();
            applySettings();
            UI.closeModal();
            UI.toast('Progress reset. Line 01 is ready.', 'success');
            showMenu();
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------ */
  /* Event wiring                                                        */
  /* ------------------------------------------------------------------ */

  function onKeyDown(event) {
    if (UI.isModalOpen() || busy) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (activeScreen() !== 'game' || !session) return;
    if (event.defaultPrevented) return;

    const tag = document.activeElement ? document.activeElement.tagName : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const key = event.key.toLowerCase();
    if (key === 'r') {
      event.preventDefault();
      handleReset();
    } else if (key === 'h') {
      event.preventDefault();
      handleHint();
    } else if (key === 'p') {
      event.preventDefault();
      handleProduction();
    }
  }

  function bind() {
    $('btn-play').addEventListener('click', showLevels);
    $('btn-continue').addEventListener('click', function () {
      startLevel(Number(this.getAttribute('data-level')) || 1);
    });
    $('btn-howto').addEventListener('click', function () {
      UI.showTutorial();
      FF.Audio.play('click');
    });
    $('btn-menu-settings').addEventListener('click', openSettings);
    $('btn-levels-settings').addEventListener('click', openSettings);
    $('btn-game-settings').addEventListener('click', function () {
      if (!busy) openSettings();
    });

    $('btn-levels-back').addEventListener('click', showMenu);
    $('btn-game-back').addEventListener('click', function () {
      if (!busy) showLevels();
    });

    $('level-grid').addEventListener('click', function (event) {
      const card = event.target.closest('.level-card');
      if (!card) return;
      if (card.getAttribute('aria-disabled') === 'true') {
        UI.toast('Finish the previous line to unlock this one.', 'error');
        FF.Audio.play('error');
        return;
      }
      startLevel(Number(card.getAttribute('data-level')));
    });

    $('board').addEventListener('click', function (event) {
      const pipe = event.target.closest('.tile--pipe');
      if (!pipe) return;
      rotateTile(Number(pipe.getAttribute('data-r')), Number(pipe.getAttribute('data-c')));
    });

    $('btn-hint').addEventListener('click', handleHint);
    $('btn-reset').addEventListener('click', handleReset);
    $('btn-start').addEventListener('click', handleProduction);

    document.addEventListener('keydown', onKeyDown);

    function unlockAudio() {
      FF.Audio.unlock();
    }
    document.addEventListener('pointerdown', unlockAudio, { once: true });
    document.addEventListener('keydown', unlockAudio, { once: true });
  }

  function boot() {
    save = FF.Storage.load();
    applySettings();
    UI.init();
    bind();
    UI.showScreen('menu');
    UI.renderMenu(save);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof window !== 'undefined' ? window : globalThis);
