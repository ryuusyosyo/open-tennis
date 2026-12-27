import type {
  DoublesRotationConfig,
  Gender,
  Match,
  Player,
  PlayerRotationStat,
  RotationRound,
} from '../types/tournament';

export const ROTATION_WEIGHTS = {
  MIXED_MISMATCH: 5000,
  PARTNER_REPEAT: 1000,
  CONSECUTIVE_BYE: 400,
  CONSECUTIVE_PARTNER: 300,
  EXACT_MATCHUP_REPEAT: 200,
  OPPONENT_REPEAT: 50,
  CONSECUTIVE_OPPONENT: 25,
  PLAY_SPREAD: 10,
} as const;

export interface RotationHistory {
  playCount: Record<string, number>;
  byeStreak: Record<string, number>;
  lastPartner: Record<string, string | null>;
  lastOpponents: Record<string, string[]>;
  partnerCount: Record<string, Record<string, number>>;
  opponentCount: Record<string, Record<string, number>>;
  matchupCount: Record<string, number>;
  lastMatchupRound: Record<string, number>;
  courtCount: Record<string, Record<number, number>>;
  lastCourt: Record<string, number | null>;
}

function makeMatchupKey(a1: string, a2: string, b1: string, b2: string): string {
  const teamA = a1 < a2 ? `${a1}+${a2}` : `${a2}+${a1}`;
  const teamB = b1 < b2 ? `${b1}+${b2}` : `${b2}+${b1}`;
  return teamA < teamB ? `${teamA}|${teamB}` : `${teamB}|${teamA}`;
}

function ensurePlayerHistory(history: RotationHistory, id: string): void {
  if (history.playCount[id] === undefined) history.playCount[id] = 0;
  if (history.byeStreak[id] === undefined) history.byeStreak[id] = 0;
  if (history.lastPartner[id] === undefined) history.lastPartner[id] = null;
  if (history.lastOpponents[id] === undefined) history.lastOpponents[id] = [];
  if (history.partnerCount[id] === undefined) history.partnerCount[id] = {};
  if (history.opponentCount[id] === undefined) history.opponentCount[id] = {};
  if (history.courtCount[id] === undefined) history.courtCount[id] = {};
  if (history.lastCourt[id] === undefined) history.lastCourt[id] = null;
}

function incPairCount(
  table: Record<string, Record<string, number>>,
  a: string,
  b: string
): void {
  if (!table[a]) table[a] = {};
  if (!table[b]) table[b] = {};
  table[a][b] = (table[a][b] ?? 0) + 1;
  table[b][a] = (table[b][a] ?? 0) + 1;
}

export function buildRotationHistory(
  activePlayerIds: string[],
  rounds: RotationRound[]
): RotationHistory {
  const history: RotationHistory = {
    playCount: {},
    byeStreak: {},
    lastPartner: {},
    lastOpponents: {},
    partnerCount: {},
    opponentCount: {},
    matchupCount: {},
    lastMatchupRound: {},
    courtCount: {},
    lastCourt: {},
  };

  for (const id of activePlayerIds) {
    ensurePlayerHistory(history, id);
  }

  const sortedRounds = [...rounds].sort((a, b) => a.roundNumber - b.roundNumber);

  for (const round of sortedRounds) {
    const playedInRound = new Set<string>();

    for (let matchIdx = 0; matchIdx < round.matches.length; matchIdx++) {
      const match = round.matches[matchIdx];
      const courtIdx =
        typeof match.orderIndex === 'number' && match.orderIndex >= 0
          ? match.orderIndex
          : matchIdx;
      const teamA = match.teamAPlayerIds;
      const teamB = match.teamBPlayerIds;

      for (const id of teamA) {
        ensurePlayerHistory(history, id);
        playedInRound.add(id);
        history.playCount[id] += 1;
        history.byeStreak[id] = 0;
        history.lastOpponents[id] = [...teamB];
        history.courtCount[id][courtIdx] = (history.courtCount[id][courtIdx] ?? 0) + 1;
        history.lastCourt[id] = courtIdx;
      }
      for (const id of teamB) {
        ensurePlayerHistory(history, id);
        playedInRound.add(id);
        history.playCount[id] += 1;
        history.byeStreak[id] = 0;
        history.lastOpponents[id] = [...teamA];
        history.courtCount[id][courtIdx] = (history.courtCount[id][courtIdx] ?? 0) + 1;
        history.lastCourt[id] = courtIdx;
      }

      if (teamA.length === 2) {
        const [a1, a2] = teamA;
        incPairCount(history.partnerCount, a1, a2);
        history.lastPartner[a1] = a2;
        history.lastPartner[a2] = a1;
      }
      if (teamB.length === 2) {
        const [b1, b2] = teamB;
        incPairCount(history.partnerCount, b1, b2);
        history.lastPartner[b1] = b2;
        history.lastPartner[b2] = b1;
      }

      if (teamA.length === 2 && teamB.length === 2) {
        const mKey = makeMatchupKey(teamA[0], teamA[1], teamB[0], teamB[1]);
        history.matchupCount[mKey] = (history.matchupCount[mKey] ?? 0) + 1;
        history.lastMatchupRound[mKey] = round.roundNumber;
      }

      for (const a of teamA) {
        for (const b of teamB) {
          incPairCount(history.opponentCount, a, b);
        }
      }
    }

    const restingSet = new Set(round.restingPlayerIds);
    for (const id of restingSet) {
      if (!playedInRound.has(id)) {
        ensurePlayerHistory(history, id);
        history.byeStreak[id] += 1;
      }
    }
  }

  return history;
}

