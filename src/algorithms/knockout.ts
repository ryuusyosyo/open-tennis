import type {
  BracketSize,
  BracketSlot,
  Match,
  MatchScore,
  TournamentEntry,
} from '../types/tournament';

/**
 * 递归折叠生成标准网球淘汰赛种子落位序列：
 * - 4 签: [1, 4, 3, 2]
 * - 8 签: [1, 8, 5, 4, 3, 6, 7, 2]
 * - 16 签: [1, 16, 9, 8, 5, 12, 13, 4, 3, 14, 11, 6, 7, 10, 15, 2]
 */
export function generateSeedOrder(bracketSize: BracketSize): number[] {
  function fold(size: number): number[] {
    if (size === 2) {
      return [1, 2];
    }
    const prev = fold(size / 2);
    const next: number[] = [];
    for (let i = 0; i < prev.length; i++) {
      const seed = prev[i];
      const complement = size + 1 - seed;
      if (i % 2 === 0) {
        next.push(seed, complement);
      } else {
        next.push(complement, seed);
      }
    }
    return next;
  }

  return fold(bracketSize);
}

function getRoundLabel(
  roundNumber: number,
  totalRounds: number,
  orderIndex: number
): string {
  const roundsFromFinal = totalRounds - roundNumber;
  if (roundsFromFinal === 0) return '决赛';
  if (roundsFromFinal === 1) return `半决赛 ${orderIndex + 1}`;
  if (roundsFromFinal === 2) return `1/4决赛 ${orderIndex + 1}`;
  return `1/8决赛 ${orderIndex + 1}`;
}

function shuffleWithSeed<T>(items: T[], seed?: number): T[] {
  const result = [...items];
  if (seed === undefined) {
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = result[i];
      result[i] = result[j];
      result[j] = tmp;
    }
    return result;
  }

  // 确定性 Mulberry32 PRNG
  let state = seed >>> 0;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

function setMatchSide(
  match: Match,
  side: 'A' | 'B',
  entryId: string | undefined,
  entryMap: Map<string, TournamentEntry>,
  isBye = false
): void {
  const entry = entryId ? entryMap.get(entryId) : undefined;
  const playerIds = entry ? [...entry.playerIds] : [];
  if (side === 'A') {
    match.teamAEntryId = entryId;
    match.teamAPlayerIds = playerIds;
    match.isByeA = isBye;
  } else {
    match.teamBEntryId = entryId;
    match.teamBPlayerIds = playerIds;
    match.isByeB = isBye;
  }
}

function findMatchByPos(
  matches: Match[],
  roundNumber: number,
  orderIndex: number
): Match | undefined {
  return matches.find(
    (m) => m.roundNumber === roundNumber && m.orderIndex === orderIndex
  );
}

/**
 * 推进指定比赛的 BYE 自动晋级到下一轮（若存在双 BYE 则级联标记）
 */
function propagateByeFromMatch(
  matches: Match[],
  match: Match,
  entryMap: Map<string, TournamentEntry>
): void {
  if (!match.isByeA && !match.isByeB) {
    return;
  }

  match.status = 'bye';
  match.score = undefined;
  match.courtId = undefined;
  match.startedAt = undefined;
  match.completedAt = undefined;

  const parent = findMatchByPos(
    matches,
    match.roundNumber + 1,
    Math.floor(match.orderIndex / 2)
  );
  if (!parent) return;

  const parentSide: 'A' | 'B' = match.orderIndex % 2 === 0 ? 'A' : 'B';

  if (match.isByeA && match.isByeB) {
    setMatchSide(parent, parentSide, undefined, entryMap, true);
    if (
      (parentSide === 'A' && parent.teamBEntryId) ||
      (parentSide === 'B' && parent.teamAEntryId) ||
      (parent.isByeA && parent.isByeB)
    ) {
      propagateByeFromMatch(matches, parent, entryMap);
    }
  } else {
    const advancingEntryId = match.isByeA
      ? match.teamBEntryId
      : match.teamAEntryId;
    setMatchSide(parent, parentSide, advancingEntryId, entryMap, false);
    if (parent.isByeA || parent.isByeB) {
      propagateByeFromMatch(matches, parent, entryMap);
    }
  }
}

