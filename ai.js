(function (root) {
  'use strict';

  const Rules =
    root.InfiltradoRules ||
    (typeof require !== 'undefined' ? require('./rules.js') : null);

  if (!Rules) {
    throw new Error('InfiltradoRules must be loaded before InfiltradoAI.');
  }

  function pickRandom(arr) {
    if (!arr || arr.length === 0) return null;
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randomTieBreak(items, scoreFn, jitter) {
    let bestItem = items[0];
    let bestScore = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const score = scoreFn(items[i]) + Math.random() * (jitter || 0.01);
      if (score > bestScore) {
        bestScore = score;
        bestItem = items[i];
      }
    }
    return bestItem;
  }

  /**
   * Computes Manhattan distance to Porto (cell 0).
   */
  function distanceToPorto(cellId) {
    const loc = Rules.LOCATIONS[cellId];
    return loc ? loc.row + loc.col : 99;
  }

  /**
   * Computes Manhattan distance to Estação (cell 8).
   */
  function distanceToStation(cellId) {
    const loc = Rules.LOCATIONS[cellId];
    return loc ? (2 - loc.row) + (2 - loc.col) : 99;
  }

  /**
   * Conspirator AI: chooses 2 distinct cards from hand and 2 distinct cells.
   * @param {object} state
   * @param {string} [difficulty]
   * @returns {Array<{cardId: string, cellId: number}>}
   */
  function chooseBluffPlacements(state, difficulty) {
    const diff = difficulty || state.difficulty || 'esperto';
    const hand = state.conspiratorHand;
    if (hand.length < 2) {
      throw new Error('Mão do Conspirador insuficiente para posicionar 2 cartas.');
    }

    const infiltrator = Rules.getSuspectById(state, state.infiltratorId);
    const infCell = infiltrator && !infiltrator.eliminated ? infiltrator.cellId : 4;
    const portoCount = Rules.getPortoCount(state);

    if (diff === 'iniciante') {
      // Beginner AI: mild preference for occupied cells, mostly random
      const shuffledHand = Rules.shuffle(hand);
      const cardA = shuffledHand[0];
      const cardB = shuffledHand[1];

      const allCells = Rules.LOCATIONS.map(function (l) { return l.id; });
      const occupied = allCells.filter(function (id) {
        return Rules.getActiveSuspectsAt(state, id).length > 0;
      });
      const pool = occupied.length >= 2 ? occupied : allCells;
      const cellA = randomTieBreak(pool, function (id) {
        return id === infCell ? 4 : 1;
      }, 6);
      const remaining = allCells.filter(function (id) { return id !== cellA; });
      const remainingOccupied = remaining.filter(function (id) {
        return Rules.getActiveSuspectsAt(state, id).length > 0;
      });
      const cellB = pickRandom(remainingOccupied.length > 0 ? remainingOccupied : remaining);

      return [
        { cardId: cardA.id, cellId: cellA },
        { cardId: cardB.id, cellId: cellB }
      ];
    }

    // Smart ("esperto") Conspirator AI: evaluate all valid (card1, cell1, card2, cell2) combos
    const candidates = [];
    for (let i = 0; i < hand.length; i++) {
      for (let j = i + 1; j < hand.length; j++) {
        const c1 = hand[i];
        const c2 = hand[j];
        // Evaluate both assignments: (c1 on cell1, c2 on cell2) and (c2 on cell1, c1 on cell2)
        const pairs = [
          [c1, c2],
          [c2, c1]
        ];
        for (let p = 0; p < pairs.length; p++) {
          const cardA = pairs[p][0];
          const cardB = pairs[p][1];
          for (let cellA = 0; cellA < 9; cellA++) {
            const suspectsA = Rules.getActiveSuspectsAt(state, cellA);
            const scoreA = scoreCardAtCell(state, cardA, cellA, suspectsA, infCell, infiltrator, portoCount);

            for (let cellB = 0; cellB < 9; cellB++) {
              if (cellB === cellA) continue;
              const suspectsB = Rules.getActiveSuspectsAt(state, cellB);
              let scoreB = scoreCardAtCell(state, cardB, cellB, suspectsB, infCell, infiltrator, portoCount);

              // Encourage believable decoys: Clubs or decoy move/lock on another occupied cell
              if (cardB.suit === 'clubs' && suspectsB.length > 0) {
                scoreB += 12;
              }
              // Slight synergy if both cards create plausible pressure on different parts of board
              const totalScore = scoreA + scoreB;
              candidates.push({
                placements: [
                  { cardId: cardA.id, cellId: cellA },
                  { cardId: cardB.id, cellId: cellB }
                ],
                score: totalScore
              });
            }
          }
        }
      }
    }

    const chosen = randomTieBreak(candidates, function (item) {
      return item.score;
    }, 5);
    return chosen.placements;
  }

  function scoreCardAtCell(state, card, cellId, suspectsAtCell, infCell, infiltrator, portoCount) {
    const hasSuspects = suspectsAtCell.length > 0;
    const hasInfiltrator = cellId === infCell;
    const infExposed = infiltrator && infiltrator.noAlibi;
    const adj = Rules.getAdjacentIds(cellId);
    const hasAdjSuspects = adj.some(function (nid) {
      return Rules.getActiveSuspectsAt(state, nid).length > 0;
    });
    const stationStatus = Rules.getStationStatus(state);
    const infAtPorto = infCell === 0;
    const infAtStation = infCell === 8;

    if (card.suit === 'diamonds') {
      if (hasInfiltrator) {
        if (infAtStation && stationStatus.atStation === 1 && stationStatus.emptyNeighbors >= 1) {
          return 58;
        }
        return infExposed ? 60 : 28;
      }
      if (cellId === 0 && portoCount >= 2 && infAtPorto) {
        // Protect Porto group when Infiltrator is actually inside!
        return 48;
      }
      if (hasSuspects) {
        // Plausible decoy lock
        return 14;
      }
      return -15;
    }

    if (card.suit === 'spades') {
      if (!hasSuspects) return -18;
      let score = 10;

      // Porto route: move Infiltrator toward Porto, or pull others in ONLY if Infiltrator is at/near Porto
      if ((cellId === 1 || cellId === 3) && (infAtPorto || hasInfiltrator)) {
        if (hasInfiltrator) {
          score += portoCount >= 2 ? 55 : 28;
        } else if (infAtPorto) {
          score += portoCount >= 2 ? 58 : 34;
        }
      }

      // Estação route: move Infiltrator into 8, or clear witnesses out of 5/7/8
      if (hasInfiltrator && (cellId === 5 || cellId === 7)) {
        if (stationStatus.atStation === 0 && stationStatus.emptyNeighbors >= 1) {
          score += 46;
        } else {
          score += 24;
        }
      }
      if (!hasInfiltrator && infAtStation) {
        if ((cellId === 5 || cellId === 7) && suspectsAtCell.length > 0) {
          // Clear witness from Mansão/Hospital!
          score += 48;
        }
        if (cellId === 8 && suspectsAtCell.length >= 2) {
          // Clear extra person sharing Estação with Infiltrator!
          score += 50;
        }
      }

      if (hasInfiltrator) {
        if (infExposed) score += 42;
        else if (cellId === 4) score += 20;
        else score += 14;
      }
      if (cellId === 0 && portoCount >= 2 && infAtPorto) {
        score -= 22;
      }
      return score;
    }

    if (card.suit === 'hearts') {
      if (!hasSuspects || !hasAdjSuspects) return -14;
      let score = 12;
      if (hasInfiltrator) {
        score += infExposed ? 34 : 24;
        if ((adj.indexOf(0) !== -1 && portoCount >= 2) || (adj.indexOf(8) !== -1 && stationStatus.emptyNeighbors >= 1)) {
          score += 24;
        }
      }
      const adjHasInf = adj.indexOf(infCell) !== -1;
      if (adjHasInf) score += 18;
      return score;
    }

    // Clubs (Blefe)
    if (hasSuspects) {
      let score = 8;
      if (hasInfiltrator && !infExposed) score += 4;
      if (cellId === 0 && portoCount >= 1) score += 6;
      if (cellId === 8 && stationStatus.atStation === 1) score += 6;
      return score;
    }
    return -6;
  }

  /**
   * Conspirator AI: chooses which suspect at cellId moves and to which orthogonal neighbor.
   * @param {object} state
   * @param {number} cellId
   * @param {string} [difficulty]
   */
  function chooseSpadesMove(state, cellId, difficulty) {
    const diff = difficulty || state.difficulty || 'esperto';
    const suspects = Rules.getActiveSuspectsAt(state, cellId);
    if (suspects.length === 0) return null;

    const adj = Rules.getAdjacentIds(cellId);
    if (adj.length === 0) return null;

    if (diff === 'iniciante') {
      return {
        suspectId: pickRandom(suspects).id,
        targetCellId: pickRandom(adj)
      };
    }

    const portoCount = Rules.getPortoCount(state);
    const stationStatus = Rules.getStationStatus(state);
    const infiltrator = Rules.getSuspectById(state, state.infiltratorId);
    const infCell = infiltrator && !infiltrator.eliminated ? infiltrator.cellId : 4;
    const infAtPorto = infCell === 0;
    const infAtStation = infCell === 8;
    const survCell = state.surveillanceCell;
    const survZone = survCell !== null ? [survCell].concat(Rules.getAdjacentIds(survCell)) : [];

    const options = [];
    for (let i = 0; i < suspects.length; i++) {
      const s = suspects[i];
      const isInf = s.id === state.infiltratorId;
      for (let j = 0; j < adj.length; j++) {
        const target = adj[j];
        let score = 0;

        if (isInf) {
          // Move Infiltrator toward Porto or Estação (whichever is closer/better)
          const curDistP = distanceToPorto(cellId);
          const newDistP = distanceToPorto(target);
          const curDistS = distanceToStation(cellId);
          const newDistS = distanceToStation(target);

          if (target === 0 && portoCount >= 2) score += 75;
          else if (newDistP < curDistP && portoCount >= 1) score += 24;

          if (target === 8 && stationStatus.atStation === 0 && stationStatus.emptyNeighbors >= 1) {
            score += 65;
          } else if (newDistS < curDistS && stationStatus.atStation === 0) {
            score += 22;
          }

          if (cellId === 0 && portoCount >= 2) score -= 50;
          if (cellId === 8 && stationStatus.atStation === 1 && stationStatus.emptyNeighbors >= 1) {
            score -= 45;
          }

          const targetInSurv = survZone.indexOf(target) !== -1;
          const targetLocked = state.lockedCells.indexOf(target) !== -1;
          if (targetLocked) score += 40;
          else if (targetInSurv) score -= s.noAlibi ? 55 : 26;
          else score += s.noAlibi ? 38 : 16;
        } else {
          // Non-infiltrator suspect: help Porto if Infiltrator is at Porto, OR clear Estação/5/7 if Infiltrator is at Estação!
          if (target === 0) {
            score += infAtPorto ? (portoCount >= 2 ? 82 : 45) : 14;
          }
          if (infAtStation) {
            if ((cellId === 5 || cellId === 7 || cellId === 8) && target !== 8) {
              score += 55;
            }
            if (target === 8) {
              score -= 60; // Don't crowd Infiltrator at Estação!
            }
          }
          if (survZone.indexOf(target) !== -1) score += 8;
        }

        options.push({
          suspectId: s.id,
          targetCellId: target,
          score: score
        });
      }
    }

    const best = randomTieBreak(options, function (o) { return o.score; }, 3);
    return {
      suspectId: best.suspectId,
      targetCellId: best.targetCellId
    };
  }

  /**
   * Conspirator AI: chooses which suspect at cellId swaps with an adjacent suspect.
   * @param {object} state
   * @param {number} cellId
   * @param {string} [difficulty]
   */
  function chooseHeartsSwap(state, cellId, difficulty) {
    const diff = difficulty || state.difficulty || 'esperto';
    const suspectsHere = Rules.getActiveSuspectsAt(state, cellId);
    if (suspectsHere.length === 0) return null;

    const adj = Rules.getAdjacentIds(cellId);
    const pairs = [];
    for (let i = 0; i < suspectsHere.length; i++) {
      const a = suspectsHere[i];
      for (let k = 0; k < adj.length; k++) {
        const neighborSuspects = Rules.getActiveSuspectsAt(state, adj[k]);
        for (let m = 0; m < neighborSuspects.length; m++) {
          const b = neighborSuspects[m];
          pairs.push({ a: a, b: b, cellA: cellId, cellB: adj[k] });
        }
      }
    }
    if (pairs.length === 0) return null;

    if (diff === 'iniciante') {
      const p = pickRandom(pairs);
      return { suspectAId: p.a.id, suspectBId: p.b.id };
    }

    const survCell = state.surveillanceCell;
    const survZone = survCell !== null ? [survCell].concat(Rules.getAdjacentIds(survCell)) : [];

    const best = randomTieBreak(pairs, function (p) {
      let score = 5;
      const aIsInf = p.a.id === state.infiltratorId;
      const bIsInf = p.b.id === state.infiltratorId;

      if (aIsInf) {
        if (state.lockedCells.indexOf(p.cellB) !== -1) score += 40;
        if (survZone.indexOf(p.cellB) === -1 && survZone.indexOf(p.cellA) !== -1) score += 32;
        if (p.cellB === 0 && Rules.getPortoCount(state) >= 2) score += 36;
        if (p.cellB === 8 && Rules.getStationStatus(state).emptyNeighbors >= 1) score += 34;
      }
      if (bIsInf) {
        if (state.lockedCells.indexOf(p.cellA) !== -1) score += 40;
        if (survZone.indexOf(p.cellA) === -1 && survZone.indexOf(p.cellB) !== -1) score += 32;
        if (p.cellA === 0 && Rules.getPortoCount(state) >= 2) score += 36;
        if (p.cellA === 8 && Rules.getStationStatus(state).emptyNeighbors >= 1) score += 34;
      }
      return score;
    }, 3);

    return {
      suspectAId: best.a.id,
      suspectBId: best.b.id
    };
  }

  /**
   * Fair Investigator Memory: NEVER accesses state.infiltratorId.
   */
  function createInvestigatorMemory() {
    const suspicion = {};
    for (let id = 1; id <= 9; id++) {
      suspicion[id] = 10;
    }
    return {
      suspicion: suspicion,
      provenInnocent: {}
    };
  }

  /**
   * Updates Investigator suspicion scores strictly from public board events.
   * @param {object} memory
   * @param {object} event
   */
  function updateInvestigatorMemory(memory, event) {
    if (!memory || !event) return memory;
    const susp = memory.suspicion;
    const proven = memory.provenInnocent || (memory.provenInnocent = {});

    if (event.type === 'no_alibi' && event.suspectId) {
      susp[event.suspectId] = (susp[event.suspectId] || 10) + 120;
      proven[event.suspectId] = false;
    } else if (event.type === 'diamonds' && Array.isArray(event.suspectIds)) {
      for (let i = 0; i < event.suspectIds.length; i++) {
        const sid = event.suspectIds[i];
        if (!proven[sid]) susp[sid] = (susp[sid] || 10) + 25;
      }
    } else if (event.type === 'spades' && event.suspectId) {
      if (!proven[event.suspectId]) {
        const bonus = (event.toCell === 0 || event.toCell === 8) ? 30 : 20;
        susp[event.suspectId] = (susp[event.suspectId] || 10) + bonus;
      }
    } else if (event.type === 'hearts') {
      if (event.suspectAId && !proven[event.suspectAId]) susp[event.suspectAId] = (susp[event.suspectAId] || 10) + 15;
      if (event.suspectBId && !proven[event.suspectBId]) susp[event.suspectBId] = (susp[event.suspectBId] || 10) + 15;
    } else if (event.type === 'eliminated' && event.suspectId) {
      susp[event.suspectId] = 0;
    } else if (event.type === 'cleared_by_failed_escape' && Array.isArray(event.suspectIds)) {
      for (let i = 0; i < event.suspectIds.length; i++) {
        const sid = event.suspectIds[i];
        proven[sid] = true;
        susp[sid] = 1;
      }
    }
    return memory;
  }

  /**
   * Fair Investigator AI: picks surveillance cell using only public state & memory.
   * @param {object} state
   * @param {object} memory
   * @param {string} [difficulty]
   * @returns {number}
   */
  function chooseSurveillance(state, memory, difficulty) {
    const diff = difficulty || state.difficulty || 'esperto';
    const mem = memory || createInvestigatorMemory();
    const proven = mem.provenInnocent || {};
    const portoCount = Rules.getPortoCount(state);
    const stationStatus = Rules.getStationStatus(state);

    const portoHasUnknown = Rules.getActiveSuspectsAt(state, 0).some(function (s) {
      return !proven[s.id];
    });
    const stationHasUnknown = Rules.getActiveSuspectsAt(state, 8).some(function (s) {
      return !proven[s.id];
    });

    if (diff === 'iniciante') {
      // Beginner AI: picks cells with active suspects nearby + slight random noise
      const cells = Rules.LOCATIONS.map(function (l) { return l.id; });
      return randomTieBreak(cells, function (cellId) {
        const zone = [cellId].concat(Rules.getAdjacentIds(cellId));
        let count = 0;
        for (let i = 0; i < zone.length; i++) {
          const list = Rules.getActiveSuspectsAt(state, zone[i]);
          count += list.length * 8;
          for (let j = 0; j < list.length; j++) {
            if (list[j].noAlibi) count += 45;
          }
        }
        if (portoCount >= 2 && portoHasUnknown && zone.indexOf(0) !== -1) count += 25;
        if (stationStatus.isPublicThreat && stationHasUnknown && zone.indexOf(8) !== -1) count += 25;
        return count;
      }, 18);
    }

    const cells = Rules.LOCATIONS.map(function (l) { return l.id; });
    return randomTieBreak(cells, function (cellId) {
      const zone = [cellId].concat(Rules.getAdjacentIds(cellId));
      let score = 0;

      for (let i = 0; i < zone.length; i++) {
        const zCell = zone[i];
        const suspects = Rules.getActiveSuspectsAt(state, zCell);
        for (let j = 0; j < suspects.length; j++) {
          const s = suspects[j];
          const suspVal = mem.suspicion[s.id] || 10;
          score += proven[s.id] ? 1 : suspVal;
          if (s.noAlibi) score += 90;
        }
      }

      // Public info: bonus for covering cells where face-down cards were placed this round
      for (let p = 0; p < state.placedCards.length; p++) {
        if (zone.indexOf(state.placedCards[p].cellId) !== -1) {
          score += 14;
        }
      }

      // Urgency bonus to guard Porto against 3-suspect escape
      if (zone.indexOf(0) !== -1 && portoHasUnknown) {
        if (portoCount >= 2) score += 65;
        else if (portoCount === 1) score += 16;
      }

      // Urgency bonus to guard Estação against lone-suspect escape
      if (zone.indexOf(8) !== -1 && stationHasUnknown) {
        if (stationStatus.isPublicThreat) score += 70;
        else if (stationStatus.atStation === 1 && stationStatus.emptyNeighbors >= 1) score += 26;
      }

      // Slight preference for central coverage if tied
      score += zone.length * 2;
      return score;
    }, 4);
  }

  /**
   * Fair Investigator AI: chooses interrogation target and 'alibi' vs 'arrest'.
   * @param {object} state
   * @param {object} memory
   * @param {string} [difficulty]
   * @returns {{suspectId: number, action: 'alibi'|'arrest'} | null}
   */
  function chooseInterrogation(state, memory, difficulty) {
    const diff = difficulty || state.difficulty || 'esperto';
    const mem = memory || createInvestigatorMemory();
    const proven = mem.provenInnocent || {};
    const reachableCells = Rules.getReachableInterrogationCells(state);
    if (reachableCells.length === 0) return null;

    const candidates = [];
    for (let i = 0; i < reachableCells.length; i++) {
      const cid = reachableCells[i];
      const list = Rules.getActiveSuspectsAt(state, cid);
      for (let j = 0; j < list.length; j++) {
        candidates.push(list[j]);
      }
    }
    if (candidates.length === 0) return null;

    const portoCount = Rules.getPortoCount(state);
    const stationStatus = Rules.getStationStatus(state);
    const activeAll = Rules.getActiveSuspects(state);
    const activeCount = activeAll.length;

    // Score each reachable suspect
    const chosen = randomTieBreak(candidates, function (s) {
      let score = mem.suspicion[s.id] || 10;
      if (proven[s.id]) score = -50;
      if (s.noAlibi) score += 200;

      // Stopping immediate Porto or Estação threat if not proven innocent!
      if (portoCount >= 3 && s.cellId === 0 && !proven[s.id]) {
        score += 180;
      } else if (portoCount >= 2 && s.cellId === 0 && !proven[s.id]) {
        score += 22;
      }

      if (stationStatus.isPublicThreat && s.cellId === 8 && !proven[s.id]) {
        score += 185;
      } else if (stationStatus.atStation === 1 && stationStatus.emptyNeighbors === 1 && s.cellId === 8 && !proven[s.id]) {
        score += 24;
      }

      // Avoid clearing the last witness on Mansão (5) or Hospital (7) if Estação has 1 lone suspect!
      if (
        (s.cellId === 5 || s.cellId === 7) &&
        stationStatus.atStation === 1 &&
        stationStatus.emptyNeighbors === 1 &&
        Rules.getActiveSuspectsAt(state, s.cellId).length === 1 &&
        !s.noAlibi
      ) {
        score -= 40;
      }

      score += Math.max(0, 4 - distanceToPorto(s.cellId)) * 2;
      return score;
    }, diff === 'iniciante' ? 12 : 2);

    let action = 'alibi';
    if (chosen.noAlibi) {
      action = 'arrest';
    } else if (state.round >= state.maxRounds) {
      action = 'arrest';
    } else if (activeCount === 1) {
      action = 'arrest';
    } else {
      const unknownCount = activeAll.filter(function (s) { return !proven[s.id]; }).length;
      if (unknownCount === 1 && !proven[chosen.id]) {
        action = 'arrest';
      }
    }

    return {
      suspectId: chosen.id,
      action: action
    };
  }

  const InfiltradoAI = {
    chooseBluffPlacements: chooseBluffPlacements,
    chooseSpadesMove: chooseSpadesMove,
    chooseHeartsSwap: chooseHeartsSwap,
    createInvestigatorMemory: createInvestigatorMemory,
    updateInvestigatorMemory: updateInvestigatorMemory,
    chooseSurveillance: chooseSurveillance,
    chooseInterrogation: chooseInterrogation
  };

  root.InfiltradoAI = InfiltradoAI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = InfiltradoAI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
