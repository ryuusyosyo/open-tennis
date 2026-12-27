import React, { useEffect, useMemo, useState } from 'react';
import { Equal, Minus, Plus, RotateCcw, Trophy, X } from 'lucide-react';
import { useI18n } from '../i18n';
import type { GameFormat, MatchScore } from '../types/tournament';
import { getGameFormatFullLabel, getGameFormatOption } from '../utils/gameFormat';
import type { ScorePickerModalProps } from './componentTypes';

interface ScorePreset {
  a: number;
  b: number;
}

const PRESETS_4_FIXED_A: ScorePreset[] = [
  { a: 4, b: 0 },
  { a: 3, b: 1 },
];

const PRESETS_4_FIXED_B: ScorePreset[] = [
  { a: 1, b: 3 },
  { a: 0, b: 4 },
];

const PRESETS_3_A: ScorePreset[] = [
  { a: 3, b: 0 },
  { a: 3, b: 1 },
  { a: 3, b: 2 },
];

const PRESETS_3_B: ScorePreset[] = [
  { a: 0, b: 3 },
  { a: 1, b: 3 },
  { a: 2, b: 3 },
];

const PRESETS_4_A: ScorePreset[] = [
  { a: 4, b: 0 },
  { a: 4, b: 1 },
  { a: 4, b: 2 },
  { a: 4, b: 3 },
];

const PRESETS_4_B: ScorePreset[] = [
  { a: 0, b: 4 },
  { a: 1, b: 4 },
  { a: 2, b: 4 },
  { a: 3, b: 4 },
];

const PRESETS_6_A: ScorePreset[] = [
  { a: 6, b: 0 },
  { a: 6, b: 1 },
  { a: 6, b: 2 },
  { a: 6, b: 3 },
  { a: 6, b: 4 },
  { a: 7, b: 5 },
  { a: 7, b: 6 },
];

const PRESETS_6_B: ScorePreset[] = [
  { a: 0, b: 6 },
  { a: 1, b: 6 },
  { a: 2, b: 6 },
  { a: 3, b: 6 },
  { a: 4, b: 6 },
  { a: 5, b: 7 },
  { a: 6, b: 7 },
];

function getPresetsByFormat(format: GameFormat): {
  a: ScorePreset[];
  b: ScorePreset[];
  draws: ScorePreset[];
} {
  if (format === '4_fixed') {
    return {
      a: PRESETS_4_FIXED_A,
      b: PRESETS_4_FIXED_B,
      draws: [{ a: 2, b: 2 }],
    };
  }
  if (format === 3) {
    return {
      a: PRESETS_3_A,
      b: PRESETS_3_B,
      draws: [{ a: 2, b: 2 }],
    };
  }
  if (format === 4) {
    return {
      a: PRESETS_4_A,
      b: PRESETS_4_B,
      draws: [
        { a: 3, b: 3 },
        { a: 2, b: 2 },
      ],
    };
  }
  return {
    a: PRESETS_6_A,
    b: PRESETS_6_B,
    draws: [],
  };
}

