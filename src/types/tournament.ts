export type Gender = 'M' | 'F' | 'U';
export type CheckInStatus = 'checked_in' | 'late' | 'absent';
export type GameFormat = '4_fixed' | 3 | 4 | 6;
export type DoublesMode = 'free' | 'mixed';
export type MatchSource = 'rotation' | 'league' | 'knockout';
export type MatchStatus = 'pending' | 'playing' | 'completed' | 'bye' | 'walkover';
export type BracketSize = 4 | 8 | 16;
export type TabKey = 'quickDraw' | 'players' | 'rotation' | 'tournament' | 'orderOfPlay';

/** 选手实体 */
export interface Player {
  id: string;
  name: string;
  gender: Gender;
  seed?: number;
  status: CheckInStatus;
  createdAt: number;
}

/** 批量导入解析结果 */
export interface ParsedPlayerInput {
  name: string;
  gender: Gender;
  seed?: number;
}

/** 正式赛制参赛单元（支持单打 1 人或固定双打组合 2 人） */
export interface TournamentEntry {
  id: string;
  playerIds: [string] | [string, string];
  label?: string;
  seed?: number;
}

/** 比分模型 */
export interface MatchScore {
  gamesA: number;
  gamesB: number;
  tiebreakA?: number;
  tiebreakB?: number;
  winner: 'A' | 'B' | 'draw';
  walkover?: boolean;
}

/** 通用比赛场次模型 */
export interface Match {
  id: string;
  source: MatchSource;
  roundNumber: number;
  orderIndex: number;
  label: string;
  groupId?: string;
  teamAPlayerIds: string[];
  teamBPlayerIds: string[];
  teamAEntryId?: string;
  teamBEntryId?: string;
  isByeA?: boolean;
  isByeB?: boolean;
  courtId?: string;
  status: MatchStatus;
  score?: MatchScore;
  startedAt?: number;
  completedAt?: number;
}

/** 双打乱数表配置 */
export interface DoublesRotationConfig {
  courtCount: number; // 1 ~ 6
  gameFormat: GameFormat;
  mode: DoublesMode; // 'free' | 'mixed'
}

/** 双打乱数表单轮结果 */
export interface RotationRound {
  roundNumber: number;
  matches: Match[];
  restingPlayerIds: string[];
  conflictScore: number;
  warnings?: string[];
}

/** 双打乱数表状态 */
export interface DoublesRotationState {
  config: DoublesRotationConfig;
  rounds: RotationRound[];
}

/** 双打乱数表个人实时战绩 */
export interface PlayerRotationStat {
  playerId: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gamesWon: number;
  gamesLost: number;
  gameDiff: number;
  winRate: number;
}

/** 编号极速乱数表（免录名单·批量生成紧凑对战表） */
export type QuickDrawMatchType = 'singles' | 'doubles';

export interface QuickDrawConfig {
  matchType: QuickDrawMatchType;
  playerCount: number; // 单打 2~24，双打 4~24
  courtCount: number; // 1~6
  roundCount: number; // 1~24
  shuffleSeed?: number; // 0 为自然顺号，>0 用于“换一批”
}

export interface QuickDrawMatch {
  courtNumber: number; // 1-based
  teamA: number[]; // 单打 [1]，双打 [1, 2]
  teamB: number[]; // 单打 [3]，双打 [3, 4]
}

export interface QuickDrawRound {
  roundNumber: number; // 1-based
  matches: QuickDrawMatch[];
  restingNumbers: number[]; // 升序排列的轮空编号
}

export interface QuickDrawPlayerSummary {
  number: number;
  played: number;
  rested: number;
}

export interface QuickDrawResult {
  config: Required<QuickDrawConfig>;
  effectiveCourts: number;
  rounds: QuickDrawRound[];
  playerSummaries: QuickDrawPlayerSummary[];
  minPlayed: number;
  maxPlayed: number;
  maxConsecutiveRest: number;
  /** 任意两人最多同队搭档次数（双打有效，单打为 0） */
  maxPartnerCount: number;
  /** 任意两人最多隔网交手次数 */
  maxOpponentCount: number;
  /** 每名选手在各片场地出场次数最大极差 */
  maxCourtSpread: number;
}

/** 小组循环赛小组 */
export interface LeagueGroup {
  id: string;
  name: string;
  entryIds: string[];
  matches: Match[];
}

/** 小组循环赛积分榜行 */
export interface LeagueStandingRow {
  entryId: string;
  rank: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gamesWon: number;
  gamesLost: number;
  gameDiff: number;
  tieBreakNote?: 'head_to_head' | 'mini_league_diff' | 'unbroken_cycle';
}

/** 小组循环赛状态 */
export interface LeagueState {
  matchType: 'singles' | 'doubles';
  gameFormat: GameFormat;
  groupSize: 3 | 4 | 5;
  entries: TournamentEntry[];
  groups: LeagueGroup[];
}

/** 淘汰赛首轮签位 */
export interface BracketSlot {
  slotIndex: number; // 0 .. bracketSize - 1
  seedRank: number; // 1 .. bracketSize
  entryId: string | null; // null 表示 BYE
}

/** 淘汰赛状态 */
export interface KnockoutState {
  matchType: 'singles' | 'doubles';
  gameFormat: GameFormat;
  bracketSize: BracketSize;
  entries: TournamentEntry[];
  round1Slots: BracketSlot[];
  matches: Match[];
}

/** 场地实体 */
export interface Court {
  id: string;
  name: string;
  currentMatchId: string | null;
}

/** 待命队列中每场比赛的可用性状态 */
export interface QueueItemAvailability {
  match: Match;
  ready: boolean;
  busyPlayerIds: string[];
}

/** 场地调度状态 */
export interface OrderOfPlayState {
  activeSource: MatchSource;
  courts: Court[];
  manualQueueOrder: string[];
}

/** 顶层持久化状态 */
export interface TournamentState {
  schemaVersion: 1;
  title: string;
  date: string;
  players: Player[];
  rotation: DoublesRotationState;
  league: LeagueState;
  knockout: KnockoutState;
  orderOfPlay: OrderOfPlayState;
}