function isMixedPair(g1: Gender, g2: Gender): boolean {
  return (g1 === 'M' && g2 === 'F') || (g1 === 'F' && g2 === 'M');
}

function pairTeamCost(
  p1: Player,
  p2: Player,
  history: RotationHistory,
  mode: DoublesRotationConfig['mode']
): number {
  let cost = 0;
  if (mode === 'mixed' && !isMixedPair(p1.gender, p2.gender)) {
    cost += ROTATION_WEIGHTS.MIXED_MISMATCH;
  }
  const pc = history.partnerCount[p1.id]?.[p2.id] ?? 0;
  if (pc > 0) {
    cost += ROTATION_WEIGHTS.PARTNER_REPEAT * pc * pc;
  }
  if (history.lastPartner[p1.id] === p2.id) {
    cost += ROTATION_WEIGHTS.CONSECUTIVE_PARTNER;
  }
  return cost;
}

function pairOppCost(
  p1: Player,
  p2: Player,
  history: RotationHistory
): number {
  const oc = history.opponentCount[p1.id]?.[p2.id] ?? 0;
  let cost = oc > 0 ? ROTATION_WEIGHTS.OPPONENT_REPEAT * oc * oc : 0;
  if (history.lastOpponents[p1.id]?.includes(p2.id)) {
    cost += ROTATION_WEIGHTS.CONSECUTIVE_OPPONENT;
  }
  return cost;
}

/**
 * 场地均衡分配（C! <= 720 精确最优）：
 * 让每名选手在 1..C 号场地均匀轮转，避免固定编号始终待在同一片场地，并尽量不连续两轮待同场地。
 */
function assignBalancedDoublesCourts(
  matchGroups: [Player, Player, Player, Player][],
  history: RotationHistory,
  roundNumber: number
): [Player, Player, Player, Player][] {
  const C = matchGroups.length;
  if (C <= 1) return matchGroups;

  const costMatrix: number[][] = Array.from({ length: C }, (_, mIdx) => {
    const group = matchGroups[mIdx];
    return Array.from({ length: C }, (_, courtIdx) => {
      let cost = 0;
      for (const p of group) {
        const counts = history.courtCount[p.id] ?? {};
        let minUsed = Infinity;
        for (let ci = 0; ci < C; ci++) {
          const v = counts[ci] ?? 0;
          if (v < minUsed) minUsed = v;
        }
        const used = counts[courtIdx] ?? 0;
        const nextSpread = used + 1 - minUsed;
        cost += 100 * used * used;
        if (nextSpread > 1) {
          const excess = nextSpread - 1;
          cost += 450 * excess * excess * excess;
        }
        if (history.lastCourt[p.id] === courtIdx) {
          cost += 40;
        }
      }
      // 温和的轮次循环偏置：同分时引导顺次切换场地，防止第1轮/第2轮扎堆1号场
      const preferredCourt = (mIdx + roundNumber - 1) % C;
      if (courtIdx !== preferredCourt) {
        cost += 0.5;
      }
      return cost;
    });
  });

  if (C <= 6) {
    const usedMatch = new Uint8Array(C);
    const currentAssign = new Array<number>(C).fill(0);
    let bestCost = Infinity;
    let bestAssign = Array.from({ length: C }, (_, i) => i);

    const dfs = (courtIdx: number, accCost: number): void => {
      if (accCost >= bestCost) return;
      if (courtIdx === C) {
        bestCost = accCost;
        bestAssign = [...currentAssign];
        return;
      }
      for (let mIdx = 0; mIdx < C; mIdx++) {
        if (usedMatch[mIdx]) continue;
        usedMatch[mIdx] = 1;
        currentAssign[courtIdx] = mIdx;
        dfs(courtIdx + 1, accCost + costMatrix[mIdx][courtIdx]);
        usedMatch[mIdx] = 0;
      }
    };

    dfs(0, 0);
    return bestAssign.map((mIdx) => matchGroups[mIdx]);
  }

  // C > 6 贪心分配兜底
  const used = new Uint8Array(C);
  const result: [Player, Player, Player, Player][] = [];
  for (let courtIdx = 0; courtIdx < C; courtIdx++) {
    let bestM = 0;
    let bestC = Infinity;
    for (let mIdx = 0; mIdx < C; mIdx++) {
      if (used[mIdx]) continue;
      if (costMatrix[mIdx][courtIdx] < bestC) {
        bestC = costMatrix[mIdx][courtIdx];
        bestM = mIdx;
      }
    }
    used[bestM] = 1;
    result.push(matchGroups[bestM]);
  }
  return result;
}

