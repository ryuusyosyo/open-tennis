import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { computeRotationStandings } from '../algorithms';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { RosterRotationPosterModal } from '../components/RosterRotationPosterModal';
import { ScorePickerModal } from '../components/ScorePickerModal';
import { GenderBadge } from '../components/StatusBadge';
import { useI18n } from '../i18n';
import { useTournamentStore } from '../store/useTournamentStore';
import type { Match, MatchScore } from '../types/tournament';
import {
  getAllGameFormatOptions,
  getGameFormatShortLabel,
} from '../utils/gameFormat';

type RotationSubTab = 'rounds' | 'standings';

const ROSTER_ROUND_PRESETS = [4, 6, 8, 10, 12];

interface EditingMatchTarget {
  roundNumber: number;
  match: Match;
}

export const DoublesRotationPage: React.FC = () => {
  const { locale, t } = useI18n();
  const formatOptions = useMemo(() => getAllGameFormatOptions(locale), [locale]);
  const {
    state,
    updateRotationConfig,
    generateNextRotationRound,
    generateRotationRoundsBatch,
    regenerateRemainingRotationRounds,
    deleteLastRotationRound,
    clearRotationRounds,
    setRotationMatchScore,
    getPlayerById,
  } = useTournamentStore();

  const { config, rounds } = state.rotation;
  const [subTab, setSubTab] = useState<RotationSubTab>('rounds');
  const [targetRounds, setTargetRounds] = useState<number>(() =>
    rounds.length > 0 ? rounds.length : 8
  );
  const [roundInput, setRoundInput] = useState<string>(() =>
    String(rounds.length > 0 ? rounds.length : 8)
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [expandedRounds, setExpandedRounds] = useState<number[]>(() =>
    rounds.length > 0 ? [rounds[0].roundNumber] : []
  );
  const [editingTarget, setEditingTarget] = useState<EditingMatchTarget | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmUndoOpen, setConfirmUndoOpen] = useState(false);
  const [confirmRegenerateAllOpen, setConfirmRegenerateAllOpen] = useState(false);

  // 自动推断当前进行到第几轮（有比分或正在场地进行的最高轮次）
  const activeCourtMatchIds = useMemo(
    () =>
      new Set(
        state.orderOfPlay.courts
          .map((c) => c.currentMatchId)
          .filter((id): id is string => id !== null)
      ),
    [state.orderOfPlay.courts]
  );

  const detectedCurrentRound = useMemo(() => {
    let highest = 0;
    for (const r of rounds) {
      const touched = r.matches.some(
        (m) =>
          m.score !== undefined ||
          m.status === 'playing' ||
          m.status === 'completed' ||
          activeCourtMatchIds.has(m.id)
      );
      if (touched && r.roundNumber > highest) {
        highest = r.roundNumber;
      }
    }
    return highest;
  }, [rounds, activeCourtMatchIds]);

  const [keepUpToRound, setKeepUpToRound] = useState<number>(detectedCurrentRound);

  useEffect(() => {
    setKeepUpToRound((prev) => {
      if (rounds.length === 0) return 0;
      if (detectedCurrentRound > prev) return detectedCurrentRound;
      if (prev > rounds.length) return rounds.length;
      return prev;
    });
  }, [detectedCurrentRound, rounds.length]);

  const activePlayerStats = useMemo(() => {
    let checkedIn = 0;
    let late = 0;
    let males = 0;
    let females = 0;
    for (const p of state.players) {
      if (p.status === 'checked_in') checkedIn++;
      else if (p.status === 'late') late++;
      if (p.status !== 'absent') {
        if (p.gender === 'M') males++;
        else if (p.gender === 'F') females++;
      }
    }
    return {
      checkedIn,
      late,
      eligible: checkedIn + late,
      males,
      females,
    };
  }, [state.players]);

  // 检测下一未开打轮次的排阵人员是否与当前已签到名单不一致（早退或迟到签到）
  const rosterDiffSummary = useMemo(() => {
    if (rounds.length === 0) return null;
    const nextRound = rounds.find((r) => r.roundNumber === keepUpToRound + 1);
    if (!nextRound) return null;

    const scheduledIds = new Set<string>([
      ...nextRound.matches.flatMap((m) => [...m.teamAPlayerIds, ...m.teamBPlayerIds]),
      ...nextRound.restingPlayerIds,
    ]);
    const checkedInIds = new Set(
      state.players.filter((p) => p.status === 'checked_in').map((p) => p.id)
    );

    const addedCount = Array.from(checkedInIds).filter((id) => !scheduledIds.has(id)).length;
    const removedCount = Array.from(scheduledIds).filter((id) => !checkedInIds.has(id)).length;

    if (addedCount === 0 && removedCount === 0) return null;
    return { addedCount, removedCount };
  }, [rounds, keepUpToRound, state.players]);

  const standings = useMemo(
    () => computeRotationStandings(state.players, rounds),
    [state.players, rounds]
  );

  const orderedRounds = useMemo(
    () => [...rounds].sort((a, b) => a.roundNumber - b.roundNumber),
    [rounds]
  );

  const lastRound = rounds.length > 0 ? rounds[rounds.length - 1] : null;
  const hasAnyScore = useMemo(
    () => rounds.some((r) => r.matches.some((m) => m.score !== undefined)),
    [rounds]
  );

  const toggleRoundExpanded = (roundNumber: number) => {
    setExpandedRounds((prev) =>
      prev.includes(roundNumber)
        ? prev.filter((r) => r !== roundNumber)
        : [...prev, roundNumber]
    );
  };

  const setSafeTargetRounds = (val: number) => {
    const clamped = Math.max(1, Math.min(24, Math.floor(val)));
    setTargetRounds(clamped);
    setRoundInput(String(clamped));
    return clamped;
  };

  const handleRoundInputChange = (raw: string) => {
    setErrorMsg(null);
    const digitsOnly = raw.replace(/[^\d]/g, '').slice(0, 2);
    setRoundInput(digitsOnly);
    if (digitsOnly === '') return;
    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 24) {
      setTargetRounds(parsed);
    }
  };

  const commitRoundInput = (): number => {
    const parsed = Number.parseInt(roundInput, 10);
    const clamped = Number.isNaN(parsed)
      ? targetRounds
      : Math.max(1, Math.min(24, parsed));
    return setSafeTargetRounds(clamped);
  };

  const executeBatchGenerate = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const total = commitRoundInput();
    const res = generateRotationRoundsBatch(total);
    if (!res.ok) {
      setErrorMsg(res.error ?? '生成对战表失败，请检查已签到选手人数');
      return;
    }
    setKeepUpToRound(0);
    setExpandedRounds([1]);
    setSubTab('rounds');
    setInfoMsg(
      t('rotation.batchGeneratedInfo', {
        players: activePlayerStats.checkedIn,
        rounds: total,
      })
    );
  };

  const handleBatchGenerateClick = () => {
    if (rounds.length > 0 && hasAnyScore) {
      setConfirmRegenerateAllOpen(true);
      return;
    }
    executeBatchGenerate();
  };

  const handleRegenerateRemaining = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const committedTotal = commitRoundInput();
    const effectiveTotal = Math.max(committedTotal, keepUpToRound + 1);
    if (effectiveTotal > 24) {
      setErrorMsg('总轮数已达到 24 轮上限，请先调小保留轮数');
      return;
    }
    if (effectiveTotal !== committedTotal) {
      setSafeTargetRounds(effectiveTotal);
    }
    const res = regenerateRemainingRotationRounds(keepUpToRound, effectiveTotal);
    if (!res.ok) {
      setErrorMsg(res.error ?? '重排剩余轮次失败，请检查已签到选手人数');
      return;
    }
    const startRound = keepUpToRound + 1;
    setExpandedRounds([startRound]);
    setSubTab('rounds');
    setInfoMsg(
      keepUpToRound > 0
        ? t('rotation.midRegeneratedInfo', {
            keep: keepUpToRound,
            players: activePlayerStats.checkedIn,
            start: startRound,
            end: effectiveTotal,
          })
        : t('rotation.midRegeneratedAllInfo', {
            players: activePlayerStats.checkedIn,
            end: effectiveTotal,
          })
    );
  };

  const handleAppendOneRound = () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const res = generateNextRotationRound();
    if (!res.ok) {
      setErrorMsg(res.error ?? '追加轮次失败，请检查已签到选手人数');
      return;
    }
    const nextNum = rounds.length + 1;
    setSafeTargetRounds(nextNum);
    setExpandedRounds((prev) => (prev.includes(nextNum) ? prev : [...prev, nextNum]));
    setSubTab('rounds');
  };

  const handleUndoLastRound = () => {
    if (!lastRound) return;
    const hasScores = lastRound.matches.some((m) => m.score !== undefined);
    if (hasScores) {
      setConfirmUndoOpen(true);
    } else {
      deleteLastRotationRound();
    }
  };

  const formatTeamLabel = (playerIds: string[]) =>
    playerIds
      .map((id) => getPlayerById(id)?.name ?? '未知选手')
      .join(' / ');

  const renderPlayerRow = (playerId: string) => {
    const player = getPlayerById(playerId);
    const isAbsent = player?.status === 'absent';
    return (
      <div key={playerId} className="flex items-center gap-1.5 min-w-0">
        <span
          className={`truncate text-sm font-extrabold ${
            isAbsent ? 'line-through text-slate-400' : 'text-slate-900'
          }`}
        >
          {player?.name ?? '未知选手'}
        </span>
        {player && player.gender !== 'U' && (
          <GenderBadge gender={player.gender} compact />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3.5 px-3 pt-3 pb-6">
      {/* Config Card */}
      <section className="rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-court-green text-white">
              <Shuffle className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-base font-extrabold text-slate-900">
                {t('rotation.title')}
              </h1>
              <p className="text-xs font-semibold text-slate-500">
                {t('rotation.subtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Mode toggle */}
        <div className="space-y-1.5">
          <div className="text-xs font-extrabold text-slate-700">{t('rotation.modeLabel')}</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'free', label: t('rotation.modeFree') },
                { value: 'mixed', label: t('rotation.modeMixed') },
              ] as const
            ).map((opt) => {
              const active = config.mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateRotationConfig({ mode: opt.value })}
                  className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold transition-colors ${
                    active
                      ? 'border-court-green bg-court-green text-white shadow-sm'
                      : 'border-slate-300 bg-slate-50 text-slate-800 active:bg-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Court count & Game format */}
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <div className="text-xs font-extrabold text-slate-700">{t('rotation.courtLabel')}</div>
            <div className="grid grid-cols-6 gap-1.5">
              {[1, 2, 3, 4, 5, 6].map((count) => {
                const active = config.courtCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => updateRotationConfig({ courtCount: count })}
                    className={`min-h-[44px] rounded-xl border-2 text-xs font-extrabold tabular-nums transition-colors ${
                      active
                        ? 'border-court-blue bg-court-blue text-white shadow-sm'
                        : 'border-slate-300 bg-slate-50 text-slate-800 active:bg-slate-200'
                    }`}
                  >
                    {t('common.courtCountUnit', { n: count })}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-extrabold text-slate-700">{t('rotation.formatLabel')}</div>
            <div className="grid grid-cols-2 gap-2">
              {formatOptions.map((opt) => {
                const active = config.gameFormat === opt.value;
                return (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => updateRotationConfig({ gameFormat: opt.value })}
                    className={`min-h-[48px] rounded-xl border-2 px-2 py-1.5 text-center transition-colors ${
                      active
                        ? 'border-court-green bg-court-green text-white shadow-sm'
                        : 'border-slate-300 bg-slate-50 text-slate-800 active:bg-slate-200'
                    }`}
                  >
                    <div className="text-xs font-extrabold leading-tight">
                      {opt.shortLabel}
                    </div>
                    <div
                      className={`mt-0.5 text-[10px] font-semibold leading-tight ${
                        active ? 'text-lime-200' : 'text-slate-500'
                      }`}
                    >
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 指定生成轮数 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700">{t('rotation.roundCountLabel')}</span>
              <span className="text-[11px] font-bold text-slate-500">{t('rotation.roundRangeHint')}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="减少名单排表轮数"
                disabled={targetRounds <= 1}
                onClick={() => setSafeTargetRounds(targetRounds - 1)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-50 text-slate-900 disabled:opacity-40 active:bg-slate-200"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label="名单排表总轮数"
                value={roundInput}
                onChange={(e) => handleRoundInputChange(e.target.value)}
                onBlur={commitRoundInput}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRoundInput();
                }}
                className="h-11 min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white text-center text-base font-black text-slate-900 tabular-nums focus:border-court-green focus:outline-none"
              />
              <button
                type="button"
                aria-label="增加名单排表轮数"
                disabled={targetRounds >= 24}
                onClick={() => setSafeTargetRounds(targetRounds + 1)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-50 text-slate-900 disabled:opacity-40 active:bg-slate-200"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {ROSTER_ROUND_PRESETS.map((r) => {
                const active = targetRounds === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSafeTargetRounds(r)}
                    className={`min-h-[38px] rounded-lg border text-xs font-extrabold tabular-nums ${
                      active
                        ? 'border-court-green bg-emerald-50 text-court-green'
                        : 'border-slate-300 bg-slate-50 text-slate-700 active:bg-slate-200'
                    }`}
                  >
                    {t('common.roundCountUnit', { n: r })}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Eligible player status hint */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">
          <div className="flex items-center gap-1.5">
            <Users className="h-4 w-4 text-court-green" />
            <span>
              <strong className="text-court-green">
                {t('rotation.checkedInHint', { n: activePlayerStats.checkedIn })}
              </strong>
              {activePlayerStats.late > 0 && (
                <span className="text-amber-700">
                  {t('rotation.lateHint', { n: activePlayerStats.late })}
                </span>
              )}
            </span>
          </div>
          {config.mode === 'mixed' && (
            <span className="text-slate-600">
              {t('players.genderStats', {
                m: activePlayerStats.males,
                f: activePlayerStats.females,
              })}
            </span>
          )}
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border-2 border-red-300 bg-red-50 p-3 text-xs font-bold text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && !errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-court-green" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* Primary CTA */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleBatchGenerateClick}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-court-green px-3 text-sm font-extrabold text-white shadow-sm active:bg-court-greenLight"
          >
            <Sparkles className="h-4 w-4" />
            {rounds.length > 0
              ? t('rotation.regenerateBatch', { n: targetRounds })
              : t('rotation.generateBatch', { n: targetRounds })}
          </button>
          {rounds.length > 0 && (
            <button
              type="button"
              onClick={() => setPosterOpen(true)}
              className="flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-court-ball px-3.5 text-xs font-black text-slate-950 shadow-sm active:bg-lime-300"
            >
              <ImageIcon className="h-4 w-4" />
              {t('rotation.exportImgBtn')}
            </button>
          )}
        </div>

        {/* 迟到/早退：保留前 K 轮，从下一轮起按最新签到名单重排 */}
        {rounds.length > 0 && (
          <div
            className={`rounded-xl border-2 p-3 space-y-2.5 ${
              rosterDiffSummary
                ? 'border-amber-400 bg-amber-50'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">
                {t('rotation.midTitle')}
              </span>
              {rosterDiffSummary && (
                <span className="rounded-md bg-amber-200 px-1.5 py-0.5 text-[10px] font-black text-amber-950">
                  {t('rotation.midChangedBadge')}
                </span>
              )}
            </div>
            <p className="text-[11px] font-semibold text-slate-600 leading-relaxed">
              {rosterDiffSummary
                ? t('rotation.midChangedDesc', {
                    added: rosterDiffSummary.addedCount,
                    removed: rosterDiffSummary.removedCount,
                    n: activePlayerStats.checkedIn,
                  })
                : t('rotation.midDefaultDesc')}
            </p>
            <div className="flex items-center gap-2">
              <label className="shrink-0 text-xs font-bold text-slate-700" htmlFor="keep-round-select">
                {t('rotation.midKeepLabel')}
              </label>
              <select
                id="keep-round-select"
                aria-label="保留前几轮"
                value={keepUpToRound}
                onChange={(e) => setKeepUpToRound(Number(e.target.value))}
                className="min-h-[44px] min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white px-2.5 text-xs font-extrabold text-slate-900"
              >
                <option value={0}>{t('rotation.midKeepNone')}</option>
                {orderedRounds.map((r) => (
                  <option key={r.roundNumber} value={r.roundNumber}>
                    {t('rotation.midKeepRound', { n: r.roundNumber })}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleRegenerateRemaining}
              className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-court-blue px-3 text-xs font-extrabold text-white shadow-sm active:opacity-90"
            >
              <RefreshCw className="h-4 w-4" />
              {t('rotation.midRegenerateBtn', {
                start: keepUpToRound + 1,
                end: Math.max(targetRounds, keepUpToRound + 1),
              })}
            </button>
          </div>
        )}

        {/* Append / Undo / Clear controls */}
        {rounds.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleAppendOneRound}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border-2 border-slate-300 bg-white px-2 text-xs font-extrabold text-slate-800 active:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('rotation.appendOne')}
            </button>
            <button
              type="button"
              onClick={handleUndoLastRound}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border-2 border-slate-300 bg-white px-2 text-xs font-extrabold text-slate-800 active:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t('rotation.undoLast')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="flex min-h-[44px] items-center justify-center gap-1 rounded-xl border-2 border-red-200 bg-red-50 px-2 text-xs font-extrabold text-red-700 active:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('rotation.clearRounds')}
            </button>
          </div>
        )}
      </section>

      {/* Secondary View Switcher */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border-2 border-slate-300 bg-white p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setSubTab('rounds')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold transition-colors ${
            subTab === 'rounds'
              ? 'bg-court-green text-white shadow-sm'
              : 'text-slate-700 active:bg-slate-100'
          }`}
        >
          <Shuffle className="h-4 w-4" />
          {t('rotation.tabRounds', { n: rounds.length })}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('standings')}
          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold transition-colors ${
            subTab === 'standings'
              ? 'bg-court-blue text-white shadow-sm'
              : 'text-slate-700 active:bg-slate-100'
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          {t('rotation.tabStandings')}
        </button>
      </div>

      {/* SubTab 1: Rounds Accordion */}
      {subTab === 'rounds' && (
        <>
          {orderedRounds.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-4 py-10 text-center">
              <p className="text-base font-extrabold text-slate-800">
                {t('rotation.emptyTitle')}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-500">
                {t('rotation.emptyHint', { n: targetRounds })}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {orderedRounds.map((round) => {
                const isExpanded = expandedRounds.includes(round.roundNumber);
                const completedCount = round.matches.filter(
                  (m) => m.score !== undefined
                ).length;

                return (
                  <section
                    key={round.roundNumber}
                    className="overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => toggleRoundExpanded(round.roundNumber)}
                      aria-expanded={isExpanded}
                      className="flex min-h-[54px] w-full items-center justify-between gap-2 bg-slate-50 px-3.5 py-2.5 text-left active:bg-slate-100"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="rounded-lg bg-court-green px-2.5 py-1 text-xs font-extrabold text-white">
                          {t('common.roundLabel', { n: round.roundNumber })}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-xs font-bold tabular-nums ${
                            completedCount === round.matches.length &&
                            round.matches.length > 0
                              ? 'border-emerald-400 bg-emerald-100 text-emerald-900'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          {completedCount}/{round.matches.length} {t('common.completed')}
                        </span>
                        {round.restingPlayerIds.length > 0 && (
                          <span className="text-xs font-bold text-amber-800">
                            {t('rotation.restingCount', { n: round.restingPlayerIds.length })}
                          </span>
                        )}
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="h-5 w-5 shrink-0 text-slate-600" />
                      ) : (
                        <ChevronDown className="h-5 w-5 shrink-0 text-slate-600" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-200 p-3 space-y-3">
                        {/* Warnings */}
                        {round.warnings && round.warnings.length > 0 && (
                          <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-2.5 space-y-1">
                            {round.warnings.map((w, idx) => (
                              <div
                                key={idx}
                                className="flex items-start gap-1.5 text-xs font-bold text-amber-950"
                              >
                                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Resting players */}
                        {round.restingPlayerIds.length > 0 && (
                          <div className="rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-extrabold text-amber-950">
                                本轮轮空：
                              </span>
                              {round.restingPlayerIds.map((pid) => {
                                const p = getPlayerById(pid);
                                const isAbsent = p?.status === 'absent';
                                return (
                                  <span
                                    key={pid}
                                    className={`inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 py-0.5 text-xs font-bold ${
                                      isAbsent
                                        ? 'line-through text-slate-400'
                                        : 'text-slate-800'
                                    }`}
                                  >
                                    {p?.name ?? '未知选手'}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Matches */}
                        <div className="space-y-2.5">
                          {round.matches.map((match) => {
                            const score = match.score;
                            const winner = score?.winner;

                            return (
                              <div
                                key={match.id}
                                className="rounded-xl border-2 border-slate-300 bg-white p-2.5"
                              >
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-extrabold text-white">
                                    {match.label || `${match.orderIndex + 1}号场`}
                                  </span>
                                  {match.status === 'playing' && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-400 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                      场地上进行中
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-stretch gap-2.5">
                                  {/* Teams */}
                                  <div className="min-w-0 flex-1 space-y-1.5">
                                    <div
                                      className={`rounded-lg border px-2.5 py-1.5 space-y-1 ${
                                        winner === 'A'
                                          ? 'border-emerald-400 bg-emerald-50'
                                          : winner === 'draw'
                                            ? 'border-amber-300 bg-amber-50/70'
                                            : 'border-slate-200 bg-slate-50'
                                      }`}
                                    >
                                      {match.teamAPlayerIds.map((pid) =>
                                        renderPlayerRow(pid)
                                      )}
                                    </div>

                                    <div
                                      className={`rounded-lg border px-2.5 py-1.5 space-y-1 ${
                                        winner === 'B'
                                          ? 'border-blue-400 bg-blue-50'
                                          : winner === 'draw'
                                            ? 'border-amber-300 bg-amber-50/70'
                                            : 'border-slate-200 bg-slate-50'
                                      }`}
                                    >
                                      {match.teamBPlayerIds.map((pid) =>
                                        renderPlayerRow(pid)
                                      )}
                                    </div>
                                  </div>

                                  {/* Score button */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingTarget({
                                        roundNumber: round.roundNumber,
                                        match,
                                      })
                                    }
                                    aria-label={`录入 ${match.label} 比分`}
                                    className={`flex min-w-[84px] min-h-[84px] shrink-0 flex-col items-center justify-center rounded-xl border-2 px-2 text-center transition-colors ${
                                      score
                                        ? 'border-slate-900 bg-slate-900 text-white active:bg-slate-800'
                                        : 'border-dashed border-court-green bg-emerald-50/70 text-court-green active:bg-emerald-100'
                                    }`}
                                  >
                                    {score ? (
                                      <>
                                        <span className="text-xl font-black leading-none tabular-nums">
                                          {score.gamesA} - {score.gamesB}
                                        </span>
                                        {score.winner === 'draw' && (
                                          <span className="mt-1 rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                                            {t('common.draw')}
                                          </span>
                                        )}
                                        {score.tiebreakA !== undefined &&
                                          score.tiebreakB !== undefined && (
                                            <span className="mt-1 text-[11px] font-bold text-court-ball tabular-nums">
                                              ({score.tiebreakA}-{score.tiebreakB})
                                            </span>
                                          )}
                                        <span className="mt-1.5 text-[10px] font-bold text-slate-300">
                                          {t('rotation.scoreTapToEdit')}
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span className="text-sm font-extrabold">
                                          {t('rotation.scoreRecord')}
                                        </span>
                                        <span className="mt-0.5 text-[10px] font-bold text-emerald-800">
                                          {getGameFormatShortLabel(config.gameFormat, locale)}
                                        </span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* SubTab 2: Individual Standings */}
      {subTab === 'standings' && (
        <section className="overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-slate-900 px-3.5 py-2.5 text-white">
            <h2 className="text-sm font-extrabold">{t('rotation.standingsTitle')}</h2>
            <p className="text-[11px] font-semibold text-slate-300">
              {t('rotation.standingsSubtitle')}
            </p>
          </div>

          {standings.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm font-bold text-slate-500">
              {t('rotation.standingsEmpty')}
            </div>
          ) : (
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-extrabold text-slate-700">
                  <th className="w-9 py-2.5 pl-2.5 text-center">#</th>
                  <th className="py-2.5 px-1.5">{t('rotation.colPlayer')}</th>
                  <th className="w-14 py-2.5 px-1 text-center">{t('rotation.colWDL')}</th>
                  <th className="w-14 py-2.5 px-1 text-center">{t('rotation.colGames')}</th>
                  <th className="w-11 py-2.5 px-1 text-center">{t('rotation.colDiff')}</th>
                  <th className="w-12 py-2.5 pr-2.5 text-right">{t('rotation.colWinRate')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {standings.map((row, idx) => {
                  const player = getPlayerById(row.playerId);
                  const isAbsent = player?.status === 'absent';
                  const rank = idx + 1;

                  return (
                    <tr
                      key={row.playerId}
                      className={isAbsent ? 'bg-slate-50' : 'bg-white'}
                    >
                      <td className="py-2.5 pl-2.5 text-center tabular-nums">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-extrabold ${
                            rank === 1
                              ? 'bg-amber-400 text-slate-950'
                              : rank === 2
                                ? 'bg-slate-300 text-slate-900'
                                : rank === 3
                                  ? 'bg-orange-200 text-orange-950'
                                  : 'text-slate-600'
                          }`}
                        >
                          {rank}
                        </span>
                      </td>
                      <td className="py-2.5 px-1.5 min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            className={`truncate font-extrabold ${
                              isAbsent
                                ? 'line-through text-slate-400'
                                : 'text-slate-900'
                            }`}
                          >
                            {player?.name ?? '未知选手'}
                          </span>
                          {isAbsent && (
                            <span className="shrink-0 text-[10px] font-bold text-slate-400">
                              缺
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-1 text-center font-extrabold tabular-nums text-slate-900">
                        {row.wins}-{row.draws}-{row.losses}
                      </td>
                      <td className="py-2.5 px-1 text-center font-bold tabular-nums text-slate-700">
                        {row.gamesWon}-{row.gamesLost}
                      </td>
                      <td
                        className={`py-2.5 px-1 text-center font-extrabold tabular-nums ${
                          row.gameDiff > 0
                            ? 'text-emerald-700'
                            : row.gameDiff < 0
                              ? 'text-red-600'
                              : 'text-slate-600'
                        }`}
                      >
                        {row.gameDiff > 0 ? `+${row.gameDiff}` : row.gameDiff}
                      </td>
                      <td className="py-2.5 pr-2.5 text-right font-extrabold tabular-nums text-slate-900">
                        {row.played > 0 ? `${Math.round(row.winRate * 100)}%` : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      )}

      {/* Score Picker Modal */}
      <ScorePickerModal
        open={editingTarget !== null}
        title={
          editingTarget
            ? editingTarget.match.label ||
              `第 ${editingTarget.roundNumber} 轮 · ${
                editingTarget.match.orderIndex + 1
              }号场`
            : ''
        }
        teamALabel={
          editingTarget ? formatTeamLabel(editingTarget.match.teamAPlayerIds) : ''
        }
        teamBLabel={
          editingTarget ? formatTeamLabel(editingTarget.match.teamBPlayerIds) : ''
        }
        gameFormat={config.gameFormat}
        initialScore={editingTarget?.match.score}
        allowWalkover={false}
        allowDraw={true}
        onSave={(score: MatchScore) => {
          if (editingTarget) {
            setRotationMatchScore(
              editingTarget.roundNumber,
              editingTarget.match.id,
              score
            );
          }
          setEditingTarget(null);
        }}
        onClear={() => {
          if (editingTarget) {
            setRotationMatchScore(
              editingTarget.roundNumber,
              editingTarget.match.id,
              undefined
            );
          }
        }}
        onClose={() => setEditingTarget(null)}
      />

      {/* Undo last round confirmation */}
      <ConfirmDialog
        open={confirmUndoOpen}
        title={`撤销第 ${lastRound?.roundNumber ?? ''} 轮？`}
        description="该轮已有已录入的比赛比分，撤销后本轮排阵与比分将被删除。"
        confirmLabel="确认撤销"
        danger
        onConfirm={() => {
          deleteLastRotationRound();
          setConfirmUndoOpen(false);
        }}
        onCancel={() => setConfirmUndoOpen(false)}
      />

      {/* Clear all rounds confirmation */}
      <ConfirmDialog
        open={confirmClearOpen}
        title="清空全部乱数表轮次？"
        description="将清除所有已生成的轮次与个人战绩记录（选手名单不受影响）。"
        confirmLabel="确认清空"
        danger
        onConfirm={() => {
          clearRotationRounds();
          setExpandedRounds([]);
          setKeepUpToRound(0);
          setInfoMsg(null);
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />

      {/* Confirm regenerate all when scores exist */}
      <ConfirmDialog
        open={confirmRegenerateAllOpen}
        title="覆盖当前全部轮次与比分？"
        description="当前赛程中已有已录入的比分。如需保留已打轮次仅重排后续轮次，请使用「迟到/早退 · 从下一轮起重排」功能。"
        confirmLabel="确认全部重排"
        danger
        onConfirm={() => {
          setConfirmRegenerateAllOpen(false);
          executeBatchGenerate();
        }}
        onCancel={() => setConfirmRegenerateAllOpen(false)}
      />

      {/* Compact PNG Poster Modal for Roster Rotation */}
      <RosterRotationPosterModal
        open={posterOpen}
        onClose={() => setPosterOpen(false)}
        rounds={orderedRounds}
        config={config}
        title={state.title}
        date={state.date}
        getPlayerById={getPlayerById}
      />
    </div>
  );
};
