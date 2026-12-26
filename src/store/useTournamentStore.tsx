import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  applyKnockoutMatchScore,
  buildOrderOfPlayQueue,
  createEntriesFromPlayers,
  findNextPushableMatch,
  generateKnockoutBracket,
  generateLeagueGroups,
  generateDoublesRoundsBatch,
  generateNextDoublesRound,
  getBusyPlayerIds,
  getSourceMatches,
  regenerateRemainingDoublesRounds,
  selectPromotedEntries,
  swapRound1Slots,
} from '../algorithms';
import type {
  BracketSize,
  CheckInStatus,
  DoublesRotationConfig,
  GameFormat,
  Gender,
  Match,
  MatchScore,
  MatchSource,
  ParsedPlayerInput,
  Player,
  TournamentEntry,
  TournamentState,
} from '../types/tournament';
import {
  createInitialState,
  loadTournamentState,
  parseAndValidateTournamentJson,
  saveTournamentState,
  serializeTournamentState,
} from './storage';
import type { ActionResult, TournamentContextValue } from './storeTypes';

const TournamentContext = createContext<TournamentContextValue | null>(null);

function generatePlayerId(): string {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getAllMatches(state: TournamentState): Match[] {
  const rotationMatches = state.rotation.rounds.flatMap((round) => round.matches);
  const leagueMatches = state.league.groups.flatMap((group) => group.matches);
  return [...rotationMatches, ...leagueMatches, ...state.knockout.matches];
}

function isMatchPlayableOnCourt(match: Match): boolean {
  if (match.status === 'completed' || match.status === 'walkover' || match.status === 'bye') {
    return false;
  }
  if (match.isByeA || match.isByeB) {
    return false;
  }
  return match.teamAPlayerIds.length > 0 && match.teamBPlayerIds.length > 0;
}

function updateMatchAcrossSources(
  state: TournamentState,
  matchId: string,
  updater: (match: Match) => Match
): TournamentState {
  let changed = false;

  const nextRounds = state.rotation.rounds.map((round) => {
    let roundChanged = false;
    const nextMatches = round.matches.map((match) => {
      if (match.id !== matchId) return match;
      roundChanged = true;
      changed = true;
      return updater(match);
    });
    return roundChanged ? { ...round, matches: nextMatches } : round;
  });

  if (changed) {
    return {
      ...state,
      rotation: {
        ...state.rotation,
        rounds: nextRounds,
      },
    };
  }

  const nextGroups = state.league.groups.map((group) => {
    let groupChanged = false;
    const nextMatches = group.matches.map((match) => {
      if (match.id !== matchId) return match;
      groupChanged = true;
      changed = true;
      return updater(match);
    });
    return groupChanged ? { ...group, matches: nextMatches } : group;
  });

  if (changed) {
    return {
      ...state,
      league: {
        ...state.league,
        groups: nextGroups,
      },
    };
  }

  const nextKnockoutMatches = state.knockout.matches.map((match) => {
    if (match.id !== matchId) return match;
    changed = true;
    return updater(match);
  });

  if (changed) {
    return {
      ...state,
      knockout: {
        ...state.knockout,
        matches: nextKnockoutMatches,
      },
    };
  }

  return state;
}

/**
 * Ensures court assignments and match statuses remain 100% consistent:
 * - Any court referencing a missing, completed, walkover, bye, or incomplete match is released.
 * - Any match no longer assigned to a court cannot stay in 'playing' status.
 * - Any match assigned to a court has status 'playing' and matching courtId.
 * - manualQueueOrder drops finished or deleted match IDs.
 */
function reconcileOrderOfPlay(
  state: TournamentState,
  forceReleaseMatchIds?: Set<string>
): TournamentState {
  const allMatches = getAllMatches(state);
  const matchMap = new Map<string, Match>(allMatches.map((m) => [m.id, m]));
  const assignedMatchToCourt = new Map<string, string>();

  const nextCourts = state.orderOfPlay.courts.map((court) => {
    if (!court.currentMatchId) {
      return court;
    }
    if (forceReleaseMatchIds?.has(court.currentMatchId)) {
      return { ...court, currentMatchId: null };
    }
    const match = matchMap.get(court.currentMatchId);
    if (!match || !isMatchPlayableOnCourt(match)) {
      return { ...court, currentMatchId: null };
    }
    // Prevent duplicate court assignment of the same match
    if (assignedMatchToCourt.has(match.id)) {
      return { ...court, currentMatchId: null };
    }
    assignedMatchToCourt.set(match.id, court.id);
    return court;
  });

  const syncMatch = (match: Match): Match => {
    const assignedCourtId = assignedMatchToCourt.get(match.id);
    if (assignedCourtId) {
      if (match.status === 'playing' && match.courtId === assignedCourtId) {
        return match;
      }
      return {
        ...match,
        status: 'playing',
        courtId: assignedCourtId,
        startedAt: match.startedAt ?? Date.now(),
      };
    }
    // Not assigned to any court
    if (match.status === 'playing' || match.courtId !== undefined) {
      const nextStatus = match.status === 'playing' ? 'pending' : match.status;
      return {
        ...match,
        status: nextStatus,
        courtId: undefined,
        startedAt: nextStatus === 'pending' ? undefined : match.startedAt,
      };
    }
    return match;
  };

  const nextRotationRounds = state.rotation.rounds.map((round) => ({
    ...round,
    matches: round.matches.map(syncMatch),
  }));

  const nextLeagueGroups = state.league.groups.map((group) => ({
    ...group,
    matches: group.matches.map(syncMatch),
  }));

  const nextKnockoutMatches = state.knockout.matches.map(syncMatch);

  const nextManualQueueOrder = state.orderOfPlay.manualQueueOrder.filter((id) => {
    const m = matchMap.get(id);
    return m !== undefined && isMatchPlayableOnCourt(m);
  });

  return {
    ...state,
    rotation: {
      ...state.rotation,
      rounds: nextRotationRounds,
    },
    league: {
      ...state.league,
      groups: nextLeagueGroups,
    },
    knockout: {
      ...state.knockout,
      matches: nextKnockoutMatches,
    },
    orderOfPlay: {
      ...state.orderOfPlay,
      courts: nextCourts,
      manualQueueOrder: nextManualQueueOrder,
    },
  };
}

function getNextCheckInStatus(status: CheckInStatus): CheckInStatus {
  if (status === 'checked_in') return 'late';
  if (status === 'late') return 'absent';
  return 'checked_in';
}

function haveSamePlayers(a: Match, b: Match): boolean {
  if (a.teamAPlayerIds.length !== b.teamAPlayerIds.length) return false;
  if (a.teamBPlayerIds.length !== b.teamBPlayerIds.length) return false;
  for (let i = 0; i < a.teamAPlayerIds.length; i++) {
    if (a.teamAPlayerIds[i] !== b.teamAPlayerIds[i]) return false;
  }
  for (let i = 0; i < a.teamBPlayerIds.length; i++) {
    if (a.teamBPlayerIds[i] !== b.teamBPlayerIds[i]) return false;
  }
  return true;
}

export function TournamentProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<TournamentState>(() =>
    reconcileOrderOfPlay(loadTournamentState())
  );
  const stateRef = useRef<TournamentState>(state);
  stateRef.current = state;

  const commitState = useCallback((next: TournamentState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    saveTournamentState(state);
  }, [state]);

  // Meta
  const setMeta = useCallback(
    (title: string, date: string) => {
      const current = stateRef.current;
      commitState({
        ...current,
        title: title.trim() || '周末网球排表',
        date: date.trim() || current.date,
      });
    },
    [commitState]
  );

  // Players
  const addPlayer = useCallback(
    (input: { name: string; gender?: Gender; seed?: number }) => {
      const trimmed = input.name.trim();
      if (!trimmed) return;
      const current = stateRef.current;
      const newPlayer: Player = {
        id: generatePlayerId(),
        name: trimmed,
        gender: input.gender ?? 'U',
        ...(input.seed !== undefined && input.seed >= 1 ? { seed: Math.floor(input.seed) } : {}),
        status: 'checked_in',
        createdAt: Date.now(),
      };
      commitState({
        ...current,
        players: [...current.players, newPlayer],
      });
    },
    [commitState]
  );

  const batchAddPlayers = useCallback(
    (inputs: ParsedPlayerInput[]) => {
      const baseTime = Date.now();
      const created: Player[] = [];
      inputs.forEach((item, index) => {
        const trimmed = item.name.trim();
        if (!trimmed) return;
        created.push({
          id: `${generatePlayerId()}-${index}`,
          name: trimmed,
          gender: item.gender ?? 'U',
          ...(item.seed !== undefined && item.seed >= 1 ? { seed: Math.floor(item.seed) } : {}),
          status: 'checked_in',
          createdAt: baseTime + index,
        });
      });
      if (created.length === 0) return;
      const current = stateRef.current;
      commitState({
        ...current,
        players: [...current.players, ...created],
      });
    },
    [commitState]
  );

  const updatePlayer = useCallback(
    (
      id: string,
      patch: Partial<Pick<Player, 'name' | 'gender' | 'seed' | 'status'>>
    ) => {
      const current = stateRef.current;
      commitState({
        ...current,
        players: current.players.map((player) => {
          if (player.id !== id) return player;
          const updated: Player = {
            ...player,
            ...(patch.name !== undefined ? { name: patch.name.trim() || player.name } : {}),
            ...(patch.gender !== undefined ? { gender: patch.gender } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
          };
          if ('seed' in patch) {
            if (patch.seed !== undefined && patch.seed >= 1) {
              updated.seed = Math.floor(patch.seed);
            } else {
              delete updated.seed;
            }
          }
          return updated;
        }),
      });
    },
    [commitState]
  );

  const cyclePlayerStatus = useCallback(
    (id: string) => {
      const current = stateRef.current;
      commitState({
        ...current,
        players: current.players.map((player) =>
          player.id === id ? { ...player, status: getNextCheckInStatus(player.status) } : player
        ),
      });
    },
    [commitState]
  );

  const removePlayer = useCallback(
    (id: string) => {
      const current = stateRef.current;
      commitState({
        ...current,
        players: current.players.filter((player) => player.id !== id),
      });
    },
    [commitState]
  );

  // Doubles Rotation
  const updateRotationConfig = useCallback(
    (patch: Partial<DoublesRotationConfig>) => {
      const current = stateRef.current;
      const nextCourtCount =
        patch.courtCount !== undefined
          ? Math.max(1, Math.min(6, Math.floor(patch.courtCount)))
          : current.rotation.config.courtCount;
      commitState({
        ...current,
        rotation: {
          ...current.rotation,
          config: {
            ...current.rotation.config,
            ...patch,
            courtCount: nextCourtCount,
          },
        },
      });
    },
    [commitState]
  );

  const generateNextRotationRound = useCallback((): ActionResult => {
    const current = stateRef.current;
    try {
      const nextRound = generateNextDoublesRound(
        current.players,
        current.rotation.rounds,
        current.rotation.config
      );
      commitState({
        ...current,
        rotation: {
          ...current.rotation,
          rounds: [...current.rotation.rounds, nextRound],
        },
      });
      return {
        ok: true,
        warnings: nextRound.warnings,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : '生成双打乱数表轮次失败',
      };
    }
  }, [commitState]);

  const generateRotationRoundsBatch = useCallback(
    (totalRounds: number): ActionResult => {
      const current = stateRef.current;
      try {
        const rounds = generateDoublesRoundsBatch(
          current.players,
          current.rotation.config,
          totalRounds
        );
        const warnings = Array.from(
          new Set(rounds.flatMap((r) => r.warnings ?? []))
        );
        const nextState: TournamentState = {
          ...current,
          rotation: {
            ...current.rotation,
            rounds,
          },
        };
        commitState(reconcileOrderOfPlay(nextState));
        return {
          ok: true,
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '批量生成双打乱数表失败',
        };
      }
    },
    [commitState]
  );

  const regenerateRemainingRotationRounds = useCallback(
    (keepUpToRound: number, targetTotalRounds: number): ActionResult => {
      const current = stateRef.current;
      try {
        const rounds = regenerateRemainingDoublesRounds(
          current.players,
          current.rotation.rounds,
          keepUpToRound,
          targetTotalRounds,
          current.rotation.config
        );
        const warnings = Array.from(
          new Set(
            rounds
              .filter((r) => r.roundNumber > keepUpToRound)
              .flatMap((r) => r.warnings ?? [])
          )
        );
        const nextState: TournamentState = {
          ...current,
          rotation: {
            ...current.rotation,
            rounds,
          },
        };
        commitState(reconcileOrderOfPlay(nextState));
        return {
          ok: true,
          warnings: warnings.length > 0 ? warnings : undefined,
        };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '重排剩余轮次失败',
        };
      }
    },
    [commitState]
  );

  const deleteLastRotationRound = useCallback(() => {
    const current = stateRef.current;
    if (current.rotation.rounds.length === 0) return;
    const nextState: TournamentState = {
      ...current,
      rotation: {
        ...current.rotation,
        rounds: current.rotation.rounds.slice(0, -1),
      },
    };
    commitState(reconcileOrderOfPlay(nextState));
  }, [commitState]);

  const clearRotationRounds = useCallback(() => {
    const current = stateRef.current;
    const nextState: TournamentState = {
      ...current,
      rotation: {
        ...current.rotation,
        rounds: [],
      },
    };
    commitState(reconcileOrderOfPlay(nextState));
  }, [commitState]);

  const setRotationMatchScore = useCallback(
    (roundNumber: number, matchId: string, score: MatchScore | undefined) => {
      const current = stateRef.current;
      const now = Date.now();
      const nextRounds = current.rotation.rounds.map((round) => {
        if (round.roundNumber !== roundNumber) return round;
        return {
          ...round,
          matches: round.matches.map((match) => {
            if (match.id !== matchId) return match;
            if (score) {
              return {
                ...match,
                score,
                status: score.walkover ? ('walkover' as const) : ('completed' as const),
                completedAt: now,
              };
            }
            return {
              ...match,
              score: undefined,
              status: 'pending' as const,
              completedAt: undefined,
            };
          }),
        };
      });

      const forceRelease = score ? new Set([matchId]) : undefined;
      commitState(
        reconcileOrderOfPlay(
          {
            ...current,
            rotation: {
              ...current.rotation,
              rounds: nextRounds,
            },
          },
          forceRelease
        )
      );
    },
    [commitState]
  );

  // League (Round Robin)
  const generateLeague = useCallback(
    (options: {
      matchType: 'singles' | 'doubles';
      gameFormat: GameFormat;
      groupSize: 3 | 4 | 5;
      customEntries?: TournamentEntry[];
    }): ActionResult => {
      const current = stateRef.current;
      try {
        const eligiblePlayers = current.players.filter((p) => p.status !== 'absent');
        const entries =
          options.customEntries && options.customEntries.length > 0
            ? options.customEntries
            : createEntriesFromPlayers(eligiblePlayers, options.matchType);

        if (entries.length < 3) {
          return {
            ok: false,
            error:
              options.matchType === 'doubles'
                ? '至少需要 3 对固定组合（6 名未缺席选手）才能生成小组循环赛'
                : '至少需要 3 名未缺席选手才能生成小组循环赛',
          };
        }

        const groups = generateLeagueGroups(entries, options.groupSize);
        const nextState: TournamentState = {
          ...current,
          league: {
            matchType: options.matchType,
            gameFormat: options.gameFormat,
            groupSize: options.groupSize,
            entries,
            groups,
          },
        };
        commitState(reconcileOrderOfPlay(nextState));
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '生成小组循环赛失败',
        };
      }
    },
    [commitState]
  );

  const setLeagueGameFormat = useCallback(
    (format: GameFormat) => {
      const current = stateRef.current;
      commitState({
        ...current,
        league: {
          ...current.league,
          gameFormat: format,
        },
      });
    },
    [commitState]
  );

  const setLeagueMatchScore = useCallback(
    (groupId: string, matchId: string, score: MatchScore | undefined) => {
      const current = stateRef.current;
      const now = Date.now();
      const nextGroups = current.league.groups.map((group) => {
        if (group.id !== groupId) return group;
        return {
          ...group,
          matches: group.matches.map((match) => {
            if (match.id !== matchId) return match;
            if (score) {
              return {
                ...match,
                score,
                status: score.walkover ? ('walkover' as const) : ('completed' as const),
                completedAt: now,
              };
            }
            return {
              ...match,
              score: undefined,
              status: 'pending' as const,
              completedAt: undefined,
            };
          }),
        };
      });

      const forceRelease = score ? new Set([matchId]) : undefined;
      commitState(
        reconcileOrderOfPlay(
          {
            ...current,
            league: {
              ...current.league,
              groups: nextGroups,
            },
          },
          forceRelease
        )
      );
    },
    [commitState]
  );

  const promoteLeagueToKnockout = useCallback(
    (topNPerGroup: number, bracketSize: BracketSize): ActionResult => {
      const current = stateRef.current;
      if (current.league.groups.length === 0) {
        return { ok: false, error: '当前没有小组循环赛数据，请先生成小组赛' };
      }
      try {
        const promoted = selectPromotedEntries(
          current.league.groups,
          current.league.entries,
          topNPerGroup
        );
        if (promoted.length < 2) {
          return { ok: false, error: '晋级名额不足 2 个，无法生成淘汰赛签表' };
        }
        if (promoted.length > bracketSize) {
          return {
            ok: false,
            error: `晋级共 ${promoted.length} 个参赛单元，超过了 ${bracketSize} 签上限，请选择更大的签位或减少每组晋级人数`,
          };
        }
        const { round1Slots, matches } = generateKnockoutBracket(promoted, bracketSize, {
          shuffleUnseeded: false,
        });
        const nextState: TournamentState = {
          ...current,
          knockout: {
            matchType: current.league.matchType,
            gameFormat:
              current.league.gameFormat === '4_fixed' ? 4 : current.league.gameFormat,
            bracketSize,
            entries: promoted,
            round1Slots,
            matches,
          },
        };
        commitState(reconcileOrderOfPlay(nextState));
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '晋级生成淘汰赛失败',
        };
      }
    },
    [commitState]
  );

  const clearLeague = useCallback(() => {
    const current = stateRef.current;
    const nextState: TournamentState = {
      ...current,
      league: {
        ...current.league,
        entries: [],
        groups: [],
      },
    };
    commitState(reconcileOrderOfPlay(nextState));
  }, [commitState]);

  // Knockout
  const generateKnockout = useCallback(
    (options: {
      matchType: 'singles' | 'doubles';
      gameFormat: GameFormat;
      bracketSize: BracketSize;
      customEntries?: TournamentEntry[];
      shuffleUnseeded?: boolean;
    }): ActionResult => {
      const current = stateRef.current;
      try {
        const eligiblePlayers = current.players.filter((p) => p.status !== 'absent');
        const entries =
          options.customEntries && options.customEntries.length > 0
            ? options.customEntries
            : createEntriesFromPlayers(eligiblePlayers, options.matchType);

        if (entries.length < 2) {
          return {
            ok: false,
            error:
              options.matchType === 'doubles'
                ? '至少需要 2 对组合（4 名未缺席选手）才能生成淘汰赛签表'
                : '至少需要 2 名未缺席选手才能生成淘汰赛签表',
          };
        }
        if (entries.length > options.bracketSize) {
          return {
            ok: false,
            error: `当前有 ${entries.length} 个参赛单元，超出 ${options.bracketSize} 签上限，请选择更大的签表规模`,
          };
        }

        const { round1Slots, matches } = generateKnockoutBracket(entries, options.bracketSize, {
          shuffleUnseeded: options.shuffleUnseeded,
        });
        const nextState: TournamentState = {
          ...current,
          knockout: {
            matchType: options.matchType,
            gameFormat: options.gameFormat,
            bracketSize: options.bracketSize,
            entries,
            round1Slots,
            matches,
          },
        };
        commitState(reconcileOrderOfPlay(nextState));
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : '生成淘汰赛签表失败',
        };
      }
    },
    [commitState]
  );

  const setKnockoutGameFormat = useCallback(
    (format: GameFormat) => {
      const current = stateRef.current;
      commitState({
        ...current,
        knockout: {
          ...current.knockout,
          gameFormat: format,
        },
      });
    },
    [commitState]
  );

  const swapKnockoutSlots = useCallback(
    (slotIndexA: number, slotIndexB: number) => {
      const current = stateRef.current;
      if (slotIndexA === slotIndexB || current.knockout.round1Slots.length === 0) return;

      const prevMatchMap = new Map(current.knockout.matches.map((m) => [m.id, m]));
      const { round1Slots, matches } = swapRound1Slots(
        current.knockout.round1Slots,
        current.knockout.matches,
        current.knockout.entries,
        slotIndexA,
        slotIndexB
      );

      // Release any courts whose knockout match players changed
      const changedMatchIds = new Set<string>();
      for (const nextMatch of matches) {
        const prev = prevMatchMap.get(nextMatch.id);
        if (!prev || !haveSamePlayers(prev, nextMatch)) {
          changedMatchIds.add(nextMatch.id);
        }
      }

      commitState(
        reconcileOrderOfPlay(
          {
            ...current,
            knockout: {
              ...current.knockout,
              round1Slots,
              matches,
            },
          },
          changedMatchIds
        )
      );
    },
    [commitState]
  );

  const setKnockoutMatchScore = useCallback(
    (matchId: string, score: MatchScore | undefined) => {
      const current = stateRef.current;
      const prevMatchMap = new Map(current.knockout.matches.map((m) => [m.id, m]));
      const nextMatches = applyKnockoutMatchScore(
        current.knockout.matches,
        current.knockout.entries,
        matchId,
        score
      );

      // Release court for the scored match AND any downstream match whose lineup changed
      const forceRelease = new Set<string>();
      if (score) {
        forceRelease.add(matchId);
      }
      for (const nextMatch of nextMatches) {
        const prev = prevMatchMap.get(nextMatch.id);
        if (prev && !haveSamePlayers(prev, nextMatch)) {
          forceRelease.add(nextMatch.id);
        }
      }

      commitState(
        reconcileOrderOfPlay(
          {
            ...current,
            knockout: {
              ...current.knockout,
              matches: nextMatches,
            },
          },
          forceRelease
        )
      );
    },
    [commitState]
  );

  const clearKnockout = useCallback(() => {
    const current = stateRef.current;
    const nextState: TournamentState = {
      ...current,
      knockout: {
        ...current.knockout,
        entries: [],
        round1Slots: [],
        matches: [],
      },
    };
    commitState(reconcileOrderOfPlay(nextState));
  }, [commitState]);

  // Order of Play
  const setOrderOfPlaySource = useCallback(
    (source: MatchSource) => {
      const current = stateRef.current;
      commitState({
        ...current,
        orderOfPlay: {
          ...current.orderOfPlay,
          activeSource: source,
        },
      });
    },
    [commitState]
  );

  const setCourtCount = useCallback(
    (count: number) => {
      const safeCount = Math.max(1, Math.min(6, Math.floor(count)));
      const current = stateRef.current;
      const existing = current.orderOfPlay.courts;
      if (existing.length === safeCount) return;

      const nextCourts =
        safeCount < existing.length
          ? existing.slice(0, safeCount)
          : [
              ...existing,
              ...Array.from({ length: safeCount - existing.length }, (_, offset) => {
                const idx = existing.length + offset + 1;
                return {
                  id: `court-${idx}`,
                  name: `${idx}号场`,
                  currentMatchId: null,
                };
              }),
            ];

      commitState(
        reconcileOrderOfPlay({
          ...current,
          orderOfPlay: {
            ...current.orderOfPlay,
            courts: nextCourts,
          },
        })
      );
    },
    [commitState]
  );

  const assignMatchToCourt = useCallback(
    (courtId: string, matchId: string): ActionResult => {
      const current = stateRef.current;
      const targetCourt = current.orderOfPlay.courts.find((c) => c.id === courtId);
      if (!targetCourt) {
        return { ok: false, error: '未找到指定场地' };
      }
      if (targetCourt.currentMatchId !== null) {
        return { ok: false, error: `${targetCourt.name}正在比赛中，请先完赛或移回待命` };
      }

      const allMatches = getAllMatches(current);
      const match = allMatches.find((m) => m.id === matchId);
      if (!match) {
        return { ok: false, error: '未找到指定比赛' };
      }
      if (!isMatchPlayableOnCourt(match)) {
        return { ok: false, error: '该比赛已结束或选手尚未就位，无法推入场地' };
      }

      const alreadyOnCourt = current.orderOfPlay.courts.find((c) => c.currentMatchId === matchId);
      if (alreadyOnCourt) {
        return { ok: false, error: `该比赛已在 ${alreadyOnCourt.name} 进行中` };
      }

      // Check player conflict across all active courts
      const busyIds = getBusyPlayerIds(current.orderOfPlay.courts, allMatches);
      const participants = [...match.teamAPlayerIds, ...match.teamBPlayerIds];
      const conflictingIds = participants.filter((pid) => busyIds.has(pid));
      if (conflictingIds.length > 0) {
        const names = conflictingIds.map(
          (pid) => current.players.find((p) => p.id === pid)?.name ?? '未知选手'
        );
        return {
          ok: false,
          error: `选手 ${names.join('、')} 正在其他场地比赛中，请待其完赛后再推入`,
        };
      }

      const updatedWithMatch = updateMatchAcrossSources(current, matchId, (m) => ({
        ...m,
        status: 'playing',
        courtId,
        startedAt: Date.now(),
      }));

      const nextState: TournamentState = {
        ...updatedWithMatch,
        orderOfPlay: {
          ...updatedWithMatch.orderOfPlay,
          courts: updatedWithMatch.orderOfPlay.courts.map((c) =>
            c.id === courtId ? { ...c, currentMatchId: matchId } : c
          ),
        },
      };

      commitState(reconcileOrderOfPlay(nextState));
      return { ok: true, matchId };
    },
    [commitState]
  );

  const pushNextMatchToCourt = useCallback(
    (courtId: string): ActionResult => {
      const current = stateRef.current;
      const targetCourt = current.orderOfPlay.courts.find((c) => c.id === courtId);
      if (!targetCourt) {
        return { ok: false, error: '未找到指定场地' };
      }
      if (targetCourt.currentMatchId !== null) {
        return { ok: false, error: `${targetCourt.name}正在比赛中，请先结束当前比赛` };
      }

      const sourceMatches = getSourceMatches(current, current.orderOfPlay.activeSource);
      const queue = buildOrderOfPlayQueue(
        current.orderOfPlay.courts,
        sourceMatches,
        current.orderOfPlay.manualQueueOrder,
        current.players
      );

      if (queue.length === 0) {
        return { ok: false, error: '当前赛程暂无待开打的比赛，请先生成对阵' };
      }

      // Also guard against cross-source busy players occupying other courts
      const allMatches = getAllMatches(current);
      const globalBusyIds = getBusyPlayerIds(current.orderOfPlay.courts, allMatches);
      const globalQueue = queue.map((item) => {
        const participants = [...item.match.teamAPlayerIds, ...item.match.teamBPlayerIds];
        const busy = participants.filter((pid) => globalBusyIds.has(pid));
        return {
          ...item,
          busyPlayerIds: Array.from(new Set([...item.busyPlayerIds, ...busy])),
          ready: item.ready && busy.length === 0,
        };
      });

      const nextMatch = findNextPushableMatch(globalQueue);
      if (!nextMatch) {
        return {
          ok: false,
          error: '待命队列中的所有比赛均有选手正在其他场地比赛，请等待完赛后再推入',
        };
      }

      return assignMatchToCourt(courtId, nextMatch.id);
    },
    [assignMatchToCourt]
  );

  const releaseCourt = useCallback(
    (courtId: string) => {
      const current = stateRef.current;
      const targetCourt = current.orderOfPlay.courts.find((c) => c.id === courtId);
      if (!targetCourt || !targetCourt.currentMatchId) return;

      const matchId = targetCourt.currentMatchId;
      const nextState: TournamentState = {
        ...current,
        orderOfPlay: {
          ...current.orderOfPlay,
          courts: current.orderOfPlay.courts.map((c) =>
            c.id === courtId ? { ...c, currentMatchId: null } : c
          ),
        },
      };

      commitState(reconcileOrderOfPlay(nextState, new Set([matchId])));
    },
    [commitState]
  );

  const completeCourtMatch = useCallback(
    (courtId: string, score: MatchScore) => {
      const current = stateRef.current;
      const targetCourt = current.orderOfPlay.courts.find((c) => c.id === courtId);
      if (!targetCourt || !targetCourt.currentMatchId) return;
      const matchId = targetCourt.currentMatchId;

      // Locate match in rotation
      for (const round of current.rotation.rounds) {
        if (round.matches.some((m) => m.id === matchId)) {
          setRotationMatchScore(round.roundNumber, matchId, score);
          return;
        }
      }

      // Locate match in league
      for (const group of current.league.groups) {
        if (group.matches.some((m) => m.id === matchId)) {
          setLeagueMatchScore(group.id, matchId, score);
          return;
        }
      }

      // Locate match in knockout
      if (current.knockout.matches.some((m) => m.id === matchId)) {
        setKnockoutMatchScore(matchId, score);
      }
    },
    [setRotationMatchScore, setLeagueMatchScore, setKnockoutMatchScore]
  );

  const reorderQueue = useCallback(
    (matchIds: string[]) => {
      const current = stateRef.current;
      commitState({
        ...current,
        orderOfPlay: {
          ...current.orderOfPlay,
          manualQueueOrder: matchIds,
        },
      });
    },
    [commitState]
  );

  // Data Management
  const exportJsonString = useCallback((): string => {
    return serializeTournamentState(stateRef.current);
  }, []);

  const importJsonString = useCallback(
    (raw: string): ActionResult => {
      const parsed = parseAndValidateTournamentJson(raw);
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }
      commitState(reconcileOrderOfPlay(parsed.state));
      return { ok: true };
    },
    [commitState]
  );

  const resetSchedulesOnly = useCallback(() => {
    const current = stateRef.current;
    commitState({
      ...current,
      rotation: {
        ...current.rotation,
        rounds: [],
      },
      league: {
        ...current.league,
        entries: [],
        groups: [],
      },
      knockout: {
        ...current.knockout,
        entries: [],
        round1Slots: [],
        matches: [],
      },
      orderOfPlay: {
        ...current.orderOfPlay,
        courts: current.orderOfPlay.courts.map((court) => ({
          ...court,
          currentMatchId: null,
        })),
        manualQueueOrder: [],
      },
    });
  }, [commitState]);

  const resetAll = useCallback(() => {
    commitState(createInitialState());
  }, [commitState]);

  // Lookup Helpers
  const playerMap = useMemo(() => {
    return new Map<string, Player>(state.players.map((p) => [p.id, p]));
  }, [state.players]);

  const getPlayerById = useCallback(
    (id: string): Player | undefined => {
      return playerMap.get(id);
    },
    [playerMap]
  );

  const getEntryDisplayName = useCallback(
    (entryId: string | undefined, entries: TournamentEntry[]): string => {
      if (!entryId) return '待定';
      const entry = entries.find((e) => e.id === entryId);
      if (!entry) return '待定';
      if (entry.label && entry.label.trim().length > 0) {
        return entry.label.trim();
      }
      return entry.playerIds
        .map((pid) => playerMap.get(pid)?.name ?? '未知选手')
        .join(' / ');
    },
    [playerMap]
  );

  const contextValue = useMemo<TournamentContextValue>(
    () => ({
      state,
      setMeta,
      addPlayer,
      batchAddPlayers,
      updatePlayer,
      cyclePlayerStatus,
      removePlayer,
      updateRotationConfig,
      generateNextRotationRound,
      generateRotationRoundsBatch,
      regenerateRemainingRotationRounds,
      deleteLastRotationRound,
      clearRotationRounds,
      setRotationMatchScore,
      generateLeague,
      setLeagueGameFormat,
      setLeagueMatchScore,
      promoteLeagueToKnockout,
      clearLeague,
      generateKnockout,
      setKnockoutGameFormat,
      swapKnockoutSlots,
      setKnockoutMatchScore,
      clearKnockout,
      setOrderOfPlaySource,
      setCourtCount,
      assignMatchToCourt,
      pushNextMatchToCourt,
      releaseCourt,
      completeCourtMatch,
      reorderQueue,
      exportJsonString,
      importJsonString,
      resetSchedulesOnly,
      resetAll,
      getPlayerById,
      getEntryDisplayName,
    }),
    [
      state,
      setMeta,
      addPlayer,
      batchAddPlayers,
      updatePlayer,
      cyclePlayerStatus,
      removePlayer,
      updateRotationConfig,
      generateNextRotationRound,
      generateRotationRoundsBatch,
      regenerateRemainingRotationRounds,
      deleteLastRotationRound,
      clearRotationRounds,
      setRotationMatchScore,
      generateLeague,
      setLeagueGameFormat,
      setLeagueMatchScore,
      promoteLeagueToKnockout,
      clearLeague,
      generateKnockout,
      setKnockoutGameFormat,
      swapKnockoutSlots,
      setKnockoutMatchScore,
      clearKnockout,
      setOrderOfPlaySource,
      setCourtCount,
      assignMatchToCourt,
      pushNextMatchToCourt,
      releaseCourt,
      completeCourtMatch,
      reorderQueue,
      exportJsonString,
      importJsonString,
      resetSchedulesOnly,
      resetAll,
      getPlayerById,
      getEntryDisplayName,
    ]
  );

  return (
    <TournamentContext.Provider value={contextValue}>
      {children}
    </TournamentContext.Provider>
  );
}

export function useTournamentStore(): TournamentContextValue {
  const ctx = useContext(TournamentContext);
  if (!ctx) {
    throw new Error('useTournamentStore must be used within a TournamentProvider');
  }
  return ctx;
}
