import type {
  BracketSize,
  BracketSlot,
  CheckInStatus,
  Court,
  DoublesMode,
  GameFormat,
  Gender,
  LeagueGroup,
  Match,
  MatchScore,
  MatchSource,
  MatchStatus,
  Player,
  RotationRound,
  TournamentEntry,
  TournamentState,
} from '../types/tournament';

export const STORAGE_KEY = 'tennis-draw-app:v1';

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createDefaultCourts(count: number): Court[] {
  const safeCount = Math.max(1, Math.min(6, Math.floor(count)));
  return Array.from({ length: safeCount }, (_, index) => ({
    id: `court-${index + 1}`,
    name: `${index + 1}号场`,
    currentMatchId: null,
  }));
}

export function createInitialState(): TournamentState {
  return {
    schemaVersion: 1,
    title: '周末网球排表',
    date: getTodayDateString(),
    players: [],
    rotation: {
      config: {
        courtCount: 2,
        gameFormat: 4,
        mode: 'free',
      },
      rounds: [],
    },
    league: {
      matchType: 'singles',
      gameFormat: 4,
      groupSize: 4,
      entries: [],
      groups: [],
    },
    knockout: {
      matchType: 'singles',
      gameFormat: 4,
      bracketSize: 8,
      entries: [],
      round1Slots: [],
      matches: [],
    },
    orderOfPlay: {
      activeSource: 'rotation',
      courts: createDefaultCourts(2),
      manualQueueOrder: [],
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isValidGender(value: unknown): value is Gender {
  return value === 'M' || value === 'F' || value === 'U';
}

function isValidCheckInStatus(value: unknown): value is CheckInStatus {
  return value === 'checked_in' || value === 'late' || value === 'absent';
}

function isValidGameFormat(value: unknown): value is GameFormat {
  return value === '4_fixed' || value === 3 || value === 4 || value === 6;
}

function isValidDoublesMode(value: unknown): value is DoublesMode {
  return value === 'free' || value === 'mixed';
}

function isValidMatchSource(value: unknown): value is MatchSource {
  return value === 'rotation' || value === 'league' || value === 'knockout';
}

function isValidMatchStatus(value: unknown): value is MatchStatus {
  return (
    value === 'pending' ||
    value === 'playing' ||
    value === 'completed' ||
    value === 'bye' ||
    value === 'walkover'
  );
}

function isValidBracketSize(value: unknown): value is BracketSize {
  return value === 4 || value === 8 || value === 16;
}

function isValidGroupSize(value: unknown): value is 3 | 4 | 5 {
  return value === 3 || value === 4 || value === 5;
}

function isValidMatchType(value: unknown): value is 'singles' | 'doubles' {
  return value === 'singles' || value === 'doubles';
}

function isValidPlayer(value: unknown): value is Player {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.length === 0) return false;
  if (typeof value.name !== 'string') return false;
  if (!isValidGender(value.gender)) return false;
  if (!isValidCheckInStatus(value.status)) return false;
  if (typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt)) return false;
  if (
    value.seed !== undefined &&
    (typeof value.seed !== 'number' || !Number.isFinite(value.seed) || value.seed < 1)
  ) {
    return false;
  }
  return true;
}

function isValidEntry(value: unknown): value is TournamentEntry {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.length === 0) return false;
  if (!isStringArray(value.playerIds)) return false;
  if (value.playerIds.length !== 1 && value.playerIds.length !== 2) return false;
  if (value.label !== undefined && typeof value.label !== 'string') return false;
  if (
    value.seed !== undefined &&
    (typeof value.seed !== 'number' || !Number.isFinite(value.seed) || value.seed < 1)
  ) {
    return false;
  }
  return true;
}

