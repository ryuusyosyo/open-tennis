import React from 'react';
import { ClipboardList, Hash, Shuffle, Trophy, Users } from 'lucide-react';
import { useI18n, type TranslationKey } from '../i18n';
import type { TabKey } from '../types/tournament';

export interface BottomNavProps {
  activeTab: TabKey;
  onChange: (tab: TabKey) => void;
  badges?: Partial<Record<TabKey, number>>;
}

interface NavItem {
  key: TabKey;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'quickDraw', labelKey: 'nav.quickDraw', icon: Hash },
  { key: 'players', labelKey: 'nav.players', icon: Users },
  { key: 'rotation', labelKey: 'nav.rotation', icon: Shuffle },
  { key: 'tournament', labelKey: 'nav.tournament', icon: Trophy },
  { key: 'orderOfPlay', labelKey: 'nav.orderOfPlay', icon: ClipboardList },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onChange,
  badges,
}) => {
  const { t } = useI18n();

  return (
    <nav
      aria-label="Main navigation"
      className="fixed bottom-0 inset-x-0 z-40 bg-white border-t-2 border-slate-300 shadow-[0_-4px_12px_rgba(15,23,42,0.08)] pb-safe"
    >
      <div className="mx-auto max-w-[430px] grid grid-cols-5">
        {NAV_ITEMS.map(({ key, labelKey, icon: Icon }) => {
          const isActive = activeTab === key;
          const badgeCount = badges?.[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[58px] py-1.5 px-0.5 transition-colors active:bg-slate-100 ${
                isActive ? 'text-court-green' : 'text-slate-600'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 h-1 w-9 rounded-b-full bg-court-green"
                />
              )}
              <span className="relative inline-flex items-center justify-center">
                <Icon className={`h-5 w-5 ${isActive ? 'stroke-[2.5]' : 'stroke-[2]'}`} />
                {badgeCount !== undefined && badgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full bg-court-green text-white text-[10px] font-bold leading-[17px] text-center">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </span>
              <span
                className={`mt-1 text-[11px] leading-none whitespace-nowrap ${
                  isActive ? 'font-extrabold' : 'font-semibold'
                }`}
              >
                {t(labelKey)}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
