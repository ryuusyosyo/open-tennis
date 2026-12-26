import type {
  BracketSize,
  LeagueGroup,
  LeagueStandingRow,
  Match,
  Player,
  TournamentEntry,
} from '../types/tournament';
import { generateSeedOrder } from './knockout';

export function createEntriesFromPlayers(
  players: Player[],
  matchType: 'singles' | 'doubles'
): TournamentEntry[] {
  const eligible = players.filter((p) => p.status !== 'absent');

  if (matchType === 'singles') {
    return eligible.map((p) => {
      const entry: TournamentEntry = {
        id: `entry-${p.id}`,
        playerIds: [p.id],
        label: p.name,
      };
      if (p.seed !== undefined) {
        entry.seed = p.seed;
      }
      return entry;
    });
  }

  // 固定双打：按顺序两两组队
  const entries: TournamentEntry[] = [];
  for (let i = 0; i + 1 < eligible.length; i += 2) {
    const p1 = eligible[i];
    const p2 = eligible[i + 1];
    const combinedSeed =
      p1.seed !== undefined && p2.seed !== undefined
        ? Math.min(p1.seed, p2.seed)
        : (p1.seed ?? p2.seed);

    const entry: TournamentEntry = {
      id: `entry-${p1.id}-${p2.id}`,
      playerIds: [p1.id, p2.id],
      label: `${p1.name} / ${p2.name}`,
    };
    if (combinedSeed !== undefined) {
      entry.seed = combinedSeed;
    }
    entries.push(entry);
  }
  return entries;
}

/**
 * 使用 Berger（贝格尔）旋转法生成单循环赛程：
 * - 两两恰交手 1 次
 * - 奇数人数时每轮 1 人轮空且全赛程不连休
 */
function buildBergerMatches(
  groupId: string,
  groupName: string,
  groupEntries: TournamentEntry[]
): Match[] {
  const n = groupEntries.length;
  if (n < 2) return [];

  const isOdd = n % 2 === 1;
  const slots: (TournamentEntry | null)[] = [...groupEntries];
  if (isOdd) {
    slots.push(null); // null 表示轮空
  }

  const m = slots.length; // 偶数
  const totalRounds = m - 1;
  const rotating = slots.slice(0, m - 1);
  const fixed = slots[m - 1];

  const matches: Match[] = [];
  let globalOrderIndex = 0;

  for (let round = 1; round <= totalRounds; round++) {
    const current = [...rotating, fixed];

    for (let pairIdx = 0; pairIdx < m / 2; pairIdx++) {
      const left = current[pairIdx];
      const right = current[m - 1 - pairIdx];
      if (!left || !right) {
        // 含轮空位，不生成比赛
        continue;
      }

      // 偶数轮翻转主客顺序使视觉更均衡
      const teamA = round % 2 === 0 && pairIdx === 0 ? right : left;
      const teamB = round % 2 === 0 && pairIdx === 0 ? left : right;

      matches.push({
        id: `league-${groupId}-r${round}-m${globalOrderIndex + 1}`,
        source: 'league',
        roundNumber: round,
        orderIndex: globalOrderIndex,
        label: `${groupName} · 第${round}轮`,
        groupId,
        teamAEntryId: teamA.id,
        teamBEntryId: teamB.id,
        teamAPlayerIds: [...teamA.playerIds],
        teamBPlayerIds: [...teamB.playerIds],
        status: 'pending',
      });
      globalOrderIndex += 1;
    }

    // 顺时针旋转前 m-1 个位置（末尾元素移至队首）
    const last = rotating.pop();
    if (last !== undefined) {
      rotating.unshift(last);
    }
  }

  return matches;
}

