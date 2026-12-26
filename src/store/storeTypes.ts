import type {
  BracketSize,
  DoublesRotationConfig,
  GameFormat,
  Gender,
  MatchScore,
  MatchSource,
  ParsedPlayerInput,
  Player,
  TournamentEntry,
  TournamentState,
} from '../types/tournament';

export interface ActionResult {
  ok: boolean;
  error?: string;
  warnings?: string[];
  matchId?: string;
}

export interface TournamentContextValue {
  state: TournamentState;
  setMeta: (title: string, date: string) => void;

  // Players
  addPlayer: (input: { name: string; gender?: Gender; seed?: number }) => void;
  batchAddPlayers: (inputs: ParsedPlayerInput[]) => void;
  updatePlayer: (
    id: string,
    patch: Partial<Pick<Player, 'name' | 'gender' | 'seed' | 'status'>>
  ) => void;
  cyclePlayerStatus: (id: string) => void;
  removePlayer: (id: string) => void;

  // Doubles Rotation
  updateRotationConfig: (patch: Partial<DoublesRotationConfig>) => void;
  generateNextRotationRound: () => ActionResult;
  generateRotationRoundsBatch: (totalRounds: number) => ActionResult;
  regenerateRemainingRotationRounds: (
    keepUpToRound: number,
    targetTotalRounds: number
  ) => ActionResult;
  deleteLastRotationRound: () => void;
  clearRotationRounds: () => void;
  setRotationMatchScore: (
    roundNumber: number,
    matchId: string,
    score: MatchScore | undefined
  ) => void;

  // League (Round Robin)
  generateLeague: (options: {
    matchType: 'singles' | 'doubles';
    gameFormat: GameFormat;
    groupSize: 3 | 4 | 5;
    customEntries?: TournamentEntry[];
  }) => ActionResult;
  setLeagueGameFormat: (format: GameFormat) => void;
  setLeagueMatchScore: (
    groupId: string,
    matchId: string,
    score: MatchScore | undefined
  ) => void;
  promoteLeagueToKnockout: (
    topNPerGroup: number,
    bracketSize: BracketSize
  ) => ActionResult;
  clearLeague: () => void;

  // Knockout
  generateKnockout: (options: {
    matchType: 'singles' | 'doubles';
    gameFormat: GameFormat;
    bracketSize: BracketSize;
    customEntries?: TournamentEntry[];
    shuffleUnseeded?: boolean;
  }) => ActionResult;
  setKnockoutGameFormat: (format: GameFormat) => void;
  swapKnockoutSlots: (slotIndexA: number, slotIndexB: number) => void;
  setKnockoutMatchScore: (matchId: string, score: MatchScore | undefined) => void;
  clearKnockout: () => void;

  // Order of Play
  setOrderOfPlaySource: (source: MatchSource) => void;
  setCourtCount: (count: number) => void;
  assignMatchToCourt: (courtId: string, matchId: string) => ActionResult;
  pushNextMatchToCourt: (courtId: string) => ActionResult;
  releaseCourt: (courtId: string) => void;
  completeCourtMatch: (courtId: string, score: MatchScore) => void;
  reorderQueue: (matchIds: string[]) => void;

  // Data Management
  exportJsonString: () => string;
  importJsonString: (raw: string) => ActionResult;
  resetSchedulesOnly: () => void;
  resetAll: () => void;

  // Lookup Helpers
  getPlayerById: (id: string) => Player | undefined;
  getEntryDisplayName: (entryId: string | undefined, entries: TournamentEntry[]) => string;
}
