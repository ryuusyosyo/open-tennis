import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Dices,
  Hash,
  Image as ImageIcon,
  Minus,
  Plus,
  Sparkles,
} from 'lucide-react';
import { generateQuickDrawSchedule } from '../algorithms';
import { useI18n } from '../i18n';
import { useTournamentStore } from '../store/useTournamentStore';
import type {
  QuickDrawConfig,
  QuickDrawMatchType,
  QuickDrawResult,
} from '../types/tournament';
import { QuickDrawPosterModal } from './QuickDrawPosterModal';

const QUICK_DRAW_STORAGE_KEY = 'tennis-draw-app:quick-draw:v1';

const PLAYER_PRESETS_DOUBLES = [6, 8, 9, 12, 15, 16];
const PLAYER_PRESETS_SINGLES = [4, 6, 8, 10, 12, 15];
const ROUND_PRESETS = [6, 8, 10, 12, 15];

interface PersistedQuickDraw {
  config: Required<QuickDrawConfig>;
  result: QuickDrawResult | null;
}

const DEFAULT_CONFIG: Required<QuickDrawConfig> = {
  matchType: 'doubles',
  playerCount: 15,
  courtCount: 3,
  roundCount: 12,
  shuffleSeed: 0,
};

function loadQuickDrawState(): PersistedQuickDraw {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { config: DEFAULT_CONFIG, result: null };
    }
    const raw = window.localStorage.getItem(QUICK_DRAW_STORAGE_KEY);
    if (!raw) return { config: DEFAULT_CONFIG, result: null };
    const parsed = JSON.parse(raw) as Partial<PersistedQuickDraw>;
    if (!parsed || !parsed.config) {
      return { config: DEFAULT_CONFIG, result: null };
    }
    const cfg = parsed.config;
    const matchType: QuickDrawMatchType =
      cfg.matchType === 'singles' ? 'singles' : 'doubles';
    const minP = matchType === 'doubles' ? 4 : 2;
    const playerCount = Math.max(
      minP,
      Math.min(24, Math.floor(Number(cfg.playerCount) || 15))
    );
    const courtCount = Math.max(1, Math.min(6, Math.floor(Number(cfg.courtCount) || 3)));
    const roundCount = Math.max(1, Math.min(24, Math.floor(Number(cfg.roundCount) || 12)));
    const shuffleSeed = Math.max(0, Math.floor(Number(cfg.shuffleSeed) || 0));

    const loadedConfig: Required<QuickDrawConfig> = {
      matchType,
      playerCount,
      courtCount,
      roundCount,
      shuffleSeed,
    };

    const hasValidResult =
      parsed.result &&
      Array.isArray(parsed.result.rounds) &&
      typeof parsed.result.maxCourtSpread === 'number';

    return {
      config: loadedConfig,
      result: hasValidResult ? parsed.result! : null,
    };
  } catch {
    return { config: DEFAULT_CONFIG, result: null };
  }
}