export function generateLeagueGroups(
  entries: TournamentEntry[],
  groupSize: 3 | 4 | 5
): LeagueGroup[] {
  const n = entries.length;
  if (n < 2) {
    throw new Error('至少需要 2 个参赛单元才能生成小组循环赛');
  }

  // 计算组数，在总人数 >= 3 时尽量避免出现少于 3 人的小组
  let groupCount = 1;
  if (n > groupSize) {
    groupCount = Math.ceil(n / groupSize);
    if (Math.floor(n / groupCount) < 3 && groupCount > 1) {
      groupCount = Math.max(1, Math.floor(n / 3));
    }
  }

  // 有种子优先按 seed 升序，其余保持原顺序
  const indexed = entries.map((e, idx) => ({ entry: e, idx }));
  indexed.sort((a, b) => {
    const sa = a.entry.seed ?? Infinity;
    const sb = b.entry.seed ?? Infinity;
    if (sa !== sb) return sa - sb;
    return a.idx - b.idx;
  });
  const orderedEntries = indexed.map((x) => x.entry);

  // 蛇形分组（Snake Draft）均衡各组实力
  const buckets: TournamentEntry[][] = Array.from(
    { length: groupCount },
    () => []
  );
  for (let i = 0; i < orderedEntries.length; i++) {
    const tier = Math.floor(i / groupCount);
    const pos = i % groupCount;
    const groupIdx = tier % 2 === 0 ? pos : groupCount - 1 - pos;
    buckets[groupIdx].push(orderedEntries[i]);
  }

  return buckets.map((groupEntries, gIdx) => {
    const letter = String.fromCharCode(65 + gIdx);
    const id = `group-${letter.toLowerCase()}`;
    const name = `${letter}组`;
    return {
      id,
      name,
      entryIds: groupEntries.map((e) => e.id),
      matches: buildBergerMatches(id, name, groupEntries),
    };
  });
}

interface RawRow {
  entryId: string;
  originalIndex: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gamesWon: number;
  gamesLost: number;
  gameDiff: number;
  tieBreakNote?: 'head_to_head' | 'mini_league_diff' | 'unbroken_cycle';
}

function getDirectHeadToHeadDiff(
  aId: string,
  bId: string,
  scoredMatches: Match[]
): number {
  let aWins = 0;
  let bWins = 0;
  for (const m of scoredMatches) {
    if (!m.score || m.score.winner === 'draw') continue;
    if (m.teamAEntryId === aId && m.teamBEntryId === bId) {
      if (m.score.winner === 'A') aWins++;
      else if (m.score.winner === 'B') bWins++;
    } else if (m.teamAEntryId === bId && m.teamBEntryId === aId) {
      if (m.score.winner === 'B') aWins++;
      else if (m.score.winner === 'A') bWins++;
    }
  }
  return aWins - bWins;
}