function restCostForPlayers(
  resting: Player[],
  history: RotationHistory
): number {
  let cost = 0;
  for (const p of resting) {
    const prevStreak = history.byeStreak[p.id] ?? 0;
    if (prevStreak > 0) {
      const nextStreak = prevStreak + 1;
      cost += ROTATION_WEIGHTS.CONSECUTIVE_BYE * nextStreak * nextStreak;
    }
  }
  return cost;
}

function computeSpreadCost(
  activePlayers: Player[],
  playingIds: Set<string>,
  history: RotationHistory
): number {
  let minCount = Infinity;
  let maxCount = -Infinity;
  for (const p of activePlayers) {
    const next = (history.playCount[p.id] ?? 0) + (playingIds.has(p.id) ? 1 : 0);
    if (next < minCount) minCount = next;
    if (next > maxCount) maxCount = next;
  }
  const excess = Math.max(0, maxCount - minCount - 1);
  return ROTATION_WEIGHTS.PLAY_SPREAD * excess * excess;
}

interface PairingSolution {
  /** 长度为 4 * courtCount 的排列，每 4 人为一场：[a1, a2, b1, b2] */
  arrangement: Player[];
  matchCost: number;
}

function exactMatchupCost(
  pA1: Player,
  pA2: Player,
  pB1: Player,
  pB2: Player,
  history: RotationHistory,
  roundNumber: number
): number {
  if (
    (history.partnerCount[pA1.id]?.[pA2.id] ?? 0) === 0 ||
    (history.partnerCount[pB1.id]?.[pB2.id] ?? 0) === 0
  ) {
    return 0;
  }
  const key = makeMatchupKey(pA1.id, pA2.id, pB1.id, pB2.id);
  const c = history.matchupCount[key] ?? 0;
  if (c === 0) return 0;
  const lastR = history.lastMatchupRound[key] ?? 0;
  const recencyBonus = Math.max(0, 20 - (roundNumber - lastR));
  return ROTATION_WEIGHTS.EXACT_MATCHUP_REPEAT * c * c + recencyBonus;
}

/** 1 片场（4人）：3 种全量穷举 */
function solveOneCourt(
  players: Player[],
  teamCost: number[],
  oppCost: number[],
  history: RotationHistory,
  roundNumber: number
): PairingSolution {
  const pairings: [number, number, number, number][] = [
    [0, 1, 2, 3],
    [0, 2, 1, 3],
    [0, 3, 1, 2],
  ];
  let bestCost = Infinity;
  let bestIdx = 0;

  for (let i = 0; i < pairings.length; i++) {
    const [a1, a2, b1, b2] = pairings[i];
    const cost =
      teamCost[a1 * 4 + a2] +
      teamCost[b1 * 4 + b2] +
      oppCost[a1 * 4 + b1] +
      oppCost[a1 * 4 + b2] +
      oppCost[a2 * 4 + b1] +
      oppCost[a2 * 4 + b2] +
      exactMatchupCost(
        players[a1],
        players[a2],
        players[b1],
        players[b2],
        history,
        roundNumber
      );
    if (cost < bestCost) {
      bestCost = cost;
      bestIdx = i;
    }
  }

  const [a1, a2, b1, b2] = pairings[bestIdx];
  return {
    arrangement: [players[a1], players[a2], players[b1], players[b2]],
    matchCost: bestCost,
  };
}

