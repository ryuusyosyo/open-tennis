import React, { useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Edit3,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { parsePlayerLines } from '../algorithms';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CheckInStatusBadge, GenderBadge, SeedBadge } from '../components/StatusBadge';
import { useI18n } from '../i18n';
import { useTournamentStore } from '../store/useTournamentStore';
import type { CheckInStatus, Gender, ParsedPlayerInput, Player } from '../types/tournament';

const GENDER_CYCLE: Record<Gender, Gender> = {
  M: 'F',
  F: 'U',
  U: 'M',
};

const SEED_OPTIONS = Array.from({ length: 16 }, (_, i) => i + 1);

type FilterStatus = 'all' | CheckInStatus;

export const PlayersPage: React.FC = () => {
  const { t } = useI18n();
  const {
    state,
    setMeta,
    addPlayer,
    batchAddPlayers,
    updatePlayer,
    cyclePlayerStatus,
    removePlayer,
  } = useTournamentStore();

  // Header metadata editing
  const [editingMeta, setEditingMeta] = useState(false);
  const [draftTitle, setDraftTitle] = useState(state.title);
  const [draftDate, setDraftDate] = useState(state.date);

  // Quick single-line add
  const [quickName, setQuickName] = useState('');
  const [quickGender, setQuickGender] = useState<Gender>('M');

  // Filter
  const [filterStatus, setFilterStatus] = useState<FilterStatus>('all');

  // Inline rename
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Batch import modal
  const [importOpen, setImportOpen] = useState(false);
  const [rawPasteText, setRawPasteText] = useState('');
  const [previewList, setPreviewList] = useState<ParsedPlayerInput[]>([]);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<Player | null>(null);

  const stats = useMemo(() => {
    let checkedIn = 0;
    let late = 0;
    let absent = 0;
    let maleActive = 0;
    let femaleActive = 0;
    for (const p of state.players) {
      if (p.status === 'checked_in') checkedIn++;
      else if (p.status === 'late') late++;
      else absent++;

      if (p.status !== 'absent') {
        if (p.gender === 'M') maleActive++;
        else if (p.gender === 'F') femaleActive++;
      }
    }
    return {
      total: state.players.length,
      checkedIn,
      late,
      absent,
      maleActive,
      femaleActive,
    };
  }, [state.players]);

  const filteredPlayers = useMemo(() => {
    if (filterStatus === 'all') return state.players;
    return state.players.filter((p) => p.status === filterStatus);
  }, [state.players, filterStatus]);

  const handleOpenEditMeta = () => {
    setDraftTitle(state.title);
    setDraftDate(state.date);
    setEditingMeta(true);
  };

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTitle.trim() || '周末网球排表';
    setMeta(trimmed, draftDate || state.date);
    setEditingMeta(false);
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    addPlayer({ name: trimmed, gender: quickGender });
    setQuickName('');
  };

  const handleOpenImport = () => {
    setRawPasteText('');
    setPreviewList([]);
    setImportOpen(true);
  };

  const handlePasteTextChange = (value: string) => {
    setRawPasteText(value);
    setPreviewList(parsePlayerLines(value));
  };

  const handleTogglePreviewGender = (idx: number) => {
    setPreviewList((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, gender: GENDER_CYCLE[item.gender] } : item
      )
    );
  };

  const handleChangePreviewSeed = (idx: number, seedVal: string) => {
    const seed = seedVal ? Number(seedVal) : undefined;
    setPreviewList((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, seed } : item))
    );
  };

  const handleRemovePreviewItem = (idx: number) => {
    setPreviewList((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmImport = () => {
    if (previewList.length === 0) return;
    batchAddPlayers(previewList);
    setImportOpen(false);
    setRawPasteText('');
    setPreviewList([]);
  };

  const handleStartRename = (player: Player) => {
    setRenamingId(player.id);
    setRenameDraft(player.name);
  };

  const handleSaveRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      updatePlayer(id, { name: trimmed });
    }
    setRenamingId(null);
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Event Header Card */}
      <section className="rounded-2xl border-2 border-court-green bg-court-green p-4 text-white shadow-md">
        {editingMeta ? (
          <form onSubmit={handleSaveMeta} className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-emerald-100">
                活动标题
              </label>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={t('players.titlePlaceholder')}
                autoFocus
                className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-white/30 bg-white px-3 text-base font-bold text-slate-900 focus:border-court-ball focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-emerald-100">
                Date
              </label>
              <input
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-white/30 bg-white px-3 text-sm font-bold text-slate-900 focus:border-court-ball focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEditingMeta(false)}
                className="min-h-[44px] rounded-xl border border-white/40 bg-white/10 text-sm font-bold text-white"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-court-ball text-sm font-extrabold text-slate-950"
              >
                {t('players.editMetaSave')}
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={handleOpenEditMeta}
              className="group min-w-0 flex-1 text-left min-h-[44px]"
              aria-label={t('common.edit')}
            >
              <div className="flex items-center gap-1.5">
                <h1 className="truncate text-lg font-extrabold tracking-tight text-white">
                  {state.title}
                </h1>
                <Edit3 className="h-4 w-4 shrink-0 text-court-ball" />
              </div>
              <p className="mt-0.5 text-xs font-semibold text-emerald-100">
                {state.date}
              </p>
            </button>

            <button
              type="button"
              onClick={handleOpenImport}
              className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-court-ball px-3.5 text-sm font-extrabold text-slate-950 shadow-sm active:bg-court-ballDark"
            >
              <ClipboardPaste className="h-4 w-4" />
              {t('players.batchImportBtn')}
            </button>
          </div>
        )}

        {/* Stats bar */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-white/15 px-2.5 py-2 text-center">
            <div className="text-[11px] font-bold text-emerald-100">{t('status.checked_in')}</div>
            <div className="text-xl font-black tabular-nums text-court-ball">
              {stats.checkedIn}
            </div>
          </div>
          <div className="rounded-xl bg-white/15 px-2.5 py-2 text-center">
            <div className="text-[11px] font-bold text-amber-200">{t('status.late')}</div>
            <div className="text-xl font-black tabular-nums text-amber-300">
              {stats.late}
            </div>
          </div>
          <div className="rounded-xl bg-white/15 px-2.5 py-2 text-center">
            <div className="text-[11px] font-bold text-slate-200">{t('status.absent')}</div>
            <div className="text-xl font-black tabular-nums text-slate-200">
              {stats.absent}
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between text-xs font-semibold text-emerald-100">
          <span>{t('players.totalCount', { n: stats.total })}</span>
          <span>
            {t('players.genderStats', { m: stats.maleActive, f: stats.femaleActive })}
          </span>
        </div>
      </section>

      {/* Quick single-line add */}
      <section className="rounded-2xl border-2 border-slate-300 bg-white p-3 shadow-sm">
        <form onSubmit={handleQuickAdd} className="flex items-center gap-2">
          <input
            type="text"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            placeholder={t('players.quickAddPlaceholder')}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-slate-50 px-3 text-sm font-bold text-slate-900 placeholder:font-medium placeholder:text-slate-400 focus:border-court-green focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setQuickGender((g) => GENDER_CYCLE[g])}
            aria-label="Toggle gender"
            className={`min-h-[44px] min-w-[52px] shrink-0 rounded-xl border-2 px-2 text-sm font-extrabold ${
              quickGender === 'M'
                ? 'border-blue-400 bg-blue-100 text-blue-900'
                : quickGender === 'F'
                  ? 'border-rose-400 bg-rose-100 text-rose-900'
                  : 'border-slate-300 bg-slate-100 text-slate-700'
            }`}
          >
            {quickGender === 'M'
              ? t('status.genderM')
              : quickGender === 'F'
                ? t('status.genderF')
                : t('status.genderU')}
          </button>
          <button
            type="submit"
            disabled={!quickName.trim()}
            className={`flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl px-3.5 text-sm font-extrabold text-white transition-colors ${
              quickName.trim()
                ? 'bg-court-green active:bg-court-greenLight'
                : 'bg-slate-300 text-slate-500 cursor-not-allowed'
            }`}
          >
            <Plus className="h-4 w-4" />
            {t('players.quickAddBtn')}
          </button>
        </form>
      </section>

      {/* Filter bar */}
      {state.players.length > 0 && (
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { key: 'all', label: t('players.filterAll', { n: stats.total }) },
              { key: 'checked_in', label: t('players.checkedInCount', { n: stats.checkedIn }) },
              { key: 'late', label: t('players.lateCount', { n: stats.late }) },
              { key: 'absent', label: t('players.absentCount', { n: stats.absent }) },
            ] as { key: FilterStatus; label: string }[]
          ).map((item) => {
            const active = filterStatus === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilterStatus(item.key)}
                className={`min-h-[44px] rounded-xl border-2 px-1 text-xs font-extrabold transition-colors ${
                  active
                    ? 'border-court-green bg-court-green text-white'
                    : 'border-slate-300 bg-white text-slate-700 active:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Player List */}
      {filteredPlayers.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white px-4 py-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            {state.players.length === 0 ? (
              <UserPlus className="h-6 w-6" />
            ) : (
              <Users className="h-6 w-6" />
            )}
          </div>
          <p className="mt-3 text-base font-extrabold text-slate-800">
            {t('players.emptyTitle')}
          </p>
          <p className="mt-1 text-xs font-medium text-slate-500">
            {t('players.emptyHint')}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredPlayers.map((player) => {
            const isAbsent = player.status === 'absent';
            const isRenaming = renamingId === player.id;

            return (
              <article
                key={player.id}
                className={`rounded-2xl border-2 p-3 transition-colors ${
                  isAbsent
                    ? 'border-slate-300 bg-slate-100/80'
                    : 'border-slate-300 bg-white shadow-sm'
                }`}
              >
                {/* Top row: Status toggle + Name + Delete */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => cyclePlayerStatus(player.id)}
                    aria-label={`切换 ${player.name} 签到状态`}
                    className="flex min-h-[44px] shrink-0 items-center justify-center rounded-xl active:scale-95 transition-transform"
                  >
                    <CheckInStatusBadge status={player.status} />
                  </button>

                  {isRenaming ? (
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(player.id);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        autoFocus
                        className="min-h-[44px] min-w-0 flex-1 rounded-lg border-2 border-court-green bg-white px-2.5 text-sm font-bold text-slate-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(player.id)}
                        aria-label="保存姓名"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-court-green text-white"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleStartRename(player)}
                      className="flex min-h-[44px] min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <span
                        className={`truncate text-base font-extrabold ${
                          isAbsent ? 'line-through text-slate-400' : 'text-slate-900'
                        }`}
                      >
                        {player.name}
                      </span>
                      {player.seed !== undefined && (
                        <SeedBadge seed={player.seed} compact />
                      )}
                    </button>
                  )}

                  {!isRenaming && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(player)}
                      aria-label={`删除 ${player.name}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 active:bg-red-50 active:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Bottom row: quick Gender & Seed controls */}
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      updatePlayer(player.id, {
                        gender: GENDER_CYCLE[player.gender],
                      })
                    }
                    className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 active:bg-slate-200"
                  >
                    <span>性别</span>
                    <GenderBadge gender={player.gender} compact />
                  </button>

                  <label className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700">
                    <span className="shrink-0">种子</span>
                    <select
                      aria-label={`${player.name} 种子号`}
                      value={player.seed ?? ''}
                      onChange={(e) =>
                        updatePlayer(player.id, {
                          seed: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      className="min-h-[36px] bg-transparent text-xs font-extrabold text-slate-900 focus:outline-none"
                    >
                      <option value="">无种子</option>
                      {SEED_OPTIONS.map((num) => (
                        <option key={num} value={num}>
                          #{num} 种子
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Batch Paste Import Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="批量粘贴导入选手"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-2xl border-t-2 sm:border-2 border-slate-300 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {t('players.batchModalTitle')}
                </h2>
                <p className="text-xs font-semibold text-slate-500">
                  {t('players.batchModalSubtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                aria-label={t('common.close')}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-extrabold text-slate-700">
                  {t('players.batchLabel')}
                </label>
                <textarea
                  rows={5}
                  value={rawPasteText}
                  onChange={(e) => handlePasteTextChange(e.target.value)}
                  placeholder={t('players.batchPlaceholder')}
                  className="w-full rounded-xl border-2 border-slate-300 bg-slate-50 p-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-court-green focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    {t('players.previewCount', { n: previewList.length })}
                  </span>
                  {previewList.length > 0 && (
                    <span className="text-[11px] font-semibold text-slate-500">
                      {t('players.previewTip')}
                    </span>
                  )}
                </div>

                {previewList.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-5 text-center text-xs font-semibold text-slate-500">
                    {t('players.previewEmpty')}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {previewList.map((item, idx) => (
                      <div
                        key={`${item.name}-${idx}`}
                        className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
                      >
                        <span className="w-5 text-center text-xs font-bold text-slate-400 tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm font-extrabold text-slate-900">
                          {item.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleTogglePreviewGender(idx)}
                          className="flex min-h-[44px] min-w-[46px] items-center justify-center rounded-lg active:bg-slate-100"
                          aria-label={`切换 ${item.name} 性别`}
                        >
                          <GenderBadge gender={item.gender} />
                        </button>
                        <select
                          aria-label={`${item.name} 种子号`}
                          value={item.seed ?? ''}
                          onChange={(e) =>
                            handleChangePreviewSeed(idx, e.target.value)
                          }
                          className="min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-1.5 text-xs font-extrabold text-slate-800"
                        >
                          <option value="">无</option>
                          {SEED_OPTIONS.map((n) => (
                            <option key={n} value={n}>
                              #{n}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleRemovePreviewItem(idx)}
                          aria-label={`移除 ${item.name}`}
                          className="flex h-11 w-9 items-center justify-center rounded-lg text-slate-400 active:bg-red-50 active:text-red-600"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-slate-200 bg-white px-4 pt-3 pb-safe">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="min-h-[48px] rounded-xl border-2 border-slate-300 bg-slate-100 text-sm font-bold text-slate-800"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  disabled={previewList.length === 0}
                  onClick={handleConfirmImport}
                  className={`min-h-[48px] rounded-xl text-sm font-extrabold text-white ${
                    previewList.length > 0
                      ? 'bg-court-green active:bg-court-greenLight'
                      : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {t('players.confirmImport', { n: previewList.length })}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete player confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('players.deleteTitle')}
        description={
          deleteTarget
            ? t('players.deleteDesc', { name: deleteTarget.name })
            : ''
        }
        confirmLabel={t('players.confirmDelete')}
        danger
        onConfirm={() => {
          if (deleteTarget) {
            removePlayer(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