function resolveTiedGroup(
  tiedRows: RawRow[],
  scoredMatches: Match[]
): RawRow[] {
  if (tiedRows.length <= 1) {
    return tiedRows;
  }

  // 1. 二人同分：看直接胜负关系
  if (tiedRows.length === 2) {
    const [r1, r2] = tiedRows;
    const h2h = getDirectHeadToHeadDiff(r1.entryId, r2.entryId, scoredMatches);
    if (h2h !== 0) {
      const winner = h2h > 0 ? r1 : r2;
      const loser = h2h > 0 ? r2 : r1;
      winner.tieBreakNote = 'head_to_head';
      loser.tieBreakNote = 'head_to_head';
      return [winner, loser];
    }
    return [...tiedRows].sort((a, b) => {
      if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
      return a.originalIndex - b.originalIndex;
    });
  }

  // 2. 三人及以上同分：提取小循环子图
  const tiedSet = new Set(tiedRows.map((r) => r.entryId));
  const miniMatches = scoredMatches.filter(
    (m) =>
      m.score !== undefined &&
      m.teamAEntryId !== undefined &&
      m.teamBEntryId !== undefined &&
      tiedSet.has(m.teamAEntryId) &&
      tiedSet.has(m.teamBEntryId)
  );

  if (miniMatches.length === 0) {
    // 尚未互相交手，不视为死锁，按总胜局/原顺序稳定兜底
    return [...tiedRows].sort((a, b) => {
      if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
      return a.originalIndex - b.originalIndex;
    });
  }

  const miniStats = new Map<
    string,
    { wins: number; gamesWon: number; gamesLost: number; diff: number }
  >();
  for (const r of tiedRows) {
    miniStats.set(r.entryId, { wins: 0, gamesWon: 0, gamesLost: 0, diff: 0 });
  }

  for (const m of miniMatches) {
    const score = m.score!;
    const aStat = miniStats.get(m.teamAEntryId!)!;
    const bStat = miniStats.get(m.teamBEntryId!)!;
    if (score.winner === 'A') aStat.wins += 1;
    else if (score.winner === 'B') bStat.wins += 1;
    aStat.gamesWon += score.gamesA;
    aStat.gamesLost += score.gamesB;
    bStat.gamesWon += score.gamesB;
    bStat.gamesLost += score.gamesA;
  }

  for (const stat of miniStats.values()) {
    stat.diff = stat.gamesWon - stat.gamesLost;
  }

  // 按小循环胜场 -> 小循环净胜局差 -> 小循环胜局分桶
  const sorted = [...tiedRows].sort((a, b) => {
    const sa = miniStats.get(a.entryId)!;
    const sb = miniStats.get(b.entryId)!;
    if (sb.wins !== sa.wins) return sb.wins - sa.wins;
    if (sb.diff !== sa.diff) return sb.diff - sa.diff;
    if (sb.gamesWon !== sa.gamesWon) return sb.gamesWon - sa.gamesWon;
    if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
    return a.originalIndex - b.originalIndex;
  });

  // 按小循环三元组切分子桶
  const subBuckets: RawRow[][] = [];
  for (const row of sorted) {
    const s = miniStats.get(row.entryId)!;
    const prevBucket = subBuckets[subBuckets.length - 1];
    if (!prevBucket) {
      subBuckets.push([row]);
      continue;
    }
    const ps = miniStats.get(prevBucket[0].entryId)!;
    if (
      s.wins === ps.wins &&
      s.diff === ps.diff &&
      s.gamesWon === ps.gamesWon
    ) {
      prevBucket.push(row);
    } else {
      subBuckets.push([row]);
    }
  }

  // 若完全无法拆分（完全对称死锁），按总胜局/原顺序兜底并标记 unbroken_cycle
  if (subBuckets.length === 1) {
    const fallback = [...tiedRows].sort((a, b) => {
      if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
      return a.originalIndex - b.originalIndex;
    });
    for (const r of fallback) {
      r.tieBreakNote = 'unbroken_cycle';
    }
    return fallback;
  }

  // 成功拆分：被区分出的行标记 mini_league_diff，仍有并列的子桶继续递归破平
  const resolved: RawRow[] = [];
  for (const bucket of subBuckets) {
    if (bucket.length === 1) {
      bucket[0].tieBreakNote = 'mini_league_diff';
      resolved.push(bucket[0]);
    } else {
      const subResolved = resolveTiedGroup(bucket, scoredMatches);
      for (const r of subResolved) {
        if (!r.tieBreakNote) {
          r.tieBreakNote = 'mini_league_diff';
        }
        resolved.push(r);
      }
    }
  }
  return resolved;
}

/**
 * 小组循环赛积分榜计算：
 * 严格遵循「胜场数 > 得失局差（净胜局） > 直接胜负关系（二人看 h2h，三人及以上提取小循环子图）」
 */