export function generateKnockoutBracket(
  entries: TournamentEntry[],
  bracketSize: BracketSize,
  options?: { shuffleUnseeded?: boolean; seedRandom?: number }
): { round1Slots: BracketSlot[]; matches: Match[] } {
  if (entries.length < 2) {
    throw new Error('至少需要 2 个参赛单元才能生成淘汰赛签表');
  }
  if (entries.length > bracketSize) {
    throw new Error(
      `参赛单元数（${entries.length}）超过 ${bracketSize} 签上限，请选择更大的签表规模`
    );
  }

  const seeded = entries
    .map((entry, idx) => ({ entry, idx }))
    .filter((x) => x.entry.seed !== undefined && x.entry.seed >= 1)
    .sort((a, b) => {
      const diff = (a.entry.seed ?? 0) - (b.entry.seed ?? 0);
      return diff !== 0 ? diff : a.idx - b.idx;
    })
    .map((x) => x.entry);

  let unseeded = entries.filter(
    (e) => e.seed === undefined || e.seed < 1
  );
  if (options?.shuffleUnseeded) {
    unseeded = shuffleWithSeed(unseeded, options.seedRandom);
  }

  const rankedEntries = [...seeded, ...unseeded];
  const seedOrder = generateSeedOrder(bracketSize);

  const round1Slots: BracketSlot[] = seedOrder.map((seedRank, slotIndex) => ({
    slotIndex,
    seedRank,
    entryId:
      seedRank <= rankedEntries.length ? rankedEntries[seedRank - 1].id : null,
  }));

  const entryMap = new Map(entries.map((e) => [e.id, e]));
  const totalRounds = Math.log2(bracketSize);
  const matches: Match[] = [];

  for (let r = 1; r <= totalRounds; r++) {
    const count = bracketSize / 2 ** r;
    for (let i = 0; i < count; i++) {
      matches.push({
        id: `ko-r${r}-m${i + 1}`,
        source: 'knockout',
        roundNumber: r,
        orderIndex: i,
        label: getRoundLabel(r, totalRounds, i),
        teamAPlayerIds: [],
        teamBPlayerIds: [],
        isByeA: false,
        isByeB: false,
        status: 'pending',
      });
    }
  }

  // 填充首轮签位
  const round1Matches = matches.filter((m) => m.roundNumber === 1);
  for (let i = 0; i < round1Matches.length; i++) {
    const match = round1Matches[i];
    const slotA = round1Slots[i * 2];
    const slotB = round1Slots[i * 2 + 1];

    setMatchSide(
      match,
      'A',
      slotA.entryId ?? undefined,
      entryMap,
      slotA.entryId === null
    );
    setMatchSide(
      match,
      'B',
      slotB.entryId ?? undefined,
      entryMap,
      slotB.entryId === null
    );
  }

  // 自动处理首轮 BYE 晋级
  for (const match of round1Matches) {
    if (match.isByeA || match.isByeB) {
      propagateByeFromMatch(matches, match, entryMap);
    }
  }

  return { round1Slots, matches };
}

function getAffectedMatchKeys(
  totalRounds: number,
  slotIndexA: number,
  slotIndexB: number
): Set<string> {
  const keys = new Set<string>();
  const startIndices = [Math.floor(slotIndexA / 2), Math.floor(slotIndexB / 2)];
  for (const startIdx of startIndices) {
    let idx = startIdx;
    for (let r = 1; r <= totalRounds; r++) {
      keys.add(`${r}:${idx}`);
      idx = Math.floor(idx / 2);
    }
  }
  return keys;
}

export function hasAffectedDownstreamScores(
  matches: Match[],
  slotIndexA: number,
  slotIndexB: number
): boolean {
  if (slotIndexA === slotIndexB || matches.length === 0) {
    return false;
  }
  const totalRounds = matches.reduce(
    (max, m) => Math.max(max, m.roundNumber),
    0
  );
  const affected = getAffectedMatchKeys(totalRounds, slotIndexA, slotIndexB);

  return matches.some(
    (m) =>
      affected.has(`${m.roundNumber}:${m.orderIndex}`) &&
      (m.score !== undefined ||
        m.status === 'completed' ||
        m.status === 'walkover')
  );
}

function cloneMatch(m: Match): Match {
  return {
    ...m,
    teamAPlayerIds: [...m.teamAPlayerIds],
    teamBPlayerIds: [...m.teamBPlayerIds],
    score: m.score ? { ...m.score } : undefined,
  };
}