export const QuickDrawPanel: React.FC = () => {
  const { state } = useTournamentStore();
  const { t } = useI18n();
  const initial = useMemo(() => loadQuickDrawState(), []);

  const [config, setConfig] = useState<Required<QuickDrawConfig>>(initial.config);
  const [playerInput, setPlayerInput] = useState<string>(String(initial.config.playerCount));
  const [roundInput, setRoundInput] = useState<string>(String(initial.config.roundCount));
  const [result, setResult] = useState<QuickDrawResult | null>(initial.result);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [showStats, setShowStats] = useState(false);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          QUICK_DRAW_STORAGE_KEY,
          JSON.stringify({ config, result })
        );
      }
    } catch {
      // ignore quota errors
    }
  }, [config, result]);

  const perCourt = config.matchType === 'doubles' ? 4 : 2;
  const minPlayers = perCourt;
  const maxCourtsByPlayers = Math.max(1, Math.min(6, Math.floor(config.playerCount / perCourt)));
  const courtOptions = [1, 2, 3, 4, 5, 6];

  const handleMatchTypeChange = (matchType: QuickDrawMatchType) => {
    setErrorMsg(null);
    const nextPerCourt = matchType === 'doubles' ? 4 : 2;
    const nextPlayers = Math.max(nextPerCourt, config.playerCount);
    const nextMaxCourts = Math.max(1, Math.min(6, Math.floor(nextPlayers / nextPerCourt)));
    setPlayerInput(String(nextPlayers));
    setConfig((prev) => ({
      ...prev,
      matchType,
      playerCount: nextPlayers,
      courtCount: Math.min(prev.courtCount, nextMaxCourts),
    }));
  };

  const handlePlayerCountChange = (nextVal: number) => {
    setErrorMsg(null);
    const clamped = Math.max(minPlayers, Math.min(24, Math.floor(nextVal)));
    const nextMaxCourts = Math.max(1, Math.min(6, Math.floor(clamped / perCourt)));
    setPlayerInput(String(clamped));
    setConfig((prev) => ({
      ...prev,
      playerCount: clamped,
      courtCount: Math.min(prev.courtCount, nextMaxCourts),
    }));
  };

  const handlePlayerInputChange = (raw: string) => {
    setErrorMsg(null);
    const digitsOnly = raw.replace(/[^\d]/g, '').slice(0, 2);
    setPlayerInput(digitsOnly);
    if (digitsOnly === '') return;
    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isNaN(parsed) && parsed >= minPlayers && parsed <= 24) {
      const nextMaxCourts = Math.max(1, Math.min(6, Math.floor(parsed / perCourt)));
      setConfig((prev) => ({
        ...prev,
        playerCount: parsed,
        courtCount: Math.min(prev.courtCount, nextMaxCourts),
      }));
    }
  };

  const commitPlayerInput = (): number => {
    const parsed = Number.parseInt(playerInput, 10);
    const clamped = Number.isNaN(parsed)
      ? config.playerCount
      : Math.max(minPlayers, Math.min(24, parsed));
    handlePlayerCountChange(clamped);
    return clamped;
  };

  const handleRoundCountChange = (nextVal: number) => {
    setErrorMsg(null);
    const clamped = Math.max(1, Math.min(24, Math.floor(nextVal)));
    setRoundInput(String(clamped));
    setConfig((prev) => ({ ...prev, roundCount: clamped }));
  };

  const handleRoundInputChange = (raw: string) => {
    setErrorMsg(null);
    const digitsOnly = raw.replace(/[^\d]/g, '').slice(0, 2);
    setRoundInput(digitsOnly);
    if (digitsOnly === '') return;
    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 24) {
      setConfig((prev) => ({ ...prev, roundCount: parsed }));
    }
  };

  const commitRoundInput = (): number => {
    const parsed = Number.parseInt(roundInput, 10);
    const clamped = Number.isNaN(parsed)
      ? config.roundCount
      : Math.max(1, Math.min(24, parsed));
    handleRoundCountChange(clamped);
    return clamped;
  };

  const runGenerate = (nextSeed: number) => {
    setErrorMsg(null);
    const finalPlayerCount = commitPlayerInput();
    const finalRoundCount = commitRoundInput();
    const finalMaxCourts = Math.max(
      1,
      Math.min(6, Math.floor(finalPlayerCount / perCourt))
    );
    const nextConfig: Required<QuickDrawConfig> = {
      ...config,
      playerCount: finalPlayerCount,
      roundCount: finalRoundCount,
      courtCount: Math.min(config.courtCount, finalMaxCourts),
      shuffleSeed: nextSeed,
    };
    try {
      const generated = generateQuickDrawSchedule(nextConfig);
      setConfig(nextConfig);
      setResult(generated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '排表生成失败，请检查参数');
    }
  };

  const hasAnyResting = useMemo(
    () => (result ? result.rounds.some((r) => r.restingNumbers.length > 0) : false),
    [result]
  );

  const playerPresets =
    config.matchType === 'doubles' ? PLAYER_PRESETS_DOUBLES : PLAYER_PRESETS_SINGLES;

  return (
    <div className="space-y-3.5">
      {/* 配置卡片 */}
      <section className="rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-court-green text-white">
            <Hash className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-base font-extrabold text-slate-900">
              {t('quickDraw.title')}
            </h1>
            <p className="text-xs font-semibold text-slate-500">
              {t('quickDraw.subtitle')}
            </p>
          </div>
        </div>

        {/* 单打 / 双打 */}
        <div className="space-y-1.5">
          <div className="text-xs font-extrabold text-slate-700">{t('quickDraw.matchType')}</div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'doubles', label: t('quickDraw.doublesOption') },
                { value: 'singles', label: t('quickDraw.singlesOption') },
              ] as const
            ).map((opt) => {
              const active = config.matchType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleMatchTypeChange(opt.value)}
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

        {/* 人数设定 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700">
              {t('quickDraw.playerCountLabel', { n: config.playerCount })}
            </span>
            <span className="text-[11px] font-bold text-slate-500">
              {t('quickDraw.playerCountRange', { min: minPlayers })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="减少人数"
              disabled={config.playerCount <= minPlayers}
              onClick={() => handlePlayerCountChange(config.playerCount - 1)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-50 text-slate-900 disabled:opacity-40 active:bg-slate-200"
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label="参加人数"
              value={playerInput}
              onChange={(e) => handlePlayerInputChange(e.target.value)}
              onBlur={commitPlayerInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitPlayerInput();
              }}
              className="h-11 min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white text-center text-base font-black text-slate-900 tabular-nums focus:border-court-green focus:outline-none"
            />
            <button
              type="button"
              aria-label="增加人数"
              disabled={config.playerCount >= 24}
              onClick={() => handlePlayerCountChange(config.playerCount + 1)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-50 text-slate-900 disabled:opacity-40 active:bg-slate-200"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {playerPresets.map((n) => {
              const active = config.playerCount === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => handlePlayerCountChange(n)}
                  className={`min-h-[38px] rounded-lg border text-xs font-extrabold tabular-nums ${
                    active
                      ? 'border-court-green bg-emerald-50 text-court-green'
                      : 'border-slate-300 bg-slate-50 text-slate-700 active:bg-slate-200'
                  }`}
                >
                  {t('common.playerCountUnit', { n })}
                </button>
              );
            })}
          </div>
        </div>

        {/* 场地面数 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700">{t('quickDraw.courtCountLabel')}</span>
            <span className="text-[11px] font-bold text-slate-500">
              {t('quickDraw.courtCountMax', { max: maxCourtsByPlayers })}
            </span>
          </div>
          <div
            className={`grid gap-1.5 ${
              courtOptions.length > 4 ? 'grid-cols-6' : 'grid-cols-4'
            }`}
          >
            {courtOptions.map((c) => {
              const disabled = c > maxCourtsByPlayers;
              const active = !disabled && config.courtCount === c;
              return (
                <button
                  key={c}
                  type="button"
                  disabled={disabled}
                  onClick={() => setConfig((prev) => ({ ...prev, courtCount: c }))}
                  className={`min-h-[44px] rounded-xl border-2 text-sm font-extrabold tabular-nums transition-colors ${
                    active
                      ? 'border-court-blue bg-court-blue text-white shadow-sm'
                      : disabled
                        ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'border-slate-300 bg-slate-50 text-slate-800 active:bg-slate-200'
                  }`}
                >
                  {t('common.courtCountUnit', { n: c })}
                </button>
              );
            })}
          </div>
        </div>

        {/* 生成轮数 */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700">{t('quickDraw.roundCountLabel')}</span>
            <span className="text-[11px] font-bold text-slate-500">
              {t('quickDraw.roundDistribution', {
                playing: Math.min(config.courtCount, maxCourtsByPlayers) * perCourt,
                resting:
                  config.playerCount -
                  Math.min(config.courtCount, maxCourtsByPlayers) * perCourt,
              })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="减少轮数"
              disabled={config.roundCount <= 1}
              onClick={() => handleRoundCountChange(config.roundCount - 1)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-50 text-slate-900 disabled:opacity-40 active:bg-slate-200"
            >
              <Minus className="h-4 w-4" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label="生成轮数"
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
              aria-label="增加轮数"
              disabled={config.roundCount >= 24}
              onClick={() => handleRoundCountChange(config.roundCount + 1)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-300 bg-slate-50 text-slate-900 disabled:opacity-40 active:bg-slate-200"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {ROUND_PRESETS.map((r) => {
              const active = config.roundCount === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => handleRoundCountChange(r)}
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

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* 主生成按钮 */}
        <div className="flex gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => runGenerate(0)}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-court-green text-sm font-extrabold text-white shadow-sm active:bg-court-greenLight"
          >
            <Sparkles className="h-4 w-4" />
            {t('quickDraw.generateBtn')}
          </button>
          <button
            type="button"
            onClick={() => runGenerate((config.shuffleSeed || 0) + 1)}
            aria-label={t('quickDraw.reshuffleBtn')}
            className="flex min-h-[48px] items-center justify-center gap-1 rounded-xl border-2 border-slate-300 bg-slate-50 px-3 text-xs font-extrabold text-slate-800 active:bg-slate-200"
          >
            <Dices className="h-4 w-4" />
            {t('quickDraw.reshuffleBtn')}
          </button>
        </div>
      </section>

      {/* 生成结果紧凑表 */}
      {result && (
        <section className="rounded-2xl border-2 border-slate-300 bg-white overflow-hidden shadow-sm">
          {/* 顶部摘要 + 一键生成图片按钮 */}
          <div className="bg-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">
                {t('quickDraw.summaryLine', {
                  type:
                    result.config.matchType === 'doubles'
                      ? t('quickDraw.doublesLabel')
                      : t('quickDraw.singlesLabel'),
                  players: result.config.playerCount,
                  courts: result.effectiveCourts,
                  rounds: result.rounds.length,
                })}
              </div>
              <div className="text-[11px] font-bold text-lime-300 tabular-nums">
                {t('quickDraw.playedRange', {
                  range:
                    result.minPlayed === result.maxPlayed
                      ? t('quickDraw.playedExact', { n: result.minPlayed })
                      : t('quickDraw.playedBetween', {
                          min: result.minPlayed,
                          max: result.maxPlayed,
                        }),
                })}
                {' · '}
                {!hasAnyResting
                  ? t('quickDraw.noRestingAll')
                  : result.maxConsecutiveRest <= 1
                    ? t('quickDraw.zeroConsecutiveRest')
                    : t('quickDraw.maxConsecutiveRest', {
                        n: result.maxConsecutiveRest,
                      })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPosterOpen(true)}
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-court-ball px-3 text-xs font-black text-slate-950 shadow-sm active:bg-lime-300"
            >
              <ImageIcon className="h-4 w-4" />
              {t('quickDraw.exportImgBtn')}
            </button>
          </div>

          {/* 390px 移动端超紧凑表体（零横向滚动条） */}
          {result.effectiveCourts <= 3 ? (
            <div className="w-full">
              <table className="w-full table-fixed border-collapse text-center">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-[11px] font-extrabold border-b border-slate-300">
                    <th className="py-1.5 w-8 border-r border-slate-200">{t('quickDraw.colRound')}</th>
                    {Array.from({ length: result.effectiveCourts }, (_, i) => (
                      <th
                        key={i}
                        className="py-1.5 border-r border-slate-200 last:border-r-0"
                      >
                        {t('common.courtN', { n: i + 1 })}
                      </th>
                    ))}
                    {hasAnyResting && (
                      <th className="py-1.5 w-[64px] bg-amber-50 text-amber-900">
                        {t('quickDraw.colRest')}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {result.rounds.map((round, idx) => (
                    <tr
                      key={round.roundNumber}
                      className={`border-b border-slate-200 last:border-b-0 ${
                        idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/80'
                      }`}
                    >
                      <td className="py-1.5 border-r border-slate-200 text-[11px] font-black text-court-green tabular-nums">
                        R{round.roundNumber}
                      </td>
                      {round.matches.map((m) => (
                        <td
                          key={m.courtNumber}
                          className="py-1.5 px-0.5 border-r border-slate-200 last:border-r-0 text-[11px] font-extrabold text-slate-900 tabular-nums"
                        >
                          <span>{m.teamA.join('·')}</span>
                          <span className="mx-0.5 text-[10px] font-bold text-slate-400">
                            -
                          </span>
                          <span>{m.teamB.join('·')}</span>
                        </td>
                      ))}
                      {hasAnyResting && (
                        <td className="py-1.5 px-1 bg-amber-50/60 text-[11px] font-extrabold text-amber-900 tabular-nums break-words">
                          {round.restingNumbers.length > 0
                            ? round.restingNumbers.join(', ')
                            : '-'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            /* 4~6片场在 390px 屏下按 2 列紧凑网格展示，防溢出；导出图片自动展宽为全列矩阵 */
            <div className="divide-y divide-slate-200">
              {result.rounds.map((round, idx) => (
                <div
                  key={round.roundNumber}
                  className={`px-3 py-2 space-y-1.5 ${
                    idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/80'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-court-green tabular-nums">
                      {t('common.roundLabel', { n: round.roundNumber })}
                    </span>
                    {round.restingNumbers.length > 0 && (
                      <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-extrabold text-amber-900 tabular-nums">
                        {t('common.rest')}：{round.restingNumbers.join(', ')}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {round.matches.map((m) => (
                      <div
                        key={m.courtNumber}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-extrabold tabular-nums"
                      >
                        <span className="text-[11px] font-bold text-slate-500">
                          {t('common.courtShortN', { n: m.courtNumber })}
                        </span>
                        <span className="text-slate-900">
                          {m.teamA.join('·')}
                          <span className="mx-1 text-slate-400">-</span>
                          {m.teamB.join('·')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 折叠核对各编号出场次数 */}
          <div className="border-t border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={() => setShowStats((prev) => !prev)}
              className="flex min-h-[44px] w-full items-center justify-between px-3.5 text-xs font-extrabold text-slate-700 active:bg-slate-100"
            >
              <span>{t('quickDraw.checkCountsTitle', { n: result.config.playerCount })}</span>
              {showStats ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
            </button>
            {showStats && (
              <div className="space-y-2.5 px-3 pb-3">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-700">
                  {result.config.matchType === 'doubles' && (
                    <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-900">
                      {t('quickDraw.maxPartnerBadge', { n: result.maxPartnerCount })}
                    </span>
                  )}
                  <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-blue-900">
                    {t('quickDraw.maxOpponentBadge', { n: result.maxOpponentCount })}
                  </span>
                  {result.effectiveCourts > 1 && (
                    <span className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-slate-800">
                      {t('quickDraw.maxCourtSpreadBadge', { n: result.maxCourtSpread })}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {result.playerSummaries.map((s) => (
                    <div
                      key={s.number}
                      className="rounded-lg border border-slate-200 bg-white px-1.5 py-1 text-center tabular-nums"
                    >
                      <div className="text-[11px] font-black text-slate-900">
                        {t('quickDraw.numberTag', { n: s.number })}
                      </div>
                      <div className="text-[10px] font-bold text-court-green">
                        {t('quickDraw.playRestShort', { p: s.played, r: s.rested })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {result && (
        <QuickDrawPosterModal
          open={posterOpen}
          onClose={() => setPosterOpen(false)}
          result={result}
          title={state.title}
          date={state.date}
        />
      )}
    </div>
  );
};