export function computeGroupStandings(
  group: LeagueGroup,
  _entries: TournamentEntry[]
): LeagueStandingRow[] {
  const rowMap = new Map<string, RawRow>();

  group.entryIds.forEach((entryId, idx) => {
    rowMap.set(entryId, {
      entryId,
      originalIndex: idx,
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      gamesWon: 0,
      gamesLost: 0,
      gameDiff: 0,
    });
  });

  const scoredMatches = group.matches.filter((m) => m.score !== undefined);

  for (const m of scoredMatches) {
    const score = m.score!;
    const rowA = m.teamAEntryId ? rowMap.get(m.teamAEntryId) : undefined;
    const rowB = m.teamBEntryId ? rowMap.get(m.teamBEntryId) : undefined;

    if (rowA) {
      rowA.played += 1;
      if (score.winner === 'draw') rowA.draws += 1;
      else if (score.winner === 'A') rowA.wins += 1;
      else rowA.losses += 1;
      rowA.gamesWon += score.gamesA;
      rowA.gamesLost += score.gamesB;
    }
    if (rowB) {
      rowB.played += 1;
      if (score.winner === 'draw') rowB.draws += 1;
      else if (score.winner === 'B') rowB.wins += 1;
      else rowB.losses += 1;
      rowB.gamesWon += score.gamesB;
      rowB.gamesLost += score.gamesA;
    }
  }

  const allRows = Array.from(rowMap.values());
  for (const r of allRows) {
    r.gameDiff = r.gamesWon - r.gamesLost;
  }

  // 一、二级排序：胜场数降序 -> 净胜局差降序
  allRows.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.gameDiff !== a.gameDiff) return b.gameDiff - a.gameDiff;
    return a.originalIndex - b.originalIndex;
  });

  // 对 (wins, gameDiff) 相同的桶执行三级破平（直接胜负 / 小循环子图）
  const primaryBuckets: RawRow[][] = [];
  for (const row of allRows) {
    const prev = primaryBuckets[primaryBuckets.length - 1];
    if (
      prev &&
      prev[0].wins === row.wins &&
      prev[0].gameDiff === row.gameDiff
    ) {
      prev.push(row);
    } else {
      primaryBuckets.push([row]);
    }
  }

  const ordered: RawRow[] = [];
  for (const bucket of primaryBuckets) {
    ordered.push(...resolveTiedGroup(bucket, scoredMatches));
  }

  return ordered.map((r, idx) => {
    const result: LeagueStandingRow = {
      entryId: r.entryId,
      rank: idx + 1,
      played: r.played,
      wins: r.wins,
      draws: r.draws,
      losses: r.losses,
      gamesWon: r.gamesWon,
      gamesLost: r.gamesLost,
      gameDiff: r.gameDiff,
    };
    if (r.tieBreakNote) {
      result.tieBreakNote = r.tieBreakNote;
    }
    return result;
  });
}

function inferBracketSize(count: number): BracketSize {
  if (count <= 4) return 4;
  if (count <= 8) return 8;
  return 16;
}

interface PromotedCandidate {
  entry: TournamentEntry;
  groupIndex: number;
  groupRank: number;
  standing: LeagueStandingRow;
}

function getPermutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr];
  const result: T[][] = [];
  for (let i = 0; i < arr.length; i++) {
    const head = arr[i];
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const tail of getPermutations(rest)) {
      result.push([head, ...tail]);
    }
  }
  return result;
}

/**
 * 按各组前 topNPerGroup 晋级，并按小组名次交错排定种子，
 * 尽量避免同组前两名在淘汰赛首轮相遇（且优先分置上下半区）。
 */
