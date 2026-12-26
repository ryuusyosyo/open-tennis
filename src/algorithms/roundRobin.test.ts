import { describe, expect, it } from 'vitest';
import type { LeagueGroup, Match, Player, TournamentEntry } from '../types/tournament';
import { generateKnockoutBracket } from './knockout';
import {
  computeGroupStandings,
  createEntriesFromPlayers,
  generateLeagueGroups,
  selectPromotedEntries,
} from './roundRobin';

function makeEntries(count: number, withSeeds = false): TournamentEntry[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `e${idx + 1}`,
    playerIds: [`p${idx + 1}`],
    label: `选手${idx + 1}`,
    ...(withSeeds ? { seed: idx + 1 } : {}),
  }));
}

function setScore(
  matches: Match[],
  idA: string,
  idB: string,
  gamesA: number,
  gamesB: number
): void {
  const match = matches.find(
    (m) =>
      (m.teamAEntryId === idA && m.teamBEntryId === idB) ||
      (m.teamAEntryId === idB && m.teamBEntryId === idA)
  );
  if (!match) {
    throw new Error(`Match ${idA} vs ${idB} not found`);
  }
  const isNormalOrder = match.teamAEntryId === idA;
  const gA = isNormalOrder ? gamesA : gamesB;
  const gB = isNormalOrder ? gamesB : gamesA;
  match.status = 'completed';
  match.score = {
    gamesA: gA,
    gamesB: gB,
    winner: gA > gB ? 'A' : 'B',
  };
}

