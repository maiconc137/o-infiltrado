(function () {
  'use strict';

  const Rules = window.InfiltradoRules;
  const AI = window.InfiltradoAI;
  const Icons = window.InfiltradoIcons;

  const STORAGE_STATS_KEY = 'o_infiltrado_stats_v2';
  const STORAGE_PREFS_KEY = 'o_infiltrado_prefs_v1';

  // ==================== PROCEDURAL WEB AUDIO FOLEY ====================
  const SoundFX = (function () {
    let ctx = null;
    let enabled = true;

    function getCtx() {
      if (!enabled) return null;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) ctx = new AudioCtx();
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function tone(freq, duration, type, gainVal, delay) {
      const c = getCtx();
      if (!c) return;
      const now = c.currentTime + (delay || 0);
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainVal || 0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    function noiseBurst(duration, filterFreq, gainVal, delay) {
      const c = getCtx();
      if (!c) return;
      const sampleCount = Math.max(1, Math.floor(c.sampleRate * duration));
      const buffer = c.createBuffer(1, sampleCount, c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
      }
      const src = c.createBufferSource();
      src.buffer = buffer;

      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq || 1600;
      filter.Q.value = 1.1;

      const gain = c.createGain();
      gain.gain.value = gainVal || 0.11;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      src.start(c.currentTime + (delay || 0));
    }

    return {
      setEnabled: function (val) {
        enabled = !!val;
      },
      isEnabled: function () {
        return enabled;
      },
      cardPlace: function () {
        noiseBurst(0.07, 1500, 0.11, 0);
        tone(220, 0.05, 'triangle', 0.04, 0);
      },
      cardFlip: function () {
        noiseBurst(0.08, 2200, 0.12, 0);
        tone(390, 0.07, 'sine', 0.05, 0.02);
      },
      move: function () {
        tone(290, 0.07, 'triangle', 0.07, 0);
        tone(410, 0.09, 'sine', 0.05, 0.04);
      },
      lock: function () {
        tone(145, 0.14, 'triangle', 0.09, 0);
        tone(95, 0.16, 'sine', 0.08, 0.03);
      },
      pin: function () {
        tone(680, 0.04, 'sine', 0.04, 0);
      },
      alibi: function () {
        tone(440, 0.09, 'sine', 0.06, 0);
        tone(587.33, 0.14, 'sine', 0.06, 0.07);
      },
      alert: function () {
        tone(233.08, 0.16, 'triangle', 0.08, 0);
        tone(174.61, 0.24, 'sawtooth', 0.045, 0.09);
      },
      win: function () {
        tone(293.66, 0.18, 'triangle', 0.06, 0);
        tone(349.23, 0.18, 'triangle', 0.06, 0.08);
        tone(440.0, 0.24, 'triangle', 0.06, 0.16);
        tone(523.25, 0.36, 'sine', 0.06, 0.24);
      }
    };
  })();

  // ==================== APP STATE & TIMERS ====================
  const appConfig = {
    mode: 'vs-ai',
    humanRole: 'investigator',
    difficulty: 'esperto',
    guideOn: true,
    soundOn: true
  };

  let gameState = null;
  let aiMemory = null;
  let pendingTimers = [];

  const ui = {
    selectedCardId: null,
    draggingCardId: null,
    draftPlacements: [],
    draftSurveillanceCell: null,
    hoverSurveillanceCell: null,
    resolveIndex: 0,
    activeSuspectId: null,
    lastRoundOutcome: null,
    privacyUnlockedPhase: null,
    isAnimating: false,
    recentlyMovedIds: [],
    playerMarks: {}, // suspectId -> 'suspect' | 'target' | 'clear'
    activeSideTab: 'log',
    activeRulesTab: 'digital'
  };

  function scheduleTimer(fn, ms) {
    const id = setTimeout(function () {
      pendingTimers = pendingTimers.filter(function (t) {
        return t !== id;
      });
      fn();
    }, ms);
    pendingTimers.push(id);
    return id;
  }

  function clearPendingTimers() {
    for (let i = 0; i < pendingTimers.length; i++) {
      clearTimeout(pendingTimers[i]);
    }
    pendingTimers = [];
  }

  // ==================== DOM REFERENCES ====================
  const el = {
    screenStart: document.getElementById('screen-start'),
    screenGame: document.getElementById('screen-game'),

    modeSolo: document.getElementById('mode-solo'),
    modeLocal2p: document.getElementById('mode-local-2p'),
    soloOptions: document.getElementById('solo-options'),
    roleInvestigator: document.getElementById('role-investigator'),
    roleConspirator: document.getElementById('role-conspirator'),
    diffIniciante: document.getElementById('diff-iniciante'),
    diffEsperto: document.getElementById('diff-esperto'),

    statGames: document.getElementById('stat-games'),
    statInvWins: document.getElementById('stat-inv-wins'),
    statConWins: document.getElementById('stat-con-wins'),
    statStreak: document.getElementById('stat-streak'),
    btnResetStats: document.getElementById('btn-reset-stats'),

    btnStartGame: document.getElementById('btn-start-game'),
    btnOpenRulesStart: document.getElementById('btn-open-rules-start'),

    btnHome: document.getElementById('btn-home'),
    roleBadge: document.getElementById('role-badge'),
    roundTrack: document.getElementById('round-track'),
    portoMeter: document.getElementById('porto-meter'),
    portoPips: document.getElementById('porto-pips'),
    portoCount: document.getElementById('porto-count'),
    stationMeter: document.getElementById('station-meter'),
    stationPips: document.getElementById('station-pips'),
    stationCount: document.getElementById('station-count'),
    btnToggleGuide: document.getElementById('btn-toggle-guide'),
    btnToggleSound: document.getElementById('btn-toggle-sound'),
    btnOpenRulesGame: document.getElementById('btn-open-rules-game'),

    cityGrid: document.getElementById('city-grid'),
    boardFxSvg: document.getElementById('board-fx-svg'),
    boardStampLayer: document.getElementById('board-stamp-layer'),
    alibisStrip: document.getElementById('alibis-strip'),
    alibisList: document.getElementById('alibis-list'),
    notebookHint: document.getElementById('notebook-hint'),

    phaseBanner: document.getElementById('phase-banner'),
    phaseTitle: document.getElementById('phase-title'),
    phaseInstruction: document.getElementById('phase-instruction'),
    guideTipBox: document.getElementById('guide-tip-box'),
    guideTipText: document.getElementById('guide-tip-text'),
    actionTray: document.getElementById('action-tray'),
    sideTabs: document.getElementById('side-tabs'),
    tabBtnLog: document.getElementById('tab-btn-log'),
    tabBtnRef: document.getElementById('tab-btn-ref'),
    tabPaneLog: document.getElementById('tab-pane-log'),
    tabPaneRef: document.getElementById('tab-pane-ref'),
    eventLog: document.getElementById('event-log'),

    privacyOverlay: document.getElementById('privacy-overlay'),
    privacyBadge: document.getElementById('privacy-badge'),
    privacyTitle: document.getElementById('privacy-title'),
    privacyDesc: document.getElementById('privacy-desc'),
    btnPrivacyReady: document.getElementById('btn-privacy-ready'),

    modalRules: document.getElementById('modal-rules'),
    rulesTabDigital: document.getElementById('rules-tab-digital'),
    rulesTabTabletop: document.getElementById('rules-tab-tabletop'),
    rulesPaneDigital: document.getElementById('rules-pane-digital'),
    rulesPaneTabletop: document.getElementById('rules-pane-tabletop'),
    btnCloseRules: document.getElementById('btn-close-rules'),
    btnCloseRulesBottom: document.getElementById('btn-close-rules-bottom'),

    modalGameover: document.getElementById('modal-gameover'),
    gameoverStamp: document.getElementById('gameover-stamp'),
    gameoverBanner: document.getElementById('gameover-banner'),
    gameoverAward: document.getElementById('gameover-award'),
    gameoverWinner: document.getElementById('gameover-winner'),
    gameoverReason: document.getElementById('gameover-reason'),
    dossierAvatar: document.getElementById('dossier-avatar'),
    dossierInfiltratorName: document.getElementById('dossier-infiltrator-name'),
    dossierInfiltratorRole: document.getElementById('dossier-infiltrator-role'),
    dossierHomeLoc: document.getElementById('dossier-home-loc'),
    dossierEndLoc: document.getElementById('dossier-end-loc'),
    dossierTrail: document.getElementById('dossier-trail'),
    dossierRounds: document.getElementById('dossier-rounds'),
    dossierCleared: document.getElementById('dossier-cleared'),
    dossierPorto: document.getElementById('dossier-porto'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    btnSwapRole: document.getElementById('btn-swap-role'),
    btnGameoverMenu: document.getElementById('btn-gameover-menu')
  };

  // ==================== PERSISTENCE ====================
  function loadStats() {
    try {
      const raw = localStorage.getItem(STORAGE_STATS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          games: Number(parsed.games) || 0,
          invWins: Number(parsed.invWins) || 0,
          conWins: Number(parsed.conWins) || 0,
          streak: Number(parsed.streak) || 0
        };
      }
    } catch (e) {}
    return { games: 0, invWins: 0, conWins: 0, streak: 0 };
  }

  function saveStats(stats) {
    try {
      localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
    } catch (e) {}
  }

  function recordMatchWin(winner) {
    const stats = loadStats();
    stats.games += 1;
    if (winner === 'investigator') stats.invWins += 1;
    else if (winner === 'conspirator') stats.conWins += 1;

    if (gameState.mode === 'vs-ai') {
      const humanWon = winner === gameState.humanRole;
      stats.streak = humanWon ? stats.streak + 1 : 0;
    }
    saveStats(stats);
    renderStats();
  }

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_PREFS_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.guideOn === 'boolean') appConfig.guideOn = p.guideOn;
        if (typeof p.soundOn === 'boolean') appConfig.soundOn = p.soundOn;
      }
    } catch (e) {}
    SoundFX.setEnabled(appConfig.soundOn);
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_PREFS_KEY,
        JSON.stringify({ guideOn: appConfig.guideOn, soundOn: appConfig.soundOn })
      );
    } catch (e) {}
  }

  function renderStats() {
    const stats = loadStats();
    el.statGames.textContent = String(stats.games);
    el.statInvWins.textContent = String(stats.invWins);
    el.statConWins.textContent = String(stats.conWins);
    el.statStreak.textContent = String(stats.streak);
  }

  // ==================== HELPERS ====================
  function isHumanConspirator() {
    if (!gameState) return false;
    if (gameState.mode === 'local-2p') return true;
    return gameState.humanRole === 'conspirator';
  }

  function isHumanInvestigator() {
    if (!gameState) return false;
    if (gameState.mode === 'local-2p') return true;
    return gameState.humanRole === 'investigator';
  }

  function shouldShowInfiltratorMark() {
    if (!gameState) return false;
    if (gameState.winner) return true;
    if (gameState.mode === 'vs-ai') {
      return gameState.humanRole === 'conspirator';
    }
    return (
      gameState.phase === 'CONSPIRATOR_BLUFF' &&
      ui.privacyUnlockedPhase === 'CONSPIRATOR_BLUFF'
    );
  }

  function shouldShowNotebookMarks() {
    if (!gameState) return false;
    if (gameState.mode === 'vs-ai') {
      return gameState.humanRole === 'investigator';
    }
    // In 2-player local mode, hide Investigator's marks while Conspirator plans in secret
    return gameState.phase !== 'CONSPIRATOR_BLUFF';
  }

  function addLog(text, type) {
    if (!gameState) return;
    gameState.log.unshift({
      round: gameState.round,
      text: text,
      type: type || 'normal'
    });
  }

  function locName(cellId) {
    const loc = Rules.LOCATIONS[cellId];
    return loc ? loc.name : '?';
  }

  function suspectShort(s) {
    return s.num + ' ' + s.name;
  }

  function formatCard(card) {
    const suit = Rules.SUITS[card.suit];
    return card.rank + suit.symbol;
  }

  // ==================== VISUAL FX (ARROWS, STAMPS, SHAKE) ====================
  function getTileCenterRelative(cellId) {
    const tile = el.cityGrid.querySelector('[data-cell-id="' + cellId + '"]');
    if (!tile) return null;
    const frameRect = el.boardFxSvg.getBoundingClientRect();
    if (!frameRect.width || !frameRect.height) return null;
    const r = tile.getBoundingClientRect();
    return {
      x: r.left - frameRect.left + r.width / 2,
      y: r.top - frameRect.top + r.height / 2,
      w: frameRect.width,
      h: frameRect.height
    };
  }

  function drawBoardArrow(fromCell, toCell, variant) {
    const p1 = getTileCenterRelative(fromCell);
    const p2 = getTileCenterRelative(toCell);
    if (!p1 || !p2) return;

    el.boardFxSvg.setAttribute('viewBox', '0 0 ' + p1.w + ' ' + p1.h);
    const ns = 'http://www.w3.org/2000/svg';

    const defs = document.createElementNS(ns, 'defs');
    const markerId = 'arrow-head-' + variant + '-' + Date.now();
    const marker = document.createElementNS(ns, 'marker');
    marker.setAttribute('id', markerId);
    marker.setAttribute('markerWidth', '8');
    marker.setAttribute('markerHeight', '8');
    marker.setAttribute('refX', '6');
    marker.setAttribute('refY', '4');
    marker.setAttribute('orient', 'auto');
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('points', '0 1, 7 4, 0 7');
    poly.setAttribute('fill', variant === 'hearts' ? '#d64246' : '#d8a348');
    marker.appendChild(poly);
    defs.appendChild(marker);
    el.boardFxSvg.appendChild(defs);

    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const cx = mx - dy * 0.22;
    const cy = my + dx * 0.22;

    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M ' + p1.x + ' ' + p1.y + ' Q ' + cx + ' ' + cy + ' ' + p2.x + ' ' + p2.y);
    path.setAttribute('class', 'fx-arrow-path fx-arrow-' + variant);
    path.setAttribute('marker-end', 'url(#' + markerId + ')');
    el.boardFxSvg.appendChild(path);

    if (variant === 'hearts') {
      const cx2 = mx + dy * 0.22;
      const cy2 = my - dx * 0.22;
      const path2 = document.createElementNS(ns, 'path');
      path2.setAttribute('d', 'M ' + p2.x + ' ' + p2.y + ' Q ' + cx2 + ' ' + cy2 + ' ' + p1.x + ' ' + p1.y);
      path2.setAttribute('class', 'fx-arrow-path fx-arrow-hearts');
      path2.setAttribute('marker-end', 'url(#' + markerId + ')');
      el.boardFxSvg.appendChild(path2);
    }

    scheduleTimer(function () {
      el.boardFxSvg.innerHTML = '';
    }, 1150);
  }

  function spawnTileStamp(cellId, text, colorVariant) {
    const pos = getTileCenterRelative(cellId);
    if (!pos) return;
    const stamp = document.createElement('div');
    stamp.className = 'board-stamp stamp-' + (colorVariant || 'brass');
    stamp.style.left = pos.x + 'px';
    stamp.style.top = pos.y + 'px';
    stamp.textContent = text;
    el.boardStampLayer.appendChild(stamp);

    scheduleTimer(function () {
      if (stamp.parentNode) stamp.parentNode.removeChild(stamp);
    }, 1200);
  }

  function triggerBoardShake() {
    const frame = el.boardFxSvg.parentElement;
    if (!frame) return;
    frame.classList.remove('is-shaking');
    void frame.offsetWidth;
    frame.classList.add('is-shaking');
  }

  // ==================== START & GAME FLOW ====================
  function startNewGame() {
    clearPendingTimers();
    el.boardFxSvg.innerHTML = '';
    el.boardStampLayer.innerHTML = '';

    gameState = Rules.createInitialState({
      mode: appConfig.mode,
      humanRole: appConfig.humanRole,
      difficulty: appConfig.difficulty
    });
    aiMemory = AI.createInvestigatorMemory();
    ui.playerMarks = {};
    resetRoundUI();

    el.screenStart.classList.add('hidden');
    el.screenGame.classList.remove('hidden');
    el.modalGameover.classList.add('hidden');
    el.privacyOverlay.classList.add('hidden');

    addLog('Caso aberto. 9 suspeitos distribuídos pelos distritos.', 'round');
    beginConspiratorBluffPhase();
  }

  function resetRoundUI() {
    ui.selectedCardId = null;
    ui.draggingCardId = null;
    ui.draftPlacements = [];
    ui.draftSurveillanceCell = null;
    ui.hoverSurveillanceCell = null;
    ui.resolveIndex = 0;
    ui.activeSuspectId = null;
    ui.lastRoundOutcome = null;
    ui.privacyUnlockedPhase = null;
    ui.isAnimating = false;
    ui.recentlyMovedIds = [];
  }

  function beginConspiratorBluffPhase() {
    gameState.phase = 'CONSPIRATOR_BLUFF';
    resetRoundUI();
    addLog('— Rodada ' + gameState.round + ' de ' + gameState.maxRounds + ' —', 'round');

    if (gameState.mode === 'vs-ai' && gameState.humanRole === 'investigator') {
      const placements = AI.chooseBluffPlacements(gameState, gameState.difficulty);
      Rules.placeConspiratorCards(gameState, placements);
      SoundFX.cardPlace();
      addLog(
        'Conspirador posicionou 2 cartas ocultas em ' +
          locName(placements[0].cellId) +
          ' e ' +
          locName(placements[1].cellId) +
          '.',
        'normal'
      );
      beginInvestigatorSurveillancePhase();
      return;
    }

    if (gameState.mode === 'local-2p') {
      showPrivacyOverlay(
        'Passe o aparelho para o Conspirador',
        'O Investigador não pode olhar agora: vamos mostrar sua mão de 4 cartas e o seu Infiltrado.'
      );
    }

    renderAll();
  }

  function beginInvestigatorSurveillancePhase() {
    gameState.phase = 'INVESTIGATOR_SURVEILLANCE';
    ui.draftSurveillanceCell = null;
    ui.hoverSurveillanceCell = null;
    ui.privacyUnlockedPhase = null;

    if (gameState.mode === 'vs-ai' && gameState.humanRole === 'conspirator') {
      const survCell = AI.chooseSurveillance(gameState, aiMemory, gameState.difficulty);
      Rules.setSurveillance(gameState, survCell);
      addLog('Investigador posicionou Vigilância em ' + locName(survCell) + '.', 'normal');
      beginRevealPhase();
      return;
    }

    if (gameState.mode === 'local-2p') {
      showPrivacyOverlay(
        'Passe o aparelho para o Investigador',
        'O Conspirador já colocou 2 cartas ocultas no mapa. Agora é sua vez de posicionar a Vigilância.'
      );
    }

    renderAll();
  }

  function beginRevealPhase() {
    gameState.phase = 'REVEAL_RESOLVE';
    ui.resolveIndex = 0;
    ui.activeSuspectId = null;
    ui.recentlyMovedIds = [];

    for (let i = 0; i < gameState.placedCards.length; i++) {
      gameState.placedCards[i].revealed = true;
    }
    SoundFX.cardFlip();
    addLog(
      'Cartas reveladas: ' +
        formatCard(gameState.placedCards[0].card) +
        ' em ' +
        locName(gameState.placedCards[0].cellId) +
        ' e ' +
        formatCard(gameState.placedCards[1].card) +
        ' em ' +
        locName(gameState.placedCards[1].cellId) +
        '.',
      'normal'
    );

    renderAll();

    if (!isHumanConspirator()) {
      ui.isAnimating = true;
      renderActionTray();
      scheduleTimer(processCurrentRevealCard, 480);
    } else {
      processCurrentRevealCard();
    }
  }

  function advanceRevealStep() {
    ui.resolveIndex += 1;
    if (ui.resolveIndex >= gameState.placedCards.length) {
      ui.isAnimating = false;
      beginInterrogationPhase();
      return;
    }

    if (!isHumanConspirator()) {
      renderAll();
      scheduleTimer(processCurrentRevealCard, 520);
    } else {
      processCurrentRevealCard();
    }
  }

  function processCurrentRevealCard() {
    if (ui.resolveIndex >= gameState.placedCards.length) {
      ui.isAnimating = false;
      beginInterrogationPhase();
      return;
    }

    const entry = gameState.placedCards[ui.resolveIndex];
    const suit = entry.card.suit;

    if (suit === 'diamonds') {
      Rules.applyDiamondsLock(gameState, entry.cellId);
      const suspectsHere = Rules.getActiveSuspectsAt(gameState, entry.cellId).map(function (s) {
        return s.id;
      });
      AI.updateInvestigatorMemory(aiMemory, { type: 'diamonds', suspectIds: suspectsHere });
      entry.resolved = true;
      entry.summaryText = 'Suborno: ' + locName(entry.cellId) + ' travado nesta rodada.';
      SoundFX.lock();
      addLog('♦ Suborno travou ' + locName(entry.cellId) + ' contra interrogatórios.', 'alert');
      renderAll();
      spawnTileStamp(entry.cellId, 'TRAVADO ♦', 'brass');
      advanceRevealStep();
      return;
    }

    if (suit === 'clubs') {
      entry.resolved = true;
      entry.summaryText = 'Blefe: nenhum efeito aplicado.';
      SoundFX.cardPlace();
      addLog('♣ Paus em ' + locName(entry.cellId) + ' era apenas blefe (sem efeito).', 'normal');
      renderAll();
      spawnTileStamp(entry.cellId, 'BLEFE ♣', 'muted');
      advanceRevealStep();
      return;
    }

    if (suit === 'spades') {
      const suspectsHere = Rules.getActiveSuspectsAt(gameState, entry.cellId);
      if (suspectsHere.length === 0) {
        entry.resolved = true;
        entry.summaryText = 'Local vazio no momento da revelação — sem efeito.';
        addLog('♠ Espadas em ' + locName(entry.cellId) + ' não encontrou suspeitos.', 'normal');
        renderAll();
        spawnTileStamp(entry.cellId, 'VAZIO', 'muted');
        advanceRevealStep();
        return;
      }

      if (!isHumanConspirator()) {
        const move = AI.chooseSpadesMove(gameState, entry.cellId, gameState.difficulty);
        if (move) {
          Rules.applySpadesMove(gameState, move.suspectId, move.targetCellId);
          AI.updateInvestigatorMemory(aiMemory, {
            type: 'spades',
            suspectId: move.suspectId,
            toCell: move.targetCellId
          });
          const movedSuspect = Rules.getSuspectById(gameState, move.suspectId);
          ui.recentlyMovedIds = [move.suspectId];
          SoundFX.move();
          entry.summaryText =
            'Fuga: ' +
            suspectShort(movedSuspect) +
            ' foi de ' +
            locName(entry.cellId) +
            ' para ' +
            locName(move.targetCellId) +
            '.';
          addLog('♠ ' + entry.summaryText, move.targetCellId === 0 ? 'alert' : 'normal');
          entry.resolved = true;
          renderAll();
          drawBoardArrow(entry.cellId, move.targetCellId, 'spades');
        } else {
          entry.resolved = true;
        }
        advanceRevealStep();
        return;
      }

      ui.isAnimating = false;
      ui.activeSuspectId = suspectsHere.length === 1 ? suspectsHere[0].id : null;
      renderAll();
      return;
    }

    if (suit === 'hearts') {
      const suspectsHere = Rules.getActiveSuspectsAt(gameState, entry.cellId);
      const adjWithSuspects = Rules.getAdjacentIds(entry.cellId).filter(function (nid) {
        return Rules.getActiveSuspectsAt(gameState, nid).length > 0;
      });

      if (suspectsHere.length === 0 || adjWithSuspects.length === 0) {
        entry.resolved = true;
        entry.summaryText = 'Sem par vizinho para trocar — sem efeito.';
        addLog('♥ Copas em ' + locName(entry.cellId) + ' não tinha vizinho disponível.', 'normal');
        renderAll();
        spawnTileStamp(entry.cellId, 'SEM PAR', 'muted');
        advanceRevealStep();
        return;
      }

      if (!isHumanConspirator()) {
        const swap = AI.chooseHeartsSwap(gameState, entry.cellId, gameState.difficulty);
        if (swap) {
          const res = Rules.applyHeartsSwap(gameState, swap.suspectAId, swap.suspectBId);
          AI.updateInvestigatorMemory(aiMemory, {
            type: 'hearts',
            suspectAId: res.suspectAId,
            suspectBId: res.suspectBId
          });
          const sA = Rules.getSuspectById(gameState, res.suspectAId);
          const sB = Rules.getSuspectById(gameState, res.suspectBId);
          ui.recentlyMovedIds = [res.suspectAId, res.suspectBId];
          SoundFX.move();
          entry.summaryText =
            'Multidão: ' +
            suspectShort(sA) +
            ' (' +
            locName(res.cellA) +
            ') ↔ ' +
            suspectShort(sB) +
            ' (' +
            locName(res.cellB) +
            ').';
          addLog('♥ ' + entry.summaryText, 'normal');
          entry.resolved = true;
          renderAll();
          drawBoardArrow(res.cellA, res.cellB, 'hearts');
        } else {
          entry.resolved = true;
        }
        advanceRevealStep();
        return;
      }

      ui.isAnimating = false;
      ui.activeSuspectId = suspectsHere.length === 1 ? suspectsHere[0].id : null;
      renderAll();
      return;
    }
  }

  function beginInterrogationPhase() {
    gameState.phase = 'INTERROGATION';
    ui.activeSuspectId = null;

    if (!isHumanInvestigator()) {
      const choice = AI.chooseInterrogation(gameState, aiMemory, gameState.difficulty);
      if (!choice) {
        ui.lastRoundOutcome = {
          outcome: 'no_reachable',
          message: 'O Investigador não tinha suspeitos alcançáveis (locais vazios ou travados por ♦).'
        };
        addLog(ui.lastRoundOutcome.message, 'normal');
        gameState.phase = 'ROUND_FEEDBACK';
        renderAll();
        return;
      }
      executeInterrogation(choice.suspectId, choice.action);
      return;
    }

    const reachableCells = Rules.getReachableInterrogationCells(gameState);
    const reachableSuspects = [];
    for (let i = 0; i < reachableCells.length; i++) {
      const list = Rules.getActiveSuspectsAt(gameState, reachableCells[i]);
      for (let j = 0; j < list.length; j++) {
        reachableSuspects.push(list[j]);
      }
    }
    if (reachableSuspects.length === 1) {
      ui.activeSuspectId = reachableSuspects[0].id;
    }

    renderAll();
  }

  function executeInterrogation(suspectId, action) {
    const res = Rules.applyInterrogation(gameState, suspectId, action);
    const target = Rules.getSuspectById(gameState, res.suspectId);
    const label = suspectShort(target);

    if (res.outcome === 'innocent_cleared') {
      AI.updateInvestigatorMemory(aiMemory, { type: 'eliminated', suspectId: res.suspectId });
      SoundFX.alibi();
      ui.lastRoundOutcome = {
        outcome: res.outcome,
        timePenalty: 0,
        message: label + ' apresentou álibi e foi liberado da investigação.'
      };
      addLog(label + ' inocentado com álibi.', 'good');
      gameState.phase = 'ROUND_FEEDBACK';
      renderAll();
      spawnTileStamp(res.cellId, 'ÁLIBI ✓', 'verdigris');
    } else if (res.outcome === 'no_alibi') {
      AI.updateInvestigatorMemory(aiMemory, { type: 'no_alibi', suspectId: res.suspectId });
      SoundFX.alert();
      ui.lastRoundOutcome = {
        outcome: res.outcome,
        timePenalty: 0,
        message: 'DESCOBERTA! ' + label + ' NÃO tem álibi e permanece no mapa!'
      };
      addLog(label + ' não possui álibi!', 'alert');
      gameState.phase = 'ROUND_FEEDBACK';
      renderAll();
      triggerBoardShake();
      spawnTileStamp(res.cellId, 'SEM ÁLIBI!', 'crimson');
    } else if (res.outcome === 'arrest_wrong') {
      AI.updateInvestigatorMemory(aiMemory, { type: 'eliminated', suspectId: res.suspectId });
      SoundFX.alert();
      ui.lastRoundOutcome = {
        outcome: res.outcome,
        timePenalty: 1,
        message:
          'Prisão errada em ' +
          label +
          '! Era inocente — você perdeu a próxima rodada.'
      };
      addLog('Prisão errada em ' + label + '! +1 rodada perdida.', 'alert');
      gameState.phase = 'ROUND_FEEDBACK';
      renderAll();
      triggerBoardShake();
      spawnTileStamp(res.cellId, 'INOCENTE!', 'crimson');
    } else if (res.outcome === 'arrest_success') {
      SoundFX.win();
      addLog('PRISÃO CERTEIRA! ' + label + ' era o Infiltrado!', 'good');
      finishGame();
    }
  }

  function finishRoundAndAdvance() {
    const penalty = ui.lastRoundOutcome ? ui.lastRoundOutcome.timePenalty || 0 : 0;
    Rules.advanceRound(gameState, penalty);

    if (gameState.winner) {
      SoundFX.win();
      if (gameState.winReason === 'porto_escape') {
        addLog('Porto lotado com o Infiltrado! Ele escapou na multidão.', 'alert');
      } else if (gameState.winReason === 'station_escape') {
        addLog('Estação sem testemunhas! O Infiltrado embarcou sozinho no trem.', 'alert');
      } else {
        addLog('Fim das 5 rodadas! O Conspirador protegeu o Infiltrado.', 'alert');
      }
      finishGame();
      return;
    }

    if (gameState.lastFailedEscapes && gameState.lastFailedEscapes.length > 0) {
      for (let i = 0; i < gameState.lastFailedEscapes.length; i++) {
        const fe = gameState.lastFailedEscapes[i];
        AI.updateInvestigatorMemory(aiMemory, {
          type: 'cleared_by_failed_escape',
          suspectIds: fe.clearedSuspectIds
        });
        const listStr = fe.clearedSuspectIds
          .map(function (id) {
            return suspectShort(Rules.getSuspectById(gameState, id));
          })
          .join(', ');
        if (fe.route === 'porto') {
          addLog('Porto tinha 3+ suspeitos, mas ninguém fugiu — o Infiltrado NÃO está entre ' + listStr + '!', 'good');
        } else {
          addLog('Estação estava sem testemunhas, mas ninguém fugiu — ' + listStr + ' NÃO é o Infiltrado!', 'good');
        }
      }
    }

    beginConspiratorBluffPhase();
  }

  function finishGame() {
    recordMatchWin(gameState.winner);
    renderAll();
    openGameoverModal();
  }

  // ==================== INTERACTIONS ====================
  function assignCardToCell(cardId, cellId) {
    const existingCardIdx = ui.draftPlacements.findIndex(function (p) {
      return p.cardId === cardId;
    });
    if (existingCardIdx !== -1) {
      ui.draftPlacements.splice(existingCardIdx, 1);
    }

    const occupiedIdx = ui.draftPlacements.findIndex(function (p) {
      return p.cellId === cellId;
    });
    if (occupiedIdx !== -1) {
      ui.draftPlacements.splice(occupiedIdx, 1);
    }

    if (ui.draftPlacements.length >= 2) {
      ui.draftPlacements.shift();
    }
    ui.draftPlacements.push({ cardId: cardId, cellId: cellId });
    ui.selectedCardId = null;
    ui.draggingCardId = null;
    SoundFX.cardPlace();
    renderAll();
  }

  function onHandCardClick(cardId) {
    if (gameState.phase !== 'CONSPIRATOR_BLUFF' || !isHumanConspirator()) return;
    const existingIdx = ui.draftPlacements.findIndex(function (p) {
      return p.cardId === cardId;
    });
    if (existingIdx !== -1) {
      ui.draftPlacements.splice(existingIdx, 1);
      ui.selectedCardId = cardId;
      renderAll();
      return;
    }
    ui.selectedCardId = ui.selectedCardId === cardId ? null : cardId;
    renderAll();
  }

  function onTileClick(cellId) {
    if (!gameState || ui.isAnimating) return;

    if (gameState.phase === 'CONSPIRATOR_BLUFF' && isHumanConspirator()) {
      if (ui.selectedCardId) {
        assignCardToCell(ui.selectedCardId, cellId);
      } else {
        const idx = ui.draftPlacements.findIndex(function (p) {
          return p.cellId === cellId;
        });
        if (idx !== -1) {
          ui.draftPlacements.splice(idx, 1);
          renderAll();
        }
      }
      return;
    }

    if (gameState.phase === 'INVESTIGATOR_SURVEILLANCE' && isHumanInvestigator()) {
      ui.draftSurveillanceCell = cellId;
      SoundFX.cardPlace();
      renderAll();
      return;
    }

    if (gameState.phase === 'REVEAL_RESOLVE' && isHumanConspirator()) {
      const entry = gameState.placedCards[ui.resolveIndex];
      if (!entry) return;

      if (entry.card.suit === 'spades' && ui.activeSuspectId) {
        const adj = Rules.getAdjacentIds(entry.cellId);
        if (adj.indexOf(cellId) !== -1) {
          const movedId = ui.activeSuspectId;
          const movedSuspect = Rules.getSuspectById(gameState, movedId);
          Rules.applySpadesMove(gameState, movedId, cellId);
          AI.updateInvestigatorMemory(aiMemory, {
            type: 'spades',
            suspectId: movedId,
            toCell: cellId
          });
          ui.recentlyMovedIds = [movedId];
          SoundFX.move();
          entry.summaryText =
            'Fuga: ' +
            suspectShort(movedSuspect) +
            ' foi de ' +
            locName(entry.cellId) +
            ' para ' +
            locName(cellId) +
            '.';
          addLog('♠ ' + entry.summaryText, cellId === 0 ? 'alert' : 'normal');
          entry.resolved = true;
          ui.activeSuspectId = null;
          renderAll();
          drawBoardArrow(entry.cellId, cellId, 'spades');
          advanceRevealStep();
        }
        return;
      }

      if (entry.card.suit === 'hearts' && ui.activeSuspectId) {
        const adj = Rules.getAdjacentIds(entry.cellId);
        if (adj.indexOf(cellId) !== -1) {
          const neighborSuspects = Rules.getActiveSuspectsAt(gameState, cellId);
          if (neighborSuspects.length === 1) {
            performHumanHeartsSwap(entry, ui.activeSuspectId, neighborSuspects[0].id);
          }
        }
      }
    }
  }

  function onTileDoubleClick(cellId) {
    if (!gameState || ui.isAnimating) return;
    if (gameState.phase === 'INVESTIGATOR_SURVEILLANCE' && isHumanInvestigator()) {
      Rules.setSurveillance(gameState, cellId);
      addLog('Investigador posicionou Vigilância em ' + locName(cellId) + '.', 'normal');
      beginRevealPhase();
    }
  }

  function onSuspectClick(suspectId, event) {
    if (event) event.stopPropagation();
    if (ui.isAnimating) return;
    const suspect = Rules.getSuspectById(gameState, suspectId);
    if (!suspect || suspect.eliminated) return;

    if (gameState.phase === 'REVEAL_RESOLVE' && isHumanConspirator()) {
      const entry = gameState.placedCards[ui.resolveIndex];
      if (!entry) return;

      if (suspect.cellId === entry.cellId) {
        ui.activeSuspectId = suspect.id;
        renderAll();
        return;
      }

      if (entry.card.suit === 'hearts' && ui.activeSuspectId) {
        const adj = Rules.getAdjacentIds(entry.cellId);
        if (adj.indexOf(suspect.cellId) !== -1) {
          performHumanHeartsSwap(entry, ui.activeSuspectId, suspect.id);
        }
      }
      return;
    }

    if (gameState.phase === 'INTERROGATION' && isHumanInvestigator()) {
      const reachable = Rules.getReachableInterrogationCells(gameState);
      if (reachable.indexOf(suspect.cellId) !== -1) {
        ui.activeSuspectId = suspect.id;
        renderAll();
      }
    }
  }

  function cycleNotebookMark(suspectId) {
    if (!shouldShowNotebookMarks()) return;
    const cur = ui.playerMarks[suspectId] || null;
    const next = cur === null ? 'suspect' : cur === 'suspect' ? 'target' : cur === 'target' ? 'clear' : null;
    if (next) ui.playerMarks[suspectId] = next;
    else delete ui.playerMarks[suspectId];
    SoundFX.pin();
    renderAll();
  }

  function setNotebookMark(suspectId, mark) {
    if (!shouldShowNotebookMarks()) return;
    if (ui.playerMarks[suspectId] === mark) {
      delete ui.playerMarks[suspectId];
    } else {
      ui.playerMarks[suspectId] = mark;
    }
    SoundFX.pin();
    renderAll();
  }

  function performHumanHeartsSwap(entry, suspectAId, suspectBId) {
    const res = Rules.applyHeartsSwap(gameState, suspectAId, suspectBId);
    AI.updateInvestigatorMemory(aiMemory, {
      type: 'hearts',
      suspectAId: res.suspectAId,
      suspectBId: res.suspectBId
    });
    const sA = Rules.getSuspectById(gameState, res.suspectAId);
    const sB = Rules.getSuspectById(gameState, res.suspectBId);
    ui.recentlyMovedIds = [res.suspectAId, res.suspectBId];
    SoundFX.move();
    entry.summaryText =
      'Multidão: ' +
      suspectShort(sA) +
      ' (' +
      locName(res.cellA) +
      ') ↔ ' +
      suspectShort(sB) +
      ' (' +
      locName(res.cellB) +
      ').';
    addLog('♥ ' + entry.summaryText, 'normal');
    entry.resolved = true;
    ui.activeSuspectId = null;
    renderAll();
    drawBoardArrow(res.cellA, res.cellB, 'hearts');
    advanceRevealStep();
  }

  // ==================== RENDERING ====================
  function renderAll() {
    if (!gameState) return;
    renderHUD();
    renderBoard();
    renderAlibis();
    renderPhaseBanner();
    renderActionTray();
    renderLog();
  }

  function renderPips(container, litCount, total) {
    container.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const pip = document.createElement('span');
      pip.className = 'meter-pip' + (i < litCount ? ' is-lit' : '');
      container.appendChild(pip);
    }
  }

  function renderHUD() {
    if (gameState.mode === 'local-2p') {
      el.roleBadge.textContent = 'Em Dupla';
      el.roleBadge.classList.remove('is-conspirator');
    } else if (gameState.humanRole === 'conspirator') {
      el.roleBadge.textContent = 'Conspirador';
      el.roleBadge.classList.add('is-conspirator');
    } else {
      el.roleBadge.textContent = 'Investigador';
      el.roleBadge.classList.remove('is-conspirator');
    }

    el.roundTrack.innerHTML = '';
    for (let r = 1; r <= gameState.maxRounds; r++) {
      const pip = document.createElement('span');
      pip.className = 'round-pip';
      pip.textContent = 'R' + r;
      if (gameState.skippedRounds.indexOf(r) !== -1) {
        pip.classList.add('is-skipped');
        pip.title = 'Rodada pulada por prisão errada';
      } else if (r < gameState.round) {
        pip.classList.add('is-done');
      } else if (r === gameState.round && !gameState.winner) {
        pip.classList.add('is-active');
      }
      el.roundTrack.appendChild(pip);
    }

    const portoCount = Rules.getPortoCount(gameState);
    el.portoCount.textContent = Math.min(portoCount, 3) + '/3';
    renderPips(el.portoPips, Math.min(portoCount, 3), 3);
    el.portoMeter.classList.remove('is-warning', 'is-danger');
    if (portoCount >= 3) {
      el.portoMeter.classList.add('is-danger');
    } else if (portoCount === 2) {
      el.portoMeter.classList.add('is-warning');
    }

    const stationStatus = Rules.getStationStatus(gameState);
    el.stationCount.textContent = stationStatus.isPublicThreat
      ? 'VAZIA!'
      : stationStatus.emptyNeighbors + '/2';
    renderPips(el.stationPips, stationStatus.emptyNeighbors, 2);
    el.stationMeter.classList.remove('is-warning', 'is-danger');
    if (stationStatus.isPublicThreat) {
      el.stationMeter.classList.add('is-danger');
    } else if (stationStatus.atStation === 1 && stationStatus.emptyNeighbors === 1) {
      el.stationMeter.classList.add('is-warning');
    }

    el.btnToggleGuide.innerHTML =
      Icons.ui('guide') + '<span>' + (appConfig.guideOn ? 'Dicas: ON' : 'Dicas: OFF') + '</span>';
    el.btnToggleGuide.classList.toggle('is-active', appConfig.guideOn);

    el.btnToggleSound.innerHTML =
      Icons.ui(appConfig.soundOn ? 'soundOn' : 'soundOff') +
      '<span>' +
      (appConfig.soundOn ? 'Som' : 'Mudo') +
      '</span>';
    el.btnToggleSound.classList.toggle('is-active', appConfig.soundOn);

    el.btnOpenRulesGame.innerHTML = Icons.ui('book') + '<span>Regras</span>';
  }

  function applyHoverHighlights() {
    const hoverCell = ui.hoverSurveillanceCell;
    const hoverNeighbors = hoverCell !== null ? Rules.getAdjacentIds(hoverCell) : [];
    const tiles = el.cityGrid.querySelectorAll('.city-tile');
    for (let i = 0; i < tiles.length; i++) {
      const cid = Number(tiles[i].getAttribute('data-cell-id'));
      tiles[i].classList.toggle('is-hover-surv', hoverCell === cid);
      tiles[i].classList.toggle('is-hover-range', hoverCell !== null && hoverNeighbors.indexOf(cid) !== -1);
    }
  }

  function renderBoard() {
    el.cityGrid.innerHTML = '';

    const showSecretInf = shouldShowInfiltratorMark();
    const showMarks = shouldShowNotebookMarks();
    const activeSurvCell =
      gameState.phase === 'INVESTIGATOR_SURVEILLANCE' && ui.draftSurveillanceCell !== null
        ? ui.draftSurveillanceCell
        : gameState.surveillanceCell;
    const survNeighbors = activeSurvCell !== null ? Rules.getAdjacentIds(activeSurvCell) : [];
    const reachableCells =
      gameState.phase === 'INTERROGATION' ? Rules.getReachableInterrogationCells(gameState) : [];

    let validMoveTargets = [];
    if (gameState.phase === 'REVEAL_RESOLVE' && isHumanConspirator() && ui.activeSuspectId && !ui.isAnimating) {
      const entry = gameState.placedCards[ui.resolveIndex];
      if (entry && entry.card.suit === 'spades') {
        validMoveTargets = Rules.getAdjacentIds(entry.cellId);
      } else if (entry && entry.card.suit === 'hearts') {
        validMoveTargets = Rules.getAdjacentIds(entry.cellId).filter(function (nid) {
          return Rules.getActiveSuspectsAt(gameState, nid).length > 0;
        });
      }
    }

    for (let i = 0; i < Rules.LOCATIONS.length; i++) {
      const loc = Rules.LOCATIONS[i];
      const tile = document.createElement('div');
      tile.className = 'city-tile';
      tile.setAttribute('data-cell-id', String(loc.id));
      if (loc.isPort) tile.classList.add('is-port');
      if (loc.isStation) tile.classList.add('is-station');

      const isLocked = gameState.lockedCells.indexOf(loc.id) !== -1;
      const isSurv = activeSurvCell === loc.id;
      const isInRange = survNeighbors.indexOf(loc.id) !== -1;
      const isValidTarget = validMoveTargets.indexOf(loc.id) !== -1;

      if (isLocked) tile.classList.add('is-locked');
      if (isSurv) tile.classList.add('is-surveilled');
      else if (isInRange && activeSurvCell !== null) tile.classList.add('is-in-range');

      if (loc.isPort && Rules.getPortoCount(gameState) >= 3) {
        tile.classList.add('is-port-danger');
      }
      if (loc.isStation && Rules.getStationStatus(gameState).isPublicThreat) {
        tile.classList.add('is-station-danger');
      }

      if (
        !ui.isAnimating &&
        ((gameState.phase === 'CONSPIRATOR_BLUFF' && isHumanConspirator()) ||
          (gameState.phase === 'INVESTIGATOR_SURVEILLANCE' && isHumanInvestigator()))
      ) {
        tile.classList.add('is-clickable');
      }
      if (isValidTarget) {
        tile.classList.add('is-valid-target');
      }

      const draftMatch = ui.draftPlacements.find(function (p) {
        return p.cellId === loc.id;
      });
      if (draftMatch) {
        tile.classList.add('is-selected');
      }

      tile.addEventListener('click', function () {
        onTileClick(loc.id);
      });

      tile.addEventListener('dblclick', function () {
        onTileDoubleClick(loc.id);
      });

      if (gameState.phase === 'INVESTIGATOR_SURVEILLANCE' && isHumanInvestigator()) {
        tile.addEventListener('mouseenter', function () {
          ui.hoverSurveillanceCell = loc.id;
          applyHoverHighlights();
        });
        tile.addEventListener('mouseleave', function () {
          if (ui.hoverSurveillanceCell === loc.id) {
            ui.hoverSurveillanceCell = null;
            applyHoverHighlights();
          }
        });
      }

      if (gameState.phase === 'CONSPIRATOR_BLUFF' && isHumanConspirator()) {
        tile.addEventListener('dragover', function (ev) {
          ev.preventDefault();
          tile.classList.add('is-drag-over');
        });
        tile.addEventListener('dragleave', function () {
          tile.classList.remove('is-drag-over');
        });
        tile.addEventListener('drop', function (ev) {
          ev.preventDefault();
          tile.classList.remove('is-drag-over');
          const cardId = ev.dataTransfer.getData('text/plain') || ui.draggingCardId;
          if (cardId) {
            assignCardToCell(cardId, loc.id);
          }
        });
      }

      // Header
      const header = document.createElement('div');
      header.className = 'tile-header';

      const title = document.createElement('div');
      title.className = 'tile-title';
      title.innerHTML =
        '<span class="tile-icon">' +
        Icons.location(loc.id) +
        '</span><span class="tile-name">' +
        loc.name +
        '</span>';

      const badges = document.createElement('div');
      badges.className = 'tile-badges';
      if (loc.isPort) {
        const b = document.createElement('span');
        b.className = 'tile-badge badge-port';
        b.textContent = 'FUGA 3+';
        badges.appendChild(b);
      } else if (loc.isStation) {
        const b = document.createElement('span');
        b.className = 'tile-badge badge-station';
        b.textContent = 'FUGA SÓ';
        badges.appendChild(b);
      }

      if (isLocked) {
        const b = document.createElement('span');
        b.className = 'tile-badge badge-lock';
        b.textContent = 'TRAVADO';
        badges.appendChild(b);
      } else if (isSurv) {
        const b = document.createElement('span');
        b.className = 'tile-badge badge-surv';
        b.textContent = 'VIGIA';
        badges.appendChild(b);
      } else if (isInRange && activeSurvCell !== null) {
        const b = document.createElement('span');
        b.className = 'tile-badge badge-range';
        b.textContent = 'Alcance';
        badges.appendChild(b);
      }

      header.appendChild(title);
      header.appendChild(badges);
      tile.appendChild(header);

      // Suspect tokens
      const tokensWrap = document.createElement('div');
      tokensWrap.className = 'tile-tokens';
      const suspectsHere = Rules.getActiveSuspectsAt(gameState, loc.id);

      if (suspectsHere.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'tile-empty-hint';
        empty.textContent = 'Vazio';
        tokensWrap.appendChild(empty);
      } else {
        for (let sIdx = 0; sIdx < suspectsHere.length; sIdx++) {
          const s = suspectsHere[sIdx];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'suspect-token';

          if (showSecretInf && s.id === gameState.infiltratorId) {
            btn.classList.add('is-infiltrator-visible');
          }
          if (s.noAlibi) {
            btn.classList.add('is-no-alibi');
          }
          if (ui.activeSuspectId === s.id) {
            btn.classList.add('is-selected');
          }
          if (ui.recentlyMovedIds.indexOf(s.id) !== -1) {
            btn.classList.add('is-arriving');
          }

          const mark = showMarks ? ui.playerMarks[s.id] : null;
          if (mark === 'clear') {
            btn.classList.add('is-note-clear');
          }

          const canClickSuspect =
            !ui.isAnimating &&
            ((gameState.phase === 'INTERROGATION' &&
              isHumanInvestigator() &&
              reachableCells.indexOf(loc.id) !== -1) ||
              (gameState.phase === 'REVEAL_RESOLVE' &&
                isHumanConspirator() &&
                (loc.id === (gameState.placedCards[ui.resolveIndex] || {}).cellId ||
                  isValidTarget)));

          if (canClickSuspect) {
            btn.classList.add('is-clickable');
          }

          let inner = Icons.suspectAvatar(s);
          if (showSecretInf && s.id === gameState.infiltratorId) {
            inner += '<span class="token-star">★</span>';
          }
          inner +=
            '<span class="token-num">' +
            s.num +
            '</span><span class="token-name">' +
            s.name +
            '</span>';

          if (s.noAlibi) {
            inner += '<span class="token-alert" title="Sem álibi!">!</span>';
          } else if (mark) {
            const pinSym = mark === 'suspect' ? '?' : mark === 'target' ? '!' : '×';
            inner += '<span class="token-pin pin-' + mark + '">' + pinSym + '</span>';
          }

          btn.innerHTML = inner;
          btn.title = s.num + ' • ' + s.name + ' (' + s.role + ')';

          btn.addEventListener('click', function (ev) {
            onSuspectClick(s.id, ev);
          });

          btn.addEventListener('contextmenu', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            cycleNotebookMark(s.id);
          });

          tokensWrap.appendChild(btn);
        }
      }
      tile.appendChild(tokensWrap);

      // Card slot
      const cardSlot = document.createElement('div');
      cardSlot.className = 'tile-card-slot';

      if (draftMatch) {
        const cardObj = gameState.conspiratorHand.find(function (c) {
          return c.id === draftMatch.cardId;
        });
        if (cardObj) {
          const suit = Rules.SUITS[cardObj.suit];
          const mini = document.createElement('span');
          mini.className =
            'board-mini-card is-revealed ' + (suit.colorClass === 'red' ? 'is-red' : '');
          mini.textContent = cardObj.rank + suit.symbol + ' ' + suit.tag;
          cardSlot.appendChild(mini);
        }
      } else {
        const placed = gameState.placedCards.find(function (p) {
          return p.cellId === loc.id;
        });
        if (placed) {
          const mini = document.createElement('span');
          if (!placed.revealed) {
            mini.className = 'board-mini-card is-facedown';
            mini.textContent = 'Carta Oculta';
          } else {
            const suit = Rules.SUITS[placed.card.suit];
            mini.className =
              'board-mini-card is-revealed ' + (suit.colorClass === 'red' ? 'is-red' : '');
            if (
              gameState.phase === 'REVEAL_RESOLVE' &&
              gameState.placedCards[ui.resolveIndex] === placed
            ) {
              mini.classList.add('is-resolving');
            }
            mini.textContent = placed.card.rank + suit.symbol + ' ' + suit.tag;
          }
          cardSlot.appendChild(mini);
        }
      }

      tile.appendChild(cardSlot);
      el.cityGrid.appendChild(tile);
    }

    if (gameState.phase === 'INVESTIGATOR_SURVEILLANCE' && ui.hoverSurveillanceCell !== null) {
      applyHoverHighlights();
    }
  }

  function renderAlibis() {
    const eliminated = gameState.suspects.filter(function (s) {
      return s.eliminated;
    });
    el.alibisList.innerHTML = '';
    if (eliminated.length === 0) {
      const span = document.createElement('span');
      span.className = 'alibis-empty';
      span.textContent = 'Nenhum suspeito descartado';
      el.alibisList.appendChild(span);
    } else {
      for (let i = 0; i < eliminated.length; i++) {
        const chip = document.createElement('span');
        chip.className = 'alibi-chip';
        chip.textContent = eliminated[i].num + ' ' + eliminated[i].name + ' ✓';
        el.alibisList.appendChild(chip);
      }
    }

    el.notebookHint.classList.toggle('hidden', !shouldShowNotebookMarks());
  }

  function renderPhaseBanner() {
    let title = '';
    let instruction = '';
    let tip = '';

    if (gameState.phase === 'CONSPIRATOR_BLUFF') {
      title = 'Fase 1 • Blefe do Conspirador (Rodada ' + gameState.round + '/5)';
      instruction =
        'Arraste ou clique em 2 cartas da sua mão e posicione em 2 distritos diferentes.';
      tip =
        'Misture uma ação real (♠, ♦ ou ♥) com um blefe (♣ Paus) para o Investigador não ler sua intenção.';
    } else if (gameState.phase === 'INVESTIGATOR_SURVEILLANCE') {
      title = 'Fase 2 • Vigilância do Investigador (Rodada ' + gameState.round + '/5)';
      instruction =
        'Passe o mouse para ver o alcance em cruz (+). Clique para marcar ou dê duplo clique para confirmar.';
      tip =
        'Fique atento onde as 2 cartas ocultas caíram e vigie as duas rotas de fuga: Porto (3+ com o Infiltrado) e Estação (Infiltrado sozinho sem vizinhos).';
    } else if (gameState.phase === 'REVEAL_RESOLVE') {
      const entry = gameState.placedCards[ui.resolveIndex];
      title = 'Fase 3 • Revelação das Cartas (' + Math.min(ui.resolveIndex + 1, 2) + '/2)';
      if (entry && entry.card.suit === 'spades' && isHumanConspirator()) {
        instruction =
          '♠ Espadas em ' +
          locName(entry.cellId) +
          ': selecione o suspeito e clique em um distrito vizinho destacado em verde.';
        tip =
          'Você pode fugir pelo Porto (Infiltrado + 2 lá) ou pela Estação (Infiltrado sozinho com Mansão e Hospital vazios).';
      } else if (entry && entry.card.suit === 'hearts' && isHumanConspirator()) {
        instruction =
          '♥ Copas em ' +
          locName(entry.cellId) +
          ': selecione o suspeito e clique em um vizinho ocupado para trocá-los.';
        tip =
          'Copas troca suspeitos sem alterar a contagem do distrito — ótimo para despistar após um álibi falho.';
      } else {
        instruction = 'Revelando e aplicando os efeitos dos naipes na mesa...';
        tip = 'Apenas o naipe define o efeito; os números (Ás a 6) equilibram o baralho de 24 cartas.';
      }
    } else if (gameState.phase === 'INTERROGATION') {
      title = 'Fase 4 • Interrogatório';
      instruction =
        'Clique em um suspeito dentro da zona azul da Vigilância (não travado por ♦) e decida.';
      tip =
        'Pedir Álibi elimina inocentes e revela "!" se acertar o Infiltrado. Só dê Voz de Prisão quando tiver certeza — errar custa 1 rodada inteira.';
    } else if (gameState.phase === 'ROUND_FEEDBACK') {
      title = 'Fim da Rodada ' + gameState.round;
      instruction = ui.lastRoundOutcome ? ui.lastRoundOutcome.message : 'Rodada concluída.';
      tip =
        'Ao avançar, conferimos as duas rotas de fuga (Porto e Estação) e o limite de 5 rodadas.';
    } else if (gameState.phase === 'GAME_OVER') {
      title = 'Caso Encerrado';
      instruction = 'Confira o Dossiê Final para revisar o trajeto completo do Infiltrado.';
      tip = 'Troque de papel na próxima partida para dominar os dois lados do jogo.';
    }

    el.phaseTitle.textContent = title;
    el.phaseInstruction.textContent = instruction;
    el.guideTipBox.classList.toggle('hidden', !appConfig.guideOn);
    el.guideTipText.textContent = tip;
  }

  function renderActionTray() {
    el.actionTray.innerHTML = '';

    if (gameState.phase === 'CONSPIRATOR_BLUFF' && isHumanConspirator()) {
      renderConspiratorHandTray();
      return;
    }

    if (gameState.phase === 'INVESTIGATOR_SURVEILLANCE' && isHumanInvestigator()) {
      renderSurveillanceTray();
      return;
    }

    if (gameState.phase === 'REVEAL_RESOLVE') {
      renderRevealTray();
      return;
    }

    if (gameState.phase === 'INTERROGATION' && isHumanInvestigator()) {
      renderInterrogationTray();
      return;
    }

    if (gameState.phase === 'ROUND_FEEDBACK') {
      renderRoundFeedbackTray();
      return;
    }

    if (gameState.phase === 'GAME_OVER') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = 'Abrir Arquivo do Caso';
      btn.addEventListener('click', openGameoverModal);
      el.actionTray.appendChild(btn);
    }
  }

  function renderConspiratorHandTray() {
    const inf = Rules.getSuspectById(gameState, gameState.infiltratorId);
    const infoBar = document.createElement('div');
    infoBar.className = 'placement-pill';
    infoBar.innerHTML =
      '<span>Seu Infiltrado: <strong>★ ' +
      suspectShort(inf) +
      '</strong> (' +
      inf.role +
      ') em ' +
      locName(inf.cellId) +
      '</span>';
    el.actionTray.appendChild(infoBar);

    const handGrid = document.createElement('div');
    handGrid.className = 'hand-grid';

    for (let i = 0; i < gameState.conspiratorHand.length; i++) {
      const card = gameState.conspiratorHand[i];
      const suit = Rules.SUITS[card.suit];
      const isSelected = ui.selectedCardId === card.id;
      const isPlaced = ui.draftPlacements.some(function (p) {
        return p.cardId === card.id;
      });

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'playing-card';
      btn.setAttribute('draggable', 'true');
      if (suit.colorClass === 'red') btn.classList.add('is-red');
      if (isSelected) btn.classList.add('is-selected');
      if (isPlaced) btn.classList.add('is-placed');

      btn.innerHTML =
        '<span class="card-corner">' +
        card.rank +
        '</span>' +
        '<span class="card-center-suit">' +
        suit.symbol +
        '</span>' +
        '<span class="card-tag">' +
        suit.tag +
        '</span>';

      btn.title = suit.name + ' (' + suit.tag + '): ' + suit.description;
      btn.addEventListener('click', function () {
        onHandCardClick(card.id);
      });
      btn.addEventListener('dragstart', function (ev) {
        ui.draggingCardId = card.id;
        btn.classList.add('is-dragging');
        if (ev.dataTransfer) {
          ev.dataTransfer.setData('text/plain', card.id);
          ev.dataTransfer.effectAllowed = 'move';
        }
      });
      btn.addEventListener('dragend', function () {
        ui.draggingCardId = null;
        btn.classList.remove('is-dragging');
      });

      handGrid.appendChild(btn);
    }
    el.actionTray.appendChild(handGrid);

    const summary = document.createElement('div');
    summary.className = 'placement-summary';
    for (let idx = 0; idx < 2; idx++) {
      const pill = document.createElement('div');
      pill.className = 'placement-pill';
      const p = ui.draftPlacements[idx];
      if (p) {
        const card = gameState.conspiratorHand.find(function (c) {
          return c.id === p.cardId;
        });
        const emptyWarn =
          Rules.getActiveSuspectsAt(gameState, p.cellId).length === 0
            ? ' <em>(vazio — só distração)</em>'
            : '';
        pill.innerHTML =
          '<span>Carta ' +
          (idx + 1) +
          ': <strong>' +
          formatCard(card) +
          '</strong> → ' +
          locName(p.cellId) +
          emptyWarn +
          '</span>';
      } else {
        pill.innerHTML =
          '<span style="color: var(--text-muted)">Carta ' +
          (idx + 1) +
          ': arraste ou clique na carta e depois no distrito</span>';
      }
      summary.appendChild(pill);
    }
    el.actionTray.appendChild(summary);

    const actions = document.createElement('div');
    actions.className = 'tray-actions';

    const btnUndo = document.createElement('button');
    btnUndo.type = 'button';
    btnUndo.className = 'btn btn-secondary';
    btnUndo.innerHTML = Icons.ui('undo') + '<span>Limpar</span>';
    btnUndo.disabled = ui.draftPlacements.length === 0 && !ui.selectedCardId;
    btnUndo.addEventListener('click', function () {
      ui.draftPlacements = [];
      ui.selectedCardId = null;
      renderAll();
    });

    const btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.className = 'btn btn-primary';
    btnConfirm.textContent = 'Confirmar Blefe (2 cartas)';
    btnConfirm.disabled = ui.draftPlacements.length !== 2;
    btnConfirm.addEventListener('click', function () {
      Rules.placeConspiratorCards(gameState, ui.draftPlacements);
      SoundFX.cardPlace();
      addLog(
        'Conspirador posicionou 2 cartas ocultas em ' +
          locName(ui.draftPlacements[0].cellId) +
          ' e ' +
          locName(ui.draftPlacements[1].cellId) +
          '.',
        'normal'
      );
      beginInvestigatorSurveillancePhase();
    });

    actions.appendChild(btnUndo);
    actions.appendChild(btnConfirm);
    el.actionTray.appendChild(actions);
  }

  function renderSurveillanceTray() {
    const info = document.createElement('div');
    info.className = 'placement-pill';
    if (ui.draftSurveillanceCell !== null) {
      const zone = [ui.draftSurveillanceCell].concat(
        Rules.getAdjacentIds(ui.draftSurveillanceCell)
      );
      let count = 0;
      for (let i = 0; i < zone.length; i++) {
        count += Rules.getActiveSuspectsAt(gameState, zone[i]).length;
      }
      info.innerHTML =
        '<span>Vigilância em <strong>' +
        locName(ui.draftSurveillanceCell) +
        '</strong></span><span>' +
        count +
        ' suspeito(s) no alcance</span>';
    } else {
      info.innerHTML =
        '<span style="color: var(--text-muted)">Clique em um distrito para vigiar (duplo clique já confirma).</span>';
    }
    el.actionTray.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'tray-actions';

    const btnConfirm = document.createElement('button');
    btnConfirm.type = 'button';
    btnConfirm.className = 'btn btn-primary';
    btnConfirm.textContent = 'Confirmar Vigilância e Revelar';
    btnConfirm.disabled = ui.draftSurveillanceCell === null;
    btnConfirm.addEventListener('click', function () {
      Rules.setSurveillance(gameState, ui.draftSurveillanceCell);
      addLog('Investigador posicionou Vigilância em ' + locName(ui.draftSurveillanceCell) + '.', 'normal');
      beginRevealPhase();
    });

    actions.appendChild(btnConfirm);
    el.actionTray.appendChild(actions);
  }

  function renderRevealTray() {
    const row = document.createElement('div');
    row.className = 'reveal-cards-row';

    for (let i = 0; i < gameState.placedCards.length; i++) {
      const p = gameState.placedCards[i];
      const suit = Rules.SUITS[p.card.suit];
      const box = document.createElement('div');
      box.className = 'reveal-card-box';
      if (i === ui.resolveIndex && !p.resolved) box.classList.add('is-active');
      if (p.resolved) box.classList.add('is-done');

      box.innerHTML =
        '<div class="reveal-card-head"><span>' +
        formatCard(p.card) +
        ' ' +
        suit.tag +
        '</span><span>' +
        locName(p.cellId) +
        '</span></div>' +
        '<div class="reveal-card-effect">' +
        (p.summaryText || (ui.isAnimating ? 'Resolvendo...' : 'Aguardando sua escolha no mapa...')) +
        '</div>';
      row.appendChild(box);
    }
    el.actionTray.appendChild(row);

    const currentEntry = gameState.placedCards[ui.resolveIndex];
    if (currentEntry && isHumanConspirator() && !ui.isAnimating) {
      const suspectsHere = Rules.getActiveSuspectsAt(gameState, currentEntry.cellId);
      if (suspectsHere.length > 1) {
        const pickerLabel = document.createElement('div');
        pickerLabel.className = 'panel-heading';
        pickerLabel.style.marginBottom = '0';
        pickerLabel.textContent = 'Escolha qual suspeito de ' + locName(currentEntry.cellId) + ' mover/trocar:';
        el.actionTray.appendChild(pickerLabel);

        const pickerRow = document.createElement('div');
        pickerRow.className = 'token-picker-row';
        for (let j = 0; j < suspectsHere.length; j++) {
          const s = suspectsHere[j];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'btn btn-sm ' + (ui.activeSuspectId === s.id ? 'btn-primary' : 'btn-secondary');
          chip.textContent = suspectShort(s);
          chip.addEventListener('click', function () {
            ui.activeSuspectId = s.id;
            renderAll();
          });
          pickerRow.appendChild(chip);
        }
        el.actionTray.appendChild(pickerRow);
      }

      if (ui.activeSuspectId) {
        const chosen = Rules.getSuspectById(gameState, ui.activeSuspectId);
        const hint = document.createElement('div');
        hint.className = 'placement-pill';
        hint.innerHTML =
          currentEntry.card.suit === 'spades'
            ? '<span><strong>' +
              suspectShort(chosen) +
              '</strong> selecionado. Clique em um distrito verde no mapa para movê-lo.</span>'
            : '<span><strong>' +
              suspectShort(chosen) +
              '</strong> selecionado. Clique em um distrito verde vizinho (ou em um suspeito lá) para trocar.</span>';
        el.actionTray.appendChild(hint);
      }
    }
  }

  function renderInterrogationTray() {
    if (gameState.placedCards.length === 2) {
      const revRow = document.createElement('div');
      revRow.className = 'reveal-cards-row';
      for (let i = 0; i < gameState.placedCards.length; i++) {
        const p = gameState.placedCards[i];
        const suit = Rules.SUITS[p.card.suit];
        const box = document.createElement('div');
        box.className = 'reveal-card-box is-done';
        box.innerHTML =
          '<div class="reveal-card-head"><span>' +
          formatCard(p.card) +
          ' ' +
          suit.tag +
          '</span><span>' +
          locName(p.cellId) +
          '</span></div><div class="reveal-card-effect">' +
          (p.summaryText || suit.description) +
          '</div>';
        revRow.appendChild(box);
      }
      el.actionTray.appendChild(revRow);
    }

    const reachableCells = Rules.getReachableInterrogationCells(gameState);
    if (reachableCells.length === 0) {
      const note = document.createElement('div');
      note.className = 'warning-note';
      note.textContent =
        'Nenhum suspeito está ao alcance da Vigilância (locais vazios ou travados por ♦ Ouros).';
      el.actionTray.appendChild(note);

      const btnSkip = document.createElement('button');
      btnSkip.type = 'button';
      btnSkip.className = 'btn btn-primary';
      btnSkip.textContent = 'Encerrar Rodada →';
      btnSkip.addEventListener('click', function () {
        ui.lastRoundOutcome = {
          outcome: 'no_reachable',
          timePenalty: 0,
          message: 'Nenhum suspeito alcançável para interrogatório nesta rodada.'
        };
        addLog('Investigador não teve alvos alcançáveis nesta rodada.', 'normal');
        finishRoundAndAdvance();
      });
      el.actionTray.appendChild(btnSkip);
      return;
    }

    const box = document.createElement('div');
    box.className = 'interrogation-box';

    const selected = ui.activeSuspectId ? Rules.getSuspectById(gameState, ui.activeSuspectId) : null;
    const card = document.createElement('div');
    card.className = 'selected-suspect-card';

    if (selected) {
      const profile = document.createElement('div');
      profile.className = 'selected-suspect-profile';
      profile.innerHTML =
        Icons.suspectAvatar(selected) +
        '<div><strong>' +
        suspectShort(selected) +
        '</strong> <span style="color:var(--text-muted); font-size:12px">(' +
        selected.role +
        ')</span><div style="font-size:12px; color:var(--text-muted)">Em ' +
        locName(selected.cellId) +
        (selected.noAlibi ? ' • <span style="color:var(--crimson); font-weight:700">SEM ÁLIBI!</span>' : '') +
        '</div></div>';

      card.appendChild(profile);

      if (shouldShowNotebookMarks()) {
        const pinBar = document.createElement('div');
        pinBar.className = 'pin-toolbar';
        const curMark = ui.playerMarks[selected.id] || null;
        const marks = [
          { key: 'suspect', label: '?', title: 'Anotar suspeita' },
          { key: 'target', label: '!', title: 'Marcar alvo principal' },
          { key: 'clear', label: '×', title: 'Riscar anotação' }
        ];
        for (let m = 0; m < marks.length; m++) {
          const mk = marks[m];
          const pBtn = document.createElement('button');
          pBtn.type = 'button';
          pBtn.className = 'pin-btn' + (curMark === mk.key ? ' is-active' : '');
          pBtn.textContent = mk.label;
          pBtn.title = mk.title;
          pBtn.addEventListener('click', function () {
            setNotebookMark(selected.id, mk.key);
          });
          pinBar.appendChild(pBtn);
        }
        card.appendChild(pinBar);
      }
    } else {
      card.innerHTML =
        '<span style="color: var(--text-muted)">Clique em um suspeito dentro dos distritos azuis da Vigilância.</span>';
    }
    box.appendChild(card);

    const actions = document.createElement('div');
    actions.className = 'tray-actions';

    const btnAlibi = document.createElement('button');
    btnAlibi.type = 'button';
    btnAlibi.className = 'btn btn-emerald';
    btnAlibi.innerHTML = Icons.ui('search') + '<span>Pedir Álibi</span>';
    btnAlibi.disabled = !selected || selected.noAlibi;
    if (selected && selected.noAlibi) {
      btnAlibi.title = 'Este suspeito já falhou no álibi — dê Voz de Prisão!';
    }
    btnAlibi.addEventListener('click', function () {
      if (selected) executeInterrogation(selected.id, 'alibi');
    });

    const btnArrest = document.createElement('button');
    btnArrest.type = 'button';
    btnArrest.className = 'btn btn-danger';
    btnArrest.innerHTML = Icons.ui('handcuffs') + '<span>Dar Voz de Prisão</span>';
    btnArrest.disabled = !selected;
    btnArrest.addEventListener('click', function () {
      if (selected) executeInterrogation(selected.id, 'arrest');
    });

    actions.appendChild(btnAlibi);
    actions.appendChild(btnArrest);
    box.appendChild(actions);

    if (selected && !selected.noAlibi) {
      const warn = document.createElement('div');
      warn.className = 'placement-pill';
      warn.innerHTML =
        '<span style="color: var(--text-muted)">Voz de Prisão em um inocente custa <strong>1 rodada perdida</strong>.</span>';
      box.appendChild(warn);
    }

    el.actionTray.appendChild(box);
  }

  function renderRoundFeedbackTray() {
    const pill = document.createElement('div');
    pill.className =
      ui.lastRoundOutcome &&
      (ui.lastRoundOutcome.outcome === 'no_alibi' || ui.lastRoundOutcome.outcome === 'arrest_wrong')
        ? 'warning-note'
        : 'placement-pill';
    pill.textContent = ui.lastRoundOutcome ? ui.lastRoundOutcome.message : 'Rodada concluída.';
    el.actionTray.appendChild(pill);

    const portoCount = Rules.getPortoCount(gameState);
    const stationStatus = Rules.getStationStatus(gameState);
    if (portoCount >= 3) {
      const portWarn = document.createElement('div');
      portWarn.className = 'warning-note';
      portWarn.textContent =
        'Há ' +
        portoCount +
        ' suspeitos no Porto! Se o Infiltrado for um deles, ele escapará ao encerrar a rodada.';
      el.actionTray.appendChild(portWarn);
    }
    if (stationStatus.isPublicThreat) {
      const stWarn = document.createElement('div');
      stWarn.className = 'warning-note';
      stWarn.textContent =
        '1 suspeito está sozinho na Estação com Mansão e Hospital vazios! Se for o Infiltrado, ele escapará ao encerrar a rodada.';
      el.actionTray.appendChild(stWarn);
    }

    const canRevealEscape = gameState.mode === 'vs-ai' && gameState.humanRole === 'conspirator';
    const escapeReady =
      canRevealEscape &&
      (Rules.isPortoEscapeReady(gameState) || Rules.isStationEscapeReady(gameState));

    const btnNext = document.createElement('button');
    btnNext.type = 'button';
    btnNext.className = 'btn btn-primary';
    const penalty = ui.lastRoundOutcome ? ui.lastRoundOutcome.timePenalty || 0 : 0;
    const willEnd = escapeReady || gameState.round + 1 + penalty > gameState.maxRounds;
    btnNext.textContent = willEnd ? 'Ver Resultado Final →' : 'Próxima Rodada →';
    btnNext.addEventListener('click', finishRoundAndAdvance);
    el.actionTray.appendChild(btnNext);
  }

  function renderLog() {
    el.eventLog.innerHTML = '';
    for (let i = 0; i < gameState.log.length; i++) {
      const item = gameState.log[i];
      const li = document.createElement('li');
      if (item.type === 'round') li.classList.add('log-round');
      else if (item.type === 'alert') li.classList.add('log-alert');
      else if (item.type === 'good') li.classList.add('log-good');
      li.textContent = item.text;
      el.eventLog.appendChild(li);
    }
  }

  // ==================== OVERLAYS & TABS ====================
  function showPrivacyOverlay(title, desc) {
    el.privacyTitle.textContent = title;
    el.privacyDesc.textContent = desc;
    el.privacyOverlay.classList.remove('hidden');
  }

  function switchSideTab(tab) {
    ui.activeSideTab = tab;
    const isLog = tab === 'log';
    el.tabBtnLog.classList.toggle('is-active', isLog);
    el.tabBtnRef.classList.toggle('is-active', !isLog);
    el.tabBtnLog.setAttribute('aria-selected', String(isLog));
    el.tabBtnRef.setAttribute('aria-selected', String(!isLog));
    el.tabPaneLog.classList.toggle('hidden', !isLog);
    el.tabPaneRef.classList.toggle('hidden', isLog);
  }

  function switchRulesTab(tab) {
    ui.activeRulesTab = tab;
    const isDigital = tab === 'digital';
    el.rulesTabDigital.classList.toggle('is-active', isDigital);
    el.rulesTabTabletop.classList.toggle('is-active', !isDigital);
    el.rulesPaneDigital.classList.toggle('hidden', !isDigital);
    el.rulesPaneTabletop.classList.toggle('hidden', isDigital);
  }

  function openRulesModal() {
    el.modalRules.classList.remove('hidden');
  }

  function closeRulesModal() {
    el.modalRules.classList.add('hidden');
  }

  function computeMatchAward() {
    if (gameState.winner === 'investigator') {
      if (gameState.round <= 2) return 'Instinto Implacável';
      if (gameState.round === gameState.maxRounds) return 'No Último Suspiro';
      return 'Faro Fino';
    }
    if (gameState.winReason === 'porto_escape') return 'Sumiu na Multidão';
    if (gameState.winReason === 'station_escape') return 'Fuga Fantasma';
    return 'Sombra Intocável';
  }

  function openGameoverModal() {
    if (!gameState || !gameState.winner) return;

    const isInvWin = gameState.winner === 'investigator';
    el.gameoverBanner.classList.toggle('is-investigator', isInvWin);
    el.gameoverStamp.textContent = isInvWin ? 'CASO RESOLVIDO' : 'FUGA CONCLUÍDA';
    el.gameoverAward.textContent = computeMatchAward();
    el.gameoverWinner.textContent = isInvWin
      ? 'Vitória do Investigador'
      : 'Vitória do Conspirador';

    if (gameState.winReason === 'arrest') {
      el.gameoverReason.textContent =
        'Prisão certeira! O Infiltrado foi capturado antes de completar sua fuga.';
    } else if (gameState.winReason === 'porto_escape') {
      el.gameoverReason.textContent =
        '3+ suspeitos se reuniram no Porto com o Infiltrado e ele escapou na multidão.';
    } else if (gameState.winReason === 'station_escape') {
      el.gameoverReason.textContent =
        'O Infiltrado ficou sozinho na Estação sem testemunhas (Mansão e Hospital vazios) e embarcou.';
    } else if (gameState.winReason === 'time_penalty') {
      el.gameoverReason.textContent =
        'A prisão errada custou tempo precioso — o prazo de 5 rodadas acabou.';
    } else {
      el.gameoverReason.textContent =
        'O Infiltrado sobreviveu até o fim da 5ª rodada sem ser capturado.';
    }

    const inf = Rules.getSuspectById(gameState, gameState.infiltratorId);
    el.dossierAvatar.innerHTML = Icons.suspectAvatar(inf);
    el.dossierInfiltratorName.textContent = inf.num + ' • ' + inf.name;
    el.dossierInfiltratorRole.textContent = inf.role;
    el.dossierHomeLoc.textContent = locName(inf.homeCell);
    el.dossierEndLoc.textContent = locName(inf.cellId);
    el.dossierTrail.textContent = gameState.infiltratorTrail
      .map(function (cid) {
        return locName(cid);
      })
      .join(' → ');

    const roundsPlayed = Math.min(gameState.round, gameState.maxRounds);
    const innocentsCleared = gameState.suspects.filter(function (s) {
      return s.eliminated && s.id !== gameState.infiltratorId;
    }).length;
    el.dossierRounds.textContent = roundsPlayed + '/' + gameState.maxRounds;
    el.dossierCleared.textContent = innocentsCleared + '/8';
    el.dossierPorto.textContent = Rules.getPortoCount(gameState) + '/3';

    el.btnSwapRole.classList.toggle('hidden', gameState.mode === 'local-2p');
    el.modalGameover.classList.remove('hidden');
  }

  // ==================== START SCREEN CONTROLS ====================
  function selectMode(mode) {
    appConfig.mode = mode;
    const isSolo = mode === 'vs-ai';
    el.modeSolo.classList.toggle('is-selected', isSolo);
    el.modeLocal2p.classList.toggle('is-selected', !isSolo);
    el.soloOptions.classList.toggle('hidden', !isSolo);
  }

  function selectRole(role) {
    appConfig.humanRole = role;
    el.roleInvestigator.classList.toggle('is-selected', role === 'investigator');
    el.roleConspirator.classList.toggle('is-selected', role === 'conspirator');
  }

  function selectDifficulty(diff) {
    appConfig.difficulty = diff;
    el.diffIniciante.classList.toggle('is-selected', diff === 'iniciante');
    el.diffEsperto.classList.toggle('is-selected', diff === 'esperto');
  }

  function goHome() {
    clearPendingTimers();
    el.screenGame.classList.add('hidden');
    el.screenStart.classList.remove('hidden');
    el.modalGameover.classList.add('hidden');
    el.privacyOverlay.classList.add('hidden');
    renderStats();
  }

  // ==================== EVENT BINDINGS ====================
  el.modeSolo.addEventListener('click', function () {
    selectMode('vs-ai');
  });
  el.modeLocal2p.addEventListener('click', function () {
    selectMode('local-2p');
  });
  el.roleInvestigator.addEventListener('click', function () {
    selectRole('investigator');
  });
  el.roleConspirator.addEventListener('click', function () {
    selectRole('conspirator');
  });
  el.diffIniciante.addEventListener('click', function () {
    selectDifficulty('iniciante');
  });
  el.diffEsperto.addEventListener('click', function () {
    selectDifficulty('esperto');
  });

  el.btnResetStats.addEventListener('click', function () {
    saveStats({ games: 0, invWins: 0, conWins: 0, streak: 0 });
    renderStats();
  });

  el.btnStartGame.addEventListener('click', startNewGame);
  el.btnOpenRulesStart.addEventListener('click', openRulesModal);
  el.btnOpenRulesGame.addEventListener('click', openRulesModal);
  el.btnCloseRules.addEventListener('click', closeRulesModal);
  el.btnCloseRulesBottom.addEventListener('click', closeRulesModal);

  el.tabBtnLog.addEventListener('click', function () {
    switchSideTab('log');
  });
  el.tabBtnRef.addEventListener('click', function () {
    switchSideTab('ref');
  });

  el.rulesTabDigital.addEventListener('click', function () {
    switchRulesTab('digital');
  });
  el.rulesTabTabletop.addEventListener('click', function () {
    switchRulesTab('tabletop');
  });

  el.btnHome.addEventListener('click', goHome);

  el.btnToggleGuide.addEventListener('click', function () {
    appConfig.guideOn = !appConfig.guideOn;
    savePrefs();
    renderHUD();
    renderPhaseBanner();
  });

  el.btnToggleSound.addEventListener('click', function () {
    appConfig.soundOn = !appConfig.soundOn;
    SoundFX.setEnabled(appConfig.soundOn);
    savePrefs();
    renderHUD();
  });

  el.btnPrivacyReady.addEventListener('click', function () {
    ui.privacyUnlockedPhase = gameState.phase;
    el.privacyOverlay.classList.add('hidden');
    renderAll();
  });

  el.btnPlayAgain.addEventListener('click', startNewGame);

  el.btnSwapRole.addEventListener('click', function () {
    selectRole(appConfig.humanRole === 'investigator' ? 'conspirator' : 'investigator');
    startNewGame();
  });

  el.btnGameoverMenu.addEventListener('click', goHome);

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (!el.modalRules.classList.contains('hidden')) {
        closeRulesModal();
      }
    }
  });

  // ==================== INIT ====================
  loadPrefs();
  renderStats();
})();