export function selectPromotedEntries(
  groups: LeagueGroup[],
  entries: TournamentEntry[],
  topNPerGroup: number
): TournamentEntry[] {
  if (topNPerGroup <= 0 || groups.length === 0) {
    return [];
  }

  const entryMap = new Map(entries.map((e) => [e.id, e]));
  const tiers: PromotedCandidate[][] = Array.from(
    { length: topNPerGroup },
    () => []
  );

  groups.forEach((group, groupIndex) => {
    const standings = computeGroupStandings(group, entries);
    const take = Math.min(topNPerGroup, standings.length);
    for (let r = 0; r < take; r++) {
      const row = standings[r];
      const entry = entryMap.get(row.entryId);
      if (entry) {
        tiers[r].push({
          entry,
          groupIndex,
          groupRank: r + 1,
          standing: row,
        });
      }
    }
  });

  // 每个名次档位内部按战绩从优到次排序
  for (const tier of tiers) {
    tier.sort((a, b) => {
      if (b.standing.wins !== a.standing.wins) {
        return b.standing.wins - a.standing.wins;
      }
      if (b.standing.gameDiff !== a.standing.gameDiff) {
        return b.standing.gameDiff - a.standing.gameDiff;
      }
      if (b.standing.gamesWon !== a.standing.gamesWon) {
        return b.standing.gamesWon - a.standing.gamesWon;
      }
      return a.groupIndex - b.groupIndex;
    });
  }

  const totalPromoted = tiers.reduce((sum, t) => sum + t.length, 0);
  if (totalPromoted === 0) return [];

  const targetBracketSize = inferBracketSize(totalPromoted);
  const seedOrder = generateSeedOrder(targetBracketSize);

  // 记录每个 seedRank 所在的半区（0: 上半区, 1: 下半区）及首轮对手 seedRank
  const seedHalf = new Map<number, number>();
  const seedR1Opponent = new Map<number, number>();
  for (let i = 0; i < seedOrder.length; i++) {
    const seed = seedOrder[i];
    seedHalf.set(seed, i < seedOrder.length / 2 ? 0 : 1);
    const partnerIdx = i % 2 === 0 ? i + 1 : i - 1;
    seedR1Opponent.set(seed, seedOrder[partnerIdx]);
  }

  const assignedBySeed = new Map<number, PromotedCandidate>();
  const result: TournamentEntry[] = [];
  let nextSeed = 1;

  for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
    const tier = tiers[tierIdx];
    if (tier.length === 0) continue;

    const slotSeeds = Array.from({ length: tier.length }, (_, i) => nextSeed + i);

    let chosenOrder = tier;
    if (tierIdx > 0 && tier.length > 1) {
      // 评估排列，最小化同组首轮相遇（1000）与同组同半区（100）
      const scorePermutation = (perm: PromotedCandidate[]): number => {
        let penalty = 0;
        for (let i = 0; i < perm.length; i++) {
          const cand = perm[i];
          const s = slotSeeds[i];
          const oppSeed = seedR1Opponent.get(s);
          const half = seedHalf.get(s);

          if (oppSeed !== undefined) {
            const oppCand = assignedBySeed.get(oppSeed);
            if (oppCand && oppCand.groupIndex === cand.groupIndex) {
              penalty += 1000;
            }
          }

          for (const [otherSeed, otherCand] of assignedBySeed.entries()) {
            if (
              otherCand.groupIndex === cand.groupIndex &&
              seedHalf.get(otherSeed) === half
            ) {
              penalty += 100;
            }
          }

          // 轻微偏好保持档位内战绩顺序
          const origIdx = tier.indexOf(cand);
          penalty += Math.abs(origIdx - i);
        }
        return penalty;
      };

      if (tier.length <= 6) {
        let bestPenalty = Infinity;
        for (const perm of getPermutations(tier)) {
          const p = scorePermutation(perm);
          if (p < bestPenalty) {
            bestPenalty = p;
            chosenOrder = perm;
          }
        }
      } else {
        // 组数 > 6 时采用确定性贪心分配
        const remaining = [...tier];
        const greedy: PromotedCandidate[] = [];
        for (let i = 0; i < slotSeeds.length; i++) {
          const s = slotSeeds[i];
          const oppSeed = seedR1Opponent.get(s);
          const half = seedHalf.get(s);
          let bestIdx = 0;
          let bestCost = Infinity;
          for (let j = 0; j < remaining.length; j++) {
            const cand = remaining[j];
            let cost = j;
            if (oppSeed !== undefined) {
              const oppCand = assignedBySeed.get(oppSeed);
              if (oppCand && oppCand.groupIndex === cand.groupIndex) {
                cost += 1000;
              }
            }
            for (const [otherSeed, otherCand] of assignedBySeed.entries()) {
              if (
                otherCand.groupIndex === cand.groupIndex &&
                seedHalf.get(otherSeed) === half
              ) {
                cost += 100;
              }
            }
            if (cost < bestCost) {
              bestCost = cost;
              bestIdx = j;
            }
          }
          greedy.push(remaining.splice(bestIdx, 1)[0]);
        }
        chosenOrder = greedy;
      }
    }

    for (let i = 0; i < chosenOrder.length; i++) {
      const s = slotSeeds[i];
      const cand = chosenOrder[i];
      assignedBySeed.set(s, cand);
      result.push({
        ...cand.entry,
        playerIds: [...cand.entry.playerIds] as TournamentEntry['playerIds'],
        seed: s,
      });
    }

    nextSeed += tier.length;
  }

  return result;
}
