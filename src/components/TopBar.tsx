import React from 'react';
import { Globe } from 'lucide-react';
import { useI18n, type Locale } from '../i18n';

const LOCALE_OPTIONS: { code: Locale; label: string; aria: string }[] = [
  { code: 'zh', label: '中', aria: '简体中文' },
  { code: 'ja', label: '日', aria: '日本語' },
  { code: 'en', label: 'EN', aria: 'English' },
];

export const TopBar: React.FC = () => {
  const { locale, setLocale } = useI18n();

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur-sm">
      <div className="flex items-center gap-2 min-w-0">
        <img
          src="/favicon.svg"
          alt="OpenTennis"
          className="h-7 w-7 shrink-0 rounded-lg shadow-sm"
        />
        <div className="min-w-0 leading-tight">
          <span className="block text-sm font-black tracking-tight text-slate-900 truncate">
            OpenTennis
          </span>
        </div>
      </div>

      <div
        role="group"
        aria-label="Language"
        className="flex items-center gap-1 rounded-xl border border-slate-300 bg-slate-100 p-0.5 shrink-0"
      >
        <Globe className="ml-1.5 h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
        {LOCALE_OPTIONS.map((opt) => {
          const active = locale === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              aria-label={opt.aria}
              aria-pressed={active}
              onClick={() => setLocale(opt.code)}
              className={`min-h-[34px] min-w-[36px] rounded-lg px-2 text-xs font-extrabold transition-colors ${
                active
                  ? 'bg-court-green text-white shadow-sm'
                  : 'text-slate-700 active:bg-slate-200'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </header>
  );
};