export const ScorePickerModal: React.FC<ScorePickerModalProps> = ({
  open,
  title,
  teamALabel,
  teamBLabel,
  gameFormat,
  initialScore,
  allowWalkover = false,
  allowDraw = true,
  onSave,
  onClear,
  onClose,
}) => {
  const { locale, t } = useI18n();
  const [gamesA, setGamesA] = useState<number>(0);
  const [gamesB, setGamesB] = useState<number>(0);
  const [walkoverWinner, setWalkoverWinner] = useState<'A' | 'B' | null>(null);
  const [useTiebreak, setUseTiebreak] = useState<boolean>(false);
  const [tiebreakA, setTiebreakA] = useState<number>(7);
  const [tiebreakB, setTiebreakB] = useState<number>(5);

  useEffect(() => {
    if (!open) return;
    if (initialScore) {
      setGamesA(initialScore.gamesA);
      setGamesB(initialScore.gamesB);
      setWalkoverWinner(
        initialScore.walkover && (initialScore.winner === 'A' || initialScore.winner === 'B')
          ? initialScore.winner
          : null
      );
      const hasTb =
        initialScore.tiebreakA !== undefined && initialScore.tiebreakB !== undefined;
      setUseTiebreak(hasTb);
      setTiebreakA(initialScore.tiebreakA ?? (initialScore.winner === 'A' ? 7 : 5));
      setTiebreakB(initialScore.tiebreakB ?? (initialScore.winner === 'B' ? 7 : 5));
    } else {
      setGamesA(0);
      setGamesB(0);
      setWalkoverWinner(null);
      setUseTiebreak(false);
      setTiebreakA(7);
      setTiebreakB(5);
    }
  }, [open, initialScore]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const isSixGameTiebreak =
    gameFormat === 6 &&
    walkoverWinner === null &&
    ((gamesA === 7 && gamesB === 6) || (gamesA === 6 && gamesB === 7));

  const winner: 'A' | 'B' | 'draw' | null = useMemo(() => {
    if (walkoverWinner) return walkoverWinner;
    if (gamesA > gamesB) return 'A';
    if (gamesB > gamesA) return 'B';
    if (allowDraw && gamesA === gamesB && gamesA > 0) return 'draw';
    return null;
  }, [walkoverWinner, gamesA, gamesB, allowDraw]);

  const canSave = winner !== null;

  if (!open) return null;

  const { a: presetsA, b: presetsB, draws: drawPresets } = getPresetsByFormat(gameFormat);
  const woGames = getGameFormatOption(gameFormat).woGames;

  const selectPreset = (a: number, b: number) => {
    setWalkoverWinner(null);
    setGamesA(a);
    setGamesB(b);
    if (gameFormat === 6 && ((a === 7 && b === 6) || (a === 6 && b === 7))) {
      setTiebreakA(a > b ? 7 : 5);
      setTiebreakB(b > a ? 7 : 5);
    } else {
      setUseTiebreak(false);
    }
  };

  const adjustGames = (side: 'A' | 'B', delta: number) => {
    setWalkoverWinner(null);
    if (side === 'A') {
      const next = Math.max(0, Math.min(20, gamesA + delta));
      setGamesA(next);
      if (!(gameFormat === 6 && ((next === 7 && gamesB === 6) || (next === 6 && gamesB === 7)))) {
        setUseTiebreak(false);
      }
    } else {
      const next = Math.max(0, Math.min(20, gamesB + delta));
      setGamesB(next);
      if (!(gameFormat === 6 && ((gamesA === 7 && next === 6) || (gamesA === 6 && next === 7)))) {
        setUseTiebreak(false);
      }
    }
  };

  const handleSelectWalkover = (side: 'A' | 'B') => {
    if (walkoverWinner === side) {
      setWalkoverWinner(null);
      return;
    }
    setWalkoverWinner(side);
    setUseTiebreak(false);
    setGamesA(side === 'A' ? woGames : 0);
    setGamesB(side === 'B' ? woGames : 0);
  };

  const handleSave = () => {
    if (!winner) return;
    const score: MatchScore = {
      gamesA,
      gamesB,
      winner,
      ...(walkoverWinner ? { walkover: true } : {}),
      ...(isSixGameTiebreak && useTiebreak
        ? { tiebreakA, tiebreakB }
        : {}),
    };
    onSave(score);
  };

  const isPresetActive = (a: number, b: number) =>
    walkoverWinner === null && gamesA === a && gamesB === b;

  const gridColsClass =
    presetsA.length <= 2
      ? 'grid-cols-2'
      : presetsA.length === 3
        ? 'grid-cols-3'
        : 'grid-cols-4';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border-t-2 sm:border-2 border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="min-w-0 pr-2">
            <h3 className="truncate text-base font-extrabold text-slate-900">
              {title}
            </h3>
            <p className="text-xs font-semibold text-slate-500">
              {getGameFormatFullLabel(gameFormat, locale)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700 active:bg-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Scoreboard preview */}
          <div className="rounded-2xl border-2 border-slate-300 bg-slate-900 p-3 text-white">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <div
                className={`rounded-xl p-2 text-center transition-colors ${
                  winner === 'A'
                    ? 'bg-court-green ring-2 ring-court-ball'
                    : winner === 'draw'
                      ? 'bg-amber-900/70 ring-1 ring-amber-300'
                      : 'bg-slate-800'
                }`}
              >
                <div className="text-[11px] font-bold text-slate-300">{t('scoreModal.sideA')}</div>
                <div className="mt-0.5 line-clamp-2 text-sm font-extrabold leading-tight break-words">
                  {teamALabel}
                </div>
                {winner === 'A' && (
                  <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-court-ball px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                    <Trophy className="h-3 w-3" />
                    {walkoverWinner === 'A' ? t('common.woWin') : t('common.win')}
                  </div>
                )}
              </div>

              <div className="px-1 text-center">
                {walkoverWinner ? (
                  <div className="rounded-lg bg-purple-600 px-2.5 py-1 text-sm font-black tracking-wider">
                    WO
                  </div>
                ) : (
                  <div className="flex items-baseline justify-center gap-1.5 font-black tabular-nums">
                    <span className="text-3xl">{gamesA}</span>
                    <span className="text-xl text-slate-400">-</span>
                    <span className="text-3xl">{gamesB}</span>
                  </div>
                )}
                {winner === 'draw' && (
                  <div className="mt-1 inline-flex items-center gap-0.5 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black text-slate-950">
                    <Equal className="h-3 w-3" />
                    {t('common.draw')}
                  </div>
                )}
                {isSixGameTiebreak && useTiebreak && (
                  <div className="mt-0.5 text-xs font-bold text-court-ball tabular-nums">
                    ({tiebreakA}-{tiebreakB})
                  </div>
                )}
              </div>

              <div
                className={`rounded-xl p-2 text-center transition-colors ${
                  winner === 'B'
                    ? 'bg-court-blue ring-2 ring-court-ball'
                    : winner === 'draw'
                      ? 'bg-amber-900/70 ring-1 ring-amber-300'
                      : 'bg-slate-800'
                }`}
              >
                <div className="text-[11px] font-bold text-slate-300">{t('scoreModal.sideB')}</div>
                <div className="mt-0.5 line-clamp-2 text-sm font-extrabold leading-tight break-words">
                  {teamBLabel}
                </div>
                {winner === 'B' && (
                  <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-court-ball px-2 py-0.5 text-[10px] font-extrabold text-slate-950">
                    <Trophy className="h-3 w-3" />
                    {walkoverWinner === 'B' ? t('common.woWin') : t('common.win')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quick presets */}
          <div className="space-y-2.5">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-extrabold text-court-green">
                  {t('scoreModal.quickA')}
                </span>
                <span className="truncate max-w-[180px] text-xs font-semibold text-slate-500">
                  {teamALabel}
                </span>
              </div>
              <div className={`grid ${gridColsClass} gap-2`}>
                {presetsA.map((p) => {
                  const active = isPresetActive(p.a, p.b);
                  return (
                    <button
                      key={`a-${p.a}-${p.b}`}
                      type="button"
                      onClick={() => selectPreset(p.a, p.b)}
                      className={`min-h-[46px] rounded-xl border-2 text-base font-extrabold tabular-nums transition-colors ${
                        active
                          ? 'border-court-green bg-court-green text-white shadow-sm'
                          : 'border-slate-300 bg-white text-slate-900 active:bg-emerald-50'
                      }`}
                    >
                      {p.a}-{p.b}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-extrabold text-court-blue">
                  {t('scoreModal.quickB')}
                </span>
                <span className="truncate max-w-[180px] text-xs font-semibold text-slate-500">
                  {teamBLabel}
                </span>
              </div>
              <div className={`grid ${gridColsClass} gap-2`}>
                {presetsB.map((p) => {
                  const active = isPresetActive(p.a, p.b);
                  return (
                    <button
                      key={`b-${p.a}-${p.b}`}
                      type="button"
                      onClick={() => selectPreset(p.a, p.b)}
                      className={`min-h-[46px] rounded-xl border-2 text-base font-extrabold tabular-nums transition-colors ${
                        active
                          ? 'border-court-blue bg-court-blue text-white shadow-sm'
                          : 'border-slate-300 bg-white text-slate-900 active:bg-blue-50'
                      }`}
                    >
                      {p.a}-{p.b}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Draw quick presets */}
            {allowDraw && drawPresets.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-amber-800">
                    {t('scoreModal.quickDraw')}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {t('scoreModal.quickDrawHint')}
                  </span>
                </div>
                <div
                  className={`grid gap-2 ${
                    drawPresets.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                  }`}
                >
                  {drawPresets.map((p) => {
                    const active = isPresetActive(p.a, p.b);
                    return (
                      <button
                        key={`d-${p.a}-${p.b}`}
                        type="button"
                        onClick={() => selectPreset(p.a, p.b)}
                        className={`min-h-[46px] rounded-xl border-2 text-base font-extrabold tabular-nums transition-colors ${
                          active
                            ? 'border-amber-600 bg-amber-500 text-slate-950 shadow-sm'
                            : 'border-amber-300 bg-amber-50 text-amber-950 active:bg-amber-100'
                        }`}
                      >
                        {t('scoreModal.drawOption', { a: p.a, b: p.b })}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Optional Tiebreak score for 7-6 / 6-7 */}
          {isSixGameTiebreak && (
            <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-950">
                  {t('scoreModal.tiebreakLabel')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const next = !useTiebreak;
                    setUseTiebreak(next);
                    if (next) {
                      setTiebreakA(gamesA > gamesB ? 7 : 5);
                      setTiebreakB(gamesB > gamesA ? 7 : 5);
                    }
                  }}
                  className={`min-h-[44px] rounded-lg border px-3 text-xs font-bold ${
                    useTiebreak
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-amber-400 bg-white text-amber-900'
                  }`}
                >
                  {useTiebreak ? t('scoreModal.tiebreakOn') : t('scoreModal.tiebreakAdd')}
                </button>
              </div>
              {useTiebreak && (
                <div className="mt-2.5 grid grid-cols-2 gap-3">
                  <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-white px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setTiebreakA((v) => Math.max(0, v - 1))}
                      aria-label="左方抢七减一"
                      className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="text-lg font-black tabular-nums text-slate-900">
                      {tiebreakA}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTiebreakA((v) => Math.min(30, v + 1))}
                      aria-label="左方抢七加一"
                      className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-amber-300 bg-white px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setTiebreakB((v) => Math.max(0, v - 1))}
                      aria-label="右方抢七减一"
                      className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="text-lg font-black tabular-nums text-slate-900">
                      {tiebreakB}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTiebreakB((v) => Math.min(30, v + 1))}
                      aria-label="右方抢七加一"
                      className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Custom +/- game score */}
          <div className="rounded-xl border border-slate-300 bg-slate-50 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700">
                {t('scoreModal.customLabel')}
              </span>
              {allowDraw && (
                <span className="text-[11px] font-semibold text-slate-500">
                  {t('scoreModal.customDrawHint')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-xl border border-slate-300 bg-white px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => adjustGames('A', -1)}
                  aria-label="Side A -1"
                  className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <div className="text-center">
                  <div className="text-[10px] font-bold text-slate-500">{t('scoreModal.leftShort')}</div>
                  <div className="text-lg font-black tabular-nums text-slate-900 leading-tight">
                    {gamesA}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => adjustGames('A', 1)}
                  aria-label="Side A +1"
                  className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-300 bg-white px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => adjustGames('B', -1)}
                  aria-label="Side B -1"
                  className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <div className="text-center">
                  <div className="text-[10px] font-bold text-slate-500">{t('scoreModal.rightShort')}</div>
                  <div className="text-lg font-black tabular-nums text-slate-900 leading-tight">
                    {gamesB}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => adjustGames('B', 1)}
                  aria-label="Side B +1"
                  className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-900 active:bg-slate-200"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Walkover buttons */}
          {allowWalkover && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleSelectWalkover('A')}
                className={`min-h-[46px] rounded-xl border-2 px-3 text-xs font-extrabold transition-colors ${
                  walkoverWinner === 'A'
                    ? 'border-purple-700 bg-purple-700 text-white'
                    : 'border-purple-300 bg-purple-50 text-purple-900 active:bg-purple-100'
                }`}
              >
                {t('scoreModal.woLeft')}
              </button>
              <button
                type="button"
                onClick={() => handleSelectWalkover('B')}
                className={`min-h-[46px] rounded-xl border-2 px-3 text-xs font-extrabold transition-colors ${
                  walkoverWinner === 'B'
                    ? 'border-purple-700 bg-purple-700 text-white'
                    : 'border-purple-300 bg-purple-50 text-purple-900 active:bg-purple-100'
                }`}
              >
                {t('scoreModal.woRight')}
              </button>
            </div>
          )}

          {!canSave && (
            <p className="text-center text-xs font-bold text-amber-800">
              {allowDraw
                ? t('scoreModal.invalidDrawAllowed')
                : t('scoreModal.invalidNoDraw')}
            </p>
          )}
        </div>

        {/* Footer actions */}
        <div className="border-t border-slate-200 bg-white px-4 pt-3 pb-safe">
          <div className="flex items-center gap-2.5">
            {initialScore && onClear && (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  onClose();
                }}
                className="flex min-h-[48px] shrink-0 items-center justify-center gap-1 rounded-xl border-2 border-red-300 bg-red-50 px-3 text-sm font-bold text-red-700 active:bg-red-100"
              >
                <RotateCcw className="h-4 w-4" />
                {t('common.clear')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] flex-1 rounded-xl border-2 border-slate-300 bg-slate-100 px-3 text-sm font-bold text-slate-800 active:bg-slate-200"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={handleSave}
              className={`min-h-[48px] flex-[1.5] rounded-xl px-4 text-sm font-extrabold text-white shadow-sm transition-opacity ${
                canSave
                  ? 'bg-court-green active:bg-court-greenLight'
                  : 'cursor-not-allowed bg-slate-300 text-slate-500'
              }`}
            >
              {t('common.confirmSave')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
