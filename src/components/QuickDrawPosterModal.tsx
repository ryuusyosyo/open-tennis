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
import type { QuickDrawMatch, QuickDrawResult, QuickDrawRound } from '../types/tournament';
import {
  buildExportFilename,
  downloadDataUrl,
  exportElementToPngDataUrl,
} from '../utils/exportImage';

export interface QuickDrawPosterModalProps {
  open: boolean;
  onClose: () => void;
  result: QuickDrawResult;
  title: string;
  date: string;
}

function formatTeamNumbers(nums: number[]): string {
  return nums.join('・');
}

function renderMatchCell(match: QuickDrawMatch) {
  return (
    <span className="inline-flex items-center justify-center tabular-nums whitespace-nowrap">
      <span className="font-black text-slate-900">{formatTeamNumbers(match.teamA)}</span>
      <span className="mx-1 text-[10px] font-bold text-slate-400">vs</span>
      <span className="font-black text-slate-900">{formatTeamNumbers(match.teamB)}</span>
    </span>
  );
}

export const QuickDrawPosterModal: React.FC<QuickDrawPosterModalProps> = ({
  open,
  onClose,
  result,
  title,
  date,
}) => {
  const { config, effectiveCourts, rounds, minPlayed, maxPlayed, maxConsecutiveRest } =
    result;
  const hasAnyResting = useMemo(
    () => rounds.some((r) => r.restingNumbers.length > 0),
    [rounds]
  );

  // 默认采用单栏大字（一行只显示一列），手机上免放大即可清晰查看；1~2片场且轮数较多时仍可手动切双栏
  const canUseTwoCol = effectiveCourts <= 2 && rounds.length >= 8;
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
  }, [open, defaultTwoCol, result]);

  const posterWidth = useMemo(() => {
    if (twoColLayout && canUseTwoCol) {
      return effectiveCourts === 1 ? 660 : 780;
    }
    if (effectiveCourts === 1) return 420;
    if (effectiveCourts === 2) return 540;
    if (effectiveCourts === 3) return 660;
    if (effectiveCourts === 4) return 760;
    return 840;
  }, [twoColLayout, canUseTwoCol, effectiveCourts]);

  const splitHalves = useMemo(() => {
    if (!twoColLayout || !canUseTwoCol) return null;
    const mid = Math.ceil(rounds.length / 2);
    return {
      left: rounds.slice(0, mid),
      right: rounds.slice(mid),
    };
  }, [twoColLayout, canUseTwoCol, rounds]);

  const generateImage = useCallback(async () => {
    if (!captureRef.current) return;
    setIsGenerating(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const dataUrl = await exportElementToPngDataUrl(captureRef.current);
      setImageDataUrl(dataUrl);
      setStatusMsg('高清紧凑图已生成，点击下方保存或直接长按图片转发微信/LINE群');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成图片失败，请重试');
    } finally {
      setIsGenerating(false);
    }
  }, []);

  // 打开弹窗或切换单/双栏布局后自动渲染高清 PNG，省去多余点击
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      void generateImage();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, twoColLayout, result, generateImage]);

  if (!open) return null;

  const matchTypeLabel = config.matchType === 'doubles' ? '双打' : '单打';
  const playedRangeText =
    minPlayed === maxPlayed ? `${minPlayed}场` : `${minPlayed}～${maxPlayed}场`;
  const restStreakText =
    !hasAnyResting
      ? '全员无轮空'
      : maxConsecutiveRest <= 1
        ? '无连休'
        : `最多连休${maxConsecutiveRest}轮`;

  const handleDownload = () => {
    if (!imageDataUrl) return;
    const filename = buildExportFilename(
      title || '网球乱数表',
      `${matchTypeLabel}-${config.playerCount}人-${effectiveCourts}场-${rounds.length}轮`,
      'png'
    );
    try {
      downloadDataUrl(imageDataUrl, filename);
      setStatusMsg('已触发 PNG 下载，手机端也可直接长按图片保存转发');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '触发下载失败，请长按图片保存');
    }
  };

  const isSingleColLarge = !(twoColLayout && canUseTwoCol) && effectiveCourts <= 2;

  const renderCompactTable = (tableRounds: QuickDrawRound[]) => (
    <table className="w-full border-collapse text-center">
      <thead>
        <tr
          className={`bg-slate-800 text-white font-extrabold ${
            isSingleColLarge ? 'text-[13px]' : 'text-[11px]'
          }`}
        >
          <th className="py-2 px-1.5 border border-slate-700 w-12">轮</th>
          {Array.from({ length: effectiveCourts }, (_, i) => (
            <th key={i} className="py-2 px-1.5 border border-slate-700">
              {i + 1}号场
            </th>
          ))}
          {hasAnyResting && (
            <th className="py-2 px-2 border border-slate-700 bg-amber-900/90 text-amber-100">
              轮空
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
            <td
              className={`border border-slate-300 font-black text-court-green tabular-nums ${
                isSingleColLarge ? 'py-2 px-1.5 text-[14px]' : 'py-1.5 px-1 text-[12px]'
              }`}
            >
              R{round.roundNumber}
            </td>
            {round.matches.map((match) => (
              <td
                key={match.courtNumber}
                className={`border border-slate-300 ${
                  isSingleColLarge ? 'py-2 px-2 text-[16px]' : 'py-1.5 px-1.5 text-[13px]'
                }`}
              >
                {renderMatchCell(match)}
              </td>
            ))}
            {hasAnyResting && (
              <td
                className={`border border-slate-300 bg-amber-50/70 font-extrabold text-amber-900 tabular-nums whitespace-nowrap ${
                  isSingleColLarge ? 'py-2 px-2 text-[14px]' : 'py-1.5 px-1.5 text-[12px]'
                }`}
              >
                {round.restingNumbers.length > 0
                  ? round.restingNumbers.join(', ')
                  : '-'}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="一键导出紧凑对战表图片"
      onClick={onClose}
    >
      {/* 离屏无缩放高清渲染容器（固定宽度，避免手机端缩放导致文字模糊或截断） */}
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
          {/* 紧凑顶部栏 */}
          <div className="bg-[#0F4C3A] text-white px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-block rounded bg-[#BEF264] px-1.5 py-0.5 text-[11px] font-black text-slate-950">
                  {matchTypeLabel}乱数表
                </span>
                <span className="text-[15px] font-black tracking-tight truncate">
                  {title || '网球对战表'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="rounded-md bg-white/15 px-2 py-0.5 text-[12px] font-extrabold text-lime-200 tabular-nums">
                {config.playerCount}人 · {effectiveCourts}片场 · {rounds.length}轮
              </span>
              <span className="text-[11px] font-bold text-emerald-100 tabular-nums">
                {date}
              </span>
            </div>
          </div>

          {/* 紧凑矩阵表体 */}
          <div className="p-2.5 bg-white">
            {splitHalves ? (
              <div className="grid grid-cols-2 gap-2 items-start">
                <div>{renderCompactTable(splitHalves.left)}</div>
                <div>{renderCompactTable(splitHalves.right)}</div>
              </div>
            ) : (
              renderCompactTable(rounds)
            )}
          </div>

          {/* 单行紧凑注脚 */}
          <div className="px-4 py-1.5 bg-slate-100 border-t border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span>
              均衡统计：每人出场 {playedRangeText} · {restStreakText}
            </span>
            <span>编号 1～{config.playerCount} 对照本场号签 · OpenTennis</span>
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
                紧凑对战表图片
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                {matchTypeLabel} · {config.playerCount}人 · {effectiveCourts}片场 · {rounds.length}轮
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出弹窗"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {canUseTwoCol && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-xs font-extrabold text-slate-700">图片排版</span>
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
                  单栏大字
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
                  双栏更短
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
                <span className="text-xs font-bold">正在生成 2x 高清紧凑对战表…</span>
              </div>
            ) : (
              <img
                src={imageDataUrl}
                alt={`${matchTypeLabel}乱数表 ${config.playerCount}人 ${effectiveCourts}片场 ${rounds.length}轮`}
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
              返回排表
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
              保存高清 PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
