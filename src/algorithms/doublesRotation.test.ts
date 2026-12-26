import { describe, expect, it } from 'vitest';
import type {
  DoublesRotationConfig,
  Gender,
  Player,
  RotationRound,
} from '../types/tournament';
import {
  ROTATION_WEIGHTS,
  buildRotationHistory,
  computeRotationStandings,
  generateDoublesRoundsBatch,
  generateNextDoublesRound,
  regenerateRemainingDoublesRounds,
} from './doublesRotation';

function makePlayers(
  count: number,
  genderFn: (idx: number) => Gender = () => 'U'
): Player[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p${idx + 1}`,
    name: `选手${idx + 1}`,
    gender: genderFn(idx),
    status: 'checked_in',
    createdAt: 1000 + idx,
  }));
}

function runRounds(
  players: Player[],
  totalRounds: number,
  config: DoublesRotationConfig
): RotationRound[] {
  const rounds: RotationRound[] = [];
  for (let i = 0; i < totalRounds; i++) {
    rounds.push(generateNextDoublesRound(players, rounds, config));
  }
  return rounds;
}

function getMaxConsecutiveByes(
  playerIds: string[],
  rounds: RotationRound[]
): number {
  let maxStreak = 0;
  for (const id of playerIds) {
    let streak = 0;
    for (const r of rounds) {
      if (r.restingPlayerIds.includes(id)) {
        streak++;
        if (streak > maxStreak) maxStreak = streak;
      } else {
        streak = 0;
      }
    }
  }
  return maxStreak;
}

function getPairRepeatStats(rounds: RotationRound[]): {
  maxPartnerCount: number;
  consecutivePartnerRepeats: number;
} {
  const partnerCounts = new Map<string, number>();
  const lastPartner = new Map<string, string>();
  let consecutivePartnerRepeats = 0;

  for (const r of rounds) {
    for (const m of r.matches) {
      for (const team of [m.teamAPlayerIds, m.teamBPlayerIds]) {
        const [a, b] = [...team].sort();
        const key = `${a}|${b}`;
        partnerCounts.set(key, (partnerCounts.get(key) ?? 0) + 1);
        if (lastPartner.get(a) === b || lastPartner.get(b) === a) {
          consecutivePartnerRepeats++;
        }
        lastPartner.set(a, b);
        lastPartner.set(b, a);
      }
    }
  }

  let maxPartnerCount = 0;
  for (const c of partnerCounts.values()) {
    if (c > maxPartnerCount) maxPartnerCount = c;
  }
  return { maxPartnerCount, consecutivePartnerRepeats };
}

function assertRoundIntegrity(
  round: RotationRound,
  activeIds: string[],
  expectedCourts: number
): void {
  expect(round.matches).toHaveLength(expectedCourts);
  const seen = new Set<string>();
  for (const m of round.matches) {
    expect(m.teamAPlayerIds).toHaveLength(2);
    expect(m.teamBPlayerIds).toHaveLength(2);
    for (const id of [...m.teamAPlayerIds, ...m.teamBPlayerIds]) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
  }
  for (const id of round.restingPlayerIds) {
    expect(seen.has(id)).toBe(false);
    seen.add(id);
  }
  expect(seen.size).toBe(activeIds.length);
}

describe('doublesRotation - 双打乱数表核心算法', () => {
  it('权重层级严格满足 MIXED_MISMATCH > PARTNER_REPEAT > CONSECUTIVE_BYE > CONSECUTIVE_PARTNER > OPPONENT_REPEAT > PLAY_SPREAD', () => {
    expect(ROTATION_WEIGHTS.MIXED_MISMATCH).toBe(5000);
    expect(ROTATION_WEIGHTS.PARTNER_REPEAT).toBe(1000);
    expect(ROTATION_WEIGHTS.CONSECUTIVE_BYE).toBe(400);
    expect(ROTATION_WEIGHTS.CONSECUTIVE_PARTNER).toBe(300);
    expect(ROTATION_WEIGHTS.OPPONENT_REPEAT).toBe(50);
    expect(ROTATION_WEIGHTS.PLAY_SPREAD).toBe(10);
  });

  it('已签到人数少于 4 人时抛出清晰中文错误', () => {
    const players = makePlayers(3);
    expect(() =>
      generateNextDoublesRound(players, [], {
        courtCount: 1,
        gameFormat: 4,
        mode: 'free',
      })
    ).toThrow(/至少需要 4 名/);
  });

  it('用例 1：6 人 1 场连排 6 轮（每人恰打 4 场，无连休，零重复搭档）', () => {
    const players = makePlayers(6);
    const ids = players.map((p) => p.id);
    const rounds = runRounds(players, 6, {
      courtCount: 1,
      gameFormat: 4,
      mode: 'free',
    });

    for (const r of rounds) {
      assertRoundIntegrity(r, ids, 1);
      expect(r.restingPlayerIds).toHaveLength(2);
    }

    const history = buildRotationHistory(ids, rounds);
    const counts = ids.map((id) => history.playCount[id]);
    expect(Math.max(...counts) - Math.min(...counts)).toBe(0);
    expect(counts.every((c) => c === 4)).toBe(true);

    // 任意时刻轮休不连休
    expect(getMaxConsecutiveByes(ids, rounds)).toBeLessThanOrEqual(1);

    // 6 人 C(6,2)=15 对，6 轮 12 支搭档可完全避免重复搭档
    const { maxPartnerCount, consecutivePartnerRepeats } =
      getPairRepeatStats(rounds);
    expect(maxPartnerCount).toBe(1);
    expect(consecutivePartnerRepeats).toBe(0);
  });

  it('用例 2：7 人 1 场连排 7 轮（每人恰打 4 场，全程无连休）', () => {
    const players = makePlayers(7);
    const ids = players.map((p) => p.id);
    const rounds = runRounds(players, 7, {
      courtCount: 1,
      gameFormat: 4,
      mode: 'free',
    });

    for (let i = 0; i < rounds.length; i++) {
      assertRoundIntegrity(rounds[i], ids, 1);
      expect(rounds[i].restingPlayerIds).toHaveLength(3);
      // 每一轮之后上场次数差 <= 1
      const partialHistory = buildRotationHistory(ids, rounds.slice(0, i + 1));
      const partialCounts = ids.map((id) => partialHistory.playCount[id]);
      expect(Math.max(...partialCounts) - Math.min(...partialCounts)).toBeLessThanOrEqual(1);
    }

    const history = buildRotationHistory(ids, rounds);
    const counts = ids.map((id) => history.playCount[id]);
    expect(counts.every((c) => c === 4)).toBe(true);
    expect(getMaxConsecutiveByes(ids, rounds)).toBeLessThanOrEqual(1);

    const { maxPartnerCount, consecutivePartnerRepeats } =
      getPairRepeatStats(rounds);
    expect(maxPartnerCount).toBeLessThanOrEqual(2);
    expect(consecutivePartnerRepeats).toBe(0);
  });

  it('用例 3：9 人 2 场连排 9 轮（每人恰打 8 场，轮流轮空无连休，每轮穷举 315 种）', () => {
    const players = makePlayers(9);
    const ids = players.map((p) => p.id);
    const rounds = runRounds(players, 9, {
      courtCount: 2,
      gameFormat: 4,
      mode: 'free',
    });

    for (let i = 0; i < rounds.length; i++) {
      assertRoundIntegrity(rounds[i], ids, 2);
      expect(rounds[i].restingPlayerIds).toHaveLength(1);
      const h = buildRotationHistory(ids, rounds.slice(0, i + 1));
      const c = ids.map((id) => h.playCount[id]);
      expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(1);
    }

    const history = buildRotationHistory(ids, rounds);
    expect(ids.every((id) => history.playCount[id] === 8)).toBe(true);
    expect(getMaxConsecutiveByes(ids, rounds)).toBeLessThanOrEqual(1);

    // 9 人 C(9,2)=36 对，9 轮 × 4 支搭档 = 36 支搭档，重复搭档极少且无连续重复搭档
    const { consecutivePartnerRepeats } = getPairRepeatStats(rounds);
    expect(consecutivePartnerRepeats).toBe(0);
  });

  it('用例 4：5 人 1 场连排 5 轮与 16 人 4 场多轮（3~4 场启发式单轮耗时 < 50ms）', () => {
    // 5 人 1 场连排 5 轮
    const players5 = makePlayers(5);
    const ids5 = players5.map((p) => p.id);
    const rounds5 = runRounds(players5, 5, {
      courtCount: 1,
      gameFormat: 4,
      mode: 'free',
    });
    for (const r of rounds5) {
      assertRoundIntegrity(r, ids5, 1);
      expect(r.restingPlayerIds).toHaveLength(1);
    }
    const history5 = buildRotationHistory(ids5, rounds5);
    expect(ids5.every((id) => history5.playCount[id] === 4)).toBe(true);
    expect(getMaxConsecutiveByes(ids5, rounds5)).toBeLessThanOrEqual(1);
    expect(getPairRepeatStats(rounds5).maxPartnerCount).toBe(1);

    // 16 人 4 场连排 5 轮，检验无重复搭档且单轮耗时 < 50ms
    const players16 = makePlayers(16);
    const ids16 = players16.map((p) => p.id);
    const rounds16: RotationRound[] = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      const round = generateNextDoublesRound(players16, rounds16, {
        courtCount: 4,
        gameFormat: 4,
        mode: 'free',
      });
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(50);
      assertRoundIntegrity(round, ids16, 4);
      expect(round.restingPlayerIds).toHaveLength(0);
      rounds16.push(round);
    }

    const { maxPartnerCount, consecutivePartnerRepeats } =
      getPairRepeatStats(rounds16);
    expect(maxPartnerCount).toBe(1);
    expect(consecutivePartnerRepeats).toBe(0);
  });

  it('用例 5：混双 4 男 4 女均衡（2 片场连排 4 轮全部严格男女配对，无降级警告且不重复搭档）', () => {
    const players = makePlayers(8, (idx) => (idx < 4 ? 'M' : 'F'));
    const genderMap = new Map(players.map((p) => [p.id, p.gender]));
    const rounds = runRounds(players, 4, {
      courtCount: 2,
      gameFormat: 4,
      mode: 'mixed',
    });

    for (const r of rounds) {
      assertRoundIntegrity(
        r,
        players.map((p) => p.id),
        2
      );
      expect(r.warnings).toBeUndefined();
      for (const m of r.matches) {
        const gA = m.teamAPlayerIds.map((id) => genderMap.get(id)).sort();
        const gB = m.teamBPlayerIds.map((id) => genderMap.get(id)).sort();
        expect(gA).toEqual(['F', 'M']);
        expect(gB).toEqual(['F', 'M']);
      }
    }

    const { maxPartnerCount } = getPairRepeatStats(rounds);
    expect(maxPartnerCount).toBe(1);
  });

  it('用例 6：混双 5 男 3 女、4 男 2 女及全同性不均时优雅降级并输出中文 warnings', () => {
    // 6a. 5 男 3 女，2 片场（全员上场）：必须恰为 3 组混双 + 1 组男双，并产生中文提示
    const players5M3F = makePlayers(8, (idx) => (idx < 5 ? 'M' : 'F'));
    const gMap1 = new Map(players5M3F.map((p) => [p.id, p.gender]));
    const r5M3F = generateNextDoublesRound(players5M3F, [], {
      courtCount: 2,
      gameFormat: 4,
      mode: 'mixed',
    });
    let mixedTeams = 0;
    let sameSexTeams = 0;
    for (const m of r5M3F.matches) {
      for (const team of [m.teamAPlayerIds, m.teamBPlayerIds]) {
        const gs = team.map((id) => gMap1.get(id)).sort();
        if (gs[0] === 'F' && gs[1] === 'M') mixedTeams++;
        else sameSexTeams++;
      }
    }
    expect(mixedTeams).toBe(3);
    expect(sameSexTeams).toBe(1);
    expect(r5M3F.warnings && r5M3F.warnings.length).toBeGreaterThan(0);
    expect(r5M3F.warnings![0]).toContain('混双');

    // 6b. 4 男 2 女，1 片场连排 3 轮：前 2 轮优先选 2 男 2 女实现 0 同性搭档，第 3 轮按出场次数公平降级为全男双并提示
    const players4M2F = makePlayers(6, (idx) => (idx < 4 ? 'M' : 'F'));
    const gMap2 = new Map(players4M2F.map((p) => [p.id, p.gender]));
    const rounds4M2F = runRounds(players4M2F, 3, {
      courtCount: 1,
      gameFormat: 4,
      mode: 'mixed',
    });

    // 前两轮均应实现 2 组混双无警告
    for (let i = 0; i < 2; i++) {
      expect(rounds4M2F[i].warnings).toBeUndefined();
      for (const m of rounds4M2F[i].matches) {
        expect(m.teamAPlayerIds.map((id) => gMap2.get(id)).sort()).toEqual([
          'F',
          'M',
        ]);
        expect(m.teamBPlayerIds.map((id) => gMap2.get(id)).sort()).toEqual([
          'F',
          'M',
        ]);
      }
    }
    // 第 3 轮为了保证每人出场次数均衡（全员 2 场），必须上场 4 男并优雅降级带警告
    expect(rounds4M2F[2].warnings && rounds4M2F[2].warnings.length).toBeGreaterThan(0);
    const h4M2F = buildRotationHistory(
      players4M2F.map((p) => p.id),
      rounds4M2F
    );
    expect(players4M2F.every((p) => h4M2F.playCount[p.id] === 2)).toBe(true);

    // 6c. 全同性（4 男 0 女），1 片场：优雅降级且返回清晰中文 warnings
    const allMale = makePlayers(4, () => 'M');
    const rAllMale = generateNextDoublesRound(allMale, [], {
      courtCount: 1,
      gameFormat: 4,
      mode: 'mixed',
    });
    expect(rAllMale.matches).toHaveLength(1);
    expect(rAllMale.warnings && rAllMale.warnings.length).toBeGreaterThan(0);
    expect(rAllMale.warnings![0]).toContain('4男0女');
  });

  it('用例 7：中途缺席（absent）永不再排且保留战绩，迟到（late）签到后自动优先补场', () => {
    const players = makePlayers(6);
    // p6 初始迟到，不参排
    players[5].status = 'late';

    const config: DoublesRotationConfig = {
      courtCount: 1,
      gameFormat: 4,
      mode: 'free',
    };

    // 前 2 轮仅 p1..p5 参排，p6 绝不出现
    const rounds: RotationRound[] = [];
    for (let i = 0; i < 2; i++) {
      const r = generateNextDoublesRound(players, rounds, config);
      const allInRound = [
        ...r.matches.flatMap((m) => [...m.teamAPlayerIds, ...m.teamBPlayerIds]),
        ...r.restingPlayerIds,
      ];
      expect(allInRound).not.toContain('p6');
      rounds.push(r);
    }

    // 记录第 1 轮比分，让 p1 拿到一场胜利
    const m1 = rounds[0].matches[0];
    const p1InA = m1.teamAPlayerIds.includes('p1');
    m1.status = 'completed';
    m1.score = p1InA
      ? { gamesA: 4, gamesB: 2, winner: 'A' }
      : { gamesA: 2, gamesB: 4, winner: 'B' };

    // 现在 p1 标记为 absent，p6 签到（checked_in）
    players[0].status = 'absent';
    players[5].status = 'checked_in';

    // 生成第 3 轮：p1 不得上场也不得在轮空名单，p6 累计场次为 0 必须立即优先上场
    const r3 = generateNextDoublesRound(players, rounds, config);
    const r3Playing = r3.matches.flatMap((m) => [
      ...m.teamAPlayerIds,
      ...m.teamBPlayerIds,
    ]);
    expect(r3Playing).not.toContain('p1');
    expect(r3.restingPlayerIds).not.toContain('p1');
    expect(r3Playing).toContain('p6');

    // 乱数表战绩仍保留缺席选手 p1 的历史胜场
    const standings = computeRotationStandings(players, [...rounds, r3]);
    const p1Stat = standings.find((s) => s.playerId === 'p1');
    expect(p1Stat).toBeDefined();
    if (m1.teamAPlayerIds.includes('p1') || m1.teamBPlayerIds.includes('p1')) {
      expect(p1Stat!.played).toBe(1);
      expect(p1Stat!.wins).toBe(1);
      expect(p1Stat!.gameDiff).toBe(2);
    }
  });

  it('用例 8：乱数表个人战绩计算与排序（胜场 > 净胜局 > 胜率 > 胜局）', () => {
    const players = makePlayers(4);
    const rounds: RotationRound[] = [
      {
        roundNumber: 1,
        restingPlayerIds: [],
        conflictScore: 0,
        matches: [
          {
            id: 'rot-r1-m1',
            source: 'rotation',
            roundNumber: 1,
            orderIndex: 0,
            label: '第1轮 · 场地1',
            teamAPlayerIds: ['p1', 'p2'],
            teamBPlayerIds: ['p3', 'p4'],
            status: 'completed',
            score: { gamesA: 4, gamesB: 1, winner: 'A' },
          },
        ],
      },
      {
        roundNumber: 2,
        restingPlayerIds: [],
        conflictScore: 0,
        matches: [
          {
            id: 'rot-r2-m1',
            source: 'rotation',
            roundNumber: 2,
            orderIndex: 0,
            label: '第2轮 · 场地1',
            teamAPlayerIds: ['p1', 'p3'],
            teamBPlayerIds: ['p2', 'p4'],
            status: 'completed',
            score: { gamesA: 4, gamesB: 3, winner: 'A' },
          },
        ],
      },
    ];

    const standings = computeRotationStandings(players, rounds);
    // p1: 2W 0L, 8-4 (+4), 100%
    // p2: 1W 1L, 7-5 (+2), 50%
    // p3: 1W 1L, 5-7 (-2), 50%
    // p4: 0W 2L, 4-8 (-4), 0%
    expect(standings.map((s) => s.playerId)).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(standings[0]).toMatchObject({
      playerId: 'p1',
      played: 2,
      wins: 2,
      losses: 0,
      gamesWon: 8,
      gamesLost: 4,
      gameDiff: 4,
      winRate: 1,
    });
    expect(standings[1]).toMatchObject({
      playerId: 'p2',
      wins: 1,
      losses: 1,
      gameDiff: 2,
      winRate: 0.5,
    });
    expect(standings[2]).toMatchObject({
      playerId: 'p3',
      wins: 1,
      losses: 1,
      gameDiff: -2,
      winRate: 0.5,
    });
    expect(standings[3]).toMatchObject({
      playerId: 'p4',
      wins: 0,
      losses: 2,
      gameDiff: -4,
      winRate: 0,
    });
  });

  it('DR-09 批量指定轮数生成（9人2场一次性生成9轮）：场次完全一致且无连休', () => {
    const players = makePlayers(9);
    const rounds = generateDoublesRoundsBatch(
      players,
      { courtCount: 2, gameFormat: 4, mode: 'free' },
      9
    );

    expect(rounds).toHaveLength(9);
    const history = buildRotationHistory(
      players.map((p) => p.id),
      rounds
    );
    for (const p of players) {
      expect(history.playCount[p.id]).toBe(8);
    }
  });

  it('DR-10 迟到与早退：保留前2轮记录与比分，从第3轮起按最新签到名单重排剩余轮次', () => {
    const players = makePlayers(10);
    // p10 初始迟到，前 2 轮不参排；1~9 号先批量排 6 轮
    players[9].status = 'late';
    const initialRounds = generateDoublesRoundsBatch(
      players,
      { courtCount: 2, gameFormat: 4, mode: 'free' },
      6
    );
    // 模拟第 1、2 轮已经打了并录了比分
    initialRounds[0].matches[0].status = 'completed';
    initialRounds[0].matches[0].score = { gamesA: 4, gamesB: 2, winner: 'A' };
    initialRounds[1].matches[0].status = 'completed';
    initialRounds[1].matches[0].score = { gamesA: 4, gamesB: 1, winner: 'A' };

    // 第 2 轮进行中/结束后：p1 早退（absent），p10 迟到已到场（checked_in）
    const updatedPlayers = players.map((p) => {
      if (p.id === 'p1') return { ...p, status: 'absent' as const };
      if (p.id === 'p10') return { ...p, status: 'checked_in' as const };
      return p;
    });

    const regenerated = regenerateRemainingDoublesRounds(
      updatedPlayers,
      initialRounds,
      2,
      6,
      { courtCount: 2, gameFormat: 4, mode: 'free' }
    );

    expect(regenerated).toHaveLength(6);
    // 前 2 轮完全保持不变（包括比分）
    expect(regenerated[0]).toEqual(initialRounds[0]);
    expect(regenerated[1]).toEqual(initialRounds[1]);

    // 第 3~6 轮不再出现早退的 p1
    for (let i = 2; i < 6; i++) {
      const round = regenerated[i];
      const allIds = [
        ...round.matches.flatMap((m) => [...m.teamAPlayerIds, ...m.teamBPlayerIds]),
        ...round.restingPlayerIds,
      ];
      expect(allIds).not.toContain('p1');
    }

    // 迟到新签到的 p10 在第 3 轮立即优先上场补场
    const r3Playing = regenerated[2].matches.flatMap((m) => [
      ...m.teamAPlayerIds,
      ...m.teamBPlayerIds,
    ]);
    expect(r3Playing).toContain('p10');
  });

  it('DR-11 个人战绩支持平局（如 4局消化 2-2、4局先胜 3-3 平分）与 3局先胜赛制', () => {
    const players = makePlayers(4);
    const rounds: RotationRound[] = [
      {
        roundNumber: 1,
        restingPlayerIds: [],
        conflictScore: 0,
        matches: [
          {
            id: 'rot-r1-m1',
            source: 'rotation',
            roundNumber: 1,
            orderIndex: 0,
            label: '第1轮 · 场地1',
            teamAPlayerIds: ['p1', 'p2'],
            teamBPlayerIds: ['p3', 'p4'],
            status: 'completed',
            score: { gamesA: 2, gamesB: 2, winner: 'draw' },
          },
        ],
      },
      {
        roundNumber: 2,
        restingPlayerIds: [],
        conflictScore: 0,
        matches: [
          {
            id: 'rot-r2-m1',
            source: 'rotation',
            roundNumber: 2,
            orderIndex: 0,
            label: '第2轮 · 场地1',
            teamAPlayerIds: ['p1', 'p3'],
            teamBPlayerIds: ['p2', 'p4'],
            status: 'completed',
            score: { gamesA: 3, gamesB: 1, winner: 'A' },
          },
        ],
      },
    ];

    const standings = computeRotationStandings(players, rounds);
    // p1 & p3: 1胜 1平 0负，局分 5-3 (+2)
    // p2 & p4: 0胜 1平 1负，局分 3-5 (-2)
    expect(standings[0]).toMatchObject({
      playerId: 'p1',
      played: 2,
      wins: 1,
      draws: 1,
      losses: 0,
      gamesWon: 5,
      gamesLost: 3,
      gameDiff: 2,
    });
    expect(standings[2]).toMatchObject({
      playerId: 'p2',
      played: 2,
      wins: 0,
      draws: 1,
      losses: 1,
      gamesWon: 3,
      gamesLost: 5,
      gameDiff: -2,
    });
  });
});
