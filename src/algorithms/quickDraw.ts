import type {
  Player,
  QuickDrawConfig,
  QuickDrawMatch,
  QuickDrawPlayerSummary,
  QuickDrawResult,
  QuickDrawRound,
  RotationRound,
} from '../types/tournament';
import { generateNextDoublesRound } from './doublesRotation';

const SINGLES_WEIGHTS = {
  OPPONENT_REPEAT: 1000,
  CONSECUTIVE_BYE: 400,
  CONSECUTIVE_OPPONENT: 300,
  PLAY_SPREAD: 10,
} as const;

interface SinglesHistory {
  playCount: number[];
  byeStreak: number[];
  lastOpponent: number[];
  opponentCount: number[][];
  courtUsage: number[][];
  lastCourt: number[];
}

function createDeterministicPermutation(size: number, seed: number): number[] {
  const nums = Array.from({ length: size }, (_, i) => i + 1);
  if (seed <= 0) return nums;

  let state = (seed * 2654435761 + 1013904223) >>> 0;
  for (let i = size - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const tmp = nums[i];
    nums[i] = nums[j];
    nums[j] = tmp;
  }
  return nums;
}

function createSinglesHistory(
  playerCount: number,
  courtCount: number
): SinglesHistory {
  return {
    playCount: new Array<number>(playerCount).fill(0),
    byeStreak: new Array<number>(playerCount).fill(0),
    lastOpponent: new Array<number>(playerCount).fill(-1),
    opponentCount: Array.from({ length: playerCount }, () =>
      new Array<number>(playerCount).fill(0)
    ),
    courtUsage: Array.from({ length: playerCount }, () =>
      new Array<number>(courtCount).fill(0)
    ),
    lastCourt: new Array<number>(playerCount).fill(-1),
  };
}