export function swapRound1Slots(
  round1Slots: BracketSlot[],
  matches: Match[],
  entries: TournamentEntry[],
  slotIndexA: number,
  slotIndexB: number
): { round1Slots: BracketSlot[]; matches: Match[] } {
  const nextSlots = round1Slots.map((s) => ({ ...s }));
  const nextMatches = matches.map(cloneMatch);

  if (
    slotIndexA === slotIndexB ||
    slotIndexA < 0 ||
    slotIndexB < 0 ||
    slotIndexA >= nextSlots.length ||
    slotIndexB >= nextSlots.length
  ) {
    return { round1Slots: nextSlots, matches: nextMatches };
  }

  // 互换两签位的参赛单元（保留各自的 slotIndex 与 seedRank）
  const tmpEntryId = nextSlots[slotIndexA].entryId;
  nextSlots[slotIndexA].entryId = nextSlots[slotIndexB].entryId;
  nextSlots[slotIndexB].entryId = tmpEntryId;

  const entryMap = new Map(entries.map((e) => [e.id, e]));
  const totalRounds = nextMatches.reduce(
    (max, m) => Math.max(max, m.roundNumber),
    0
  );
  const affected = getAffectedMatchKeys(totalRounds, slotIndexA, slotIndexB);

  // 清空受影响分支上的旧比分与来自受影响子节点的上游占位
  for (const m of nextMatches) {
    if (!affected.has(`${m.roundNumber}:${m.orderIndex}`)) {
      continue;
    }

    m.score = undefined;
    m.courtId = undefined;
    m.startedAt = undefined;
    m.completedAt = undefined;
    m.status = 'pending';

    if (m.roundNumber === 1) {
      const slotA = nextSlots[m.orderIndex * 2];
      const slotB = nextSlots[m.orderIndex * 2 + 1];
      setMatchSide(
        m,
        'A',
        slotA.entryId ?? undefined,
        entryMap,
        slotA.entryId === null
      );
      setMatchSide(
        m,
        'B',
        slotB.entryId ?? undefined,
        entryMap,
        slotB.entryId === null
      );
    } else {
      const leftChildKey = `${m.roundNumber - 1}:${m.orderIndex * 2}`;
      const rightChildKey = `${m.roundNumber - 1}:${m.orderIndex * 2 + 1}`;
      if (affected.has(leftChildKey)) {
        setMatchSide(m, 'A', undefined, entryMap, false);
      }
      if (affected.has(rightChildKey)) {
        setMatchSide(m, 'B', undefined, entryMap, false);
      }
    }
  }

  // 重算受影响首轮比赛的 BYE 自动晋级
  const affectedRound1 = nextMatches.filter(
    (m) => m.roundNumber === 1 && affected.has(`1:${m.orderIndex}`)
  );
  for (const m of affectedRound1) {
    if (m.isByeA || m.isByeB) {
      propagateByeFromMatch(nextMatches, m, entryMap);
    }
  }

  return { round1Slots: nextSlots, matches: nextMatches };
}

function clearDownstreamPath(
  matches: Match[],
  fromMatch: Match,
  entryMap: Map<string, TournamentEntry>
): void {
  let current = fromMatch;
  while (true) {
    const parent = findMatchByPos(
      matches,
      current.roundNumber + 1,
      Math.floor(current.orderIndex / 2)
    );
    if (!parent) break;

    const parentSide: 'A' | 'B' = current.orderIndex % 2 === 0 ? 'A' : 'B';
    setMatchSide(
      parent,
      parentSide,
      undefined,
      entryMap,
      parentSide === 'A' ? Boolean(parent.isByeA) : Boolean(parent.isByeB)
    );
    parent.score = undefined;
    parent.courtId = undefined;
    parent.startedAt = undefined;
    parent.completedAt = undefined;
    parent.status = parent.isByeA || parent.isByeB ? 'bye' : 'pending';

    current = parent;
  }
}

export function applyKnockoutMatchScore(
  matches: Match[],
  entries: TournamentEntry[],
  matchId: string,
  score: MatchScore | undefined
): Match[] {
  const nextMatches = matches.map(cloneMatch);
  const target = nextMatches.find((m) => m.id === matchId);
  if (!target) {
    return nextMatches;
  }

  const entryMap = new Map(entries.map((e) => [e.id, e]));
  const prevWinnerId = target.score
    ? target.score.winner === 'A'
      ? target.teamAEntryId
      : target.score.winner === 'B'
        ? target.teamBEntryId
        : undefined
    : undefined;

  let newWinnerId: string | undefined;
  if (score === undefined) {
    target.score = undefined;
    target.completedAt = undefined;
    target.status = target.isByeA || target.isByeB ? 'bye' : 'pending';
    newWinnerId = undefined;
  } else {
    target.score = { ...score };
    target.status = score.walkover ? 'walkover' : 'completed';
    target.completedAt = target.completedAt ?? Date.now();
    newWinnerId =
      score.winner === 'A'
        ? target.teamAEntryId
        : score.winner === 'B'
          ? target.teamBEntryId
          : undefined;
  }

  const parent = findMatchByPos(
    nextMatches,
    target.roundNumber + 1,
    Math.floor(target.orderIndex / 2)
  );
  if (!parent) {
    return nextMatches;
  }

  const parentSide: 'A' | 'B' = target.orderIndex % 2 === 0 ? 'A' : 'B';

  if (newWinnerId === prevWinnerId) {
    // 胜者未变，确保下游占位同步但保留既有下游比分
    setMatchSide(parent, parentSide, newWinnerId, entryMap, false);
    return nextMatches;
  }

  // 胜者易主或比分被清空：更新父节点对应占位，并清除父节点及更下游已失效的比分和占位
  setMatchSide(parent, parentSide, newWinnerId, entryMap, false);

  if (prevWinnerId !== undefined || parent.score !== undefined) {
    parent.score = undefined;
    parent.courtId = undefined;
    parent.startedAt = undefined;
    parent.completedAt = undefined;
    parent.status = parent.isByeA || parent.isByeB ? 'bye' : 'pending';
    clearDownstreamPath(nextMatches, parent, entryMap);
  }

  // 若父节点另一侧恰好是 BYE 且新胜者到位，则自动推进
  if (newWinnerId && (parent.isByeA || parent.isByeB)) {
    propagateByeFromMatch(nextMatches, parent, entryMap);
  }

  return nextMatches;
}
