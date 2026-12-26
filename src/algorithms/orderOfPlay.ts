import type {
  Court,
  Match,
  MatchSource,
  Player,
  QueueItemAvailability,
  TournamentState,
} from '../types/tournament';

export function getSourceMatches(
  state: Pick<TournamentState, 'rotation' | 'league' | 'knockout'>,
  source: MatchSource
): Match[] {
  if (source === 'rotation') {
    const sortedRounds = [...state.rotation.rounds].sort(
      (a, b) => a.roundNumber - b.roundNumber
    );
    const out: Match[] = [];
    for (const round of sortedRounds) {
      const sortedMatches = [...round.matches].sort(
        (a, b) => a.orderIndex - b.orderIndex
      );
      out.push(...sortedMatches);
    }
    return out;
  }

  if (source === 'league') {
    // 多小组按轮次交错聚合，方便多片场地同时开打各组首轮
    const tagged: { match: Match; groupIdx: number }[] = [];
    state.league.groups.forEach((group, groupIdx) => {
      for (const m of group.matches) {
        tagged.push({ match: m, groupIdx });
      }
    });
    tagged.sort((a, b) => {
      if (a.match.roundNumber !== b.match.roundNumber) {
        return a.match.roundNumber - b.match.roundNumber;
      }
      if (a.match.orderIndex !== b.match.orderIndex) {
        return a.match.orderIndex - b.match.orderIndex;
      }
      return a.groupIdx - b.groupIdx;
    });
    return tagged.map((t) => t.match);
  }

  return [...state.knockout.matches].sort((a, b) => {
    if (a.roundNumber !== b.roundNumber) {
      return a.roundNumber - b.roundNumber;
    }
    return a.orderIndex - b.orderIndex;
  });
}

export function getBusyPlayerIds(
  courts: Court[],
  allMatches: Match[]
): Set<string> {
  const activeMatchIds = new Set<string>();
  for (const court of courts) {
    if (court.currentMatchId) {
      activeMatchIds.add(court.currentMatchId);
    }
  }

  const busy = new Set<string>();
  if (activeMatchIds.size === 0) {
    return busy;
  }

  for (const match of allMatches) {
    if (!activeMatchIds.has(match.id)) continue;
    for (const id of match.teamAPlayerIds) {
      busy.add(id);
    }
    for (const id of match.teamBPlayerIds) {
      busy.add(id);
    }
  }

  return busy;
}

export function buildOrderOfPlayQueue(
  courts: Court[],
  sourceMatches: Match[],
  manualQueueOrder: string[],
  players: Player[]
): QueueItemAvailability[] {
  const activeMatchIds = new Set<string>();
  for (const court of courts) {
    if (court.currentMatchId) {
      activeMatchIds.add(court.currentMatchId);
    }
  }

  const busySet = getBusyPlayerIds(courts, sourceMatches);
  const playerMap = new Map(players.map((p) => [p.id, p]));

  // 仅收录尚未开打、不在场上、且双方参赛选手均已确定的 pending 比赛
  const eligible = sourceMatches.filter(
    (m) =>
      m.status === 'pending' &&
      !activeMatchIds.has(m.id) &&
      !m.isByeA &&
      !m.isByeB &&
      m.teamAPlayerIds.length > 0 &&
      m.teamBPlayerIds.length > 0
  );

  // 按 manualQueueOrder 优先排序，其余保持原始顺序
  const manualRank = new Map<string, number>();
  manualQueueOrder.forEach((id, idx) => {
    if (!manualRank.has(id)) {
      manualRank.set(id, idx);
    }
  });

  const indexed = eligible.map((match, naturalIdx) => ({ match, naturalIdx }));
  indexed.sort((a, b) => {
    const ra = manualRank.get(a.match.id);
    const rb = manualRank.get(b.match.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a.naturalIdx - b.naturalIdx;
  });

  return indexed.map(({ match }) => {
    const allIds = [...match.teamAPlayerIds, ...match.teamBPlayerIds];
    const busyPlayerIds: string[] = [];
    const seenBusy = new Set<string>();
    let hasAbsentPlayer = false;

    for (const pid of allIds) {
      if (busySet.has(pid) && !seenBusy.has(pid)) {
        seenBusy.add(pid);
        busyPlayerIds.push(pid);
      }
      if (playerMap.get(pid)?.status === 'absent') {
        hasAbsentPlayer = true;
      }
    }

    return {
      match,
      ready: busyPlayerIds.length === 0 && !hasAbsentPlayer,
      busyPlayerIds,
    };
  });
}

export function findNextPushableMatch(
  queue: QueueItemAvailability[]
): Match | null {
  for (const item of queue) {
    if (item.ready) {
      return item.match;
    }
  }
  return null;
}