/** 2 片场（8人）：35 × 3 × 3 = 315 种全量穷举 */
function solveTwoCourts(
  players: Player[],
  teamCost: number[],
  oppCost: number[],
  history: RotationHistory,
  roundNumber: number
): PairingSolution {
  const N = 8;
  const subPairings: [number, number, number, number][] = [
    [0, 1, 2, 3],
    [0, 2, 1, 3],
    [0, 3, 1, 2],
  ];

  let bestCost = Infinity;
  let bestOrder: number[] = [0, 1, 2, 3, 4, 5, 6, 7];

  // 固定 0 号选手在第一片场，从 1..7 中任选 3 人组成第一片场（共 C(7,3) = 35 种）
  const g1 = [0, 0, 0, 0];
  const g2 = [0, 0, 0, 0];

  for (let i = 1; i <= 5; i++) {
    for (let j = i + 1; j <= 6; j++) {
      for (let k = j + 1; k <= 7; k++) {
        g1[0] = 0;
        g1[1] = i;
        g1[2] = j;
        g1[3] = k;

        let idx2 = 0;
        for (let m = 1; m < N; m++) {
          if (m !== i && m !== j && m !== k) {
            g2[idx2++] = m;
          }
        }

        // 第一片场最优 3 选 1
        let bestC1 = Infinity;
        let bestP1 = 0;
        for (let p = 0; p < 3; p++) {
          const sp = subPairings[p];
          const a1 = g1[sp[0]];
          const a2 = g1[sp[1]];
          const b1 = g1[sp[2]];
          const b2 = g1[sp[3]];
          const c =
            teamCost[a1 * N + a2] +
            teamCost[b1 * N + b2] +
            oppCost[a1 * N + b1] +
            oppCost[a1 * N + b2] +
            oppCost[a2 * N + b1] +
            oppCost[a2 * N + b2] +
            exactMatchupCost(
              players[a1],
              players[a2],
              players[b1],
              players[b2],
              history,
              roundNumber
            );
          if (c < bestC1) {
            bestC1 = c;
            bestP1 = p;
          }
        }

        if (bestC1 >= bestCost) {
          continue;
        }

        // 第二片场最优 3 选 1
        let bestC2 = Infinity;
        let bestP2 = 0;
        for (let p = 0; p < 3; p++) {
          const sp = subPairings[p];
          const a1 = g2[sp[0]];
          const a2 = g2[sp[1]];
          const b1 = g2[sp[2]];
          const b2 = g2[sp[3]];
          const c =
            teamCost[a1 * N + a2] +
            teamCost[b1 * N + b2] +
            oppCost[a1 * N + b1] +
            oppCost[a1 * N + b2] +
            oppCost[a2 * N + b1] +
            oppCost[a2 * N + b2] +
            exactMatchupCost(
              players[a1],
              players[a2],
              players[b1],
              players[b2],
              history,
              roundNumber
            );
          if (c < bestC2) {
            bestC2 = c;
            bestP2 = p;
          }
        }

        const total = bestC1 + bestC2;
        if (total < bestCost) {
          bestCost = total;
          const sp1 = subPairings[bestP1];
          const sp2 = subPairings[bestP2];
          bestOrder = [
            g1[sp1[0]],
            g1[sp1[1]],
            g1[sp1[2]],
            g1[sp1[3]],
            g2[sp2[0]],
            g2[sp2[1]],
            g2[sp2[2]],
            g2[sp2[3]],
          ];
        }
      }
    }
  }

  return {
    arrangement: bestOrder.map((idx) => players[idx]),
    matchCost: bestCost,
  };
}

function evalCourtCost(
  perm: number[],
  courtIndex: number,
  P: number,
  teamCost: number[],
  oppCost: number[],
  players: Player[],
  history: RotationHistory,
  roundNumber: number
): number {
  const base = courtIndex * 4;
  const a1 = perm[base];
  const a2 = perm[base + 1];
  const b1 = perm[base + 2];
  const b2 = perm[base + 3];
  return (
    teamCost[a1 * P + a2] +
    teamCost[b1 * P + b2] +
    oppCost[a1 * P + b1] +
    oppCost[a1 * P + b2] +
    oppCost[a2 * P + b1] +
    oppCost[a2 * P + b2] +
    exactMatchupCost(
      players[a1],
      players[a2],
      players[b1],
      players[b2],
      history,
      roundNumber
    )
  );
}

