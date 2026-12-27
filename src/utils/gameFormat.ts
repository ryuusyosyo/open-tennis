import { translate, type Locale } from '../i18n';
import type { GameFormat } from '../types/tournament';

export interface GameFormatOption {
  value: GameFormat;
  shortLabel: string;
  desc: string;
  fullLabel: string;
  /** WO（不战而胜）默认记录局分 */
  woGames: number;
}

const FORMAT_VALUES: { value: GameFormat; woGames: number }[] = [
  { value: '4_fixed', woGames: 4 },
  { value: 3, woGames: 3 },
  { value: 4, woGames: 4 },
  { value: 6, woGames: 6 },
];

export function getAllGameFormatOptions(locale: Locale = 'zh'): GameFormatOption[] {
  return FORMAT_VALUES.map(({ value, woGames }) => {
    const k = String(value) as '4_fixed' | '3' | '4' | '6';
    return {
      value,
      shortLabel: translate(locale, `formats.${k}_short`),
      desc: translate(locale, `formats.${k}_desc`),
      fullLabel: translate(locale, `formats.${k}_full`),
      woGames,
    };
  });
}

export function getKnockoutGameFormatOptions(locale: Locale = 'zh'): GameFormatOption[] {
  return getAllGameFormatOptions(locale).filter((opt) => opt.value !== '4_fixed');
}

export const ALL_GAME_FORMAT_OPTIONS: GameFormatOption[] = getAllGameFormatOptions('zh');
export const KNOCKOUT_GAME_FORMAT_OPTIONS: GameFormatOption[] =
  getKnockoutGameFormatOptions('zh');

export function getGameFormatOption(
  format: GameFormat,
  locale: Locale = 'zh'
): GameFormatOption {
  const list = getAllGameFormatOptions(locale);
  return list.find((opt) => opt.value === format) ?? list[2];
}

export function getGameFormatShortLabel(
  format: GameFormat,
  locale: Locale = 'zh'
): string {
  return getGameFormatOption(format, locale).shortLabel;
}

export function getGameFormatFullLabel(
  format: GameFormat,
  locale: Locale = 'zh'
): string {
  return getGameFormatOption(format, locale).fullLabel;
}