function assignBalancedSinglesCourts(
  pairs: [number, number][],
  history: SinglesHistory,
  roundNumber: number
): [number, number][] {
  const C = pairs.length;
  if (C <= 1) return pairs;

  const costMatrix: number[][] = Array.from({ length: C }, (_, mIdx) => {
    const [u, v] = pairs[mIdx];
    return Array.from({ length: C }, (_, courtIdx) => {
      let cost = 0;
      for (const p of [u, v]) {
        const arr = history.courtUsage[p];
        const minUsed = Math.min(...arr);
        const used = arr[courtIdx];
        const nextSpread = used + 1 - minUsed;
        cost += 100 * used * used;
        if (nextSpread > 1) {
          const excess = nextSpread - 1;
          cost += 450 * excess * excess * excess;
        }
        if (history.lastCourt[p] === courtIdx) {
          cost += 40;
        }
      }
      const preferredCourt = (mIdx + roundNumber - 1) % C;
      if (courtIdx !== preferredCourt) cost += 0.5;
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
    return bestAssign.map((mIdx) => pairs[mIdx]);
  }

  return pairs;
}

function singlesPairCost(u: number, v: number, history: SinglesHistory): number {
  const opp = history.opponentCount[u][v];
  let cost = SINGLES_WEIGHTS.OPPONENT_REPEAT * opp * opp;
  if (history.lastOpponent[u] === v) {
    cost += SINGLES_WEIGHTS.CONSECUTIVE_OPPONENT;
  }
  return cost;
}

/** 4 片及以下单打（<= 8人）：穷举最优完美匹配（最多 105 种） */
function solveSinglesExact(
  playing: number[],
  history: SinglesHistory
): { pairs: [number, number][]; cost: number } {
  const n = playing.length;
  const used = new Uint8Array(n);
  const current: [number, number][] = [];
  let bestCost = Infinity;
  let bestPairs: [number, number][] = [];

  function dfs(firstIdx: number, accCost: number): void {
    if (accCost >= bestCost) return;

    let i = firstIdx;
    while (i < n && used[i]) i++;
    if (i >= n) {
      bestCost = accCost;
      bestPairs = current.map((p) => [p[0], p[1]]);
      return;
    }

    used[i] = 1;
    const u = playing[i];
    for (let j = i + 1; j < n; j++) {
      if (used[j]) continue;
      used[j] = 1;
      const v = playing[j];
      const c = singlesPairCost(u, v, history);
      current.push([u, v]);
      dfs(i + 1, accCost + c);
      current.pop();
      used[j] = 0;
    }
    used[i] = 0;
  }

  dfs(0, 0);
  return { pairs: bestPairs, cost: bestCost };
}

/** 5 片及以上单打（>= 10人）：确定性多起点贪心 + 2-opt 交换局部搜索 */
function solveSinglesHeuristic(
  playing: number[],
  history: SinglesHistory,
  roundNumber: number
): { pairs: [number, number][]; cost: number } {
  const n = playing.length;
  const numCourts = n / 2;
  const NUM_STARTS = 24;

  let globalBestCost = Infinity;
  let globalBestPairs: [number, number][] = [];

  for (let start = 0; start < NUM_STARTS; start++) {
    const order = createDeterministicPermutation(
      n,
      start === 0 ? 0 : start + roundNumber * 37
    ).map((x) => x - 1);

    const used = new Uint8Array(n);
    const pairs: [number, number][] = [];
    let totalCost = 0;

    for (let i = 0; i < n; i++) {
      const idxU = order[i];
      if (used[idxU]) continue;
      used[idxU] = 1;
      const u = playing[idxU];

      let bestIdxV = -1;
      let bestC = Infinity;
      for (let j = i + 1; j < n; j++) {
        const idxV = order[j];
        if (used[idxV]) continue;
        const c = singlesPairCost(u, playing[idxV], history);
        if (c < bestC) {
          bestC = c;
          bestIdxV = idxV;
        }
      }
      if (bestIdxV !== -1) {
        used[bestIdxV] = 1;
        pairs.push([u, playing[bestIdxV]]);
        totalCost += bestC;
      }
    }

    // 2-opt swap between two matches: (a,b) & (c,d) -> (a,c)&(b,d) or (a,d)&(b,c)
    let improved = true;
    while (improved) {
      improved = false;
      for (let i = 0; i < numCourts; i++) {
        for (let j = i + 1; j < numCourts; j++) {
          const [a, b] = pairs[i];
          const [c, d] = pairs[j];
          const cur = singlesPairCost(a, b, history) + singlesPairCost(c, d, history);

          const opt1 = singlesPairCost(a, c, history) + singlesPairCost(b, d, history);
          const opt2 = singlesPairCost(a, d, history) + singlesPairCost(b, c, history);

          if (opt1 < cur && opt1 <= opt2) {
            pairs[i] = [a, c];
            pairs[j] = [b, d];
            totalCost += opt1 - cur;
            improved = true;
          } else if (opt2 < cur) {
            pairs[i] = [a, d];
            pairs[j] = [b, c];
            totalCost += opt2 - cur;
            improved = true;
          }
        }
      }
    }

    if (totalCost < globalBestCost) {
      globalBestCost = totalCost;
      globalBestPairs = pairs.map((p) => [p[0], p[1]]);
    }
  }

  return { pairs: globalBestPairs, cost: globalBestCost };
}

function enumerateSubsets(
  items: number[],
  choose: number,
  maxSubsets: number
): number[][] {
  if (choose === 0) return [[]];
  if (choose >= items.length) return [[...items]];

  const result: number[][] = [];
  const current: number[] = [];

  function backtrack(start: number): void {
    if (result.length >= maxSubsets) return;
    if (current.length === choose) {
      result.push([...current]);
      return;
    }
    const remainingNeeded = choose - current.length;
    for (let i = start; i <= items.length - remainingNeeded; i++) {
      current.push(items[i]);
      backtrack(i + 1);
      current.pop();
      if (result.length >= maxSubsets) return;
    }
  }

  backtrack(0);
  return result;
}

function generateSinglesRounds(
  playerCount: number,
  effectiveCourts: number,
  roundCount: number,
  labelMap: number[]
): QuickDrawRound[] {
  const history = createSinglesHistory(playerCount, effectiveCourts);
  const playSlots = effectiveCourts * 2;
  const allIndices = Array.from({ length: playerCount }, (_, i) => i);
  const rounds: QuickDrawRound[] = [];

  for (let roundNumber = 1; roundNumber <= roundCount; roundNumber++) {
    // 硬约束：按 playCount 升序、byeStreak 降序选人，保证 maxPlayed - minPlayed <= 1
    const sorted = [...allIndices].sort((a, b) => {
      if (history.playCount[a] !== history.playCount[b]) {
        return history.playCount[a] - history.playCount[b];
      }
      if (history.byeStreak[a] !== history.byeStreak[b]) {
        return history.byeStreak[b] - history.byeStreak[a];
      }
      return a - b;
    });

    const cutoffPlay = history.playCount[sorted[playSlots - 1]];
    const mandatory: number[] = [];
    const boundary: number[] = [];
    const forcedRest: number[] = [];

    for (const idx of sorted) {
      if (history.playCount[idx] < cutoffPlay) mandatory.push(idx);
      else if (history.playCount[idx] === cutoffPlay) boundary.push(idx);
      else forcedRest.push(idx);
    }

    const needFromBoundary = playSlots - mandatory.length;
    // 在同 playCount 桶中优先保证高 byeStreak 者上场，避免连续轮空
    const candidateSubsets = enumerateSubsets(boundary, needFromBoundary, 28);

    let bestTotalScore = Infinity;
    let bestPairs: [number, number][] = [];
    let bestResting: number[] = [];

    for (const chosenBoundary of candidateSubsets) {
      const chosenSet = new Set(chosenBoundary);
      const playing = [...mandatory, ...chosenBoundary];
      const resting = [
        ...forcedRest,
        ...boundary.filter((idx) => !chosenSet.has(idx)),
      ];

      let restCost = 0;
      for (const r of resting) {
        const streak = history.byeStreak[r];
        if (streak > 0) {
          restCost += SINGLES_WEIGHTS.CONSECUTIVE_BYE * streak * streak;
        }
      }

      if (restCost >= bestTotalScore) continue;

      const solved =
        effectiveCourts <= 4
          ? solveSinglesExact(playing, history)
          : solveSinglesHeuristic(playing, history, roundNumber);

      const totalScore = restCost + solved.cost;
      if (totalScore < bestTotalScore) {
        bestTotalScore = totalScore;
        bestPairs = solved.pairs;
        bestResting = resting;
      }
    }

    // 场地均衡分配（避免同一编号一直待在 1 号场）
    const balancedPairs = assignBalancedSinglesCourts(
      bestPairs,
      history,
      roundNumber
    );

    // 更新历史
    const playingSet = new Set<number>();
    for (let courtIdx = 0; courtIdx < balancedPairs.length; courtIdx++) {
      const [u, v] = balancedPairs[courtIdx];
      playingSet.add(u);
      playingSet.add(v);
      history.playCount[u] += 1;
      history.playCount[v] += 1;
      history.byeStreak[u] = 0;
      history.byeStreak[v] = 0;
      history.opponentCount[u][v] += 1;
      history.opponentCount[v][u] += 1;
      history.lastOpponent[u] = v;
      history.lastOpponent[v] = u;
      history.courtUsage[u][courtIdx] += 1;
      history.courtUsage[v][courtIdx] += 1;
      history.lastCourt[u] = courtIdx;
      history.lastCourt[v] = courtIdx;
    }
    for (const r of bestResting) {
      if (!playingSet.has(r)) {
        history.byeStreak[r] += 1;
      }
    }

    const matches: QuickDrawMatch[] = balancedPairs.map(([u, v], idx) => {
      const numA = labelMap[u];
      const numB = labelMap[v];
      const [a, b] = numA <= numB ? [numA, numB] : [numB, numA];
      return {
        courtNumber: idx + 1,
        teamA: [a],
        teamB: [b],
      };
    });

    const restingNumbers = bestResting.map((idx) => labelMap[idx]).sort((a, b) => a - b);

    rounds.push({
      roundNumber,
      matches,
      restingNumbers,
    });
  }

  return rounds;
}

function generateDoublesRounds(
  effectiveCourts: number,
  roundCount: number,
  labelMap: number[]
): QuickDrawRound[] {
  const virtualPlayers: Player[] = labelMap.map((num, idx) => ({
    id: `q-${num}`,
    name: String(num),
    gender: 'U',
    status: 'checked_in',
    createdAt: idx,
  }));

  const idToNum = new Map<string, number>();
  for (const num of labelMap) {
    idToNum.set(`q-${num}`, num);
  }

  const internalRounds: RotationRound[] = [];
  const resultRounds: QuickDrawRound[] = [];

  for (let i = 0; i < roundCount; i++) {
    const next = generateNextDoublesRound(virtualPlayers, internalRounds, {
      courtCount: effectiveCourts,
      gameFormat: 4,
      mode: 'free',
    });
    internalRounds.push(next);

    // 保留 doublesRotation 均衡分配后的场地顺序（不按最小编号重排，确保各编号均匀轮换场地）
    const matches: QuickDrawMatch[] = next.matches.map((m, idx) => {
      const teamA = m.teamAPlayerIds
        .map((id) => idToNum.get(id) ?? 0)
        .sort((a, b) => a - b);
      const teamB = m.teamBPlayerIds
        .map((id) => idToNum.get(id) ?? 0)
        .sort((a, b) => a - b);
      const [left, right] =
        teamA[0] <= teamB[0] ? [teamA, teamB] : [teamB, teamA];
      return {
        courtNumber: idx + 1,
        teamA: left,
        teamB: right,
      };
    });

    const restingNumbers = next.restingPlayerIds
      .map((id) => idToNum.get(id) ?? 0)
      .sort((a, b) => a - b);

    resultRounds.push({
      roundNumber: next.roundNumber,
      matches,
      restingNumbers,
    });
  }

  return resultRounds;
}

/**
 * 全局多轮场地均衡再优化（Coordinate Descent）：
 * 在不改变任何一轮搭档/对手/轮空的前提下，对各轮的场地编号 1..C 做多轮坐标下降，
 * 将所有选手在各片场地的分布极差与连续同场地次数压到全局极低。
 */
function rebalanceScheduleCourts(
  rounds: QuickDrawRound[],
  playerCount: number,
  effectiveCourts: number
): QuickDrawRound[] {
  const C = effectiveCourts;
  if (C <= 1 || C > 6 || rounds.length <= 1) {
    return rounds;
  }

  // 生成全部 C! 种排列（C <= 6 时最多 720 种）
  const perms: number[][] = [];
  const basePerm = Array.from({ length: C }, (_, i) => i);
  const generatePerms = (start: number): void => {
    if (start === C) {
      perms.push([...basePerm]);
      return;
    }
    for (let i = start; i < C; i++) {
      const tmp = basePerm[start];
      basePerm[start] = basePerm[i];
      basePerm[i] = tmp;
      generatePerms(start + 1);
      basePerm[i] = basePerm[start];
      basePerm[start] = tmp;
    }
  };
  generatePerms(0);

  const evaluateGlobalScore = (schedule: QuickDrawMatch[][]): number => {
    const counts: number[][] = Array.from({ length: playerCount + 1 }, () =>
      new Array<number>(C).fill(0)
    );
    const prevCourt = new Int8Array(playerCount + 1).fill(-1);
    let consecutiveSameCourt = 0;

    for (let r = 0; r < schedule.length; r++) {
      const seenThisRound = new Uint8Array(playerCount + 1);
      for (let c = 0; c < C; c++) {
        for (const n of [...schedule[r][c].teamA, ...schedule[r][c].teamB]) {
          counts[n][c] += 1;
          seenThisRound[n] = 1;
          if (prevCourt[n] === c) consecutiveSameCourt += 1;
          prevCourt[n] = c;
        }
      }
      for (let n = 1; n <= playerCount; n++) {
        if (!seenThisRound[n]) prevCourt[n] = -1;
      }
    }

    let maxSpread = 0;
    let spreadPenalty = 0;
    for (let n = 1; n <= playerCount; n++) {
      const minV = Math.min(...counts[n]);
      const maxV = Math.max(...counts[n]);
      const sp = maxV - minV;
      if (sp > maxSpread) maxSpread = sp;
      if (sp >= 2) {
        const ex = sp - 1;
        spreadPenalty += ex * ex * ex;
      }
    }

    return maxSpread * 1_000_000 + spreadPenalty * 1000 + consecutiveSameCourt;
  };

  const NUM_STARTS = C <= 5 ? 8 : 12;
  let globalBestSchedule: QuickDrawMatch[][] = rounds.map((r) =>
    r.matches.map((m) => ({
      courtNumber: m.courtNumber,
      teamA: [...m.teamA],
      teamB: [...m.teamB],
    }))
  );
  let globalBestScore = evaluateGlobalScore(globalBestSchedule);

  for (let startIdx = 0; startIdx < NUM_STARTS; startIdx++) {
    // 构造不同起点的初始场地排列（startIdx=0 保留贪心解，其余做确定性打散跳出局部最优）
    let rng = ((startIdx + 1) * 2654435761 + playerCount * 97 + rounds.length * 31) >>> 0;
    const working: QuickDrawMatch[][] = rounds.map((r) => {
      if (startIdx === 0) {
        return r.matches.map((m) => ({
          courtNumber: m.courtNumber,
          teamA: [...m.teamA],
          teamB: [...m.teamB],
        }));
      }
      rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
      const p = perms[rng % perms.length];
      return p.map((mIdx, courtIdx) => ({
        courtNumber: courtIdx + 1,
        teamA: [...r.matches[mIdx].teamA],
        teamB: [...r.matches[mIdx].teamB],
      }));
    });

    const courtCounts: number[][] = Array.from({ length: playerCount + 1 }, () =>
      new Array<number>(C).fill(0)
    );
    const playerRoundCourt: Int8Array[] = rounds.map(() =>
      new Int8Array(playerCount + 1).fill(-1)
    );

    for (let r = 0; r < working.length; r++) {
      for (let c = 0; c < C; c++) {
        for (const n of [...working[r][c].teamA, ...working[r][c].teamB]) {
          courtCounts[n][c] += 1;
          playerRoundCourt[r][n] = c;
        }
      }
    }

    const MAX_SWEEPS = 6;
    for (let sweep = 0; sweep < MAX_SWEEPS; sweep++) {
      let anyChanged = false;

      for (let r = 0; r < working.length; r++) {
        const matchesInRound = working[r];
        const matchPlayers: number[][] = matchesInRound.map((m) => [
          ...m.teamA,
          ...m.teamB,
        ]);

        for (let c = 0; c < C; c++) {
          for (const n of matchPlayers[c]) {
            courtCounts[n][c] -= 1;
          }
        }

        const costMatrix: number[][] = Array.from({ length: C }, (_, mIdx) => {
          const players = matchPlayers[mIdx];
          return Array.from({ length: C }, (_, courtIdx) => {
            let cost = 0;
            for (const n of players) {
              const arr = courtCounts[n];
              let minVal = Infinity;
              let maxVal = -Infinity;
              for (let ci = 0; ci < C; ci++) {
                const v = arr[ci] + (ci === courtIdx ? 1 : 0);
                if (v < minVal) minVal = v;
                if (v > maxVal) maxVal = v;
              }
              const spread = maxVal - minVal;
              const nextVal = arr[courtIdx] + 1;
              cost += 80 * nextVal * nextVal;
              if (spread >= 2) {
                const excess = spread - 1;
                cost += 2000 * excess * excess * excess;
              }
              if (r > 0 && playerRoundCourt[r - 1][n] === courtIdx) {
                cost += 30;
              }
              if (r + 1 < working.length && playerRoundCourt[r + 1][n] === courtIdx) {
                cost += 30;
              }
            }
            return cost;
          });
        });

        let bestCost = Infinity;
        let bestPerm = perms[0];
        let currentIdentityCost = 0;
        for (let c = 0; c < C; c++) {
          currentIdentityCost += costMatrix[c][c];
        }

        for (const perm of perms) {
          let total = 0;
          for (let courtIdx = 0; courtIdx < C; courtIdx++) {
            total += costMatrix[perm[courtIdx]][courtIdx];
            if (total >= bestCost) break;
          }
          if (total < bestCost) {
            bestCost = total;
            bestPerm = perm;
          }
        }

        if (bestCost + 1e-6 < currentIdentityCost) {
          anyChanged = true;
          working[r] = bestPerm.map((mIdx, courtIdx) => ({
            courtNumber: courtIdx + 1,
            teamA: matchesInRound[mIdx].teamA,
            teamB: matchesInRound[mIdx].teamB,
          }));
        }

        playerRoundCourt[r].fill(-1);
        for (let c = 0; c < C; c++) {
          for (const n of [...working[r][c].teamA, ...working[r][c].teamB]) {
            courtCounts[n][c] += 1;
            playerRoundCourt[r][n] = c;
          }
        }
      }

      if (!anyChanged) break;
    }

    const score = evaluateGlobalScore(working);
    if (score < globalBestScore) {
      globalBestScore = score;
      globalBestSchedule = working;
    }
  }

  return rounds.map((r, idx) => ({
    ...r,
    matches: globalBestSchedule[idx],
  }));
}

/**
 * 极速编号乱数表批量排阵引擎（纯函数）：
 * - 无需录入姓名，直接按编号 1..N 生成指定轮数的单打或双打对战表
 * - 保证出场次数最大差值 <= 1，尽量避免连续轮空与重复搭档/对手，并在各片场地间均衡轮转
 */
export function generateQuickDrawSchedule(config: QuickDrawConfig): QuickDrawResult {
  const matchType = config.matchType;
  const perCourt = matchType === 'doubles' ? 4 : 2;
  const playerCount = Math.floor(config.playerCount);
  const roundCount = Math.floor(config.roundCount);
  const requestedCourts = Math.floor(config.courtCount);
  const shuffleSeed = Math.max(0, Math.floor(config.shuffleSeed ?? 0));

  if (playerCount < perCourt) {
    throw new Error(
      `${matchType === 'doubles' ? '双打' : '单打'}至少需要 ${perCourt} 人`
    );
  }
  if (playerCount > 24) {
    throw new Error('人数上限为 24 人');
  }
  if (roundCount < 1 || roundCount > 24) {
    throw new Error('生成轮数需在 1 ~ 24 轮之间');
  }

  const maxCourts = Math.floor(playerCount / perCourt);
  const effectiveCourts = Math.max(1, Math.min(requestedCourts, maxCourts));
  const labelMap = createDeterministicPermutation(playerCount, shuffleSeed);

  const rawRounds =
    matchType === 'doubles'
      ? generateDoublesRounds(effectiveCourts, roundCount, labelMap)
      : generateSinglesRounds(playerCount, effectiveCourts, roundCount, labelMap);

  const rounds = rebalanceScheduleCourts(rawRounds, playerCount, effectiveCourts);

  // 统计每个编号的出场次数、轮空次数、最大连续轮空、搭档/对手最大重复与场地均衡极差
  const playedMap = new Map<number, number>();
  const restedMap = new Map<number, number>();
  const streakMap = new Map<number, number>();
  const partnerCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();
  const courtCounts = new Map<number, number[]>();
  let maxConsecutiveRest = 0;

  for (let n = 1; n <= playerCount; n++) {
    playedMap.set(n, 0);
    restedMap.set(n, 0);
    streakMap.set(n, 0);
    courtCounts.set(n, new Array<number>(effectiveCourts).fill(0));
  }

  for (const round of rounds) {
    const restSet = new Set(round.restingNumbers);
    for (const m of round.matches) {
      const cIdx = m.courtNumber - 1;
      for (const n of [...m.teamA, ...m.teamB]) {
        const arr = courtCounts.get(n);
        if (arr && cIdx >= 0 && cIdx < effectiveCourts) {
          arr[cIdx] += 1;
        }
      }
      if (m.teamA.length === 2) {
        const key = `${Math.min(m.teamA[0], m.teamA[1])}-${Math.max(m.teamA[0], m.teamA[1])}`;
        partnerCounts.set(key, (partnerCounts.get(key) ?? 0) + 1);
      }
      if (m.teamB.length === 2) {
        const key = `${Math.min(m.teamB[0], m.teamB[1])}-${Math.max(m.teamB[0], m.teamB[1])}`;
        partnerCounts.set(key, (partnerCounts.get(key) ?? 0) + 1);
      }
      for (const a of m.teamA) {
        for (const b of m.teamB) {
          const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
          opponentCounts.set(key, (opponentCounts.get(key) ?? 0) + 1);
        }
      }
    }

    for (let n = 1; n <= playerCount; n++) {
      if (restSet.has(n)) {
        restedMap.set(n, (restedMap.get(n) ?? 0) + 1);
        const nextStreak = (streakMap.get(n) ?? 0) + 1;
        streakMap.set(n, nextStreak);
        if (nextStreak > maxConsecutiveRest) {
          maxConsecutiveRest = nextStreak;
        }
      } else {
        playedMap.set(n, (playedMap.get(n) ?? 0) + 1);
        streakMap.set(n, 0);
      }
    }
  }

  let maxPartnerCount = 0;
  for (const c of partnerCounts.values()) {
    if (c > maxPartnerCount) maxPartnerCount = c;
  }
  let maxOpponentCount = 0;
  for (const c of opponentCounts.values()) {
    if (c > maxOpponentCount) maxOpponentCount = c;
  }
  let maxCourtSpread = 0;
  if (effectiveCourts > 1) {
    for (const arr of courtCounts.values()) {
      const minC = Math.min(...arr);
      const maxC = Math.max(...arr);
      if (maxC - minC > maxCourtSpread) {
        maxCourtSpread = maxC - minC;
      }
    }
  }

  const playerSummaries: QuickDrawPlayerSummary[] = [];
  let minPlayed = Infinity;
  let maxPlayed = 0;

  for (let n = 1; n <= playerCount; n++) {
    const played = playedMap.get(n) ?? 0;
    const rested = restedMap.get(n) ?? 0;
    if (played < minPlayed) minPlayed = played;
    if (played > maxPlayed) maxPlayed = played;
    playerSummaries.push({ number: n, played, rested });
  }

  return {
    config: {
      matchType,
      playerCount,
      courtCount: requestedCourts,
      roundCount,
      shuffleSeed,
    },
    effectiveCourts,
    rounds,
    playerSummaries,
    minPlayed: minPlayed === Infinity ? 0 : minPlayed,
    maxPlayed,
    maxConsecutiveRest,
    maxPartnerCount,
    maxOpponentCount,
    maxCourtSpread,
  };
}