function createDeterministicOrder(size: number, seedInput: number): number[] {
  const arr = Array.from({ length: size }, (_, i) => i);
  if (seedInput === 0) return arr;
  if (seedInput === 1) return arr.reverse();

  let state = (seedInput * 2654435761 + 1013904223) >>> 0;
  for (let i = size - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** 3～6 片场：确定性多起点贪心 + 2-opt 交换局部搜索 */
function solveMultiCourts(
  players: Player[],
  courtCount: number,
  teamCost: number[],
  oppCost: number[],
  history: RotationHistory,
  roundNumber: number
): PairingSolution {
  const P = players.length;
  const NUM_STARTS = 24;

  let globalBestCost = Infinity;
  let globalBestPerm = Array.from({ length: P }, (_, i) => i);

  for (let start = 0; start < NUM_STARTS; start++) {
    const order = createDeterministicOrder(
      P,
      start === 0 || start === 1 ? start : start + roundNumber * 31
    );

    // 阶段 1：贪心组建 2C 支搭档
    const used = new Uint8Array(P);
    const teams: [number, number][] = [];
    for (let i = 0; i < P; i++) {
      const u = order[i];
      if (used[u]) continue;
      used[u] = 1;
      let bestV = -1;
      let bestTC = Infinity;
      for (let j = i + 1; j < P; j++) {
        const v = order[j];
        if (used[v]) continue;
        const c = teamCost[u * P + v];
        if (c < bestTC) {
          bestTC = c;
          bestV = v;
        }
      }
      used[bestV] = 1;
      teams.push([u, bestV]);
    }

    // 阶段 2：贪心将 2C 支搭档配对到 C 片场
    const teamUsed = new Uint8Array(teams.length);
    const perm: number[] = [];
    for (let i = 0; i < teams.length; i++) {
      if (teamUsed[i]) continue;
      teamUsed[i] = 1;
      const [a1, a2] = teams[i];
      let bestT = -1;
      let bestOC = Infinity;
      for (let j = i + 1; j < teams.length; j++) {
        if (teamUsed[j]) continue;
        const [b1, b2] = teams[j];
        const c =
          oppCost[a1 * P + b1] +
          oppCost[a1 * P + b2] +
          oppCost[a2 * P + b1] +
          oppCost[a2 * P + b2];
        if (c < bestOC) {
          bestOC = c;
          bestT = j;
        }
      }
      teamUsed[bestT] = 1;
      const [b1, b2] = teams[bestT];
      perm.push(a1, a2, b1, b2);
    }

    const courtCostOf = (courtIdx: number) =>
      evalCourtCost(
        perm,
        courtIdx,
        P,
        teamCost,
        oppCost,
        players,
        history,
        roundNumber
      );

    let totalCost = 0;
    for (let c = 0; c < courtCount; c++) {
      totalCost += courtCostOf(c);
    }

    // 阶段 3：2-opt 局部搜索（选手交换 + 跨场队伍交换）
    let improved = true;
    while (improved) {
      improved = false;

      // 3a. 任意两名非搭档选手 2-opt 交换
      for (let i = 0; i < P; i++) {
        const teamI = i >> 1;
        const courtI = i >> 2;
        for (let j = i + 1; j < P; j++) {
          const teamJ = j >> 1;
          if (teamI === teamJ) continue;
          const courtJ = j >> 2;

          const before =
            courtI === courtJ
              ? courtCostOf(courtI)
              : courtCostOf(courtI) + courtCostOf(courtJ);

          const tmp = perm[i];
          perm[i] = perm[j];
          perm[j] = tmp;

          const after =
            courtI === courtJ
              ? courtCostOf(courtI)
              : courtCostOf(courtI) + courtCostOf(courtJ);

          if (after < before) {
            totalCost += after - before;
            improved = true;
          } else {
            perm[j] = perm[i];
            perm[i] = tmp;
          }
        }
      }

      // 3b. 跨场整支队伍 2-opt 交换（保持搭档不变，优化对手冲突）
      const totalTeams = courtCount * 2;
      for (let t1 = 0; t1 < totalTeams; t1++) {
        const c1 = t1 >> 1;
        for (let t2 = t1 + 1; t2 < totalTeams; t2++) {
          const c2 = t2 >> 1;
          if (c1 === c2) continue;

          const before = courtCostOf(c1) + courtCostOf(c2);

          const p1 = t1 * 2;
          const p2 = t2 * 2;
          const a1 = perm[p1];
          const a2 = perm[p1 + 1];
          perm[p1] = perm[p2];
          perm[p1 + 1] = perm[p2 + 1];
          perm[p2] = a1;
          perm[p2 + 1] = a2;

          const after = courtCostOf(c1) + courtCostOf(c2);

          if (after < before) {
            totalCost += after - before;
            improved = true;
          } else {
            perm[p2] = perm[p1];
            perm[p2 + 1] = perm[p1 + 1];
            perm[p1] = a1;
            perm[p1 + 1] = a2;
          }
        }
      }
    }

    if (totalCost < globalBestCost) {
      globalBestCost = totalCost;
      globalBestPerm = [...perm];
      if (globalBestCost === 0) {
        break;
      }
    }
  }

  return {
    arrangement: globalBestPerm.map((idx) => players[idx]),
    matchCost: globalBestCost,
  };
}

function solveForPlayingGroup(
  playing: Player[],
  courtCount: number,
  history: RotationHistory,
  config: DoublesRotationConfig,
  roundNumber: number
): PairingSolution {
  const P = playing.length;
  const teamCost = new Array<number>(P * P).fill(0);
  const oppCost = new Array<number>(P * P).fill(0);

  for (let i = 0; i < P; i++) {
    for (let j = i + 1; j < P; j++) {
      const tc = pairTeamCost(playing[i], playing[j], history, config.mode);
      const oc = pairOppCost(playing[i], playing[j], history);
      teamCost[i * P + j] = tc;
      teamCost[j * P + i] = tc;
      oppCost[i * P + j] = oc;
      oppCost[j * P + i] = oc;
    }
  }

  if (courtCount === 1) {
    return solveOneCourt(playing, teamCost, oppCost, history, roundNumber);
  }
  if (courtCount === 2) {
    return solveTwoCourts(playing, teamCost, oppCost, history, roundNumber);
  }
  return solveMultiCourts(playing, courtCount, teamCost, oppCost, history, roundNumber);
}

function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const r = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= r; i++) {
    res = (res * (n - r + i)) / i;
  }
  return Math.round(res);
}

