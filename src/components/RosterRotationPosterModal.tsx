import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Columns2,
  Download,
  Image as ImageIcon,
  Loader2,
  Rows3,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type {
  DoublesRotationConfig,
  Match,
  Player,
  RotationRound,
} from '../types/tournament';
import {
  buildExportFilename,
  downloadDataUrl,
  exportElementToPngDataUrl,
} from '../utils/exportImage';
import { getGameFormatShortLabel } from '../utils/gameFormat';

export interface RosterRotationPosterModalProps {
  open: boolean;
  onClose: () => void;
  rounds: RotationRound[];
  config: DoublesRotationConfig;
  title: string;
  date: string;
  getPlayerById: (id: string) => Player | undefined;
}

export const RosterRotationPosterModal: React.FC<RosterRotationPosterModalProps> = ({
  open,
  onClose,
  rounds,
  config,
  title,
  date,
  getPlayerById,
}) => {
  const { locale, t } = useI18n();
  const maxCourts = useMemo(
    () => Math.max(1, ...rounds.map((r) => r.matches.length)),
    [rounds]
  );
  const hasAnyResting = useMemo(
    () => rounds.some((r) => r.restingPlayerIds.length > 0),
    [rounds]
  );

  // 默认单栏大字（一行一列，手机免放大即清），1片场且>=8轮可按需手动切双栏
  const canUseTwoCol = maxCourts === 1 && rounds.length >= 8;
  const defaultTwoCol = false;

  const [twoColLayout, setTwoColLayout] = useState<boolean>(defaultTwoCol);
  const [isGenerating, setIsGenerating] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const captureRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setTwoColLayout(defaultTwoCol);
      setImageDataUrl(null);
      setStatusMsg(null);
      setErrorMsg(null);
    }
  }, [open, defaultTwoCol, rounds]);

  const posterWidth = useMemo(() => {
    if (twoColLayout && canUseTwoCol) return 760;
    if (maxCourts === 1) return 540;
    if (maxCourts === 2) return 680;
    if (maxCourts === 3) return 800;
    if (maxCourts === 4) return 900;
    if (maxCourts === 5) return 980;
    return 1080;
  }, [twoColLayout, canUseTwoCol, maxCourts]);

  const splitHalves = useMemo(() => {
    if (!twoColLayout || !canUseTwoCol) return null;
    const mid = Math.ceil(rounds.length / 2);
    return {
      left: rounds.slice(0, mid),
      right: rounds.slice(mid),
    };
  }, [twoColLayout, canUseTwoCol, rounds]);

  const uniqueParticipantCount = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rounds) {
      for (const m of r.matches) {
        m.teamAPlayerIds.forEach((id) => ids.add(id));
        m.teamBPlayerIds.forEach((id) => ids.add(id));
      }
      r.restingPlayerIds.forEach((id) => ids.add(id));
    }
    return ids.size;
  }, [rounds]);

  const generateImage = useCallback(async () => {
    if (!captureRef.current) return;
    setIsGenerating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const dataUrl = await exportElementToPngDataUrl(captureRef.current);
      setImageDataUrl(dataUrl);
      setStatusMsg(t('quickDraw.posterReadyMsg'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate PNG');
    } finally {
      setIsGenerating(false);
    }
  }, [t]);

  useEffect(() => {
    if (!open || rounds.length === 0) return;
    const timer = window.setTimeout(() => {
      void generateImage();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, twoColLayout, locale, rounds, generateImage]);

  if (!open) return null;

  const modeLabel =
    config.mode === 'mixed' ? t('rotation.modeMixed') : t('rotation.modeFree');

  const getName = (id: string) => getPlayerById(id)?.name ?? t('common.unknownPlayer');

  const renderTeam = (ids: string[]) => (
    <span>
      {ids.map((id, idx) => {
        const player = getPlayerById(id);
        const isAbsent = player?.status === 'absent';
        return (
          <React.Fragment key={`${id}-${idx}`}>
            {idx > 0 && <span className="text-slate-400">·</span>}
            <span className={isAbsent ? 'line-through text-slate-400' : 'text-slate-900'}>
              {getName(id)}
            </span>
          </React.Fragment>
        );
      })}
    </span>
  );

  const renderMatchCell = (match: Match | undefined) => {
    if (!match) return <span className="text-slate-300">-</span>;
    return (
      <div className="leading-tight">
        <div className="text-[12px] font-extrabold">
          {renderTeam(match.teamAPlayerIds)}
          <span className="mx-1 text-[10px] font-bold text-slate-400">vs</span>
          {renderTeam(match.teamBPlayerIds)}
        </div>
        {match.score && (
          <div className="mt-0.5 inline-block rounded bg-emerald-100 px-1.5 py-0.2 text-[10px] font-black text-emerald-900 tabular-nums">
            {match.score.gamesA}-{match.score.gamesB}
          </div>
        )}
      </div>
    );
  };

  const renderTable = (tableRounds: RotationRound[]) => (
    <table className="w-full border-collapse text-center">
      <thead>
        <tr className="bg-slate-800 text-white text-[11px] font-extrabold">
          <th className="py-1.5 px-1.5 border border-slate-700 w-10">{t('quickDraw.colRound')}</th>
          {Array.from({ length: maxCourts }, (_, i) => (
            <th key={i} className="py-1.5 px-1.5 border border-slate-700">
              {t('common.courtN', { n: i + 1 })}
            </th>
          ))}
          {hasAnyResting && (
            <th className="py-1.5 px-1.5 border border-slate-700 bg-amber-900/90 text-amber-100">
              {t('quickDraw.colRest')}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {tableRounds.map((round, idx) => (
          <tr
            key={round.roundNumber}
            className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}
          >
            <td className="py-1.5 px-1 border border-slate-300 text-[12px] font-black text-court-green tabular-nums">
              R{round.roundNumber}
            </td>
            {Array.from({ length: maxCourts }, (_, cIdx) => {
              const match =
                round.matches.find((m) => m.orderIndex === cIdx) ?? round.matches[cIdx];
              return (
                <td
                  key={cIdx}
                  className="py-1.5 px-1.5 border border-slate-300 align-middle"
                >
                  {renderMatchCell(match)}
                </td>
              );
            })}
            {hasAnyResting && (
              <td className="py-1.5 px-1.5 border border-slate-300 bg-amber-50/70 text-[11px] font-extrabold text-amber-900 align-middle">
                {round.restingPlayerIds.length > 0
                  ? round.restingPlayerIds.map((id) => getName(id)).join('、')
                  : '-'}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );

  const handleDownload = () => {
    if (!imageDataUrl) return;
    const filename = buildExportFilename(
      title || '名单乱数表',
      `${uniqueParticipantCount}人-${maxCourts}场-${rounds.length}轮`,
      'png'
    );
    try {
      downloadDataUrl(imageDataUrl, filename);
      setStatusMsg('已触发 PNG 下载，手机端也可长按预览图保存转发');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '触发下载失败，请长按图片保存');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="导出名单乱数表紧凑图片"
      onClick={onClose}
    >
      {/* 离屏无缩放高清渲染容器 */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: `${posterWidth}px`,
          pointerEvents: 'none',
          zIndex: -1,
        }}
      >
        <div
          ref={captureRef}
          style={{ width: `${posterWidth}px` }}
          className="bg-white text-slate-900 overflow-hidden border border-slate-300"
        >
          <div className="bg-[#0F4C3A] text-white px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-block rounded bg-[#BEF264] px-1.5 py-0.5 text-[11px] font-black text-slate-950 shrink-0">
                {modeLabel}
              </span>
              <span className="text-[15px] font-black tracking-tight truncate">
                {title || t('app.defaultTitle')}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[12px] font-extrabold text-lime-200 tabular-nums">
                {t('common.playerCountUnit', { n: uniqueParticipantCount })} ·{' '}
                {t('common.courtCountUnit', { n: maxCourts })} ·{' '}
                {t('common.roundCountUnit', { n: rounds.length })} ·{' '}
                {getGameFormatShortLabel(config.gameFormat, locale)}
              </span>
              <span className="text-[11px] font-bold text-emerald-100 tabular-nums">
                {date}
              </span>
            </div>
          </div>

          <div className="p-2.5 bg-white">
            {splitHalves ? (
              <div className="grid grid-cols-2 gap-2 items-start">
                <div>{renderTable(splitHalves.left)}</div>
                <div>{renderTable(splitHalves.right)}</div>
              </div>
            ) : (
              renderTable(rounds)
            )}
          </div>

          <div className="px-4 py-1.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span>{t('rotation.posterFooterLeft')}</span>
            <span>{t('rotation.posterFooterRight')}</span>
          </div>
        </div>
      </div>

      {/* 前台 390px 友好弹窗 */}
      <div
        className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border-t-2 sm:border-2 border-slate-300 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-court-green text-white">
              <ImageIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 truncate">
                {t('rotation.posterModalTitle')}
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                {t('common.playerCountUnit', { n: uniqueParticipantCount })} ·{' '}
                {t('common.courtCountUnit', { n: maxCourts })} ·{' '}
                {t('common.roundCountUnit', { n: rounds.length })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {canUseTwoCol && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-xs font-extrabold text-slate-700">
                {t('quickDraw.posterLayoutLabel')}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setTwoColLayout(false)}
                  className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-extrabold border ${
                    !twoColLayout
                      ? 'border-court-green bg-court-green text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <Rows3 className="h-3.5 w-3.5" />
                  {t('quickDraw.layoutSingle')}
                </button>
                <button
                  type="button"
                  onClick={() => setTwoColLayout(true)}
                  className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-xs font-extrabold border ${
                    twoColLayout
                      ? 'border-court-green bg-court-green text-white'
                      : 'border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  {t('quickDraw.layoutDouble')}
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-bold text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && !errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-court-green" />
              <span>{statusMsg}</span>
            </div>
          )}

          <div className="rounded-xl border-2 border-slate-300 bg-slate-100 p-2 min-h-[180px] flex items-center justify-center">
            {isGenerating || !imageDataUrl ? (
              <div className="flex flex-col items-center gap-2 py-10 text-slate-600">
                <Loader2 className="h-6 w-6 animate-spin text-court-green" />
                <span className="text-xs font-bold">{t('quickDraw.posterGenerating')}</span>
              </div>
            ) : (
              <img
                src={imageDataUrl}
                alt={t('rotation.posterModalTitle')}
                className="w-full h-auto rounded-lg shadow-sm select-all"
              />
            )}
          </div>
        </div>

        <div className="border-t border-slate-200 bg-white px-4 pt-3 pb-safe">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[48px] rounded-xl border-2 border-slate-300 bg-slate-100 text-sm font-bold text-slate-800"
            >
              {t('quickDraw.backToDraw')}
            </button>
            <button
              type="button"
              disabled={!imageDataUrl || isGenerating}
              onClick={handleDownload}
              className={`flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold text-white ${
                imageDataUrl && !isGenerating
                  ? 'bg-court-green active:bg-court-greenLight'
                  : 'bg-slate-300 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Download className="h-4 w-4" />
              {t('quickDraw.savePng')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
