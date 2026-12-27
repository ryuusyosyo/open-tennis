import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Image as ImageIcon,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  buildOrderOfPlayQueue,
  getBusyPlayerIds,
  getSourceMatches,
} from '../algorithms';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExportCanvasModal } from '../components/ExportCanvasModal';
import { ScorePickerModal } from '../components/ScorePickerModal';
import { useI18n } from '../i18n';
import { useTournamentStore } from '../store/useTournamentStore';
import type { GameFormat, Match, MatchScore, MatchSource, Player } from '../types/tournament';
import { buildExportFilename } from '../utils/exportImage';

interface ToastState {
  type: 'success' | 'error' | 'info';
  message: string;
}

const SOURCE_OPTIONS: { key: MatchSource; label: string }[] = [
  { key: 'rotation', label: '双打乱数表' },
  { key: 'league', label: '小组循环' },
  { key: 'knockout', label: '淘汰赛' },
];

const SOURCE_BADGE_MAP: Record<MatchSource, { label: string; className: string }> = {
  rotation: { label: '乱数表', className: 'bg-emerald-100 text-emerald-900' },
  league: { label: '小组赛', className: 'bg-blue-100 text-blue-900' },
  knockout: { label: '淘汰赛', className: 'bg-amber-100 text-amber-900' },
};