function enumerateCombinations<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  const current: T[] = [];

  function dfs(start: number): void {
    if (current.length === k) {
      out.push([...current]);
      return;
    }
    const remainingNeeded = k - current.length;
    for (let i = start; i <= items.length - remainingNeeded; i++) {
      current.push(items[i]);
      dfs(i + 1);
      current.pop();
    }
  }

  dfs(0);
  return out;
}

function selectCandidateSubsets(
  boundary: Player[],
  need: number,
  mandatory: Player[],
  history: RotationHistory,
  mode: DoublesRotationConfig['mode'],
  courtCount: number
): Player[][] {
  if (need === 0) return [[]];
  if (need === boundary.length) return [[...boundary]];

  const maxEnum = courtCount === 1 ? 500 : courtCount === 2 ? 60 : 20;
  const combCount = binomial(boundary.length, need);
  if (combCount <= maxEnum) {
    return enumerateCombinations(boundary, need);
  }

  // 当组合数过大时，先按 byeStreak 降序分桶，确保连休选手优先上场
  const byStreak = [...boundary].sort((a, b) => {
    const sa = history.byeStreak[a.id] ?? 0;
    const sb = history.byeStreak[b.id] ?? 0;
    if (sb !== sa) return sb - sa;
    return a.id.localeCompare(b.id);
  });

  const cutoffStreak = history.byeStreak[byStreak[need - 1].id] ?? 0;
  const fixedPick: Player[] = [];
  const flexPool: Player[] = [];
  for (const p of byStreak) {
    const s = history.byeStreak[p.id] ?? 0;
    if (s > cutoffStreak) {
      fixedPick.push(p);
    } else if (s === cutoffStreak) {
      flexPool.push(p);
    }
  }

  const flexNeed = need - fixedPick.length;
  if (binomial(flexPool.length, flexNeed) <= maxEnum) {
    return enumerateCombinations(flexPool, flexNeed).map((sub) => [
      ...fixedPick,
      ...sub,
    ]);
  }

  // 确定性生成候选子集（混双模式下优先尝试男女人数均衡子集）
  const candidates: Player[][] = [];
  const seen = new Set<string>();

  const pushCandidate = (pick: Player[]) => {
    const full = [...fixedPick, ...pick];
    const key = full
      .map((p) => p.id)
      .sort()
      .join('|');
    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(full);
    }
  };

  if (mode === 'mixed') {
    const basePlayers = [...mandatory, ...fixedPick];
    const baseM = basePlayers.filter((p) => p.gender === 'M').length;
    const baseF = basePlayers.filter((p) => p.gender === 'F').length;
    const targetHalf = courtCount * 2;
    const desiredM = Math.max(0, targetHalf - baseM);
    const desiredF = Math.max(0, targetHalf - baseF);

    const males = flexPool.filter((p) => p.gender === 'M');
    const females = flexPool.filter((p) => p.gender === 'F');
    const unknowns = flexPool.filter((p) => p.gender === 'U');

    for (let shift = 0; shift < 8; shift++) {
      const pick: Player[] = [];
      const takeM = Math.min(males.length, desiredM);
      const takeF = Math.min(females.length, desiredF);
      for (let i = 0; i < takeM; i++) {
        pick.push(males[(i + shift) % males.length]);
      }
      for (let i = 0; i < takeF; i++) {
        pick.push(females[(i + shift) % females.length]);
      }
      const leftover = [
        ...males.filter((p) => !pick.includes(p)),
        ...females.filter((p) => !pick.includes(p)),
        ...unknowns,
      ];
      let idx = 0;
      while (pick.length < flexNeed && idx < leftover.length) {
        pick.push(leftover[(idx + shift) % leftover.length]);
        idx++;
      }
      if (pick.length === flexNeed) {
        pushCandidate(pick);
      }
    }
  }

  // 额外补充若干确定性轮换切片
  for (let shift = 0; shift < Math.min(flexPool.length, 12); shift++) {
    const pick: Player[] = [];
    for (let i = 0; i < flexNeed; i++) {
      pick.push(flexPool[(shift + i) % flexPool.length]);
    }
    pushCandidate(pick);
  }

  return candidates;
}

function minPossibleMixedMismatch(
  playing: Player[],
  courtCount: number
): number {
  let m = 0;
  let f = 0;
  for (const p of playing) {
    if (p.gender === 'M') m++;
    else if (p.gender === 'F') f++;
  }
  const maxMixedTeams = Math.min(m, f);
  const totalTeams = courtCount * 2;
  return Math.max(0, totalTeams - maxMixedTeams);
}

