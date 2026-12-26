import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Loader2,
  Trophy,
  X,
} from 'lucide-react';
import {
  buildOrderOfPlayQueue,
  computeGroupStandings,
  computeRotationStandings,
  getBusyPlayerIds,
  getSourceMatches,
} from '../algorithms';
import { useTournamentStore } from '../store/useTournamentStore';
import type { Match, MatchScore, Player, TournamentEntry } from '../types/tournament';
import {
  buildExportFilename,
  downloadDataUrl,
  exportElementToPngDataUrl,
} from '../utils/exportImage';
import { getGameFormatShortLabel } from '../utils/gameFormat';

export type ExportMode = 'rotation' | 'league' | 'knockout' | 'orderOfPlay';

export interface ExportCanvasModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: ExportMode;
}

const MODE_OPTIONS: { key: ExportMode; label: string; shortLabel: string }[] = [
  { key: 'rotation', label: '双打乱数表', shortLabel: '乱数表' },
  { key: 'league', label: '小组循环赛', shortLabel: '循环赛' },
  { key: 'knockout', label: '淘汰赛签表', shortLabel: '淘汰赛' },
  { key: 'orderOfPlay', label: '场地调度', shortLabel: '场地调度' },
];

function formatScoreText(score?: MatchScore): string {
  if (!score) return '待赛';
  if (score.walkover) {
    return score.winner === 'A' ? 'WO 胜' : '胜 WO';
  }
  const base = `${score.gamesA} - ${score.gamesB}`;
  if (score.tiebreakA !== undefined && score.tiebreakB !== undefined) {
    return `${base} (${score.tiebreakA}-${score.tiebreakB})`;
  }
  return base;
}

function getRoundDisplayName(roundNumber: number, totalRounds: number): string {
  const diff = totalRounds - roundNumber;
  if (diff === 0) return '决赛';
  if (diff === 1) return '半决赛';
  if (diff === 2) return '1/4 决赛';
  return `第 ${roundNumber} 轮`;
}