function isValidMatchScore(value: unknown): value is MatchScore {
  if (!isRecord(value)) return false;
  if (typeof value.gamesA !== 'number' || !Number.isFinite(value.gamesA)) return false;
  if (typeof value.gamesB !== 'number' || !Number.isFinite(value.gamesB)) return false;
  if (value.winner !== 'A' && value.winner !== 'B' && value.winner !== 'draw') return false;
  if (
    value.tiebreakA !== undefined &&
    (typeof value.tiebreakA !== 'number' || !Number.isFinite(value.tiebreakA))
  ) {
    return false;
  }
  if (
    value.tiebreakB !== undefined &&
    (typeof value.tiebreakB !== 'number' || !Number.isFinite(value.tiebreakB))
  ) {
    return false;
  }
  if (value.walkover !== undefined && typeof value.walkover !== 'boolean') return false;
  return true;
}

function isValidMatch(value: unknown): value is Match {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.length === 0) return false;
  if (!isValidMatchSource(value.source)) return false;
  if (typeof value.roundNumber !== 'number' || !Number.isFinite(value.roundNumber)) return false;
  if (typeof value.orderIndex !== 'number' || !Number.isFinite(value.orderIndex)) return false;
  if (typeof value.label !== 'string') return false;
  if (value.groupId !== undefined && typeof value.groupId !== 'string') return false;
  if (!isStringArray(value.teamAPlayerIds)) return false;
  if (!isStringArray(value.teamBPlayerIds)) return false;
  if (value.teamAEntryId !== undefined && typeof value.teamAEntryId !== 'string') return false;
  if (value.teamBEntryId !== undefined && typeof value.teamBEntryId !== 'string') return false;
  if (value.isByeA !== undefined && typeof value.isByeA !== 'boolean') return false;
  if (value.isByeB !== undefined && typeof value.isByeB !== 'boolean') return false;
  if (value.courtId !== undefined && typeof value.courtId !== 'string') return false;
  if (!isValidMatchStatus(value.status)) return false;
  if (value.score !== undefined && !isValidMatchScore(value.score)) return false;
  if (
    value.startedAt !== undefined &&
    (typeof value.startedAt !== 'number' || !Number.isFinite(value.startedAt))
  ) {
    return false;
  }
  if (
    value.completedAt !== undefined &&
    (typeof value.completedAt !== 'number' || !Number.isFinite(value.completedAt))
  ) {
    return false;
  }
  return true;
}

function isValidRotationRound(value: unknown): value is RotationRound {
  if (!isRecord(value)) return false;
  if (typeof value.roundNumber !== 'number' || !Number.isFinite(value.roundNumber)) return false;
  if (!Array.isArray(value.matches) || !value.matches.every(isValidMatch)) return false;
  if (!isStringArray(value.restingPlayerIds)) return false;
  if (typeof value.conflictScore !== 'number' || !Number.isFinite(value.conflictScore)) {
    return false;
  }
  if (value.warnings !== undefined && !isStringArray(value.warnings)) return false;
  return true;
}

function isValidLeagueGroup(value: unknown): value is LeagueGroup {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.length === 0) return false;
  if (typeof value.name !== 'string') return false;
  if (!isStringArray(value.entryIds)) return false;
  if (!Array.isArray(value.matches) || !value.matches.every(isValidMatch)) return false;
  return true;
}

function isValidBracketSlot(value: unknown): value is BracketSlot {
  if (!isRecord(value)) return false;
  if (typeof value.slotIndex !== 'number' || !Number.isFinite(value.slotIndex)) return false;
  if (typeof value.seedRank !== 'number' || !Number.isFinite(value.seedRank)) return false;
  if (value.entryId !== null && typeof value.entryId !== 'string') return false;
  return true;
}

function isValidCourt(value: unknown): value is Court {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || value.id.length === 0) return false;
  if (typeof value.name !== 'string' || value.name.length === 0) return false;
  if (value.currentMatchId !== null && typeof value.currentMatchId !== 'string') return false;
  return true;
}

export function serializeTournamentState(state: TournamentState): string {
  return JSON.stringify(state, null, 2);
}