export function generateNextDoublesRound(
  players: Player[],
  existingRounds: RotationRound[],
  config: DoublesRotationConfig
): RotationRound {
  const activePlayers = players.filter((p) => p.status === 'checked_in');
  if (activePlayers.length < 4) {
    throw new Error(
      `当前已签到选手仅 ${activePlayers.length} 人，至少需要 4 名已签到选手才能生成双打乱数表`
    );
  }

  const requestedCourts = Math.max(1, Math.floor(config.courtCount));
  const courtCount = Math.min(
    requestedCourts,
    Math.floor(activePlayers.length / 4)
  );
  const playSlots = courtCount * 4;
  const roundNumber =
    existingRounds.reduce((max, r) => Math.max(max, r.roundNumber), 0) + 1;

  const history = buildRotationHistory(
    activePlayers.map((p) => p.id),
    existingRounds
  );

  // 硬约束：按累计 playCount 最小分桶，确保稳定阵容下每人上场次数差 <= 1
  const sortedByPlayCount = [...activePlayers].sort((a, b) => {
    const ca = history.playCount[a.id] ?? 0;
    const cb = history.playCount[b.id] ?? 0;
    if (ca !== cb) return ca - cb;
    const sa = history.byeStreak[a.id] ?? 0;
    const sb = history.byeStreak[b.id] ?? 0;
    if (sb !== sa) return sb - sa;
    return 0;
  });

  const cutoffCount = history.playCount[sortedByPlayCount[playSlots - 1].id] ?? 0;
  const mandatory: Player[] = [];
  const boundary: Player[] = [];
  const forcedRest: Player[] = [];

  for (const p of sortedByPlayCount) {
    const c = history.playCount[p.id] ?? 0;
    if (c < cutoffCount) {
      mandatory.push(p);
    } else if (c === cutoffCount) {
      boundary.push(p);
    } else {
      forcedRest.push(p);
    }
  }

  const needFromBoundary = playSlots - mandatory.length;
  const boundarySubsets = selectCandidateSubsets(
    boundary,
    needFromBoundary,
    mandatory,
    history,
    config.mode,
    courtCount
  );

  let bestTotalScore = Infinity;
  let bestArrangement: Player[] = [];
  let bestResting: Player[] = [];

  for (const chosenBoundary of boundarySubsets) {
    const chosenSet = new Set(chosenBoundary.map((p) => p.id));
    const playing = [...mandatory, ...chosenBoundary];
    const resting = [
      ...forcedRest,
      ...boundary.filter((p) => !chosenSet.has(p.id)),
    ];

    const rCost = restCostForPlayers(resting, history);
    const playingIdSet = new Set(playing.map((p) => p.id));
    const sCost = computeSpreadCost(activePlayers, playingIdSet, history);

    // 分支定界剪枝：若仅休息惩罚 + 不可避免的混双失配惩罚已不优于当前最优解，直接跳过
    const lowerBoundMixed =
      config.mode === 'mixed'
        ? minPossibleMixedMismatch(playing, courtCount) *
          ROTATION_WEIGHTS.MIXED_MISMATCH
        : 0;
    if (rCost + sCost + lowerBoundMixed >= bestTotalScore) {
      continue;
    }

    const solution = solveForPlayingGroup(
      playing,
      courtCount,
      history,
      config,
      roundNumber
    );
    const totalScore = rCost + sCost + solution.matchCost;

    if (totalScore < bestTotalScore) {
      bestTotalScore = totalScore;
      bestArrangement = solution.arrangement;
      bestResting = resting;
    }
  }

  const rawMatchGroups: [Player, Player, Player, Player][] = [];
  for (let c = 0; c < courtCount; c++) {
    rawMatchGroups.push([
      bestArrangement[c * 4],
      bestArrangement[c * 4 + 1],
      bestArrangement[c * 4 + 2],
      bestArrangement[c * 4 + 3],
    ]);
  }

  const balancedMatchGroups = assignBalancedDoublesCourts(
    rawMatchGroups,
    history,
    roundNumber
  );

  const matches: Match[] = [];
  let mismatchTeams = 0;

  for (let c = 0; c < courtCount; c++) {
    const [a1, a2, b1, b2] = balancedMatchGroups[c];

    if (config.mode === 'mixed') {
      if (!isMixedPair(a1.gender, a2.gender)) mismatchTeams++;
      if (!isMixedPair(b1.gender, b2.gender)) mismatchTeams++;
    }

    matches.push({
      id: `rot-r${roundNumber}-m${c + 1}`,
      source: 'rotation',
      roundNumber,
      orderIndex: c,
      label: `第${roundNumber}轮 · 场地${c + 1}`,
      teamAPlayerIds: [a1.id, a2.id],
      teamBPlayerIds: [b1.id, b2.id],
      status: 'pending',
    });
  }

  const warnings: string[] = [];
  if (config.mode === 'mixed' && mismatchTeams > 0) {
    const maleCount = bestArrangement.filter((p) => p.gender === 'M').length;
    const femaleCount = bestArrangement.filter((p) => p.gender === 'F').length;
    const unknownCount = bestArrangement.filter((p) => p.gender === 'U').length;
    if (unknownCount > 0) {
      warnings.push(
        `混双模式降级提示：本轮上场选手中存在 ${unknownCount} 名未设置性别（${maleCount}男${femaleCount}女），已按最少冲突降级为 ${mismatchTeams} 组非混双搭档。`
      );
    } else {
      warnings.push(
        `混双模式降级提示：本轮上场男女人数不均（${maleCount}男${femaleCount}女），已优雅降级为最少同性搭档组合（${mismatchTeams} 组同性搭档）。`
      );
    }
  }

  const round: RotationRound = {
    roundNumber,
    matches,
    restingPlayerIds: bestResting.map((p) => p.id),
    conflictScore: bestTotalScore,
  };
  if (warnings.length > 0) {
    round.warnings = warnings;
  }

  return round;
}

