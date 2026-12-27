import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Crown,
  GitBranch,
  Grid,
  RefreshCw,
  Settings2,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import {
  computeGroupStandings,
  hasAffectedDownstreamScores,
} from '../algorithms';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ScorePickerModal } from '../components/ScorePickerModal';
import {
  ByeBadge,
  SeedBadge,
  TieBreakBadge,
  WalkoverBadge,
} from '../components/StatusBadge';
import { useI18n } from '../i18n';
import { useTournamentStore } from '../store/useTournamentStore';
import type {
  BracketSize,
  GameFormat,
  Match,
  MatchScore,
  TournamentEntry,
} from '../types/tournament';
import {
  getAllGameFormatOptions,
  getGameFormatShortLabel,
  getKnockoutGameFormatOptions,
} from '../utils/gameFormat';

export interface LeagueTournamentPageProps {
  initialSubTab?: 'league' | 'knockout';
}

function getRoundLabel(bracketSize: BracketSize, roundNumber: number): string {
  const totalRounds = Math.log2(bracketSize);
  const remaining = totalRounds - roundNumber;
  if (remaining === 0) return '决赛';
  if (remaining === 1) return '半决赛';
  if (remaining === 2) return '1/4决赛';
  return '首轮(16强)';
}

function suggestBracketSize(count: number): BracketSize {
  if (count <= 4) return 4;
  if (count <= 8) return 8;
  return 16;
}