export function parseAndValidateTournamentJson(
  raw: string
): { ok: true; state: TournamentState } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'JSON 格式无效，请检查备份文件是否完整' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: '数据结构无效：根节点必须为对象' };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `不支持的数据版本（schemaVersion: ${String(parsed.schemaVersion)}）`,
    };
  }

  if (typeof parsed.title !== 'string' || typeof parsed.date !== 'string') {
    return { ok: false, error: '缺少有效的活动标题或日期字段' };
  }

  if (!Array.isArray(parsed.players) || !parsed.players.every(isValidPlayer)) {
    return { ok: false, error: '选手名单（players）数据结构无效' };
  }

  // Validate rotation
  if (!isRecord(parsed.rotation) || !isRecord(parsed.rotation.config)) {
    return { ok: false, error: '双打乱数表（rotation）结构无效' };
  }
  const rotConfig = parsed.rotation.config;
  if (
    typeof rotConfig.courtCount !== 'number' ||
    !Number.isInteger(rotConfig.courtCount) ||
    rotConfig.courtCount < 1 ||
    rotConfig.courtCount > 6 ||
    !isValidGameFormat(rotConfig.gameFormat) ||
    !isValidDoublesMode(rotConfig.mode)
  ) {
    return { ok: false, error: '双打乱数表配置（rotation.config）字段无效' };
  }
  if (
    !Array.isArray(parsed.rotation.rounds) ||
    !parsed.rotation.rounds.every(isValidRotationRound)
  ) {
    return { ok: false, error: '双打乱数表轮次（rotation.rounds）数据无效' };
  }

  // Validate league
  if (!isRecord(parsed.league)) {
    return { ok: false, error: '小组循环赛（league）结构无效' };
  }
  if (
    !isValidMatchType(parsed.league.matchType) ||
    !isValidGameFormat(parsed.league.gameFormat) ||
    !isValidGroupSize(parsed.league.groupSize)
  ) {
    return { ok: false, error: '小组循环赛配置字段无效' };
  }
  if (
    !Array.isArray(parsed.league.entries) ||
    !parsed.league.entries.every(isValidEntry) ||
    !Array.isArray(parsed.league.groups) ||
    !parsed.league.groups.every(isValidLeagueGroup)
  ) {
    return { ok: false, error: '小组循环赛参赛单元或分组赛程无效' };
  }

  // Validate knockout
  if (!isRecord(parsed.knockout)) {
    return { ok: false, error: '淘汰赛签表（knockout）结构无效' };
  }
  if (
    !isValidMatchType(parsed.knockout.matchType) ||
    !isValidGameFormat(parsed.knockout.gameFormat) ||
    !isValidBracketSize(parsed.knockout.bracketSize)
  ) {
    return { ok: false, error: '淘汰赛配置字段无效' };
  }
  if (
    !Array.isArray(parsed.knockout.entries) ||
    !parsed.knockout.entries.every(isValidEntry) ||
    !Array.isArray(parsed.knockout.round1Slots) ||
    !parsed.knockout.round1Slots.every(isValidBracketSlot) ||
    !Array.isArray(parsed.knockout.matches) ||
    !parsed.knockout.matches.every(isValidMatch)
  ) {
    return { ok: false, error: '淘汰赛签位或对阵数据无效' };
  }

  // Validate orderOfPlay
  if (!isRecord(parsed.orderOfPlay)) {
    return { ok: false, error: '场地调度（orderOfPlay）结构无效' };
  }
  if (
    !isValidMatchSource(parsed.orderOfPlay.activeSource) ||
    !Array.isArray(parsed.orderOfPlay.courts) ||
    parsed.orderOfPlay.courts.length < 1 ||
    parsed.orderOfPlay.courts.length > 6 ||
    !parsed.orderOfPlay.courts.every(isValidCourt) ||
    !isStringArray(parsed.orderOfPlay.manualQueueOrder)
  ) {
    return { ok: false, error: '场地调度配置或场地列表数据无效' };
  }

  return {
    ok: true,
    state: parsed as unknown as TournamentState,
  };
}

export function loadTournamentState(): TournamentState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createInitialState();
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialState();
    }
    const validated = parseAndValidateTournamentJson(raw);
    if (validated.ok) {
      return validated.state;
    }
    return createInitialState();
  } catch {
    return createInitialState();
  }
}

export function saveTournamentState(state: TournamentState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode errors gracefully
  }
}
