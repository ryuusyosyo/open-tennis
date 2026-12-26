import React from 'react';
import type { CheckInStatus, Gender, LeagueStandingRow } from '../types/tournament';

export interface CheckInStatusBadgeProps {
  status: CheckInStatus;
  compact?: boolean;
}

const CHECK_IN_CONFIG: Record<
  CheckInStatus,
  { label: string; className: string; dotClass: string }
> = {
  checked_in: {
    label: '已签到',
    className: 'bg-emerald-100 text-emerald-900 border-emerald-400',
    dotClass: 'bg-emerald-600',
  },
  late: {
    label: '迟到',
    className: 'bg-amber-100 text-amber-950 border-amber-400',
    dotClass: 'bg-amber-500',
  },
  absent: {
    label: '缺席',
    className: 'bg-slate-200 text-slate-600 border-slate-400',
    dotClass: 'bg-slate-500',
  },
};

export const CheckInStatusBadge: React.FC<CheckInStatusBadgeProps> = ({
  status,
  compact = false,
}) => {
  const cfg = CHECK_IN_CONFIG[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-bold whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'
      } ${cfg.className}`}
    >
      <span className={`h-2 w-2 rounded-full shrink-0 ${cfg.dotClass}`} />
      {cfg.label}
    </span>
  );
};

export interface GenderBadgeProps {
  gender: Gender;
  compact?: boolean;
}

const GENDER_CONFIG: Record<Gender, { label: string; className: string }> = {
  M: {
    label: '男',
    className: 'bg-blue-100 text-blue-900 border-blue-300',
  },
  F: {
    label: '女',
    className: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  U: {
    label: '未设',
    className: 'bg-slate-100 text-slate-600 border-slate-300',
  },
};

export const GenderBadge: React.FC<GenderBadgeProps> = ({
  gender,
  compact = false,
}) => {
  const cfg = GENDER_CONFIG[gender];
  return (
    <span
      className={`inline-flex items-center justify-center rounded-md border font-bold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[11px] leading-none' : 'px-2 py-0.5 text-xs'
      } ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
};

export interface SeedBadgeProps {
  seed: number;
  compact?: boolean;
}

export const SeedBadge: React.FC<SeedBadgeProps> = ({ seed, compact = false }) => (
  <span
    className={`inline-flex items-center justify-center rounded-md border border-court-blue/30 bg-court-blue text-white font-extrabold tabular-nums whitespace-nowrap ${
      compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-1.5 py-0.5 text-xs'
    }`}
  >
    #{seed}
  </span>
);

export const ByeBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <span
    className={`inline-flex items-center justify-center rounded-md border border-amber-400 bg-amber-100 text-amber-950 font-extrabold tracking-wide whitespace-nowrap ${
      compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-xs'
    }`}
  >
    BYE
  </span>
);

export const WalkoverBadge: React.FC<{ compact?: boolean }> = ({
  compact = false,
}) => (
  <span
    className={`inline-flex items-center justify-center rounded-md border border-purple-400 bg-purple-100 text-purple-900 font-extrabold tracking-wide whitespace-nowrap ${
      compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-xs'
    }`}
  >
    WO
  </span>
);

export interface TieBreakBadgeProps {
  note: NonNullable<LeagueStandingRow['tieBreakNote']>;
}

const TIE_BREAK_CONFIG: Record<
  NonNullable<LeagueStandingRow['tieBreakNote']>,
  { label: string; className: string }
> = {
  head_to_head: {
    label: 'H2H',
    className: 'bg-blue-100 text-blue-900 border-blue-400',
  },
  mini_league_diff: {
    label: '小循环',
    className: 'bg-indigo-100 text-indigo-900 border-indigo-400',
  },
  unbroken_cycle: {
    label: '完全同分',
    className: 'bg-amber-100 text-amber-950 border-amber-400',
  },
};

export const TieBreakBadge: React.FC<TieBreakBadgeProps> = ({ note }) => {
  const cfg = TIE_BREAK_CONFIG[note];
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold leading-none whitespace-nowrap ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
};

export interface StatusBadgeProps {
  variant: 'checkIn' | 'gender' | 'seed' | 'bye' | 'walkover' | 'tieBreak';
  status?: CheckInStatus;
  gender?: Gender;
  seed?: number;
  tieBreakNote?: NonNullable<LeagueStandingRow['tieBreakNote']>;
  compact?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  variant,
  status,
  gender,
  seed,
  tieBreakNote,
  compact = false,
}) => {
  switch (variant) {
    case 'checkIn':
      return status ? <CheckInStatusBadge status={status} compact={compact} /> : null;
    case 'gender':
      return gender ? <GenderBadge gender={gender} compact={compact} /> : null;
    case 'seed':
      return seed !== undefined ? <SeedBadge seed={seed} compact={compact} /> : null;
    case 'bye':
      return <ByeBadge compact={compact} />;
    case 'walkover':
      return <WalkoverBadge compact={compact} />;
    case 'tieBreak':
      return tieBreakNote ? <TieBreakBadge note={tieBreakNote} /> : null;
    default:
      return null;
  }
};
