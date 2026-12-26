import { describe, expect, it } from 'vitest';
import type { TournamentEntry } from '../types/tournament';
import {
  applyKnockoutMatchScore,
  generateKnockoutBracket,
  generateSeedOrder,
  hasAffectedDownstreamScores,
  swapRound1Slots,
} from './knockout';

function makeEntries(count: number, seededCount = count): TournamentEntry[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `e${idx + 1}`,
    playerIds: [`p${idx + 1}`],
    label: `选手${idx + 1}`,
    ...(idx < seededCount ? { seed: idx + 1 } : {}),
  }));
}

describe('knockout - 淘汰赛签表、BYE 分配、签位互换与比分级联', () => {
  it('generateSeedOrder(4|8|16) 精确匹配标准网球递归折叠序列', () => {
    expect(generateSeedOrder(4)).toEqual([1, 4, 3, 2]);
    expect(generateSeedOrder(8)).toEqual([1, 8, 5, 4, 3, 6, 7, 2]);
    expect(generateSeedOrder(16)).toEqual([
      1, 16, 9, 8, 5, 12, 13, 4, 3, 14, 11, 6, 7, 10, 15, 2,
    ]);
  });

  it('人数不合法时抛出清晰中文错误', () => {
    expect(() => generateKnockoutBracket(makeEntries(1), 4)).toThrow(
      /至少需要 2/
    );
    expect(() => generateKnockoutBracket(makeEntries(9), 8)).toThrow(/超过/);
  });

  it('用例 9：7 人 8 签淘汰赛（1 个 BYE 分配给 seedRank=8 对位 1 号种子并自动晋级第 2 轮）', () => {
    const entries = makeEntries(7, 4);
    const { round1Slots, matches } = generateKnockoutBracket(entries, 8);

    expect(round1Slots).toHaveLength(8);
    const byeSlots = round1Slots.filter((s) => s.entryId === null);
    expect(byeSlots).toHaveLength(1);
    expect(byeSlots[0].seedRank).toBe(8);
    expect(byeSlots[0].slotIndex).toBe(1);

    // 首轮第 1 场：e1（1号种子）vs BYE，标记 bye 并自动晋级到第 2 轮第 1 场 teamA
    const r1m1 = matches.find((m) => m.roundNumber === 1 && m.orderIndex === 0)!;
    expect(r1m1.teamAEntryId).toBe('e1');
    expect(r1m1.isByeB).toBe(true);
    expect(r1m1.status).toBe('bye');

    const r2m1 = matches.find((m) => m.roundNumber === 2 && m.orderIndex === 0)!;
    expect(r2m1.teamAEntryId).toBe('e1');
    expect(r2m1.teamAPlayerIds).toEqual(['p1']);
    expect(r2m1.teamBEntryId).toBeUndefined();

    // 其余 3 场首轮均为 pending 实名对决
    const otherR1 = matches.filter(
      (m) => m.roundNumber === 1 && m.orderIndex !== 0
    );
    expect(otherR1).toHaveLength(3);
    expect(otherR1.every((m) => m.status === 'pending')).toBe(true);
  });

  it('用例 10：5 人 8 签（1/2/3 号种子轮空）与 12 人 16 签（1/2/3/4 号种子轮空）', () => {
    // 5 人 8 签
    const entries5 = makeEntries(5, 4);
    const draw5 = generateKnockoutBracket(entries5, 8);
    const byeRanks5 = draw5.round1Slots
      .filter((s) => s.entryId === null)
      .map((s) => s.seedRank)
      .sort((a, b) => a - b);
    expect(byeRanks5).toEqual([6, 7, 8]);

    // 检查 1/2/3 号种子均已自动晋级第 2 轮
    const r2Matches5 = draw5.matches.filter((m) => m.roundNumber === 2);
    const advanced5 = r2Matches5
      .flatMap((m) => [m.teamAEntryId, m.teamBEntryId])
      .filter(Boolean)
      .sort();
    expect(advanced5).toEqual(['e1', 'e2', 'e3']);

    // 首轮仅 1 场非 BYE 比赛（seed 5 vs seed 4）
    const activeR1_5 = draw5.matches.filter(
      (m) => m.roundNumber === 1 && m.status === 'pending'
    );
    expect(activeR1_5).toHaveLength(1);
    expect([activeR1_5[0].teamAEntryId, activeR1_5[0].teamBEntryId].sort()).toEqual([
      'e4',
      'e5',
    ]);

    // 12 人 16 签
    const entries12 = makeEntries(12, 4);
    const draw12 = generateKnockoutBracket(entries12, 16);
    const byeRanks12 = draw12.round1Slots
      .filter((s) => s.entryId === null)
      .map((s) => s.seedRank)
      .sort((a, b) => a - b);
    expect(byeRanks12).toEqual([13, 14, 15, 16]);

    const r2Matches12 = draw12.matches.filter((m) => m.roundNumber === 2);
    const advanced12 = r2Matches12
      .flatMap((m) => [m.teamAEntryId, m.teamBEntryId])
      .filter(Boolean)
      .sort();
    expect(advanced12).toEqual(['e1', 'e2', 'e3', 'e4']);
  });

  it('用例 11：4 签生成与首轮签位互换（重算 BYE 晋级并清空受影响分支旧比分）', () => {
    // 3 人 4 签：slot0=e1(seed1), slot1=BYE(seed4), slot2=e3(seed3), slot3=e2(seed2)
    const entries = makeEntries(3, 3);
    const draw = generateKnockoutBracket(entries, 4);

    // 先录入 R1M2（e3 vs e2）比分，让 e2 晋级决赛，并录入决赛比分
    const r1m2 = draw.matches.find((m) => m.roundNumber === 1 && m.orderIndex === 1)!;
    const finalMatch = draw.matches.find((m) => m.roundNumber === 2 && m.orderIndex === 0)!;

    let matches = applyKnockoutMatchScore(draw.matches, entries, r1m2.id, {
      gamesA: 2,
      gamesB: 4,
      winner: 'B',
    });
    matches = applyKnockoutMatchScore(matches, entries, finalMatch.id, {
      gamesA: 4,
      gamesB: 3,
      winner: 'A',
    });

    // 检查 hasAffectedDownstreamScores：互换 slot 1（BYE）与 slot 2（e3）影响决赛与 R1M2
    expect(hasAffectedDownstreamScores(matches, 1, 2)).toBe(true);
    expect(hasAffectedDownstreamScores(matches, 0, 0)).toBe(false);

    // 互换 slot 1 (BYE) 与 slot 2 (e3) -> R1M1 变为 e1 vs e3 (pending), R1M2 变为 BYE vs e2 (bye -> e2 自动进决赛)
    const swapped = swapRound1Slots(draw.round1Slots, matches, entries, 1, 2);
    expect(swapped.round1Slots[1].entryId).toBe('e3');
    expect(swapped.round1Slots[2].entryId).toBeNull();
    // 槽位自身的 seedRank 不变
    expect(swapped.round1Slots[1].seedRank).toBe(4);
    expect(swapped.round1Slots[2].seedRank).toBe(3);

    const newR1M1 = swapped.matches.find((m) => m.roundNumber === 1 && m.orderIndex === 0)!;
    const newR1M2 = swapped.matches.find((m) => m.roundNumber === 1 && m.orderIndex === 1)!;
    const newFinal = swapped.matches.find((m) => m.roundNumber === 2 && m.orderIndex === 0)!;

    expect(newR1M1.status).toBe('pending');
    expect(newR1M1.teamAEntryId).toBe('e1');
    expect(newR1M1.teamBEntryId).toBe('e3');

    expect(newR1M2.status).toBe('bye');
    expect(newR1M2.isByeA).toBe(true);
    expect(newR1M2.teamBEntryId).toBe('e2');
    expect(newR1M2.score).toBeUndefined();

    // 决赛旧比分清空，teamA 置空，teamB 由新的 R1M2 BYE 自动晋级为 e2
    expect(newFinal.score).toBeUndefined();
    expect(newFinal.status).toBe('pending');
    expect(newFinal.teamAEntryId).toBeUndefined();
    expect(newFinal.teamBEntryId).toBe('e2');
  });

  it('用例 12：淘汰赛胜者晋级与比分改判级联清除下游失效占位与比分', () => {
    const entries = makeEntries(8, 8);
    const draw = generateKnockoutBracket(entries, 8);

    // R1: m1(e1 vs e8), m2(e5 vs e4), m3(e3 vs e6), m4(e7 vs e2)
    let matches = applyKnockoutMatchScore(draw.matches, entries, 'ko-r1-m1', {
      gamesA: 4,
      gamesB: 1,
      winner: 'A', // e1 胜
    });
    matches = applyKnockoutMatchScore(matches, entries, 'ko-r1-m2', {
      gamesA: 2,
      gamesB: 4,
      winner: 'B', // e4 胜
    });
    matches = applyKnockoutMatchScore(matches, entries, 'ko-r1-m3', {
      gamesA: 4,
      gamesB: 2,
      winner: 'A', // e3 胜
    });
    matches = applyKnockoutMatchScore(matches, entries, 'ko-r1-m4', {
      gamesA: 1,
      gamesB: 4,
      winner: 'B', // e2 胜
    });

    // 半决赛：sf1(e1 vs e4) e1 胜；sf2(e3 vs e2) e2 胜
    matches = applyKnockoutMatchScore(matches, entries, 'ko-r2-m1', {
      gamesA: 4,
      gamesB: 2,
      winner: 'A', // e1 进决赛
    });
    matches = applyKnockoutMatchScore(matches, entries, 'ko-r2-m2', {
      gamesA: 3,
      gamesB: 4,
      winner: 'B', // e2 进决赛
    });

    // 决赛：e1 胜 e2
    matches = applyKnockoutMatchScore(matches, entries, 'ko-r3-m1', {
      gamesA: 4,
      gamesB: 3,
      winner: 'A',
    });

    // 1) 修改 ko-r1-m1 比分但胜者不变（仍是 A / e1）-> 下游半决赛与决赛比分应保留！
    const sameWinnerMatches = applyKnockoutMatchScore(
      matches,
      entries,
      'ko-r1-m1',
      { gamesA: 4, gamesB: 0, winner: 'A' }
    );
    expect(sameWinnerMatches.find((m) => m.id === 'ko-r2-m1')!.score).toBeDefined();
    expect(sameWinnerMatches.find((m) => m.id === 'ko-r3-m1')!.score).toBeDefined();

    // 2) 改判 ko-r1-m1 胜者易主（改为 B / e8 胜）-> 递归清除 sf1 与 final 的旧比分及 final 的 teamA 占位，但保留未受影响的 sf2 与 final 的 teamB (e2)！
    const flippedMatches = applyKnockoutMatchScore(
      sameWinnerMatches,
      entries,
      'ko-r1-m1',
      { gamesA: 2, gamesB: 4, winner: 'B' }
    );

    const sf1 = flippedMatches.find((m) => m.id === 'ko-r2-m1')!;
    const sf2 = flippedMatches.find((m) => m.id === 'ko-r2-m2')!;
    const finalM = flippedMatches.find((m) => m.id === 'ko-r3-m1')!;

    expect(sf1.teamAEntryId).toBe('e8');
    expect(sf1.teamBEntryId).toBe('e4');
    expect(sf1.score).toBeUndefined();
    expect(sf1.status).toBe('pending');

    expect(finalM.teamAEntryId).toBeUndefined();
    expect(finalM.teamAPlayerIds).toEqual([]);
    expect(finalM.teamBEntryId).toBe('e2');
    expect(finalM.score).toBeUndefined();
    expect(finalM.status).toBe('pending');

    // 下半区半决赛完全不受影响
    expect(sf2.score).toBeDefined();
    expect(sf2.status).toBe('completed');

    // 3) 清空 ko-r1-m4 比分 -> 清空 sf2 的 teamB 与 sf2 比分以及 final 的 teamB
    const clearedMatches = applyKnockoutMatchScore(
      flippedMatches,
      entries,
      'ko-r1-m4',
      undefined
    );
    const sf2After = clearedMatches.find((m) => m.id === 'ko-r2-m2')!;
    const finalAfter = clearedMatches.find((m) => m.id === 'ko-r3-m1')!;
    expect(sf2After.teamAEntryId).toBe('e3');
    expect(sf2After.teamBEntryId).toBeUndefined();
    expect(sf2After.score).toBeUndefined();
    expect(finalAfter.teamBEntryId).toBeUndefined();
  });
});
