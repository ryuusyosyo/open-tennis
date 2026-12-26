import type { GameFormat } from '../types/tournament';

export interface GameFormatOption {
  value: GameFormat;
  shortLabel: string;
  desc: string;
  fullLabel: string;
  /** WO（不战而胜）默认记录局分 */
  woGames: number;
}

export const ALL_GAME_FORMAT_OPTIONS: GameFormatOption[] = [
  {
    value: '4_fixed',
    shortLabel: '4局消化',
    desc: '每人1发球局·可平',
    fullLabel: '4局消化（只打4局·每人1发球局·可平局）',
    woGames: 4,
  },
  {
    value: 3,
    shortLabel: '3局先胜',
    desc: '先拿3局结束',
    fullLabel: '3局先胜（先拿3局结束）',
    woGames: 3,
  },
  {
    value: 4,
    shortLabel: '4局先胜',
    desc: '无占先·可平',
    fullLabel: '4局先胜（无占先·支持平局）',
    woGames: 4,
  },
  {
    value: 6,
    shortLabel: '6局先胜',
    desc: '传统6局制',
    fullLabel: '6局先胜（传统6局制）',
    woGames: 6,
  },
];

export const KNOCKOUT_GAME_FORMAT_OPTIONS: GameFormatOption[] =
  ALL_GAME_FORMAT_OPTIONS.filter((opt) => opt.value !== '4_fixed');

export function getGameFormatOption(format: GameFormat): GameFormatOption {
  return (
    ALL_GAME_FORMAT_OPTIONS.find((opt) => opt.value === format) ??
    ALL_GAME_FORMAT_OPTIONS[2]
  );
}

export function getGameFormatShortLabel(format: GameFormat): string {
  return getGameFormatOption(format).shortLabel;
}

export function getGameFormatFullLabel(format: GameFormat): string {
  return getGameFormatOption(format).fullLabel;
}
