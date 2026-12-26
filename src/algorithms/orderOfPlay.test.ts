import { describe, expect, it } from 'vitest';
import type { Court, Match, Player, TournamentState } from '../types/tournament';
import {
  buildOrderOfPlayQueue,
  findNextPushableMatch,
  getBusyPlayerIds,
  getSourceMatches,
} from './orderOfPlay';

function makePlayer(id: string, status: Player['status'] = 'checked_in'): Player {
  return {
    id,
    name: `选手${id}`,
    gender: 'U',
    status,
    createdAt: 1,
  };
}

function makeMatch(
  id: string,
  teamAPlayerIds: string[],
  teamBPlayerIds: string[],
  overrides: Partial<Match> = {}
): Match {
  return {
    id,
    source: 'rotation',
    roundNumber: 1,
    orderIndex: 0,
    label: id,
    teamAPlayerIds,
    teamBPlayerIds,
    status: 'pending',
    ...overrides,
  };
}

describe('orderOfPlay - 场地调度与防同人冲突', () => {
  it('用例 17：场地调度防同人冲突、跳过冲突场次推送第一场全员空闲比赛，并支持手动队列顺序', () => {
    const players = [
      makePlayer('p1'),
      makePlayer('p2'),
      makePlayer('p3'),
      makePlayer('p4'),
      makePlayer('p5'),
      makePlayer('p6'),
      makePlayer('p7'),
      makePlayer('p8'),
      makePlayer('p9', 'absent'),
    ];

    const m1 = makeMatch('m1', ['p1', 'p2'], ['p3', 'p4'], {
      status: 'playing',
      courtId: 'court-1',
    });
    // m2 与 m1 存在同人冲突（p1 正在 1 号场打球）
    const m2 = makeMatch('m2', ['p1', 'p5'], ['p6', 'p7'], { orderIndex: 1 });
    // m3 包含缺席选手 p9，不可自动推场
    const m3 = makeMatch('m3', ['p5', 'p9'], ['p6', 'p7'], { orderIndex: 2 });
    // m4 全员空闲且已签到
    const m4 = makeMatch('m4', ['p5', 'p6'], ['p7', 'p8'], { orderIndex: 3 });
    // m5 淘汰赛待定场次（双方未定）不应进入待命队列
    const m5 = makeMatch('m5', ['p5'], [], { source: 'knockout', orderIndex: 4 });
    // m6 已完赛不应进入待命队列
    const m6 = makeMatch('m6', ['p5', 'p6'], ['p7', 'p8'], {
      status: 'completed',
      orderIndex: 5,
    });

    const courts: Court[] = [
      { id: 'court-1', name: '1号场', currentMatchId: 'm1' },
      { id: 'court-2', name: '2号场', currentMatchId: null },
    ];

    const allMatches = [m1, m2, m3, m4, m5, m6];
    const busy = getBusyPlayerIds(courts, allMatches);
    expect(Array.from(busy).sort()).toEqual(['p1', 'p2', 'p3', 'p4']);

    const queue = buildOrderOfPlayQueue(courts, allMatches, [], players);
    expect(queue.map((q) => q.match.id)).toEqual(['m2', 'm3', 'm4']);

    // m2 因 p1 忙碌而不可推场
    expect(queue[0].ready).toBe(false);
    expect(queue[0].busyPlayerIds).toEqual(['p1']);

    // m3 因包含缺席选手 p9 而不可推场
    expect(queue[1].ready).toBe(false);
    expect(queue[1].busyPlayerIds).toEqual([]);

    // m4 全员空闲可推场
    expect(queue[2].ready).toBe(true);
    expect(queue[2].busyPlayerIds).toEqual([]);

    // 自动跳过 m2、m3，返回 m4
    const nextMatch = findNextPushableMatch(queue);
    expect(nextMatch?.id).toBe('m4');

    // 手动调整队列顺序后遵循 manualQueueOrder
    const reordered = buildOrderOfPlayQueue(
      courts,
      allMatches,
      ['m4', 'm2'],
      players
    );
    expect(reordered.map((q) => q.match.id)).toEqual(['m4', 'm2', 'm3']);

    // 若所有待命场次均存在冲突，则返回 null
    const busyAllCourts: Court[] = [
      { id: 'court-1', name: '1号场', currentMatchId: 'm1' },
      { id: 'court-2', name: '2号场', currentMatchId: 'm4' },
    ];
    const blockedQueue = buildOrderOfPlayQueue(
      busyAllCourts,
      allMatches,
      [],
      players
    );
    expect(findNextPushableMatch(blockedQueue)).toBeNull();
  });

  it('getSourceMatches 正确从 rotation / league / knockout 聚合比赛', () => {
    const rotM1 = makeMatch('rot-1', ['p1', 'p2'], ['p3', 'p4'], {
      source: 'rotation',
      roundNumber: 1,
      orderIndex: 0,
    });
    const rotM2 = makeMatch('rot-2', ['p1', 'p3'], ['p2', 'p4'], {
      source: 'rotation',
      roundNumber: 2,
      orderIndex: 0,
    });
    const lgA1 = makeMatch('lg-a1', ['p1'], ['p2'], {
      source: 'league',
      roundNumber: 1,
      orderIndex: 0,
      groupId: 'group-a',
    });
    const lgB1 = makeMatch('lg-b1', ['p3'], ['p4'], {
      source: 'league',
      roundNumber: 1,
      orderIndex: 0,
      groupId: 'group-b',
    });
    const lgA2 = makeMatch('lg-a2', ['p1'], ['p3'], {
      source: 'league',
      roundNumber: 2,
      orderIndex: 1,
      groupId: 'group-a',
    });
    const ko1 = makeMatch('ko-1', ['p1'], ['p2'], {
      source: 'knockout',
      roundNumber: 1,
      orderIndex: 0,
    });

    const partialState: Pick<TournamentState, 'rotation' | 'league' | 'knockout'> =
      {
        rotation: {
          config: { courtCount: 1, gameFormat: 4, mode: 'free' },
          rounds: [
            {
              roundNumber: 2,
              matches: [rotM2],
              restingPlayerIds: [],
              conflictScore: 0,
            },
            {
              roundNumber: 1,
              matches: [rotM1],
              restingPlayerIds: [],
              conflictScore: 0,
            },
          ],
        },
        league: {
          matchType: 'singles',
          gameFormat: 4,
          groupSize: 4,
          entries: [],
          groups: [
            { id: 'group-a', name: 'A组', entryIds: [], matches: [lgA1, lgA2] },
            { id: 'group-b', name: 'B组', entryIds: [], matches: [lgB1] },
          ],
        },
        knockout: {
          matchType: 'singles',
          gameFormat: 4,
          bracketSize: 4,
          entries: [],
          round1Slots: [],
          matches: [ko1],
        },
      };

    expect(getSourceMatches(partialState, 'rotation').map((m) => m.id)).toEqual([
      'rot-1',
      'rot-2',
    ]);
    expect(getSourceMatches(partialState, 'league').map((m) => m.id)).toEqual([
      'lg-a1',
      'lg-b1',
      'lg-a2',
    ]);
    expect(getSourceMatches(partialState, 'knockout').map((m) => m.id)).toEqual([
      'ko-1',
    ]);
  });
});
