(function (root) {
  'use strict';

  const LOCATIONS = [
    { id: 0, name: 'Porto', icon: '⚓', row: 0, col: 0, isPort: true, isStation: false },
    { id: 1, name: 'Praça', icon: '🏛️', row: 0, col: 1, isPort: false, isStation: false },
    { id: 2, name: 'Farol', icon: '🗼', row: 0, col: 2, isPort: false, isStation: false },
    { id: 3, name: 'Mercado', icon: '🏪', row: 1, col: 0, isPort: false, isStation: false },
    { id: 4, name: 'Prefeitura', icon: '🏢', row: 1, col: 1, isPort: false, isStation: false },
    { id: 5, name: 'Mansão', icon: '🏰', row: 1, col: 2, isPort: false, isStation: false },
    { id: 6, name: 'Beco', icon: '🌑', row: 2, col: 0, isPort: false, isStation: false },
    { id: 7, name: 'Hospital', icon: '🏥', row: 2, col: 1, isPort: false, isStation: false },
    { id: 8, name: 'Estação', icon: '🚂', row: 2, col: 2, isPort: false, isStation: true }
  ];

  const SUITS = {
    spades: {
      id: 'spades',
      name: 'Espadas',
      symbol: '♠',
      colorClass: 'black',
      tag: 'Fuga',
      description: 'Move 1 suspeito deste local para um local vizinho ortogonal.'
    },
    diamonds: {
      id: 'diamonds',
      name: 'Ouros',
      symbol: '♦',
      colorClass: 'red',
      tag: 'Suborno',
      description: 'Trava este local: o Investigador não pode interrogar aqui nesta rodada.'
    },
    hearts: {
      id: 'hearts',
      name: 'Copas',
      symbol: '♥',
      colorClass: 'red',
      tag: 'Multidão',
      description: 'Troca de lugar 1 suspeito deste local com 1 suspeito de um local vizinho.'
    },
    clubs: {
      id: 'clubs',
      name: 'Paus',
      symbol: '♣',
      colorClass: 'black',
      tag: 'Blefe',
      description: 'Ruído e distração: não gera efeito nenhum ao ser revelada.'
    }
  };

  const SUIT_ORDER = ['spades', 'diamonds', 'hearts', 'clubs'];
  const RANKS = ['A', '2', '3', '4', '5', '6'];

  const SUSPECT_PROFILES = [
    { id: 1, num: '01', name: 'Marina', role: 'Estivadora', color: '#4d7c9b' },
    { id: 2, num: '02', name: 'Clara', role: 'Florista', color: '#b06478' },
    { id: 3, num: '03', name: 'Otávio', role: 'Faroleiro', color: '#c48f45' },
    { id: 4, num: '04', name: 'Bento', role: 'Feirante', color: '#588c6e' },
    { id: 5, num: '05', name: 'Helena', role: 'Assessora', color: '#846aa3' },
    { id: 6, num: '06', name: 'Vítor', role: 'Herdeiro', color: '#a86752' },
    { id: 7, num: '07', name: 'Nando', role: 'Informante', color: '#6b7585' },
    { id: 8, num: '08', name: 'Lúcia', role: 'Médica', color: '#469085' },
    { id: 9, num: '09', name: 'Sérgio', role: 'Maquinista', color: '#9c7d48' }
  ];

  /**
   * Returns orthogonally adjacent cell IDs (no diagonals) for a 3x3 grid.
   * @param {number} cellId
   * @returns {number[]}
   */
  function getAdjacentIds(cellId) {
    const origin = LOCATIONS[cellId];
    if (!origin) return [];
    const neighbors = [];
    for (let i = 0; i < LOCATIONS.length; i++) {
      const loc = LOCATIONS[i];
      const dist = Math.abs(origin.row - loc.row) + Math.abs(origin.col - loc.col);
      if (dist === 1) {
        neighbors.push(loc.id);
      }
    }
    return neighbors;
  }

  /**
   * Fisher-Yates shuffle returning a new array.
   * @template T
   * @param {T[]} arr
   * @returns {T[]}
   */
  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  /**
   * Creates the 24-card deck (Ace to 6 of each of the 4 suits).
   * @returns {Array<{id: string, suit: string, rank: string}>}
   */
  function createDeck() {
    const deck = [];
    for (let s = 0; s < SUIT_ORDER.length; s++) {
      const suit = SUIT_ORDER[s];
      for (let r = 0; r < RANKS.length; r++) {
        const rank = RANKS[r];
        deck.push({
          id: suit + '-' + rank,
          suit: suit,
          rank: rank
        });
      }
    }
    return shuffle(deck);
  }

  /**
   * Draws cards into conspiratorHand up to 4 cards, reshuffling discard only when deck empties.
   * @param {object} state
   */
  function drawUpToFour(state) {
    while (state.conspiratorHand.length < 4) {
      if (state.deck.length === 0) {
        if (state.discard.length === 0) break;
        state.deck = shuffle(state.discard);
        state.discard = [];
      }
      state.conspiratorHand.push(state.deck.pop());
    }
  }

  /**
   * Creates a fresh game state for "O Infiltrado".
   * @param {{mode?: string, humanRole?: string, difficulty?: string}} [options]
   */
  function createInitialState(options) {
    const opts = options || {};
    const mode = opts.mode || 'vs-ai';
    const humanRole = opts.humanRole || 'investigator';
    const difficulty = opts.difficulty || 'esperto';

    const suspects = [];
    for (let i = 0; i < 9; i++) {
      const profile = SUSPECT_PROFILES[i];
      suspects.push({
        id: i + 1,
        num: profile.num,
        label: '#' + (i + 1),
        name: profile.name,
        role: profile.role,
        color: profile.color,
        homeCell: i,
        cellId: i,
        eliminated: false,
        noAlibi: false
      });
    }

    const infiltratorId = Math.floor(Math.random() * 9) + 1;
    const infiltrator = suspects[infiltratorId - 1];

    const state = {
      mode: mode,
      humanRole: humanRole,
      difficulty: difficulty,
      round: 1,
      maxRounds: 5,
      skippedRounds: [],
      suspects: suspects,
      infiltratorId: infiltratorId,
      infiltratorTrail: [infiltrator.homeCell],
      deck: createDeck(),
      discard: [],
      conspiratorHand: [],
      placedCards: [],
      surveillanceCell: null,
      lockedCells: [],
      phase: 'CONSPIRATOR_BLUFF',
      winner: null,
      winReason: null,
      lastFailedEscapes: [],
      log: []
    };

    drawUpToFour(state);
    return state;
  }

  function getSuspectById(state, suspectId) {
    return state.suspects.find(function (s) {
      return s.id === suspectId;
    }) || null;
  }

  function getActiveSuspects(state) {
    return state.suspects.filter(function (s) {
      return !s.eliminated;
    });
  }

  function getActiveSuspectsAt(state, cellId) {
    return state.suspects.filter(function (s) {
      return !s.eliminated && s.cellId === cellId;
    });
  }

  function getPortoCount(state) {
    return getActiveSuspectsAt(state, 0).length;
  }

  /**
   * Returns true iff Porto has 3+ active suspects AND the Infiltrator is among them.
   * @param {object} state
   * @returns {boolean}
   */
  function isPortoEscapeReady(state) {
    if (getPortoCount(state) < 3) return false;
    const inf = getSuspectById(state, state.infiltratorId);
    return !!(inf && !inf.eliminated && inf.cellId === 0);
  }

  /**
   * Returns public status of Estação (cell 8) and its orthogonal neighbors (5, 7).
   * @param {object} state
   * @returns {{atStation: number, emptyNeighbors: number, totalNeighbors: number, isPublicThreat: boolean}}
   */
  function getStationStatus(state) {
    const atStation = getActiveSuspectsAt(state, 8).length;
    const neighbors = getAdjacentIds(8);
    let emptyNeighbors = 0;
    for (let i = 0; i < neighbors.length; i++) {
      if (getActiveSuspectsAt(state, neighbors[i]).length === 0) {
        emptyNeighbors += 1;
      }
    }
    return {
      atStation: atStation,
      emptyNeighbors: emptyNeighbors,
      totalNeighbors: neighbors.length,
      isPublicThreat: atStation === 1 && emptyNeighbors === neighbors.length
    };
  }

  /**
   * Returns true iff Infiltrator is alone at Estação (8) AND both orthogonal neighbors (5, 7) are empty.
   * @param {object} state
   * @returns {boolean}
   */
  function isStationEscapeReady(state) {
    const status = getStationStatus(state);
    if (!status.isPublicThreat) return false;
    const inf = getSuspectById(state, state.infiltratorId);
    return !!(inf && !inf.eliminated && inf.cellId === 8);
  }

  /**
   * Returns cell IDs covered by current surveillance (center + orthogonal neighbors)
   * that are NOT locked by Diamonds and have at least 1 active suspect.
   * @param {object} state
   * @returns {number[]}
   */
  function getReachableInterrogationCells(state) {
    if (state.surveillanceCell === null || state.surveillanceCell === undefined) {
      return [];
    }
    const candidates = [state.surveillanceCell].concat(getAdjacentIds(state.surveillanceCell));
    return candidates.filter(function (cid) {
      if (state.lockedCells.indexOf(cid) !== -1) return false;
      return getActiveSuspectsAt(state, cid).length > 0;
    });
  }

  /**
   * Places 2 cards from conspiratorHand onto 2 distinct cells.
   * @param {object} state
   * @param {Array<{cardId: string, cellId: number}>} placements
   */
  function placeConspiratorCards(state, placements) {
    if (!Array.isArray(placements) || placements.length !== 2) {
      throw new Error('O Conspirador deve posicionar exatamente 2 cartas.');
    }
    if (placements[0].cellId === placements[1].cellId) {
      throw new Error('As 2 cartas devem ser colocadas em locais diferentes.');
    }
    if (placements[0].cardId === placements[1].cardId) {
      throw new Error('Selecione 2 cartas diferentes da mão.');
    }

    const placed = [];
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      if (!LOCATIONS[p.cellId]) {
        throw new Error('Local inválido: ' + p.cellId);
      }
      const idx = state.conspiratorHand.findIndex(function (c) {
        return c.id === p.cardId;
      });
      if (idx === -1) {
        throw new Error('Carta não encontrada na mão: ' + p.cardId);
      }
      const card = state.conspiratorHand.splice(idx, 1)[0];
      placed.push({
        card: card,
        cellId: p.cellId,
        revealed: false,
        resolved: false
      });
    }

    state.placedCards = placed;
    return placed;
  }

  /**
   * Sets the Investigator's Surveillance token on a valid cell (0..8).
   * @param {object} state
   * @param {number} cellId
   */
  function setSurveillance(state, cellId) {
    if (!LOCATIONS[cellId]) {
      throw new Error('Local inválido para Vigilância.');
    }
    state.surveillanceCell = cellId;
    return cellId;
  }

  /**
   * Moves an active suspect to an orthogonally adjacent cell (Spades).
   * @param {object} state
   * @param {number} suspectId
   * @param {number} targetCellId
   */
  function applySpadesMove(state, suspectId, targetCellId) {
    const suspect = getSuspectById(state, suspectId);
    if (!suspect || suspect.eliminated) {
      throw new Error('Suspeito inválido ou já eliminado.');
    }
    const adj = getAdjacentIds(suspect.cellId);
    if (adj.indexOf(targetCellId) === -1) {
      throw new Error('Destino de Espadas deve ser ortogonalmente vizinho.');
    }
    const fromCell = suspect.cellId;
    suspect.cellId = targetCellId;
    if (suspect.id === state.infiltratorId) {
      state.infiltratorTrail.push(targetCellId);
    }
    return { suspectId: suspect.id, fromCell: fromCell, toCell: targetCellId };
  }

  /**
   * Locks a cell for interrogation during the current round (Diamonds).
   * @param {object} state
   * @param {number} cellId
   */
  function applyDiamondsLock(state, cellId) {
    if (!LOCATIONS[cellId]) {
      throw new Error('Local inválido para Suborno.');
    }
    if (state.lockedCells.indexOf(cellId) === -1) {
      state.lockedCells.push(cellId);
    }
    return { cellId: cellId };
  }

  /**
   * Swaps two active suspects located on orthogonally adjacent cells (Hearts).
   * @param {object} state
   * @param {number} suspectAId
   * @param {number} suspectBId
   */
  function applyHeartsSwap(state, suspectAId, suspectBId) {
    const a = getSuspectById(state, suspectAId);
    const b = getSuspectById(state, suspectBId);
    if (!a || !b || a.eliminated || b.eliminated) {
      throw new Error('Suspeitos inválidos para troca de Copas.');
    }
    const adj = getAdjacentIds(a.cellId);
    if (adj.indexOf(b.cellId) === -1) {
      throw new Error('Copas só troca suspeitos em locais vizinhos ortogonais.');
    }
    const cellA = a.cellId;
    const cellB = b.cellId;
    a.cellId = cellB;
    b.cellId = cellA;
    if (a.id === state.infiltratorId) state.infiltratorTrail.push(a.cellId);
    if (b.id === state.infiltratorId) state.infiltratorTrail.push(b.cellId);
    return {
      suspectAId: a.id,
      cellA: cellA,
      suspectBId: b.id,
      cellB: cellB
    };
  }

  /**
   * Resolves an Investigator interrogation ('alibi' or 'arrest') on a reachable active suspect.
   * @param {object} state
   * @param {number} suspectId
   * @param {'alibi'|'arrest'} action
   */
  function applyInterrogation(state, suspectId, action) {
    const suspect = getSuspectById(state, suspectId);
    if (!suspect || suspect.eliminated) {
      throw new Error('Suspeito inválido para interrogatório.');
    }
    const reachable = getReachableInterrogationCells(state);
    if (reachable.indexOf(suspect.cellId) === -1) {
      throw new Error('Suspeito fora do alcance da Vigilância ou em local travado.');
    }

    if (action === 'alibi') {
      if (suspect.id === state.infiltratorId) {
        suspect.noAlibi = true;
        return {
          outcome: 'no_alibi',
          suspectId: suspect.id,
          cellId: suspect.cellId,
          timePenalty: 0
        };
      }
      suspect.eliminated = true;
      return {
        outcome: 'innocent_cleared',
        suspectId: suspect.id,
        cellId: suspect.cellId,
        timePenalty: 0
      };
    }

    if (action === 'arrest') {
      if (suspect.id === state.infiltratorId) {
        state.winner = 'investigator';
        state.winReason = 'arrest';
        state.phase = 'GAME_OVER';
        return {
          outcome: 'arrest_success',
          suspectId: suspect.id,
          cellId: suspect.cellId,
          timePenalty: 0
        };
      }
      suspect.eliminated = true;
      return {
        outcome: 'arrest_wrong',
        suspectId: suspect.id,
        cellId: suspect.cellId,
        timePenalty: 1
      };
    }

    throw new Error('Ação de interrogatório desconhecida: ' + action);
  }

  /**
   * Checks end-of-round Porto / Estação escapes and advances round counter (with optional time penalty).
   * @param {object} state
   * @param {number} [timePenalty]
   */
  function advanceRound(state, timePenalty) {
    const penalty = timePenalty || 0;
    state.lastFailedEscapes = [];

    if (state.winner) {
      state.phase = 'GAME_OVER';
      return state;
    }

    // Move played cards to discard pile
    if (state.placedCards && state.placedCards.length > 0) {
      for (let i = 0; i < state.placedCards.length; i++) {
        state.discard.push(state.placedCards[i].card);
      }
    }

    // Check Porto escape victory (3+ active suspects at Porto including Infiltrator)
    if (isPortoEscapeReady(state)) {
      state.winner = 'conspirator';
      state.winReason = 'porto_escape';
      state.phase = 'GAME_OVER';
      return state;
    }

    // Check Estação escape victory (Infiltrator alone at Estação with both neighbors empty)
    if (isStationEscapeReady(state)) {
      state.winner = 'conspirator';
      state.winReason = 'station_escape';
      state.phase = 'GAME_OVER';
      return state;
    }

    // Record failed public escape threats (deduction clues for Investigator!)
    if (getPortoCount(state) >= 3) {
      state.lastFailedEscapes.push({
        route: 'porto',
        clearedSuspectIds: getActiveSuspectsAt(state, 0).map(function (s) {
          return s.id;
        })
      });
    }
    const stationStatus = getStationStatus(state);
    if (stationStatus.isPublicThreat) {
      state.lastFailedEscapes.push({
        route: 'station',
        clearedSuspectIds: getActiveSuspectsAt(state, 8).map(function (s) {
          return s.id;
        })
      });
    }

    if (penalty > 0 && state.round + 1 <= state.maxRounds) {
      state.skippedRounds.push(state.round + 1);
    }

    state.round += 1 + penalty;
    if (state.round > state.maxRounds) {
      state.winner = 'conspirator';
      state.winReason = penalty > 0 ? 'time_penalty' : 'survived_5_rounds';
      state.phase = 'GAME_OVER';
      return state;
    }

    state.placedCards = [];
    state.surveillanceCell = null;
    state.lockedCells = [];
    drawUpToFour(state);
    state.phase = 'CONSPIRATOR_BLUFF';
    return state;
  }

  const InfiltradoRules = {
    LOCATIONS: LOCATIONS,
    SUITS: SUITS,
    SUIT_ORDER: SUIT_ORDER,
    RANKS: RANKS,
    SUSPECT_PROFILES: SUSPECT_PROFILES,
    getAdjacentIds: getAdjacentIds,
    shuffle: shuffle,
    createDeck: createDeck,
    drawUpToFour: drawUpToFour,
    createInitialState: createInitialState,
    getSuspectById: getSuspectById,
    getActiveSuspects: getActiveSuspects,
    getActiveSuspectsAt: getActiveSuspectsAt,
    getPortoCount: getPortoCount,
    isPortoEscapeReady: isPortoEscapeReady,
    getStationStatus: getStationStatus,
    isStationEscapeReady: isStationEscapeReady,
    getReachableInterrogationCells: getReachableInterrogationCells,
    placeConspiratorCards: placeConspiratorCards,
    setSurveillance: setSurveillance,
    applySpadesMove: applySpadesMove,
    applyDiamondsLock: applyDiamondsLock,
    applyHeartsSwap: applyHeartsSwap,
    applyInterrogation: applyInterrogation,
    advanceRound: advanceRound
  };

  root.InfiltradoRules = InfiltradoRules;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = InfiltradoRules;
  }
})(typeof window !== 'undefined' ? window : globalThis);