/**
 * 一次性批量生成指定轮数的双打乱数表（纯函数）。
 */
export function generateDoublesRoundsBatch(
  players: Player[],
  config: DoublesRotationConfig,
  totalRounds: number
): RotationRound[] {
  const safeTotal = Math.floor(totalRounds);
  if (safeTotal < 1 || safeTotal > 24) {
    throw new Error('生成轮数需在 1 ~ 24 轮之间');
  }

  const rounds: RotationRound[] = [];
  for (let i = 0; i < safeTotal; i++) {
    rounds.push(generateNextDoublesRound(players, rounds, config));
  }
  return rounds;
}

/**
 * 保留前 keepUpToRound 轮（已完赛或正在进行的轮次及比分完全不变），
 * 从第 keepUpToRound + 1 轮起按最新已签到名单重新生成剩余轮次至 targetTotalRounds 轮。
 * - 早退（标记 absent）的选手自动从后续轮次移出，前序轮次历史战绩保留
 * - 迟到后新签到的选手因累计场次最少，将在第 keepUpToRound + 1 轮自动优先补场
 */
export function regenerateRemainingDoublesRounds(
  players: Player[],
  existingRounds: RotationRound[],
  keepUpToRound: number,
  targetTotalRounds: number,
  config: DoublesRotationConfig
): RotationRound[] {
  const safeKeep = Math.max(0, Math.floor(keepUpToRound));
  const safeTotal = Math.floor(targetTotalRounds);

  if (safeTotal < 1 || safeTotal > 24) {
    throw new Error('总轮数需在 1 ~ 24 轮之间');
  }
  if (safeTotal < safeKeep) {
    throw new Error(`总轮数（${safeTotal}）不能小于保留轮数（${safeKeep}）`);
  }

  const preserved = [...existingRounds]
    .filter((r) => r.roundNumber <= safeKeep)
    .sort((a, b) => a.roundNumber - b.roundNumber);

  const rounds: RotationRound[] = [...preserved];
  while (rounds.length < safeTotal) {
    rounds.push(generateNextDoublesRound(players, rounds, config));
  }

  return rounds;
}

export function computeRotationStandings(
  players: Player[],
  rounds: RotationRound[]
): PlayerRotationStat[] {
  const orderMap = new Map<string, number>();
  const statsMap = new Map<string, PlayerRotationStat>();

  const ensureStat = (playerId: string): PlayerRotationStat => {
    let stat = statsMap.get(playerId);
    if (!stat) {
      stat = {
        playerId,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        gamesWon: 0,
        gamesLost: 0,
        gameDiff: 0,
        winRate: 0,
      };
      statsMap.set(playerId, stat);
    }
    return stat;
  };

  players.forEach((p, idx) => {
    orderMap.set(p.id, idx);
    ensureStat(p.id);
  });

  for (const round of rounds) {
    for (const match of round.matches) {
      const score = match.score;
      if (!score) continue;

      const isDraw = score.winner === 'draw';
      const teamAWon = score.winner === 'A';
      for (const id of match.teamAPlayerIds) {
        const s = ensureStat(id);
        s.played += 1;
        if (isDraw) s.draws += 1;
        else if (teamAWon) s.wins += 1;
        else s.losses += 1;
        s.gamesWon += score.gamesA;
        s.gamesLost += score.gamesB;
      }
      for (const id of match.teamBPlayerIds) {
        const s = ensureStat(id);
        s.played += 1;
        if (isDraw) s.draws += 1;
        else if (!teamAWon) s.wins += 1;
        else s.losses += 1;
        s.gamesWon += score.gamesB;
        s.gamesLost += score.gamesA;
      }
    }
  }

  const list = Array.from(statsMap.values()).map((s) => ({
    ...s,
    gameDiff: s.gamesWon - s.gamesLost,
    winRate: s.played > 0 ? s.wins / s.played : 0,
  }));

  list.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.draws !== a.draws) return b.draws - a.draws;
    if (b.gameDiff !== a.gameDiff) return b.gameDiff - a.gameDiff;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
    if (b.played !== a.played) return b.played - a.played;
    return (orderMap.get(a.playerId) ?? 9999) - (orderMap.get(b.playerId) ?? 9999);
  });

  return list;
}