describe('roundRobin - 小组循环赛与积分榜破平', () => {
  it('createEntriesFromPlayers 支持单打与固定双打并过滤缺席选手', () => {
    const players: Player[] = [
      { id: 'p1', name: '甲', gender: 'M', seed: 1, status: 'checked_in', createdAt: 1 },
      { id: 'p2', name: '乙', gender: 'M', status: 'checked_in', createdAt: 2 },
      { id: 'p3', name: '丙', gender: 'F', status: 'absent', createdAt: 3 },
      { id: 'p4', name: '丁', gender: 'F', seed: 2, status: 'checked_in', createdAt: 4 },
      { id: 'p5', name: '戊', gender: 'M', status: 'late', createdAt: 5 },
    ];

    const singles = createEntriesFromPlayers(players, 'singles');
    expect(singles.map((e) => e.playerIds)).toEqual([['p1'], ['p2'], ['p4'], ['p5']]);

    const doubles = createEntriesFromPlayers(players, 'doubles');
    expect(doubles).toHaveLength(2);
    expect(doubles[0].playerIds).toEqual(['p1', 'p2']);
    expect(doubles[0].seed).toBe(1);
    expect(doubles[1].playerIds).toEqual(['p4', 'p5']);
    expect(doubles[1].seed).toBe(2);
  });

  it('用例 13：3/4/5 人循环赛赛程（Berger 旋转法：两两恰交手 1 次，奇数人数不连休）', () => {
    for (const size of [3, 4, 5] as const) {
      const entries = makeEntries(size);
      const groups = generateLeagueGroups(entries, size);
      expect(groups).toHaveLength(1);
      const group = groups[0];
      expect(group.entryIds).toHaveLength(size);

      // 总场次应为 C(size, 2)
      const expectedMatches = (size * (size - 1)) / 2;
      expect(group.matches).toHaveLength(expectedMatches);

      // 两两恰交手 1 次
      const pairSet = new Set<string>();
      for (const m of group.matches) {
        const pair = [m.teamAEntryId!, m.teamBEntryId!].sort().join('|');
        expect(pairSet.has(pair)).toBe(false);
        pairSet.add(pair);
      }
      expect(pairSet.size).toBe(expectedMatches);

      // 按轮次检查：每轮每人最多打 1 场，且奇数人数时每人轮空次数恰为 1（绝不连休）
      const rounds = Array.from(
        new Set(group.matches.map((m) => m.roundNumber))
      ).sort((a, b) => a - b);

      const restTracker = new Map<string, number>();
      let prevResting: string[] = [];

      for (const r of rounds) {
        const rMatches = group.matches.filter((m) => m.roundNumber === r);
        const played = new Set<string>();
        for (const m of rMatches) {
          expect(played.has(m.teamAEntryId!)).toBe(false);
          expect(played.has(m.teamBEntryId!)).toBe(false);
          played.add(m.teamAEntryId!);
          played.add(m.teamBEntryId!);
        }

        const resting = group.entryIds.filter((id) => !played.has(id));
        if (size % 2 === 1) {
          expect(resting).toHaveLength(1);
          expect(prevResting).not.toContain(resting[0]);
          restTracker.set(resting[0], (restTracker.get(resting[0]) ?? 0) + 1);
        } else {
          expect(resting).toHaveLength(0);
        }
        prevResting = resting;
      }

      if (size % 2 === 1) {
        for (const id of group.entryIds) {
          expect(restTracker.get(id)).toBe(1);
        }
      }
    }
  });

  it('用例 14：二人同分同净胜局时，按直接胜负关系破平并标记 head_to_head', () => {
    const entries = makeEntries(4);
    const [group] = generateLeagueGroups(entries, 4);

    // 构造 e1 与 e2 同为 2 胜 1 负且净胜局均为 +2，且直接对话中 e2 击败 e1
    // e2 beat e1 4-2 (+2 / -2)
    // e1 beat e3 4-1 (+3), e1 beat e4 4-3 (+1) => e1: 2W 1L, 10-8 (+2)
    // e2 beat e3 4-3 (+1), e2 lost to e4 3-4 (-1) => e2: 2W 1L, 11-9 (+2)
    // e3 beat e4 4-2 => e3: 1W 2L, e4: 1W 2L
    setScore(group.matches, 'e2', 'e1', 4, 2);
    setScore(group.matches, 'e1', 'e3', 4, 1);
    setScore(group.matches, 'e1', 'e4', 4, 3);
    setScore(group.matches, 'e2', 'e3', 4, 3);
    setScore(group.matches, 'e4', 'e2', 4, 3);
    setScore(group.matches, 'e3', 'e4', 4, 2);

    const standings = computeGroupStandings(group, entries);
    expect(standings[0].entryId).toBe('e2');
    expect(standings[1].entryId).toBe('e1');
    expect(standings[0].wins).toBe(2);
    expect(standings[1].wins).toBe(2);
    expect(standings[0].gameDiff).toBe(2);
    expect(standings[1].gameDiff).toBe(2);
    expect(standings[0].tieBreakNote).toBe('head_to_head');
    expect(standings[1].tieBreakNote).toBe('head_to_head');
  });

  it('用例 15：三人同分连环套破平（提取小循环子图，按小循环净胜局差与小循环胜局破平并标记 mini_league_diff）', () => {
    const entries = makeEntries(4);
    const [group] = generateLeagueGroups(entries, 4);

    // 构造 e1, e2, e3 三人连环套，总胜场均为 2，总净胜局差均为 +3：
    // 小循环内：
    //   e1 胜 e2 4-0 (e1 +4, e2 -4)
    //   e2 胜 e3 4-1 (e2 +3, e3 -3)
    //   e3 胜 e1 4-2 (e3 +2, e1 -2)
    // 小循环净胜局：e1 = +2, e2 = -1, e3 = -1
    // 小循环胜局：e1 = 6, e2 = 4, e3 = 5 -> e1 (+2) 第1，e3 (-1, 胜局5) 第2，e2 (-1, 胜局4) 第3
    // 对 e4 战绩补齐使三人总净胜局同为 +3：
    //   e1 胜 e4 4-3 (+1 => 总 +3)
    //   e2 胜 e4 4-0 (+4 => 总 +3)
    //   e3 胜 e4 4-0 (+4 => 总 +3)
    setScore(group.matches, 'e1', 'e2', 4, 0);
    setScore(group.matches, 'e2', 'e3', 4, 1);
    setScore(group.matches, 'e3', 'e1', 4, 2);
    setScore(group.matches, 'e1', 'e4', 4, 3);
    setScore(group.matches, 'e2', 'e4', 4, 0);
    setScore(group.matches, 'e3', 'e4', 4, 0);

    const standings = computeGroupStandings(group, entries);
    expect(standings.map((r) => r.entryId)).toEqual(['e1', 'e3', 'e2', 'e4']);
    expect(standings[0].tieBreakNote).toBe('mini_league_diff');
    expect(standings[1].tieBreakNote).toBe('mini_league_diff');
    expect(standings[2].tieBreakNote).toBe('mini_league_diff');

    // 再验证三者小循环净胜局差互不相同时的纯净胜局差排序（e1: +3, e2: -1, e3: -2）
    const [group2] = generateLeagueGroups(entries, 4);
    // e1 胜 e2 4-0 (+4/-4), e2 胜 e3 4-1 (+3/-3), e3 胜 e1 4-3 (+1/-1)
    // 小循环净胜局：e1 = +3, e2 = -1, e3 = -2
    // 对 e4 补齐使总净胜局同为 +4：e1 胜 e4 4-3 (+1), e2 胜 e4 6-1 (+5), e3 胜 e4 6-0 (+6)
    setScore(group2.matches, 'e1', 'e2', 4, 0);
    setScore(group2.matches, 'e2', 'e3', 4, 1);
    setScore(group2.matches, 'e3', 'e1', 4, 3);
    setScore(group2.matches, 'e1', 'e4', 4, 3);
    setScore(group2.matches, 'e2', 'e4', 6, 1);
    setScore(group2.matches, 'e3', 'e4', 6, 0);

    const standings2 = computeGroupStandings(group2, entries);
    expect(standings2.map((r) => r.entryId)).toEqual(['e1', 'e2', 'e3', 'e4']);
    expect(standings2[0].tieBreakNote).toBe('mini_league_diff');
    expect(standings2[1].tieBreakNote).toBe('mini_league_diff');
    expect(standings2[2].tieBreakNote).toBe('mini_league_diff');
  });

  it('用例 16：三人同分完全对称死锁（稳定兜底并标记 unbroken_cycle）', () => {
    const entries = makeEntries(3);
    const [group] = generateLeagueGroups(entries, 3);

    // e1 胜 e2 4-2, e2 胜 e3 4-2, e3 胜 e1 4-2 -> 完全对称死锁
    setScore(group.matches, 'e1', 'e2', 4, 2);
    setScore(group.matches, 'e2', 'e3', 4, 2);
    setScore(group.matches, 'e3', 'e1', 4, 2);

    const standings = computeGroupStandings(group, entries);
    expect(standings.map((r) => r.entryId)).toEqual(['e1', 'e2', 'e3']);
    expect(standings.every((r) => r.wins === 1 && r.gameDiff === 0)).toBe(true);
    expect(standings.every((r) => r.tieBreakNote === 'unbroken_cycle')).toBe(
      true
    );
  });

  it('selectPromotedEntries 按各组前 topN 晋级并交错排种避免同组前两名首轮相遇', () => {
    // 测试 2 组 × 4 人，各出前 2 名进 4 签
    const entries8 = makeEntries(8, true);
    const groups2 = generateLeagueGroups(entries8, 4);
    expect(groups2).toHaveLength(2);

    // 给每组录入比分确保确定名次
    const groupOf = new Map<string, string>();
    for (const g of groups2) {
      g.entryIds.forEach((id) => groupOf.set(id, g.id));
      const [first, second, third, fourth] = g.entryIds;
      setScore(g.matches, first, second, 4, 1);
      setScore(g.matches, first, third, 4, 1);
      setScore(g.matches, first, fourth, 4, 0);
      setScore(g.matches, second, third, 4, 2);
      setScore(g.matches, second, fourth, 4, 1);
      setScore(g.matches, third, fourth, 4, 2);
    }

    const promoted4 = selectPromotedEntries(groups2, entries8, 2);
    expect(promoted4).toHaveLength(4);
    expect(promoted4.map((e) => e.seed)).toEqual([1, 2, 3, 4]);

    const { matches: ko4 } = generateKnockoutBracket(promoted4, 4);
    const r1Matches4 = ko4.filter((m) => m.roundNumber === 1);
    for (const m of r1Matches4) {
      expect(groupOf.get(m.teamAEntryId!)).not.toBe(
        groupOf.get(m.teamBEntryId!)
      );
    }

    // 测试 3 组 × 3 人，各出前 2 名进 8 签（验证 C1 不与 C2 首轮相遇）
    const entries9 = makeEntries(9, true);
    const groups3: LeagueGroup[] = generateLeagueGroups(entries9, 3);
    expect(groups3).toHaveLength(3);
    const groupOf9 = new Map<string, string>();
    for (const g of groups3) {
      g.entryIds.forEach((id) => groupOf9.set(id, g.id));
      const [first, second, third] = g.entryIds;
      setScore(g.matches, first, second, 4, 1);
      setScore(g.matches, first, third, 4, 0);
      setScore(g.matches, second, third, 4, 2);
    }

    const promoted6 = selectPromotedEntries(groups3, entries9, 2);
    expect(promoted6).toHaveLength(6);
    const { matches: ko8 } = generateKnockoutBracket(promoted6, 8);
    const realR1 = ko8.filter(
      (m) => m.roundNumber === 1 && !m.isByeA && !m.isByeB
    );
    for (const m of realR1) {
      expect(groupOf9.get(m.teamAEntryId!)).not.toBe(
        groupOf9.get(m.teamBEntryId!)
      );
    }
  });
});