function renderTeamPlayers(
  playerIds: string[],
  getPlayerById: (id: string) => Player | undefined,
  fallback = '待定'
) {
  if (playerIds.length === 0) {
    return <span className="text-slate-400">{fallback}</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      {playerIds.map((pid, idx) => {
        const player = getPlayerById(pid);
        const name = player?.name ?? '未知选手';
        const isAbsent = player?.status === 'absent';
        return (
          <span key={`${pid}-${idx}`} className="inline-flex items-center">
            {idx > 0 && <span className="mx-0.5 text-slate-400">/</span>}
            <span className={isAbsent ? 'line-through text-slate-400' : 'text-slate-900'}>
              {name}
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function OrderOfPlayPage() {
  const { t } = useI18n();
  const {
    state,
    setOrderOfPlaySource,
    setCourtCount,
    assignMatchToCourt,
    pushNextMatchToCourt,
    releaseCourt,
    completeCourtMatch,
    reorderQueue,
    exportJsonString,
    importJsonString,
    resetSchedulesOnly,
    resetAll,
    getPlayerById,
    getEntryDisplayName,
  } = useTournamentStore();

  const [scoringCourtId, setScoringCourtId] = useState<string | null>(null);
  const [justCompletedCourtId, setJustCompletedCourtId] = useState<string | null>(null);
  const [courtAlertMap, setCourtAlertMap] = useState<Record<string, string>>({});
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [resetMenuOpen, setResetMenuOpen] = useState(false);
  const [confirmResetMode, setConfirmResetMode] = useState<'schedules' | 'all' | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (type: ToastState['type'], message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const allMatches = useMemo<Match[]>(() => {
    return [
      ...state.rotation.rounds.flatMap((r) => r.matches),
      ...state.league.groups.flatMap((g) => g.matches),
      ...state.knockout.matches,
    ];
  }, [state.rotation.rounds, state.league.groups, state.knockout.matches]);

  const allMatchMap = useMemo(() => {
    return new Map<string, Match>(allMatches.map((m) => [m.id, m]));
  }, [allMatches]);

  const pendingCounts = useMemo<Record<MatchSource, number>>(() => {
    const countPending = (matches: Match[]) =>
      matches.filter(
        (m) =>
          m.status === 'pending' &&
          !m.isByeA &&
          !m.isByeB &&
          m.teamAPlayerIds.length > 0 &&
          m.teamBPlayerIds.length > 0
      ).length;

    return {
      rotation: countPending(state.rotation.rounds.flatMap((r) => r.matches)),
      league: countPending(state.league.groups.flatMap((g) => g.matches)),
      knockout: countPending(state.knockout.matches),
    };
  }, [state.rotation.rounds, state.league.groups, state.knockout.matches]);

  const queue = useMemo(() => {
    const sourceMatches = getSourceMatches(state, state.orderOfPlay.activeSource);
    const baseQueue = buildOrderOfPlayQueue(
      state.orderOfPlay.courts,
      sourceMatches,
      state.orderOfPlay.manualQueueOrder,
      state.players
    );
    const globalBusyIds = getBusyPlayerIds(state.orderOfPlay.courts, allMatches);
    return baseQueue.map((item) => {
      const participants = [...item.match.teamAPlayerIds, ...item.match.teamBPlayerIds];
      const crossBusy = participants.filter((pid) => globalBusyIds.has(pid));
      const mergedBusy = Array.from(new Set([...item.busyPlayerIds, ...crossBusy]));
      return {
        ...item,
        busyPlayerIds: mergedBusy,
        ready: item.ready && mergedBusy.length === 0,
      };
    });
  }, [state, allMatches]);

  const idleCourts = useMemo(
    () => state.orderOfPlay.courts.filter((c) => c.currentMatchId === null),
    [state.orderOfPlay.courts]
  );

  const getMatchGameFormat = (match: Match): GameFormat => {
    if (match.source === 'rotation') return state.rotation.config.gameFormat;
    if (match.source === 'league') return state.league.gameFormat;
    return state.knockout.gameFormat;
  };

  const getMatchSideLabel = (match: Match, side: 'A' | 'B'): string => {
    const entryId = side === 'A' ? match.teamAEntryId : match.teamBEntryId;
    if (match.source === 'league' && entryId) {
      return getEntryDisplayName(entryId, state.league.entries);
    }
    if (match.source === 'knockout' && entryId) {
      return getEntryDisplayName(entryId, state.knockout.entries);
    }
    const ids = side === 'A' ? match.teamAPlayerIds : match.teamBPlayerIds;
    if (ids.length === 0) return '待定';
    return ids.map((pid) => getPlayerById(pid)?.name ?? '未知选手').join(' / ');
  };

  const scoringTarget = useMemo(() => {
    if (!scoringCourtId) return null;
    const court = state.orderOfPlay.courts.find((c) => c.id === scoringCourtId);
    if (!court || !court.currentMatchId) return null;
    const match = allMatchMap.get(court.currentMatchId);
    if (!match) return null;
    return { court, match };
  }, [scoringCourtId, state.orderOfPlay.courts, allMatchMap]);

  const clearCourtAlert = (courtId: string) => {
    setCourtAlertMap((prev) => {
      if (!(courtId in prev)) return prev;
      const next = { ...prev };
      delete next[courtId];
      return next;
    });
  };

  const handlePushNext = (courtId: string, courtName: string) => {
    const result = pushNextMatchToCourt(courtId);
    if (result.ok) {
      clearCourtAlert(courtId);
      if (justCompletedCourtId === courtId) {
        setJustCompletedCourtId(null);
      }
      showToast('success', `已将下一场推入 ${courtName}`);
    } else {
      const errMsg = result.error ?? '暂无可推入的比赛';
      setCourtAlertMap((prev) => ({ ...prev, [courtId]: errMsg }));
      showToast('error', errMsg);
    }
  };

  const handleAssignSpecific = (courtId: string, courtName: string, matchId: string) => {
    const result = assignMatchToCourt(courtId, matchId);
    if (result.ok) {
      clearCourtAlert(courtId);
      if (justCompletedCourtId === courtId) {
        setJustCompletedCourtId(null);
      }
      showToast('success', `已推入 ${courtName} 开打`);
    } else {
      showToast('error', result.error ?? '推入场地失败');
    }
  };

  const handleReleaseCourt = (courtId: string, courtName: string) => {
    releaseCourt(courtId);
    clearCourtAlert(courtId);
    showToast('info', `已将 ${courtName} 的比赛移回待命队列`);
  };

  const handleCompleteCourtScore = (score: MatchScore) => {
    if (!scoringTarget) return;
    const { court } = scoringTarget;
    completeCourtMatch(court.id, score);
    setScoringCourtId(null);
    clearCourtAlert(court.id);
    setJustCompletedCourtId(court.id);
    showToast('success', `${court.name} 比分已保存并释放场地，可直接推入下一场`);
  };

  const handleMoveQueueItem = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= queue.length) return;
    const nextOrder = queue.map((item) => item.match.id);
    const temp = nextOrder[index];
    nextOrder[index] = nextOrder[targetIndex];
    nextOrder[targetIndex] = temp;
    reorderQueue(nextOrder);
  };

  const handleExportJson = () => {
    try {
      const jsonStr = exportJsonString();
      const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = buildExportFilename(state.title, state.date, 'json');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast('success', 'JSON 备份文件已导出，可用于跨设备恢复');
    } catch {
      showToast('error', '导出 JSON 失败，请重试');
    }
  };

  const handleImportFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const result = importJsonString(content);
      if (result.ok) {
        setJustCompletedCourtId(null);
        setCourtAlertMap({});
        showToast('success', 'JSON 备份导入成功，全部赛程与比分已恢复');
      } else {
        showToast('error', result.error ?? 'JSON 备份文件校验失败');
      }
    };
    reader.onerror = () => {
      showToast('error', '读取文件失败，请重新选择 JSON 文件');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleConfirmReset = () => {
    if (confirmResetMode === 'schedules') {
      resetSchedulesOnly();
      setJustCompletedCourtId(null);
      setCourtAlertMap({});
      showToast('success', '已清空所有赛程与场地占用，选手名单已保留');
    } else if (confirmResetMode === 'all') {
      resetAll();
      setJustCompletedCourtId(null);
      setCourtAlertMap({});
      showToast('success', '已彻底清空全部数据并恢复初始状态');
    }
    setConfirmResetMode(null);
  };

  return (
    <div className="mx-auto w-full max-w-md space-y-4 overflow-x-hidden px-3 pb-24 pt-3">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-3 text-sm font-semibold shadow-sm ${
            toast.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : toast.type === 'error'
                ? 'border-rose-300 bg-rose-50 text-rose-900'
                : 'border-blue-300 bg-blue-50 text-blue-900'
          }`}
        >
          <div className="flex items-start gap-2">
            {toast.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  toast.type === 'error' ? 'text-rose-600' : 'text-blue-600'
                }`}
              />
            )}
            <span className="leading-snug">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="关闭提示"
            className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-current opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Header + Source & Court Controls */}
      <section className="rounded-2xl border border-slate-300 bg-white p-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              {t('orderOfPlay.title')}
            </h1>
            <p className="text-xs font-medium text-slate-500">
              {t('orderOfPlay.idleSummary', {
                idle: idleCourts.length,
                playing: state.orderOfPlay.courts.length - idleCourts.length,
                total: state.orderOfPlay.courts.length,
              })}
            </p>
          </div>
          <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 tabular-nums">
            {state.orderOfPlay.courts.length - idleCourts.length}/{state.orderOfPlay.courts.length}
          </span>
        </div>

        {/* Source Switcher */}
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-bold text-slate-600">{t('orderOfPlay.sourceLabel')}</div>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
            {SOURCE_OPTIONS.map((opt) => {
              const active = state.orderOfPlay.activeSource === opt.key;
              const count = pendingCounts[opt.key];
              const localizedLabel =
                opt.key === 'rotation'
                  ? t('orderOfPlay.sourceRotation')
                  : opt.key === 'league'
                    ? t('orderOfPlay.sourceLeague')
                    : t('orderOfPlay.sourceKnockout');
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setOrderOfPlaySource(opt.key)}
                  className={`flex min-h-[44px] flex-col items-center justify-center rounded-lg px-1.5 py-1 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-court-green text-white shadow-sm'
                      : 'text-slate-700 hover:bg-white/70'
                  }`}
                >
                  <span className="leading-tight">{localizedLabel}</span>
                  <span
                    className={`mt-0.5 text-[10px] font-semibold ${
                      active ? 'text-court-ball' : 'text-slate-500'
                    }`}
                  >
                    {t('orderOfPlay.pendingBadge', { n: count })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Court Count Quick Switcher */}
        <div className="mt-3 space-y-1.5">
          <span className="block text-xs font-bold text-slate-600">{t('orderOfPlay.courtCountLabel')}</span>
          <div className="grid grid-cols-6 gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((count) => {
              const active = state.orderOfPlay.courts.length === count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => setCourtCount(count)}
                  className={`min-h-[44px] rounded-xl border text-xs font-extrabold tabular-nums transition-colors ${
                    active
                      ? 'border-court-blue bg-court-blue text-white shadow-sm'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {t('common.courtCountUnit', { n: count })}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Courts List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-extrabold text-slate-900">{t('orderOfPlay.liveCourtsTitle')}</h2>
          <span className="text-xs font-semibold text-slate-500">
            {t('common.idle')} {idleCourts.length}
          </span>
        </div>

        {state.orderOfPlay.courts.map((court) => {
          const playingMatch = court.currentMatchId
            ? allMatchMap.get(court.currentMatchId)
            : undefined;
          const isJustCompleted = !playingMatch && justCompletedCourtId === court.id;
          const courtAlert = courtAlertMap[court.id];

          if (playingMatch) {
            const sourceBadge = SOURCE_BADGE_MAP[playingMatch.source];
            return (
              <div
                key={court.id}
                className="overflow-hidden rounded-2xl border-2 border-court-green bg-white shadow-sm"
              >
                {/* Prominent Green Active Status Bar */}
                <div className="flex items-center justify-between gap-2 bg-court-green px-3.5 py-2.5 text-white">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-court-ball" />
                    <span className="text-base font-extrabold">{court.name}</span>
                    <span className="rounded-md bg-white/20 px-2 py-0.5 text-xs font-bold text-court-ball">
                      进行中
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded bg-white/15 px-2 py-0.5 text-[11px] font-bold text-white">
                      {sourceBadge.label}
                    </span>
                    <span className="max-w-[110px] truncate text-xs font-semibold text-emerald-100">
                      {playingMatch.label}
                    </span>
                  </div>
                </div>

                {/* Matchup Display */}
                <div className="p-3.5">
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3.5">
                    <div className="min-w-0 text-center text-base font-extrabold leading-snug">
                      {renderTeamPlayers(playingMatch.teamAPlayerIds, getPlayerById)}
                    </div>
                    <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-black text-white">
                      VS
                    </span>
                    <div className="min-w-0 text-center text-base font-extrabold leading-snug">
                      {renderTeamPlayers(playingMatch.teamBPlayerIds, getPlayerById)}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
                    <button
                      type="button"
                      onClick={() => setScoringCourtId(court.id)}
                      className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-court-green px-4 text-sm font-extrabold text-white shadow-sm transition-colors hover:bg-court-greenLight active:scale-[0.99]"
                    >
                      <ClipboardCheck className="h-5 w-5" />
                      <span>录入比分</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReleaseCourt(court.id, court.name)}
                      className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border-2 border-slate-300 bg-white px-3.5 text-sm font-bold text-slate-700 hover:bg-slate-50 active:bg-slate-100"
                    >
                      <Undo2 className="h-4 w-4" />
                      <span>移回待命</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div
              key={court.id}
              className={`overflow-hidden rounded-2xl border-2 bg-white shadow-sm ${
                isJustCompleted
                  ? 'border-emerald-500 ring-2 ring-emerald-200'
                  : 'border-dashed border-slate-300'
              }`}
            >
              {/* Idle Court Header */}
              <div
                className={`flex items-center justify-between px-3.5 py-2.5 ${
                  isJustCompleted ? 'bg-emerald-50' : 'bg-slate-100'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      isJustCompleted ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  <span className="text-base font-extrabold text-slate-900">{court.name}</span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    isJustCompleted
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {isJustCompleted ? '刚完赛 · 空闲' : '空闲'}
                </span>
              </div>

              <div className="space-y-2.5 p-3.5">
                {isJustCompleted && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
                    <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
                    <span>上一场已记分完赛，场地已释放！可立即推入下一场</span>
                  </div>
                )}

                {courtAlert && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <span>{courtAlert}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handlePushNext(court.id, court.name)}
                  className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-extrabold text-white shadow-sm transition-colors active:scale-[0.99] ${
                    isJustCompleted
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-court-blue hover:bg-blue-900'
                  }`}
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>一键推入下一场</span>
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Up Next Queue */}
      <section className="rounded-2xl border border-slate-300 bg-white p-3.5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              下一场待命队列（Up Next）
            </h2>
            <p className="text-xs text-slate-500">
              当前来源共 {queue.length} 场待开打，支持微调顺序或指定空场
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-extrabold text-slate-800">
            {queue.filter((i) => i.ready).length} 场就绪
          </span>
        </div>

        {queue.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
            当前赛程暂无待开打的比赛。
            <br />
            <span className="text-xs text-slate-400">
              可切换上方赛程来源，或前往乱数表/赛制页生成新对阵。
            </span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {queue.map((item, index) => {
              const busyNames = item.busyPlayerIds.map(
                (pid) => getPlayerById(pid)?.name ?? '未知选手'
              );
              return (
                <div
                  key={item.match.id}
                  className={`rounded-xl border p-3 ${
                    item.ready
                      ? 'border-slate-300 bg-white'
                      : 'border-amber-200 bg-amber-50/40'
                  }`}
                >
                  {/* Top Row: Index + Label + Readiness Badge + Reorder */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="inline-flex h-6 min-w-[24px] shrink-0 items-center justify-center rounded-md bg-slate-900 px-1.5 text-xs font-extrabold text-white">
                        {index + 1}
                      </span>
                      <span className="truncate text-xs font-bold text-slate-600">
                        {item.match.label}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMoveQueueItem(index, -1)}
                        aria-label="上移队列顺序"
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={index === queue.length - 1}
                        onClick={() => handleMoveQueueItem(index, 1)}
                        aria-label="下移队列顺序"
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Matchup */}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-slate-900">
                    <span>{renderTeamPlayers(item.match.teamAPlayerIds, getPlayerById)}</span>
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[11px] font-extrabold text-slate-700">
                      VS
                    </span>
                    <span>{renderTeamPlayers(item.match.teamBPlayerIds, getPlayerById)}</span>
                  </div>

                  {/* Status + Direct Push to Idle Court */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    {item.ready ? (
                      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-extrabold text-emerald-900">
                        待命 ✓
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-900">
                        等待 {busyNames.join('、')} 完赛
                      </span>
                    )}

                    {item.ready && idleCourts.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {idleCourts.map((court) => (
                          <button
                            key={court.id}
                            type="button"
                            onClick={() =>
                              handleAssignSpecific(court.id, court.name, item.match.id)
                            }
                            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-court-green bg-emerald-50 px-3 text-xs font-extrabold text-court-green hover:bg-court-green hover:text-white active:scale-[0.98]"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>推入{court.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Share & Data Management (2x2 Grid) */}
      <section className="rounded-2xl border border-slate-300 bg-white p-3.5 shadow-sm">
        <div className="mb-3">
          <h2 className="text-sm font-extrabold text-slate-900">{t('orderOfPlay.shareBackupTitle')}</h2>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportFileChange}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-2.5">
          {/* 1. Export HD Image */}
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="flex min-h-[84px] flex-col items-start justify-between rounded-2xl border-2 border-court-green bg-emerald-50/70 p-3 text-left transition-colors hover:bg-emerald-100/70 active:scale-[0.99]"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-court-green text-white">
              <ImageIcon className="h-5 w-5" />
            </div>
            <div className="mt-2">
              <div className="text-sm font-extrabold text-slate-900">{t('orderOfPlay.exportImgBtn')}</div>
              <div className="text-[11px] font-medium text-slate-600">{t('orderOfPlay.exportImgDesc')}</div>
            </div>
          </button>

          {/* 2. Export JSON */}
          <button
            type="button"
            onClick={handleExportJson}
            className="flex min-h-[84px] flex-col items-start justify-between rounded-2xl border border-slate-300 bg-slate-50 p-3 text-left transition-colors hover:bg-slate-100 active:scale-[0.99]"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-court-blue text-white">
              <Download className="h-5 w-5" />
            </div>
            <div className="mt-2">
              <div className="text-sm font-extrabold text-slate-900">{t('orderOfPlay.exportJsonBtn')}</div>
              <div className="text-[11px] font-medium text-slate-600">{t('orderOfPlay.exportJsonDesc')}</div>
            </div>
          </button>

          {/* 3. Import JSON */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[84px] flex-col items-start justify-between rounded-2xl border border-slate-300 bg-slate-50 p-3 text-left transition-colors hover:bg-slate-100 active:scale-[0.99]"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-white">
              <Upload className="h-5 w-5" />
            </div>
            <div className="mt-2">
              <div className="text-sm font-extrabold text-slate-900">{t('orderOfPlay.importJsonBtn')}</div>
              <div className="text-[11px] font-medium text-slate-600">{t('orderOfPlay.importJsonDesc')}</div>
            </div>
          </button>

          {/* 4. Reset */}
          <button
            type="button"
            onClick={() => setResetMenuOpen(true)}
            className="flex min-h-[84px] flex-col items-start justify-between rounded-2xl border border-rose-300 bg-rose-50/70 p-3 text-left transition-colors hover:bg-rose-100/70 active:scale-[0.99]"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-600 text-white">
              <RotateCcw className="h-5 w-5" />
            </div>
            <div className="mt-2">
              <div className="text-sm font-extrabold text-rose-900">{t('orderOfPlay.resetBtn')}</div>
              <div className="text-[11px] font-medium text-rose-700">{t('orderOfPlay.resetDesc')}</div>
            </div>
          </button>
        </div>
      </section>

      {/* Score Picker Modal for Active Court Match */}
      {scoringTarget && (
        <ScorePickerModal
          open={true}
          title={`${scoringTarget.court.name} · ${scoringTarget.match.label}`}
          teamALabel={getMatchSideLabel(scoringTarget.match, 'A')}
          teamBLabel={getMatchSideLabel(scoringTarget.match, 'B')}
          gameFormat={getMatchGameFormat(scoringTarget.match)}
          initialScore={scoringTarget.match.score}
          allowWalkover={true}
          allowDraw={scoringTarget.match.source !== 'knockout'}
          onSave={handleCompleteCourtScore}
          onClose={() => setScoringCourtId(null)}
        />
      )}

      {/* Export HD Poster Modal */}
      <ExportCanvasModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        initialMode="orderOfPlay"
      />

      {/* Reset Mode Chooser Modal */}
      {resetMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-3 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="选择清空方式"
          onClick={() => setResetMenuOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">请选择清空方式</h3>
              <button
                type="button"
                onClick={() => setResetMenuOpen(false)}
                aria-label="关闭"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              建议先导出 JSON 备份，防止现场误操作丢失记录。
            </p>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setResetMenuOpen(false);
                  setConfirmResetMode('schedules');
                }}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border-2 border-slate-300 bg-slate-50 px-3.5 py-2.5 text-left hover:bg-slate-100"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <RotateCcw className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    仅清空赛程（保留名单）
                  </div>
                  <div className="text-xs text-slate-600">
                    清空乱数表/循环赛/淘汰赛及场地占用，保留现有 {state.players.length} 名选手
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setResetMenuOpen(false);
                  setConfirmResetMode('all');
                }}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border-2 border-rose-300 bg-rose-50 px-3.5 py-2.5 text-left hover:bg-rose-100"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-extrabold text-rose-900">彻底清空全部数据</div>
                  <div className="text-xs text-rose-700">
                    删除所有选手、全部赛程与比分，重置为全新活动
                  </div>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setResetMenuOpen(false)}
              className="mt-3 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Final Confirmation Dialog */}
      <ConfirmDialog
        open={confirmResetMode !== null}
        title={confirmResetMode === 'all' ? '确认彻底清空全部数据？' : '确认清空全部赛程？'}
        description={
          confirmResetMode === 'all'
            ? '此操作将不可恢复地删除所有选手名单、双打乱数表、小组循环赛、淘汰赛及场地记录，并恢复初始状态。'
            : '此操作将清空双打乱数表、小组循环赛、淘汰赛签表和当前场地占用，已录入的选手名单将会完整保留。'
        }
        confirmLabel={confirmResetMode === 'all' ? '确认全部清空' : '确认清空赛程'}
        cancelLabel="再想想"
        danger={true}
        onConfirm={handleConfirmReset}
        onCancel={() => setConfirmResetMode(null)}
      />
    </div>
  );
}

export default OrderOfPlayPage;