function renderPlayerNames(
  playerIds: string[],
  getPlayerById: (id: string) => Player | undefined,
  fallbackText = '待定'
) {
  if (playerIds.length === 0) {
    return <span className="text-slate-400">{fallbackText}</span>;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1">
      {playerIds.map((pid, idx) => {
        const player = getPlayerById(pid);
        const name = player?.name ?? '未知';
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

export function ExportCanvasModal({
  open,
  onClose,
  initialMode = 'rotation',
}: ExportCanvasModalProps) {
  const { state, getPlayerById, getEntryDisplayName } = useTournamentStore();
  const [mode, setMode] = useState<ExportMode>(initialMode);
  const [isExporting, setIsExporting] = useState(false);
  const [generatedDataUrl, setGeneratedDataUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setGeneratedDataUrl(null);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [open, initialMode]);

  useEffect(() => {
    setGeneratedDataUrl(null);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [mode]);

  const rotationStandings = useMemo(() => {
    if (state.rotation.rounds.length === 0) return [];
    try {
      return computeRotationStandings(state.players, state.rotation.rounds);
    } catch {
      return [];
    }
  }, [state.players, state.rotation.rounds]);

  const hasCompletedRotationMatches = useMemo(
    () =>
      state.rotation.rounds.some((r) =>
        r.matches.some((m) => m.status === 'completed' || m.status === 'walkover')
      ),
    [state.rotation.rounds]
  );

  const leagueStandingsByGroup = useMemo(() => {
    return state.league.groups.map((group) => {
      try {
        return {
          group,
          rows: computeGroupStandings(group, state.league.entries),
        };
      } catch {
        return { group, rows: [] };
      }
    });
  }, [state.league.groups, state.league.entries]);

  const knockoutRounds = useMemo(() => {
    const map = new Map<number, Match[]>();
    for (const m of state.knockout.matches) {
      const list = map.get(m.roundNumber) ?? [];
      list.push(m);
      map.set(m.roundNumber, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([roundNumber, matches]) => ({
        roundNumber,
        matches: [...matches].sort((a, b) => a.orderIndex - b.orderIndex),
      }));
  }, [state.knockout.matches]);

  const knockoutChampionLabel = useMemo(() => {
    if (knockoutRounds.length === 0) return null;
    const finalRound = knockoutRounds[knockoutRounds.length - 1];
    const finalMatch = finalRound.matches[0];
    if (!finalMatch?.score) return null;
    const winnerEntryId =
      finalMatch.score.winner === 'A' ? finalMatch.teamAEntryId : finalMatch.teamBEntryId;
    return getEntryDisplayName(winnerEntryId, state.knockout.entries);
  }, [knockoutRounds, state.knockout.entries, getEntryDisplayName]);

  const orderOfPlayData = useMemo(() => {
    const allMatches = [
      ...state.rotation.rounds.flatMap((r) => r.matches),
      ...state.league.groups.flatMap((g) => g.matches),
      ...state.knockout.matches,
    ];
    const matchMap = new Map(allMatches.map((m) => [m.id, m]));
    try {
      const sourceMatches = getSourceMatches(state, state.orderOfPlay.activeSource);
      const rawQueue = buildOrderOfPlayQueue(
        state.orderOfPlay.courts,
        sourceMatches,
        state.orderOfPlay.manualQueueOrder,
        state.players
      );
      const busyIds = getBusyPlayerIds(state.orderOfPlay.courts, allMatches);
      const queue = rawQueue.map((item) => {
        const participants = [...item.match.teamAPlayerIds, ...item.match.teamBPlayerIds];
        const crossBusy = participants.filter((pid) => busyIds.has(pid));
        const mergedBusy = Array.from(new Set([...item.busyPlayerIds, ...crossBusy]));
        return {
          ...item,
          busyPlayerIds: mergedBusy,
          ready: item.ready && mergedBusy.length === 0,
        };
      });
      return { matchMap, queue };
    } catch {
      return { matchMap, queue: [] };
    }
  }, [state]);

  if (!open) return null;

  const currentModeInfo = MODE_OPTIONS.find((item) => item.key === mode) ?? MODE_OPTIONS[0];

  const getFormatSummary = (): string => {
    if (mode === 'rotation') {
      const modeText = state.rotation.config.mode === 'mixed' ? '混双优先' : '自由双打';
      return `${modeText} · ${state.rotation.config.courtCount}片场 · ${getGameFormatShortLabel(state.rotation.config.gameFormat)} · 共${state.rotation.rounds.length}轮`;
    }
    if (mode === 'league') {
      const typeText = state.league.matchType === 'doubles' ? '固定双打' : '单打';
      return `小组循环赛 · ${typeText} · ${getGameFormatShortLabel(state.league.gameFormat)} · ${state.league.groups.length}个小组`;
    }
    if (mode === 'knockout') {
      const typeText = state.knockout.matchType === 'doubles' ? '固定双打' : '单打';
      return `${state.knockout.bracketSize}签淘汰赛 · ${typeText} · ${getGameFormatShortLabel(state.knockout.gameFormat)}`;
    }
    const srcLabel =
      state.orderOfPlay.activeSource === 'rotation'
        ? '双打乱数表'
        : state.orderOfPlay.activeSource === 'league'
          ? '小组循环赛'
          : '淘汰赛';
    return `Order of Play · ${state.orderOfPlay.courts.length}片场 · 当前赛程：${srcLabel}`;
  };

  const getEntrySeed = (entryId: string | undefined, entries: TournamentEntry[]): number | undefined => {
    if (!entryId) return undefined;
    return entries.find((e) => e.id === entryId)?.seed;
  };

  const handleGenerateAndDownload = async () => {
    if (!posterRef.current || isExporting) return;
    setIsExporting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const dataUrl = await exportElementToPngDataUrl(posterRef.current);
      setGeneratedDataUrl(dataUrl);
      const filename = buildExportFilename(
        state.title,
        `${currentModeInfo.shortLabel}-${state.date}`,
        'png'
      );
      try {
        downloadDataUrl(dataUrl, filename);
        setSuccessMsg('高清图已生成并开始下载，手机端也可长按下方图片直接保存转发');
      } catch (downloadError) {
        setSuccessMsg('高清图已生成，请长按下方预览图保存至相册');
        if (downloadError instanceof Error) {
          setErrorMsg(downloadError.message);
        }
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : '生成图片失败，请重试');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-900/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="导出高清对阵图"
    >
      <div className="mx-auto flex h-full w-full max-w-md flex-col bg-slate-100 shadow-2xl sm:my-4 sm:h-[calc(100%-2rem)] sm:rounded-2xl sm:overflow-hidden">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-court-green text-white">
              <ImageIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">导出高清对阵图</h2>
              <p className="text-xs text-slate-500">专为微信群 / LINE 群高清晰度分享优化</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 active:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-3 py-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {MODE_OPTIONS.map((item) => {
              const active = mode === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setMode(item.key)}
                  className={`min-h-[44px] rounded-xl px-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-court-green text-white shadow-sm'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Preview Area */}
        <div className="flex-1 overflow-y-auto px-3 py-4">
          {errorMsg && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Generated PNG for Long-press Save on Mobile */}
          {generatedDataUrl && (
            <div className="mb-4 rounded-2xl border-2 border-court-green bg-white p-3 shadow-sm">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-court-green">
                  已生成高清图片（手机可长按图片保存/转发）
                </span>
                <button
                  type="button"
                  onClick={() =>
                    downloadDataUrl(
                      generatedDataUrl,
                      buildExportFilename(
                        state.title,
                        `${currentModeInfo.shortLabel}-${state.date}`,
                        'png'
                      )
                    )
                  }
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  再次下载
                </button>
              </div>
              <img
                src={generatedDataUrl}
                alt={`${state.title} ${currentModeInfo.label}`}
                className="w-full rounded-xl border border-slate-200"
              />
            </div>
          )}

          {/* Pure Export Poster DOM */}
          <div className="mb-2 text-xs font-semibold text-slate-500">海报实时预览</div>
          <div
            ref={posterRef}
            className="w-full overflow-hidden rounded-2xl border border-slate-300 bg-white text-slate-900 shadow-sm"
          >
            {/* Poster Header Banner */}
            <div className="bg-court-green px-4 py-3.5 text-white">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold tracking-wider text-court-ball uppercase">
                    OPEN TENNIS · {currentModeInfo.label}
                  </div>
                  <h3 className="mt-0.5 break-words text-lg font-extrabold leading-snug">
                    {state.title || '周末网球排表'}
                  </h3>
                </div>
                <span className="shrink-0 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold text-white">
                  {state.date}
                </span>
              </div>
              <div className="mt-2 inline-block rounded-md bg-black/20 px-2.5 py-1 text-xs font-medium text-emerald-50">
                {getFormatSummary()}
              </div>
            </div>

            {/* Poster Body */}
            <div className="space-y-4 p-4">
              {/* MODE: ROTATION */}
              {mode === 'rotation' && (
                <>
                  {state.rotation.rounds.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">
                      暂无双打乱数表轮次数据
                    </div>
                  ) : (
                    <>
                      <div className="space-y-3">
                        {state.rotation.rounds.map((round) => (
                          <div
                            key={round.roundNumber}
                            className="overflow-hidden rounded-xl border border-slate-300"
                          >
                            <div className="flex items-center justify-between bg-slate-100 px-3 py-2">
                              <span className="text-xs font-extrabold text-slate-900">
                                第 {round.roundNumber} 轮
                              </span>
                              {round.restingPlayerIds.length > 0 && (
                                <span className="text-[11px] font-medium text-slate-600">
                                  轮空：
                                  {round.restingPlayerIds
                                    .map((pid) => getPlayerById(pid)?.name ?? '未知')
                                    .join('、')}
                                </span>
                              )}
                            </div>
                            <div className="divide-y divide-slate-200 bg-white">
                              {round.matches.map((match, idx) => (
                                <div
                                  key={match.id}
                                  className="grid grid-cols-[54px_1fr_auto_1fr] items-center gap-1.5 px-2.5 py-2.5 text-xs"
                                >
                                  <span className="rounded bg-court-green/10 px-1.5 py-0.5 text-center font-bold text-court-green">
                                    {idx + 1}号场
                                  </span>
                                  <div
                                    className={`text-right font-semibold ${
                                      match.score?.winner === 'A'
                                        ? 'text-court-green'
                                        : 'text-slate-900'
                                    }`}
                                  >
                                    {renderPlayerNames(match.teamAPlayerIds, getPlayerById)}
                                  </div>
                                  <div className="rounded-md bg-slate-100 px-2 py-1 text-center font-mono text-xs font-extrabold text-slate-900">
                                    {match.score ? formatScoreText(match.score) : 'VS'}
                                  </div>
                                  <div
                                    className={`text-left font-semibold ${
                                      match.score?.winner === 'B'
                                        ? 'text-court-green'
                                        : 'text-slate-900'
                                    }`}
                                  >
                                    {renderPlayerNames(match.teamBPlayerIds, getPlayerById)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>

                      {hasCompletedRotationMatches && rotationStandings.length > 0 && (
                        <div>
                          <div className="mb-1.5 text-xs font-extrabold text-slate-800">
                            个人实时战绩榜
                          </div>
                          <div className="overflow-hidden rounded-xl border border-slate-300">
                            <table className="w-full border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700">
                                  <th className="px-2 py-1.5 text-left font-bold">#</th>
                                  <th className="px-2 py-1.5 text-left font-bold">选手</th>
                                  <th className="px-2 py-1.5 text-center font-bold">胜-负</th>
                                  <th className="px-2 py-1.5 text-center font-bold">得失局</th>
                                  <th className="px-2 py-1.5 text-right font-bold">净胜</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {rotationStandings.map((row, idx) => {
                                  const player = getPlayerById(row.playerId);
                                  const isAbsent = player?.status === 'absent';
                                  return (
                                    <tr key={row.playerId} className="bg-white">
                                      <td className="px-2 py-1.5 font-bold text-slate-500">
                                        {idx + 1}
                                      </td>
                                      <td
                                        className={`px-2 py-1.5 font-semibold ${
                                          isAbsent
                                            ? 'line-through text-slate-400'
                                            : 'text-slate-900'
                                        }`}
                                      >
                                        {player?.name ?? '未知'}
                                      </td>
                                      <td className="px-2 py-1.5 text-center font-mono font-bold text-slate-900">
                                        {row.wins}-{row.losses}
                                      </td>
                                      <td className="px-2 py-1.5 text-center font-mono text-slate-700">
                                        {row.gamesWon}-{row.gamesLost}
                                      </td>
                                      <td
                                        className={`px-2 py-1.5 text-right font-mono font-bold ${
                                          row.gameDiff > 0
                                            ? 'text-court-green'
                                            : row.gameDiff < 0
                                              ? 'text-rose-600'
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
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              {/* MODE: LEAGUE */}
              {mode === 'league' && (
                <>
                  {leagueStandingsByGroup.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">
                      暂无小组循环赛数据
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {leagueStandingsByGroup.map(({ group, rows }) => (
                        <div
                          key={group.id}
                          className="overflow-hidden rounded-xl border border-slate-300"
                        >
                          <div className="bg-court-blue px-3 py-2 text-xs font-extrabold text-white">
                            {group.name} · 积分榜与赛果
                          </div>
                          {/* Standings */}
                          <table className="w-full border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-100 text-slate-700">
                                <th className="px-2 py-1.5 text-left font-bold">名次</th>
                                <th className="px-2 py-1.5 text-left font-bold">选手/组合</th>
                                <th className="px-2 py-1.5 text-center font-bold">胜-负</th>
                                <th className="px-2 py-1.5 text-center font-bold">局分</th>
                                <th className="px-2 py-1.5 text-right font-bold">净胜</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {rows.map((row) => (
                                <tr key={row.entryId} className="bg-white">
                                  <td className="px-2 py-1.5 font-extrabold text-court-blue">
                                    {row.rank}
                                  </td>
                                  <td className="px-2 py-1.5 font-semibold text-slate-900">
                                    {getEntryDisplayName(row.entryId, state.league.entries)}
                                  </td>
                                  <td className="px-2 py-1.5 text-center font-mono font-bold">
                                    {row.wins}-{row.losses}
                                  </td>
                                  <td className="px-2 py-1.5 text-center font-mono text-slate-700">
                                    {row.gamesWon}-{row.gamesLost}
                                  </td>
                                  <td
                                    className={`px-2 py-1.5 text-right font-mono font-bold ${
                                      row.gameDiff > 0
                                        ? 'text-court-green'
                                        : row.gameDiff < 0
                                          ? 'text-rose-600'
                                          : 'text-slate-600'
                                    }`}
                                  >
                                    {row.gameDiff > 0 ? `+${row.gameDiff}` : row.gameDiff}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>

                          {/* Matches */}
                          <div className="border-t border-slate-300 bg-slate-50 px-2.5 py-2">
                            <div className="mb-1 text-[11px] font-bold text-slate-600">
                              小组对阵明细
                            </div>
                            <div className="space-y-1">
                              {group.matches.map((match) => (
                                <div
                                  key={match.id}
                                  className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                                >
                                  <span
                                    className={`truncate text-right font-semibold ${
                                      match.score?.winner === 'A'
                                        ? 'text-court-green'
                                        : 'text-slate-800'
                                    }`}
                                  >
                                    {getEntryDisplayName(
                                      match.teamAEntryId,
                                      state.league.entries
                                    )}
                                  </span>
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-900">
                                    {match.score ? formatScoreText(match.score) : 'VS'}
                                  </span>
                                  <span
                                    className={`truncate text-left font-semibold ${
                                      match.score?.winner === 'B'
                                        ? 'text-court-green'
                                        : 'text-slate-800'
                                    }`}
                                  >
                                    {getEntryDisplayName(
                                      match.teamBEntryId,
                                      state.league.entries
                                    )}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* MODE: KNOCKOUT */}
              {mode === 'knockout' && (
                <>
                  {knockoutRounds.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500">
                      暂无淘汰赛签表数据
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {knockoutChampionLabel && (
                        <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm font-extrabold text-amber-900">
                          <Trophy className="h-4 w-4 text-amber-600" />
                          <span>冠军：{knockoutChampionLabel}</span>
                        </div>
                      )}

                      {knockoutRounds.map((round) => (
                        <div
                          key={round.roundNumber}
                          className="overflow-hidden rounded-xl border border-slate-300"
                        >
                          <div className="bg-slate-800 px-3 py-1.5 text-xs font-extrabold text-white">
                            {getRoundDisplayName(round.roundNumber, knockoutRounds.length)}
                          </div>
                          <div className="divide-y divide-slate-200 bg-white">
                            {round.matches.map((match) => {
                              const seedA = getEntrySeed(
                                match.teamAEntryId,
                                state.knockout.entries
                              );
                              const seedB = getEntrySeed(
                                match.teamBEntryId,
                                state.knockout.entries
                              );
                              const nameA = match.isByeA
                                ? 'BYE'
                                : match.teamAEntryId
                                  ? getEntryDisplayName(
                                      match.teamAEntryId,
                                      state.knockout.entries
                                    )
                                  : '待定';
                              const nameB = match.isByeB
                                ? 'BYE'
                                : match.teamBEntryId
                                  ? getEntryDisplayName(
                                      match.teamBEntryId,
                                      state.knockout.entries
                                    )
                                  : '待定';

                              return (
                                <div key={match.id} className="px-3 py-2 text-xs">
                                  <div className="flex items-center justify-between gap-2 py-0.5">
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      {seedA !== undefined && (
                                        <span className="rounded bg-amber-100 px-1 py-0.5 text-[10px] font-bold text-amber-900">
                                          #{seedA}
                                        </span>
                                      )}
                                      <span
                                        className={`truncate font-semibold ${
                                          match.isByeA
                                            ? 'italic text-slate-400'
                                            : match.score?.winner === 'A'
                                              ? 'font-extrabold text-court-green'
                                              : 'text-slate-900'
                                        }`}
                                      >
                                        {nameA}
                                      </span>
                                    </div>
                                    <span className="font-mono font-bold text-slate-900">
                                      {match.status === 'bye'
                                        ? match.isByeB
                                          ? '轮空晋级'
                                          : ''
                                        : match.score
                                          ? match.score.walkover
                                            ? match.score.winner === 'A'
                                              ? 'WO胜'
                                              : '-'
                                            : match.score.gamesA
                                          : ''}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2 py-0.5">
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      {seedB !== undefined && (
                                        <span className="rounded bg-amber-100 px-1 py-0.5 text-[10px] font-bold text-amber-900">
                                          #{seedB}
                                        </span>
                                      )}
                                      <span
                                        className={`truncate font-semibold ${
                                          match.isByeB
                                            ? 'italic text-slate-400'
                                            : match.score?.winner === 'B'
                                              ? 'font-extrabold text-court-green'
                                              : 'text-slate-900'
                                        }`}
                                      >
                                        {nameB}
                                      </span>
                                    </div>
                                    <span className="font-mono font-bold text-slate-900">
                                      {match.status === 'bye'
                                        ? match.isByeA
                                          ? '轮空晋级'
                                          : ''
                                        : match.score
                                          ? match.score.walkover
                                            ? match.score.winner === 'B'
                                              ? 'WO胜'
                                              : '-'
                                            : match.score.gamesB
                                          : ''}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* MODE: ORDER OF PLAY */}
              {mode === 'orderOfPlay' && (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 text-xs font-extrabold text-slate-800">
                      当前场地分配（Order of Play）
                    </div>
                    <div className="space-y-2">
                      {state.orderOfPlay.courts.map((court) => {
                        const match = court.currentMatchId
                          ? orderOfPlayData.matchMap.get(court.currentMatchId)
                          : undefined;
                        return (
                          <div
                            key={court.id}
                            className="overflow-hidden rounded-xl border border-slate-300"
                          >
                            <div
                              className={`flex items-center justify-between px-3 py-1.5 text-xs font-bold ${
                                match
                                  ? 'bg-court-green text-white'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <span>{court.name}</span>
                              <span>{match ? `进行中 · ${match.label}` : '空闲'}</span>
                            </div>
                            <div className="bg-white px-3 py-2.5 text-xs">
                              {match ? (
                                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 font-semibold">
                                  <div className="text-right">
                                    {renderPlayerNames(match.teamAPlayerIds, getPlayerById)}
                                  </div>
                                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-extrabold text-slate-800">
                                    VS
                                  </span>
                                  <div className="text-left">
                                    {renderPlayerNames(match.teamBPlayerIds, getPlayerById)}
                                  </div>
                                </div>
                              ) : (
                                <div className="text-center text-slate-400">暂无正在进行的比赛</div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-xs font-extrabold text-slate-800">
                      待命队列（Up Next · 共 {orderOfPlayData.queue.length} 场）
                    </div>
                    {orderOfPlayData.queue.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-300 py-4 text-center text-xs text-slate-500">
                        当前无待开打场次
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-300 bg-white">
                        {orderOfPlayData.queue.slice(0, 12).map((item, idx) => (
                          <div
                            key={item.match.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-bold text-slate-500">
                                #{idx + 1} · {item.match.label}
                              </div>
                              <div className="mt-0.5 font-semibold text-slate-900">
                                {renderPlayerNames(item.match.teamAPlayerIds, getPlayerById)}{' '}
                                <span className="mx-1 text-slate-400">vs</span>{' '}
                                {renderPlayerNames(item.match.teamBPlayerIds, getPlayerById)}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                                item.ready
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {item.ready ? '待命 ✓' : '等待完赛'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Poster Footer */}
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
              <span>网球排表与现场调度助手</span>
              <span>高对比高清导出</span>
            </div>
          </div>
        </div>

        {/* Bottom Primary CTA */}
        <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-3 pb-safe">
          <button
            type="button"
            disabled={isExporting}
            onClick={handleGenerateAndDownload}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-court-green px-4 text-base font-bold text-white shadow-sm transition-colors hover:bg-court-greenLight active:scale-[0.99] disabled:opacity-60"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>正在生成高清图片...</span>
              </>
            ) : (
              <>
                <Download className="h-5 w-5" />
                <span>生成并下载高清图</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ExportCanvasModal;