export const LeagueTournamentPage: React.FC<LeagueTournamentPageProps> = ({
  initialSubTab = 'league',
}) => {
  const { locale, t } = useI18n();
  const allFormatOptions = useMemo(() => getAllGameFormatOptions(locale), [locale]);
  const koFormatOptions = useMemo(() => getKnockoutGameFormatOptions(locale), [locale]);
  const {
    state,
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
    getPlayerById,
    getEntryDisplayName,
  } = useTournamentStore();

  const [subTab, setSubTab] = useState<'league' | 'knockout'>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  // ===== League State =====
  const [leagueMatchType, setLeagueMatchType] = useState<'singles' | 'doubles'>(
    state.league.matchType
  );
  const [leagueGroupSize, setLeagueGroupSize] = useState<3 | 4 | 5>(
    state.league.groupSize
  );
  const [leagueFormat, setLeagueFormat] = useState<GameFormat>(
    state.league.gameFormat
  );
  const [leagueConfigOpen, setLeagueConfigOpen] = useState(
    state.league.groups.length === 0
  );
  const [leagueError, setLeagueError] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string>(
    state.league.groups[0]?.id ?? ''
  );
  const [editingLeagueMatch, setEditingLeagueMatch] = useState<{
    groupId: string;
    match: Match;
  } | null>(null);
  const [confirmRegenLeague, setConfirmRegenLeague] = useState(false);
  const [confirmClearLeague, setConfirmClearLeague] = useState(false);

  // Promote modal
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [promoteTopN, setPromoteTopN] = useState<number>(2);
  const [promoteBracketSize, setPromoteBracketSize] = useState<BracketSize>(8);
  const [promoteError, setPromoteError] = useState<string | null>(null);

  // ===== Knockout State =====
  const [koMatchType, setKoMatchType] = useState<'singles' | 'doubles'>(
    state.knockout.matchType
  );
  const [koBracketSize, setKoBracketSize] = useState<BracketSize>(
    state.knockout.bracketSize
  );
  const [koFormat, setKoFormat] = useState<GameFormat>(state.knockout.gameFormat);
  const [shuffleUnseeded, setShuffleUnseeded] = useState<boolean>(true);
  const [koConfigOpen, setKoConfigOpen] = useState(
    state.knockout.matches.length === 0
  );
  const [koError, setKoError] = useState<string | null>(null);
  const [activeKoRound, setActiveKoRound] = useState<number>(1);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number | null>(null);
  const [pendingSwap, setPendingSwap] = useState<{
    slotA: number;
    slotB: number;
  } | null>(null);
  const [editingKoMatch, setEditingKoMatch] = useState<Match | null>(null);
  const [confirmRegenKo, setConfirmRegenKo] = useState(false);
  const [confirmClearKo, setConfirmClearKo] = useState(false);

  // Sync activeGroupId when groups change
  useEffect(() => {
    if (state.league.groups.length === 0) {
      setActiveGroupId('');
      setLeagueConfigOpen(true);
    } else if (!state.league.groups.some((g) => g.id === activeGroupId)) {
      setActiveGroupId(state.league.groups[0].id);
    }
  }, [state.league.groups, activeGroupId]);

  // Sync knockout config open & round bounds
  useEffect(() => {
    if (state.knockout.matches.length === 0) {
      setKoConfigOpen(true);
      setActiveKoRound(1);
      setSelectedSlotIndex(null);
    } else {
      const totalRounds = Math.log2(state.knockout.bracketSize);
      if (activeKoRound > totalRounds) {
        setActiveKoRound(1);
      }
    }
  }, [state.knockout.matches.length, state.knockout.bracketSize, activeKoRound]);

  // Entry helper functions
  const getEntryById = (
    entryId: string | undefined | null,
    entries: TournamentEntry[]
  ): TournamentEntry | undefined => {
    if (!entryId) return undefined;
    return entries.find((e) => e.id === entryId);
  };

  const isEntryAbsent = (
    entryId: string | undefined | null,
    entries: TournamentEntry[]
  ): boolean => {
    const entry = getEntryById(entryId, entries);
    if (!entry) return false;
    return entry.playerIds.some((pid) => getPlayerById(pid)?.status === 'absent');
  };

  // ===== League Computed =====
  const activeGroup = useMemo(
    () =>
      state.league.groups.find((g) => g.id === activeGroupId) ??
      state.league.groups[0],
    [state.league.groups, activeGroupId]
  );

  const activeGroupStandings = useMemo(() => {
    if (!activeGroup) return [];
    return computeGroupStandings(activeGroup, state.league.entries);
  }, [activeGroup, state.league.entries]);

  const leagueHasScores = useMemo(
    () =>
      state.league.groups.some((g) =>
        g.matches.some((m) => m.score !== undefined)
      ),
    [state.league.groups]
  );

  const runGenerateLeague = () => {
    setLeagueError(null);
    const res = generateLeague({
      matchType: leagueMatchType,
      gameFormat: leagueFormat,
      groupSize: leagueGroupSize,
    });
    if (!res.ok) {
      setLeagueError(res.error ?? '生成小组循环赛失败');
      return;
    }
    setLeagueConfigOpen(false);
  };

  const handleClickGenerateLeague = () => {
    if (state.league.groups.length > 0 && leagueHasScores) {
      setConfirmRegenLeague(true);
    } else {
      runGenerateLeague();
    }
  };

  const handleOpenPromote = () => {
    const defaultTopN = Math.min(2, state.league.groupSize);
    setPromoteTopN(defaultTopN);
    setPromoteBracketSize(
      suggestBracketSize(state.league.groups.length * defaultTopN)
    );
    setPromoteError(null);
    setPromoteOpen(true);
  };

  const handleConfirmPromote = () => {
    setPromoteError(null);
    const res = promoteLeagueToKnockout(promoteTopN, promoteBracketSize);
    if (!res.ok) {
      setPromoteError(res.error ?? '晋级生成淘汰赛失败');
      return;
    }
    setPromoteOpen(false);
    setKoConfigOpen(false);
    setActiveKoRound(1);
    setSelectedSlotIndex(null);
    setSubTab('knockout');
  };

  // ===== Knockout Computed =====
  const totalKoRounds = Math.log2(state.knockout.bracketSize);

  const koMatchesByRound = useMemo(() => {
    const map = new Map<number, Match[]>();
    for (const m of state.knockout.matches) {
      const list = map.get(m.roundNumber) ?? [];
      list.push(m);
      map.set(m.roundNumber, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.orderIndex - b.orderIndex);
    }
    return map;
  }, [state.knockout.matches]);

  const koHasScores = useMemo(
    () => state.knockout.matches.some((m) => m.score !== undefined),
    [state.knockout.matches]
  );

  const finalMatch = useMemo(() => {
    const list = koMatchesByRound.get(totalKoRounds);
    return list?.[0];
  }, [koMatchesByRound, totalKoRounds]);

  const championEntryId = useMemo(() => {
    if (!finalMatch?.score) return null;
    return finalMatch.score.winner === 'A'
      ? finalMatch.teamAEntryId ?? null
      : finalMatch.teamBEntryId ?? null;
  }, [finalMatch]);

  const runGenerateKnockout = () => {
    setKoError(null);
    const res = generateKnockout({
      matchType: koMatchType,
      gameFormat: koFormat,
      bracketSize: koBracketSize,
      shuffleUnseeded,
    });
    if (!res.ok) {
      setKoError(res.error ?? '生成淘汰赛签表失败');
      return;
    }
    setKoConfigOpen(false);
    setActiveKoRound(1);
    setSelectedSlotIndex(null);
  };

  const handleClickGenerateKo = () => {
    if (state.knockout.matches.length > 0 && koHasScores) {
      setConfirmRegenKo(true);
    } else {
      runGenerateKnockout();
    }
  };

  const getSlotDisplayLabel = (slotIndex: number): string => {
    const slot = state.knockout.round1Slots.find(
      (s) => s.slotIndex === slotIndex
    );
    if (!slot || !slot.entryId) return 'BYE';
    return getEntryDisplayName(slot.entryId, state.knockout.entries);
  };

  const handleSlotTap = (slotIndex: number) => {
    if (activeKoRound !== 1) return;
    if (selectedSlotIndex === null) {
      setSelectedSlotIndex(slotIndex);
      return;
    }
    if (selectedSlotIndex === slotIndex) {
      setSelectedSlotIndex(null);
      return;
    }
    const affected = hasAffectedDownstreamScores(
      state.knockout.matches,
      selectedSlotIndex,
      slotIndex
    );
    if (affected) {
      setPendingSwap({ slotA: selectedSlotIndex, slotB: slotIndex });
    } else {
      swapKnockoutSlots(selectedSlotIndex, slotIndex);
      setSelectedSlotIndex(null);
    }
  };

  const isMatchPlayable = (match: Match): boolean =>
    Boolean(
      match.teamAEntryId &&
        match.teamBEntryId &&
        !match.isByeA &&
        !match.isByeB &&
        match.status !== 'bye'
    );

  const currentRoundMatches = koMatchesByRound.get(activeKoRound) ?? [];
  const nextRoundMatches = koMatchesByRound.get(activeKoRound + 1) ?? [];

  const renderKoSlotRow = (
    match: Match,
    side: 'A' | 'B',
    isRound1: boolean
  ) => {
    const entryId = side === 'A' ? match.teamAEntryId : match.teamBEntryId;
    const isBye = side === 'A' ? Boolean(match.isByeA) : Boolean(match.isByeB);
    const slotIndex =
      isRound1 ? match.orderIndex * 2 + (side === 'A' ? 0 : 1) : -1;
    const slot = isRound1
      ? state.knockout.round1Slots.find((s) => s.slotIndex === slotIndex)
      : undefined;
    const resolvedEntryId = entryId ?? slot?.entryId ?? undefined;
    const entry = getEntryById(resolvedEntryId, state.knockout.entries);
    const absent = isEntryAbsent(resolvedEntryId, state.knockout.entries);
    const isWinner =
      match.score?.winner === side ||
      (match.status === 'bye' && !isBye && Boolean(resolvedEntryId));
    const isSelected = isRound1 && selectedSlotIndex === slotIndex;
    const isSwapCandidate =
      isRound1 && selectedSlotIndex !== null && selectedSlotIndex !== slotIndex;

    const displayName = resolvedEntryId
      ? getEntryDisplayName(resolvedEntryId, state.knockout.entries)
      : null;

    const content = (
      <div className="flex min-w-0 flex-1 items-center gap-1">
        {isRound1 && (
          <span className="w-4 shrink-0 text-[10px] font-bold text-slate-400 tabular-nums">
            {slotIndex + 1}
          </span>
        )}
        {entry?.seed !== undefined && <SeedBadge seed={entry.seed} compact />}
        {isBye || (isRound1 && !resolvedEntryId) ? (
          <ByeBadge compact />
        ) : displayName ? (
          <span
            className={`truncate text-xs font-extrabold ${
              absent
                ? 'line-through text-slate-400'
                : isWinner
                  ? 'text-court-green'
                  : 'text-slate-900'
            }`}
          >
            {displayName}
          </span>
        ) : (
          <span className="truncate text-xs font-semibold text-slate-400">
            待定
          </span>
        )}
      </div>
    );

    const scoreVal =
      match.score !== undefined
        ? side === 'A'
          ? match.score.gamesA
          : match.score.gamesB
        : null;

    if (isRound1) {
      return (
        <button
          type="button"
          onClick={() => handleSlotTap(slotIndex)}
          className={`flex min-h-[44px] w-full items-center justify-between gap-1 px-2 py-1 text-left transition-colors ${
            isSelected
              ? 'bg-amber-100 ring-2 ring-inset ring-amber-500'
              : isSwapCandidate
                ? 'bg-amber-50/50 active:bg-amber-100'
                : isWinner
                  ? 'bg-emerald-50/70'
                  : 'bg-white active:bg-slate-100'
          }`}
        >
          {content}
          {scoreVal !== null && (
            <span
              className={`shrink-0 text-sm font-black tabular-nums ${
                isWinner ? 'text-court-green' : 'text-slate-500'
              }`}
            >
              {scoreVal}
            </span>
          )}
        </button>
      );
    }

    return (
      <div
        className={`flex min-h-[44px] w-full items-center justify-between gap-1 px-2 py-1 ${
          isWinner ? 'bg-emerald-50/70' : 'bg-white'
        }`}
      >
        {content}
        {scoreVal !== null && (
          <span
            className={`shrink-0 text-sm font-black tabular-nums ${
              isWinner ? 'text-court-green' : 'text-slate-500'
            }`}
          >
            {scoreVal}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Top SubTab Switcher */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-slate-300 bg-white p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setSubTab('league')}
          className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl px-2 py-1 transition-colors ${
            subTab === 'league'
              ? 'bg-court-green text-white shadow-sm'
              : 'text-slate-700 active:bg-slate-100'
          }`}
        >
          <span className="flex items-center gap-1 text-sm font-extrabold leading-tight">
            <Grid className="h-4 w-4" />
            {t('tournament.tabLeague')}
          </span>
          <span
            className={`text-[10px] font-bold ${
              subTab === 'league' ? 'text-emerald-100' : 'text-slate-500'
            }`}
          >
            {locale === 'ja' ? 'Round Robin' : '予選リーグ'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('knockout')}
          className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl px-2 py-1 transition-colors ${
            subTab === 'knockout'
              ? 'bg-court-blue text-white shadow-sm'
              : 'text-slate-700 active:bg-slate-100'
          }`}
        >
          <span className="flex items-center gap-1 text-sm font-extrabold leading-tight">
            <GitBranch className="h-4 w-4" />
            {t('tournament.tabKnockout')}
          </span>
          <span
            className={`text-[10px] font-bold ${
              subTab === 'knockout' ? 'text-blue-100' : 'text-slate-500'
            }`}
          >
            {locale === 'ja' ? 'Knockout' : 'トーナメント'}
          </span>
        </button>
      </div>

      {/* ==================== LEAGUE SUB-TAB ==================== */}
      {subTab === 'league' && (
        <div className="space-y-4">
          {/* Compact bar when groups exist */}
          {state.league.groups.length > 0 && !leagueConfigOpen && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-slate-300 bg-white p-3 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-court-green px-2 py-1 text-xs font-extrabold text-white">
                  {state.league.matchType === 'singles'
                    ? t('tournament.singles')
                    : t('tournament.fixedDoubles')}
                </span>
                <div className="flex flex-wrap items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                  {allFormatOptions.map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setLeagueGameFormat(opt.value)}
                      className={`min-h-[44px] rounded-md px-2 text-[11px] font-extrabold ${
                        state.league.gameFormat === opt.value
                          ? 'bg-white text-court-green shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLeagueConfigOpen(true)}
                  className="flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-extrabold text-slate-800 active:bg-slate-200"
                >
                  <Settings2 className="h-4 w-4" />
                  {t('tournament.regroup')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearLeague(true)}
                  aria-label="清空小组循环赛"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 active:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* League Config Panel */}
          {leagueConfigOpen && (
            <section className="rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">
                  小组循环赛设置
                </h2>
                {state.league.groups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLeagueConfigOpen(false)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
                    aria-label="收起设置"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-700">{t('tournament.matchType')}</div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { val: 'singles', label: t('tournament.singles') },
                      { val: 'doubles', label: t('tournament.fixedDoubles') },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setLeagueMatchType(opt.val)}
                      className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold ${
                        leagueMatchType === opt.val
                          ? 'border-court-green bg-court-green text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-700">{t('tournament.groupSize')}</div>
                <div className="grid grid-cols-3 gap-2">
                  {([3, 4, 5] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setLeagueGroupSize(sz)}
                      className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold tabular-nums ${
                        leagueGroupSize === sz
                          ? 'border-court-blue bg-court-blue text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {t('tournament.groupSizeOption', { n: sz })}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-700">{t('tournament.gameFormat')}</div>
                <div className="grid grid-cols-2 gap-2">
                  {allFormatOptions.map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setLeagueFormat(opt.value)}
                      className={`min-h-[48px] rounded-xl border-2 px-2 py-1 text-center ${
                        leagueFormat === opt.value
                          ? 'border-court-green bg-court-green text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{opt.shortLabel}</div>
                      <div
                        className={`text-[10px] font-semibold ${
                          leagueFormat === opt.value ? 'text-lime-200' : 'text-slate-500'
                        }`}
                      >
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {leagueError && (
                <div className="flex items-start gap-2 rounded-xl border-2 border-red-300 bg-red-50 p-3 text-xs font-bold text-red-800">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{leagueError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleClickGenerateLeague}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-court-green px-4 text-sm font-extrabold text-white shadow-md active:bg-court-greenLight"
              >
                <RefreshCw className="h-4 w-4" />
                一键生成小组分组
              </button>
            </section>
          )}

          {/* Group Selector & Content */}
          {state.league.groups.length > 0 && activeGroup && (
            <>
              {/* Group Pills */}
              <div className="flex flex-wrap gap-2">
                {state.league.groups.map((grp) => {
                  const active = grp.id === activeGroup.id;
                  const done = grp.matches.filter((m) => m.score !== undefined).length;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => setActiveGroupId(grp.id)}
                      className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 px-3.5 text-sm font-extrabold transition-colors ${
                        active
                          ? 'border-court-green bg-court-green text-white shadow-sm'
                          : 'border-slate-300 bg-white text-slate-800 active:bg-slate-100'
                      }`}
                    >
                      <span>{grp.name}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {done}/{grp.matches.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Group Standings Table */}
              <section className="overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-sm">
                <div className="flex items-center justify-between bg-slate-900 px-3.5 py-2.5 text-white">
                  <h3 className="text-sm font-extrabold">
                    {activeGroup.name} 实时积分榜
                  </h3>
                  <span className="text-[11px] font-bold text-court-ball">
                    胜场 &gt; 净胜局 &gt; 胜负关系
                  </span>
                </div>

                <table className="w-full table-fixed border-collapse text-left">
                  <thead>
                    <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-extrabold text-slate-700">
                      <th className="w-10 py-2.5 pl-2.5 text-center">名次</th>
                      <th className="py-2.5 px-1.5">参赛者</th>
                      <th className="w-12 py-2.5 px-1 text-center">胜-负</th>
                      <th className="w-14 py-2.5 px-1 text-center">局分</th>
                      <th className="w-12 py-2.5 pr-2.5 text-right">净胜</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {activeGroupStandings.map((row) => {
                      const entry = getEntryById(row.entryId, state.league.entries);
                      const absent = isEntryAbsent(
                        row.entryId,
                        state.league.entries
                      );
                      const isQualified = row.rank <= 2;

                      return (
                        <tr
                          key={row.entryId}
                          className={
                            isQualified
                              ? 'bg-emerald-50/50'
                              : absent
                                ? 'bg-slate-50'
                                : 'bg-white'
                          }
                        >
                          <td className="py-2.5 pl-2.5 text-center tabular-nums">
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold ${
                                row.rank === 1
                                  ? 'bg-court-green text-white'
                                  : row.rank === 2
                                    ? 'bg-emerald-200 text-emerald-950'
                                    : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {row.rank}
                            </span>
                          </td>
                          <td className="py-2.5 px-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-1 min-w-0">
                              {entry?.seed !== undefined && (
                                <SeedBadge seed={entry.seed} compact />
                              )}
                              <span
                                className={`truncate font-extrabold ${
                                  absent
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900'
                                }`}
                              >
                                {getEntryDisplayName(
                                  row.entryId,
                                  state.league.entries
                                )}
                              </span>
                              {row.tieBreakNote && (
                                <TieBreakBadge note={row.tieBreakNote} />
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-1 text-center font-extrabold tabular-nums text-slate-900">
                            {row.wins}-{row.losses}
                          </td>
                          <td className="py-2.5 px-1 text-center font-bold tabular-nums text-slate-700">
                            {row.gamesWon}-{row.gamesLost}
                          </td>
                          <td
                            className={`py-2.5 pr-2.5 text-right font-extrabold tabular-nums ${
                              row.gameDiff > 0
                                ? 'text-emerald-700'
                                : row.gameDiff < 0
                                  ? 'text-red-600'
                                  : 'text-slate-600'
                            }`}
                          >
                            {row.gameDiff > 0 ? `+${row.gameDiff}` : row.gameDiff}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>

              {/* Group Schedule List */}
              <section className="space-y-2.5">
                <h3 className="px-1 text-xs font-extrabold uppercase tracking-wide text-slate-600">
                  {activeGroup.name} 赛程列表（点击右侧录分）
                </h3>

                {activeGroup.matches.map((match) => {
                  const score = match.score;
                  const absentA = isEntryAbsent(
                    match.teamAEntryId,
                    state.league.entries
                  );
                  const absentB = isEntryAbsent(
                    match.teamBEntryId,
                    state.league.entries
                  );
                  const nameA = getEntryDisplayName(
                    match.teamAEntryId,
                    state.league.entries
                  );
                  const nameB = getEntryDisplayName(
                    match.teamBEntryId,
                    state.league.entries
                  );

                  return (
                    <div
                      key={match.id}
                      className="rounded-2xl border-2 border-slate-300 bg-white p-3 shadow-sm"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-extrabold text-white">
                          {match.label}
                        </span>
                        {score?.walkover && <WalkoverBadge compact />}
                      </div>

                      <div className="flex items-stretch gap-2.5">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div
                            className={`flex min-h-[38px] items-center rounded-lg border px-2.5 py-1 ${
                              score?.winner === 'A'
                                ? 'border-emerald-400 bg-emerald-50'
                                : 'border-slate-200 bg-slate-50'
                            }`}
                          >
                            <span
                              className={`truncate text-sm font-extrabold ${
                                absentA
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900'
                              }`}
                            >
                              {nameA}
                            </span>
                          </div>
                          <div
                            className={`flex min-h-[38px] items-center rounded-lg border px-2.5 py-1 ${
                              score?.winner === 'B'
                                ? 'border-blue-400 bg-blue-50'
                                : 'border-slate-200 bg-slate-50'
                            }`}
                          >
                            <span
                              className={`truncate text-sm font-extrabold ${
                                absentB
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900'
                              }`}
                            >
                              {nameB}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setEditingLeagueMatch({
                              groupId: activeGroup.id,
                              match,
                            })
                          }
                          aria-label={`录入 ${match.label} 比分`}
                          className={`flex min-w-[84px] min-h-[82px] shrink-0 flex-col items-center justify-center rounded-xl border-2 px-2 transition-colors ${
                            score
                              ? 'border-slate-900 bg-slate-900 text-white active:bg-slate-800'
                              : 'border-dashed border-court-green bg-emerald-50/70 text-court-green active:bg-emerald-100'
                          }`}
                        >
                          {score ? (
                            <>
                              <span className="text-xl font-black leading-none tabular-nums">
                                {score.walkover
                                  ? score.winner === 'A'
                                    ? 'WO-0'
                                    : '0-WO'
                                  : `${score.gamesA} - ${score.gamesB}`}
                              </span>
                              {score.tiebreakA !== undefined &&
                                score.tiebreakB !== undefined && (
                                  <span className="mt-1 text-[11px] font-bold text-court-ball tabular-nums">
                                    ({score.tiebreakA}-{score.tiebreakB})
                                  </span>
                                )}
                              <span className="mt-1 text-[10px] font-bold text-slate-300">
                                点击修改
                              </span>
                            </>
                          ) : (
                            <span className="text-sm font-extrabold">录分</span>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </section>

              {/* Promote to Knockout CTA */}
              <button
                type="button"
                onClick={handleOpenPromote}
                className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-court-blue px-4 text-sm font-extrabold text-white shadow-md active:opacity-90"
              >
                <Trophy className="h-5 w-5 text-court-ball" />
                一键晋级生成淘汰赛
                <ArrowRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      )}

      {/* ==================== KNOCKOUT SUB-TAB ==================== */}
      {subTab === 'knockout' && (
        <div className="space-y-4">
          {/* Compact bar when bracket exists */}
          {state.knockout.matches.length > 0 && !koConfigOpen && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-slate-300 bg-white p-3 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-court-blue px-2 py-1 text-xs font-extrabold text-white">
                  {state.knockout.matchType === 'singles' ? '单打' : '固定双打'} ·{' '}
                  {state.knockout.bracketSize}签
                </span>
                <div className="flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5">
                  {koFormatOptions.map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setKnockoutGameFormat(opt.value)}
                      className={`min-h-[44px] rounded-md px-2.5 text-xs font-extrabold ${
                        state.knockout.gameFormat === opt.value
                          ? 'bg-white text-court-blue shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {getGameFormatShortLabel(opt.value, locale)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setKoConfigOpen(true)}
                  className="flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-extrabold text-slate-800 active:bg-slate-200"
                >
                  <Settings2 className="h-4 w-4" />
                  重抽签
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearKo(true)}
                  aria-label="清空淘汰赛签表"
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700 active:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Knockout Config Panel */}
          {koConfigOpen && (
            <section className="rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-sm space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-900">
                  淘汰赛签表设置
                </h2>
                {state.knockout.matches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setKoConfigOpen(false)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
                    aria-label="收起签表设置"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-700">项目类型</div>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { val: 'singles', label: '单打' },
                      { val: 'doubles', label: '固定双打' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setKoMatchType(opt.val)}
                      className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold ${
                        koMatchType === opt.val
                          ? 'border-court-blue bg-court-blue text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-700">签表规模</div>
                <div className="grid grid-cols-3 gap-2">
                  {([4, 8, 16] as BracketSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setKoBracketSize(sz)}
                      className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold tabular-nums ${
                        koBracketSize === sz
                          ? 'border-court-blue bg-court-blue text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {sz} 签
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-700">{t('tournament.gameFormat')}</div>
                <div className="grid grid-cols-3 gap-2">
                  {koFormatOptions.map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setKoFormat(opt.value)}
                      className={`min-h-[44px] rounded-xl border-2 text-xs font-extrabold ${
                        koFormat === opt.value
                          ? 'border-court-green bg-court-green text-white'
                          : 'border-slate-300 bg-slate-50 text-slate-800'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-xl border border-slate-300 bg-slate-50 px-3 py-2">
                <span className="text-xs font-extrabold text-slate-800">
                  随机打乱非种子选手签位
                </span>
                <input
                  type="checkbox"
                  checked={shuffleUnseeded}
                  onChange={(e) => setShuffleUnseeded(e.target.checked)}
                  className="h-5 w-5 accent-court-blue"
                />
              </label>

              {koError && (
                <div className="flex items-start gap-2 rounded-xl border-2 border-red-300 bg-red-50 p-3 text-xs font-bold text-red-800">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{koError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleClickGenerateKo}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-court-blue px-4 text-sm font-extrabold text-white shadow-md active:opacity-90"
              >
                <RefreshCw className="h-4 w-4" />
                生成淘汰赛签表
              </button>
            </section>
          )}

          {/* Bracket View */}
          {state.knockout.matches.length > 0 && (
            <>
              {/* Champion Banner */}
              {championEntryId && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-gradient-to-r from-amber-100 to-yellow-50 p-3.5 shadow-sm">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
                      <Crown className="h-6 w-6" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-amber-900">
                        本次淘汰赛冠军
                      </div>
                      <div className="truncate text-base font-black text-slate-950">
                        {getEntryDisplayName(
                          championEntryId,
                          state.knockout.entries
                        )}
                      </div>
                    </div>
                  </div>
                  <Trophy className="h-6 w-6 shrink-0 text-amber-600" />
                </div>
              )}

              {/* Round Switcher Pills */}
              <div className="flex flex-wrap gap-2">
                {Array.from({ length: totalKoRounds }, (_, i) => i + 1).map(
                  (r) => {
                    const active = activeKoRound === r;
                    const rMatches = koMatchesByRound.get(r) ?? [];
                    const done = rMatches.filter(
                      (m) =>
                        m.status === 'completed' ||
                        m.status === 'walkover' ||
                        m.status === 'bye'
                    ).length;

                    return (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setActiveKoRound(r);
                          setSelectedSlotIndex(null);
                        }}
                        className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border-2 px-3 text-xs font-extrabold transition-colors ${
                          active
                            ? 'border-court-blue bg-court-blue text-white shadow-sm'
                            : 'border-slate-300 bg-white text-slate-800 active:bg-slate-100'
                        }`}
                      >
                        <span>
                          {getRoundLabel(state.knockout.bracketSize, r)}
                        </span>
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                            active
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {done}/{rMatches.length}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>

              {/* Round 1 Slot Swap Banner */}
              {activeKoRound === 1 && (
                <div>
                  {selectedSlotIndex !== null ? (
                    <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-amber-500 bg-amber-100 p-3 shadow-sm">
                      <div className="flex items-start gap-2 min-w-0">
                        <ArrowLeftRight className="h-4 w-4 shrink-0 mt-0.5 text-amber-900" />
                        <p className="text-xs font-extrabold text-amber-950 leading-snug">
                          已选签位 #{selectedSlotIndex + 1}（
                          {getSlotDisplayLabel(selectedSlotIndex)}
                          ）— 请点击要互换的另一个签位
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedSlotIndex(null)}
                        className="min-h-[44px] shrink-0 rounded-xl border border-amber-500 bg-white px-3 text-xs font-extrabold text-amber-950"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700">
                      <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-court-blue" />
                      <span>
                        点击任意两个首轮签位可快速互换；点击右侧比分格可录分
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Bracket Cards: Current Round + Next Round Connector */}
              {activeKoRound < totalKoRounds ? (
                <div className="space-y-4">
                  {nextRoundMatches.map((nextMatch, pairIdx) => {
                    const topMatch = currentRoundMatches[pairIdx * 2];
                    const bottomMatch = currentRoundMatches[pairIdx * 2 + 1];
                    if (!topMatch || !bottomMatch) return null;

                    const renderLeftMatchCard = (m: Match) => {
                      const playable = isMatchPlayable(m);
                      return (
                        <div
                          key={m.id}
                          className="overflow-hidden rounded-xl border-2 border-slate-300 bg-white shadow-sm"
                        >
                          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-2 py-1">
                            <span className="text-[10px] font-extrabold text-slate-700 truncate">
                              {m.label}
                            </span>
                            {m.status === 'walkover' && (
                              <WalkoverBadge compact />
                            )}
                          </div>
                          <div className="flex items-stretch">
                            <div className="min-w-0 flex-1 divide-y divide-slate-200">
                              {renderKoSlotRow(m, 'A', activeKoRound === 1)}
                              {renderKoSlotRow(m, 'B', activeKoRound === 1)}
                            </div>

                            {/* Right score tap target */}
                            {m.status === 'bye' ? (
                              <div className="flex w-[48px] shrink-0 flex-col items-center justify-center border-l border-slate-200 bg-amber-50 px-1 text-center">
                                <span className="text-[10px] font-extrabold text-amber-900 leading-tight">
                                  轮空
                                  <br />
                                  晋级
                                </span>
                              </div>
                            ) : playable ? (
                              <button
                                type="button"
                                onClick={() => setEditingKoMatch(m)}
                                aria-label={`录入 ${m.label} 比分`}
                                className={`flex w-[50px] shrink-0 flex-col items-center justify-center border-l-2 px-1 text-center transition-colors ${
                                  m.score
                                    ? 'border-slate-900 bg-slate-900 text-white active:bg-slate-800'
                                    : 'border-court-green/40 bg-emerald-50 text-court-green active:bg-emerald-100'
                                }`}
                              >
                                {m.score ? (
                                  m.score.walkover ? (
                                    <span className="text-[11px] font-black text-purple-200">
                                      WO
                                    </span>
                                  ) : (
                                    <span className="text-xs font-black leading-tight tabular-nums">
                                      {m.score.gamesA}
                                      <br />-<br />
                                      {m.score.gamesB}
                                    </span>
                                  )
                                ) : (
                                  <span className="text-xs font-extrabold leading-tight">
                                    录分
                                  </span>
                                )}
                              </button>
                            ) : (
                              <div className="flex w-[48px] shrink-0 items-center justify-center border-l border-slate-200 bg-slate-50 px-1 text-[10px] font-bold text-slate-400">
                                待定
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    };

                    const nextPlayable = isMatchPlayable(nextMatch);
                    const nextAbsentA = isEntryAbsent(
                      nextMatch.teamAEntryId,
                      state.knockout.entries
                    );
                    const nextAbsentB = isEntryAbsent(
                      nextMatch.teamBEntryId,
                      state.knockout.entries
                    );

                    return (
                      <div
                        key={nextMatch.id}
                        className="flex items-stretch w-full"
                      >
                        {/* Left column: 2 current round matches */}
                        <div className="min-w-0 flex-1 space-y-2.5">
                          {renderLeftMatchCard(topMatch)}
                          {renderLeftMatchCard(bottomMatch)}
                        </div>

                        {/* Middle connector SVG */}
                        <div
                          className="w-4 shrink-0 self-stretch py-6"
                          aria-hidden="true"
                        >
                          <svg
                            className="h-full w-full"
                            viewBox="0 0 16 100"
                            preserveAspectRatio="none"
                          >
                            <path
                              d="M 0 18 H 8 V 82 H 0 M 8 50 H 16"
                              fill="none"
                              stroke="#64748b"
                              strokeWidth="2.5"
                              vectorEffect="non-scaling-stroke"
                            />
                          </svg>
                        </div>

                        {/* Right column: next round card */}
                        <div className="flex w-[118px] shrink-0 items-center">
                          <button
                            type="button"
                            onClick={() => {
                              if (nextPlayable) {
                                setEditingKoMatch(nextMatch);
                              } else {
                                setActiveKoRound(activeKoRound + 1);
                                setSelectedSlotIndex(null);
                              }
                            }}
                            className="w-full overflow-hidden rounded-xl border-2 border-court-blue/50 bg-white text-left shadow-sm active:bg-blue-50"
                          >
                            <div className="flex items-center justify-between bg-court-blue px-2 py-1 text-white">
                              <span className="truncate text-[10px] font-extrabold">
                                {getRoundLabel(
                                  state.knockout.bracketSize,
                                  activeKoRound + 1
                                )}
                              </span>
                              {nextMatch.score && (
                                <span className="text-[10px] font-black text-court-ball tabular-nums">
                                  {nextMatch.score.walkover
                                    ? 'WO'
                                    : `${nextMatch.score.gamesA}-${nextMatch.score.gamesB}`}
                                </span>
                              )}
                            </div>

                            <div className="divide-y divide-slate-200">
                              <div className="flex min-h-[38px] items-center px-2 py-1">
                                <span
                                  className={`truncate text-[11px] font-extrabold ${
                                    nextMatch.teamAEntryId
                                      ? nextAbsentA
                                        ? 'line-through text-slate-400'
                                        : nextMatch.score?.winner === 'A'
                                          ? 'text-court-green'
                                          : 'text-slate-900'
                                      : 'text-slate-400 font-semibold'
                                  }`}
                                >
                                  {nextMatch.isByeA ? (
                                    'BYE'
                                  ) : nextMatch.teamAEntryId ? (
                                    getEntryDisplayName(
                                      nextMatch.teamAEntryId,
                                      state.knockout.entries
                                    )
                                  ) : (
                                    '胜者待定'
                                  )}
                                </span>
                              </div>
                              <div className="flex min-h-[38px] items-center px-2 py-1">
                                <span
                                  className={`truncate text-[11px] font-extrabold ${
                                    nextMatch.teamBEntryId
                                      ? nextAbsentB
                                        ? 'line-through text-slate-400'
                                        : nextMatch.score?.winner === 'B'
                                          ? 'text-court-green'
                                          : 'text-slate-900'
                                      : 'text-slate-400 font-semibold'
                                  }`}
                                >
                                  {nextMatch.isByeB ? (
                                    'BYE'
                                  ) : nextMatch.teamBEntryId ? (
                                    getEntryDisplayName(
                                      nextMatch.teamBEntryId,
                                      state.knockout.entries
                                    )
                                  ) : (
                                    '胜者待定'
                                  )}
                                </span>
                              </div>
                            </div>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Final Round Prominent Card */
                finalMatch && (
                  <section className="overflow-hidden rounded-2xl border-2 border-court-blue bg-white shadow-md">
                    <div className="flex items-center justify-between bg-court-blue px-4 py-3 text-white">
                      <div className="flex items-center gap-2">
                        <Trophy className="h-5 w-5 text-court-ball" />
                        <span className="text-base font-extrabold">
                          {finalMatch.label || '决赛'}
                        </span>
                      </div>
                      {finalMatch.status === 'walkover' && (
                        <WalkoverBadge compact />
                      )}
                    </div>

                    <div className="p-4 space-y-3">
                      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border-2 border-slate-300">
                        {renderKoSlotRow(finalMatch, 'A', false)}
                        {renderKoSlotRow(finalMatch, 'B', false)}
                      </div>

                      {finalMatch.score && (
                        <div className="rounded-xl bg-slate-900 py-2.5 text-center text-white">
                          <div className="text-xs font-bold text-slate-300">
                            决赛比分
                          </div>
                          <div className="mt-0.5 text-2xl font-black tabular-nums">
                            {finalMatch.score.walkover
                              ? finalMatch.score.winner === 'A'
                                ? '左方 WO 胜'
                                : '右方 WO 胜'
                              : `${finalMatch.score.gamesA} - ${finalMatch.score.gamesB}`}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!isMatchPlayable(finalMatch)}
                        onClick={() => setEditingKoMatch(finalMatch)}
                        className={`min-h-[48px] w-full rounded-xl text-sm font-extrabold text-white shadow-sm ${
                          isMatchPlayable(finalMatch)
                            ? 'bg-court-green active:bg-court-greenLight'
                            : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {isMatchPlayable(finalMatch)
                          ? finalMatch.score
                            ? '修改决赛比分'
                            : '录入决赛比分'
                          : '等待半决赛决出双方'}
                      </button>
                    </div>
                  </section>
                )
              )}
            </>
          )}
        </div>
      )}

      {/* ==================== MODALS & DIALOGS ==================== */}

      {/* League Score Picker */}
      <ScorePickerModal
        open={editingLeagueMatch !== null}
        title={editingLeagueMatch ? editingLeagueMatch.match.label : ''}
        teamALabel={
          editingLeagueMatch
            ? getEntryDisplayName(
                editingLeagueMatch.match.teamAEntryId,
                state.league.entries
              )
            : ''
        }
        teamBLabel={
          editingLeagueMatch
            ? getEntryDisplayName(
                editingLeagueMatch.match.teamBEntryId,
                state.league.entries
              )
            : ''
        }
        gameFormat={state.league.gameFormat}
        initialScore={editingLeagueMatch?.match.score}
        allowWalkover
        allowDraw={true}
        onSave={(score: MatchScore) => {
          if (editingLeagueMatch) {
            setLeagueMatchScore(
              editingLeagueMatch.groupId,
              editingLeagueMatch.match.id,
              score
            );
          }
          setEditingLeagueMatch(null);
        }}
        onClear={() => {
          if (editingLeagueMatch) {
            setLeagueMatchScore(
              editingLeagueMatch.groupId,
              editingLeagueMatch.match.id,
              undefined
            );
          }
        }}
        onClose={() => setEditingLeagueMatch(null)}
      />

      {/* Knockout Score Picker */}
      <ScorePickerModal
        open={editingKoMatch !== null}
        title={editingKoMatch ? editingKoMatch.label : ''}
        teamALabel={
          editingKoMatch
            ? getEntryDisplayName(
                editingKoMatch.teamAEntryId,
                state.knockout.entries
              )
            : ''
        }
        teamBLabel={
          editingKoMatch
            ? getEntryDisplayName(
                editingKoMatch.teamBEntryId,
                state.knockout.entries
              )
            : ''
        }
        gameFormat={state.knockout.gameFormat}
        initialScore={editingKoMatch?.score}
        allowWalkover
        allowDraw={false}
        onSave={(score: MatchScore) => {
          if (editingKoMatch) {
            setKnockoutMatchScore(editingKoMatch.id, score);
          }
          setEditingKoMatch(null);
        }}
        onClear={() => {
          if (editingKoMatch) {
            setKnockoutMatchScore(editingKoMatch.id, undefined);
          }
        }}
        onClose={() => setEditingKoMatch(null)}
      />

      {/* Promote League to Knockout Modal */}
      {promoteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="晋级生成淘汰赛"
          onClick={() => setPromoteOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border-t-2 sm:border-2 border-slate-300 bg-white p-4 shadow-2xl pb-safe space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                小组赛晋级生成淘汰赛
              </h3>
              <button
                type="button"
                onClick={() => setPromoteOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700"
                aria-label="关闭晋级弹窗"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-extrabold text-slate-700">
                每组晋级名额
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      setPromoteTopN(n);
                      setPromoteBracketSize(
                        suggestBracketSize(state.league.groups.length * n)
                      );
                    }}
                    className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold ${
                      promoteTopN === n
                        ? 'border-court-green bg-court-green text-white'
                        : 'border-slate-300 bg-slate-50 text-slate-800'
                    }`}
                  >
                    前 {n} 名
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-extrabold text-slate-700">
                目标淘汰赛签位
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([4, 8, 16] as BracketSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPromoteBracketSize(sz)}
                    className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold tabular-nums ${
                      promoteBracketSize === sz
                        ? 'border-court-blue bg-court-blue text-white'
                        : 'border-slate-300 bg-slate-50 text-slate-800'
                    }`}
                  >
                    {sz} 签
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-bold text-slate-700 space-y-1">
              <div>
                预计晋级席位：{state.league.groups.length} 组 × 前 {promoteTopN} 名 ={' '}
                <strong className="text-slate-900">
                  {Math.min(
                    state.league.entries.length,
                    state.league.groups.length * promoteTopN
                  )}
                </strong>{' '}
                席位
              </div>
              <div>
                签表规模：{promoteBracketSize} 签（不足签位自动分配高种子 BYE）
              </div>
              {koHasScores && (
                <div className="text-amber-800">
                  注意：当前已有淘汰赛比分记录，晋级后将覆盖原有签表。
                </div>
              )}
            </div>

            {promoteError && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs font-bold text-red-800">
                {promoteError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPromoteOpen(false)}
                className="min-h-[48px] rounded-xl border-2 border-slate-300 bg-slate-100 text-sm font-bold text-slate-800"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmPromote}
                className="min-h-[48px] rounded-xl bg-court-blue text-sm font-extrabold text-white"
              >
                确认生成淘汰赛
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmations */}
      <ConfirmDialog
        open={pendingSwap !== null}
        title="互换签位将清除受影响比分"
        description="这两个签位所在的比赛或后续晋级轮次已有比分记录。确认互换后，受影响场次的比分与晋级状态将被重置。"
        confirmLabel="确认互换"
        danger
        onConfirm={() => {
          if (pendingSwap) {
            swapKnockoutSlots(pendingSwap.slotA, pendingSwap.slotB);
          }
          setPendingSwap(null);
          setSelectedSlotIndex(null);
        }}
        onCancel={() => {
          setPendingSwap(null);
          setSelectedSlotIndex(null);
        }}
      />

      <ConfirmDialog
        open={confirmRegenLeague}
        title="重新生成小组循环赛？"
        description="当前小组赛已有已录入的比分，重新分组将覆盖所有小组赛程与积分。"
        confirmLabel="确认重新分组"
        danger
        onConfirm={() => {
          setConfirmRegenLeague(false);
          runGenerateLeague();
        }}
        onCancel={() => setConfirmRegenLeague(false)}
      />

      <ConfirmDialog
        open={confirmClearLeague}
        title="清空小组循环赛？"
        description="将清空全部小组分组、积分与赛程（选手名单不受影响）。"
        confirmLabel="确认清空"
        danger
        onConfirm={() => {
          clearLeague();
          setConfirmClearLeague(false);
        }}
        onCancel={() => setConfirmClearLeague(false)}
      />

      <ConfirmDialog
        open={confirmRegenKo}
        title="重新生成淘汰赛签表？"
        description="当前淘汰赛已有已录入的比分，重新生成将覆盖现有签表与晋级记录。"
        confirmLabel="确认重新生成"
        danger
        onConfirm={() => {
          setConfirmRegenKo(false);
          runGenerateKnockout();
        }}
        onCancel={() => setConfirmRegenKo(false)}
      />

      <ConfirmDialog
        open={confirmClearKo}
        title="清空淘汰赛签表？"
        description="将清空当前淘汰赛签表与比分（选手名单不受影响）。"
        confirmLabel="确认清空"
        danger
        onConfirm={() => {
          clearKnockout();
          setSelectedSlotIndex(null);
          setConfirmClearKo(false);
        }}
        onCancel={() => setConfirmClearKo(false)}
      />
    </div>
  );
};
