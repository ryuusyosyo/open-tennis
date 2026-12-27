import { describe, expect, it } from 'vitest';
import { generateQuickDrawSchedule } from './quickDraw';

describe('quickDraw - 编号极速乱数表（免录名单批量生成）', () => {
  it('15人 双打 3片场 12轮：场次均衡、无连休、每轮无重复编号', () => {
    const start = performance.now();
    const result = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 15,
      courtCount: 3,
      roundCount: 12,
      shuffleSeed: 0,
    });
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(300);
    expect(result.effectiveCourts).toBe(3);
    expect(result.rounds).toHaveLength(12);
    expect(result.maxPlayed - result.minPlayed).toBeLessThanOrEqual(1);
    expect(result.maxConsecutiveRest).toBeLessThanOrEqual(1);

    // 15人 3片场每轮上场 12 人、轮空 3 人；12 轮共 144 人次 -> 9人打10场，6人打9场
    expect(result.minPlayed).toBe(9);
    expect(result.maxPlayed).toBe(10);

    for (const round of result.rounds) {
      expect(round.matches).toHaveLength(3);
      expect(round.restingNumbers).toHaveLength(3);
      const seen = new Set<number>();
      for (const m of round.matches) {
        expect(m.teamA).toHaveLength(2);
        expect(m.teamB).toHaveLength(2);
        for (const n of [...m.teamA, ...m.teamB]) {
          expect(n).toBeGreaterThanOrEqual(1);
          expect(n).toBeLessThanOrEqual(15);
          expect(seen.has(n)).toBe(false);
          seen.add(n);
        }
      }
      for (const r of round.restingNumbers) {
        expect(seen.has(r)).toBe(false);
        seen.add(r);
      }
      expect(seen.size).toBe(15);
    }
  });

  it('15人 双打 3片场 15轮：每人恰好出场 12 场、轮空 3 轮，且不连休', () => {
    const result = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 15,
      courtCount: 3,
      roundCount: 15,
    });

    expect(result.minPlayed).toBe(12);
    expect(result.maxPlayed).toBe(12);
    expect(result.maxConsecutiveRest).toBe(1);
  });

  it('单打模式：7人 3片场 7轮（精确求解），每人打6轮休1轮、无连休、两两最多交手1次', () => {
    const result = generateQuickDrawSchedule({
      matchType: 'singles',
      playerCount: 7,
      courtCount: 3,
      roundCount: 7,
    });

    expect(result.effectiveCourts).toBe(3);
    expect(result.rounds).toHaveLength(7);
    expect(result.minPlayed).toBe(6);
    expect(result.maxPlayed).toBe(6);
    expect(result.maxConsecutiveRest).toBe(1);

    const oppCount = new Map<string, number>();
    for (const round of result.rounds) {
      expect(round.matches).toHaveLength(3);
      expect(round.restingNumbers).toHaveLength(1);
      for (const m of round.matches) {
        const key = `${m.teamA[0]}-${m.teamB[0]}`;
        oppCount.set(key, (oppCount.get(key) ?? 0) + 1);
      }
    }
    for (const count of oppCount.values()) {
      expect(count).toBeLessThanOrEqual(1);
    }
  });

  it('单打模式多场地：15人 5片场 10轮（启发式 2-opt 求解），场次差 <= 1 且无连休', () => {
    const result = generateQuickDrawSchedule({
      matchType: 'singles',
      playerCount: 15,
      courtCount: 5,
      roundCount: 10,
    });

    expect(result.effectiveCourts).toBe(5);
    expect(result.rounds).toHaveLength(10);
    expect(result.maxPlayed - result.minPlayed).toBeLessThanOrEqual(1);
    expect(result.maxConsecutiveRest).toBeLessThanOrEqual(1);
  });

  it('场地数超过人数上限时自动收敛，换一批（shuffleSeed）产生不同合法排阵', () => {
    const r1 = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 9,
      courtCount: 4, // 9人最多 2 片双打场
      roundCount: 6,
      shuffleSeed: 0,
    });
    expect(r1.effectiveCourts).toBe(2);

    const r2 = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 9,
      courtCount: 4,
      roundCount: 6,
      shuffleSeed: 7,
    });
    expect(r2.effectiveCourts).toBe(2);
    expect(r2.maxPlayed - r2.minPlayed).toBeLessThanOrEqual(1);
    expect(JSON.stringify(r1.rounds[0])).not.toBe(JSON.stringify(r2.rounds[0]));
  });

  it('24人 双打 5片场 10轮：选手1均匀轮转多片场地，搭档零重复、对手均衡', () => {
    const result = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 24,
      courtCount: 5,
      roundCount: 10,
      shuffleSeed: 0,
    });

    expect(result.effectiveCourts).toBe(5);
    expect(result.maxPlayed - result.minPlayed).toBeLessThanOrEqual(1);
    expect(result.maxConsecutiveRest).toBeLessThanOrEqual(1);
    // 24人打10轮，任意两人最多搭档 1 次（全程无重复搭档）
    expect(result.maxPartnerCount).toBe(1);
    // 任意两人最多交手 <= 2 次
    expect(result.maxOpponentCount).toBeLessThanOrEqual(2);
    // 场地均衡轮转：检查 1 号选手不再粘死在 1 号场
    const player1Courts = new Set<number>();
    for (const r of result.rounds) {
      for (const m of r.matches) {
        if ([...m.teamA, ...m.teamB].includes(1)) {
          player1Courts.add(m.courtNumber);
        }
      }
    }
    expect(player1Courts.size).toBeGreaterThanOrEqual(4);
    expect(result.maxCourtSpread).toBeLessThanOrEqual(2);
  });

  it('15人 双打 3片场 12轮：场地均衡轮转且搭档最多重复 1 次', () => {
    const result = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 15,
      courtCount: 3,
      roundCount: 12,
    });

    const player1Courts = new Set<number>();
    for (const r of result.rounds) {
      for (const m of r.matches) {
        if ([...m.teamA, ...m.teamB].includes(1)) {
          player1Courts.add(m.courtNumber);
        }
      }
    }
    expect(player1Courts.size).toBe(3);
    expect(result.maxPartnerCount).toBeLessThanOrEqual(2);
    expect(result.maxCourtSpread).toBeLessThanOrEqual(2);
  });

  it('24人 双打 6片场 8轮：满开 6 面场零轮空、搭档不重复且场地轮转均衡', () => {
    const result = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 24,
      courtCount: 6,
      roundCount: 8,
    });

    expect(result.effectiveCourts).toBe(6);
    expect(result.minPlayed).toBe(8);
    expect(result.maxPlayed).toBe(8);
    expect(result.maxPartnerCount).toBe(1);
    expect(result.rounds.every((r) => r.restingNumbers.length === 0)).toBe(true);
    expect(result.maxCourtSpread).toBeLessThanOrEqual(2);
  });

  it('5人 双打 1片场 10轮 & 15轮：第二圈（R6~R10）与第一圈（R1~R5）不重复，15轮充分覆盖不同对阵', () => {
    const result10 = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 5,
      courtCount: 1,
      roundCount: 10,
      shuffleSeed: 0,
    });

    expect(result10.minPlayed).toBe(8);
    expect(result10.maxPlayed).toBe(8);
    expect(result10.maxConsecutiveRest).toBe(1);
    expect(result10.maxPartnerCount).toBe(2);

    const keyOf = (m: { teamA: number[]; teamB: number[] }) => {
      const a = `${m.teamA[0]}-${m.teamA[1]}`;
      const b = `${m.teamB[0]}-${m.teamB[1]}`;
      return a < b ? `${a}|${b}` : `${b}|${a}`;
    };

    const firstCycleKeys = result10.rounds.slice(0, 5).map((r) => keyOf(r.matches[0]));
    const secondCycleKeys = result10.rounds.slice(5, 10).map((r) => keyOf(r.matches[0]));

    // R6~R10 不得与 R1~R5 序列一致，且 10 轮中绝大部分对阵完全不重复（>= 9 种不同对阵）
    expect(secondCycleKeys).not.toEqual(firstCycleKeys);
    const unique10 = new Set([...firstCycleKeys, ...secondCycleKeys]);
    expect(unique10.size).toBeGreaterThanOrEqual(9);

    // 15 轮在保持每 5 轮搭档严格均衡的前提下应覆盖 >= 12 种不同对阵（与 TennisBear 同级）
    const result15 = generateQuickDrawSchedule({
      matchType: 'doubles',
      playerCount: 5,
      courtCount: 1,
      roundCount: 15,
      shuffleSeed: 0,
    });
    const unique15 = new Set(result15.rounds.map((r) => keyOf(r.matches[0])));
    expect(unique15.size).toBeGreaterThanOrEqual(12);
    expect(result15.minPlayed).toBe(12);
    expect(result15.maxPlayed).toBe(12);
    expect(result15.maxConsecutiveRest).toBe(1);
  });

  it('非法人数或轮数参数抛出清晰中文错误', () => {
    expect(() =>
      generateQuickDrawSchedule({
        matchType: 'doubles',
        playerCount: 3,
        courtCount: 1,
        roundCount: 5,
      })
    ).toThrow(/至少需要 4 人/);

    expect(() =>
      generateQuickDrawSchedule({
        matchType: 'singles',
        playerCount: 1,
        courtCount: 1,
        roundCount: 5,
      })
    ).toThrow(/至少需要 2 人/);
  });
});
