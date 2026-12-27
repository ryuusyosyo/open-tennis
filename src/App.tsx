import React, { useMemo, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { TopBar } from './components/TopBar';
import { I18nProvider } from './i18n';
import { DoublesRotationPage } from './pages/DoublesRotationPage';
import { LeagueTournamentPage } from './pages/LeagueTournamentPage';
import { OrderOfPlayPage } from './pages/OrderOfPlayPage';
import { PlayersPage } from './pages/PlayersPage';
import { QuickDrawPage } from './pages/QuickDrawPage';
import { TournamentProvider, useTournamentStore } from './store/useTournamentStore';
import type { TabKey } from './types/tournament';

const AppShell: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabKey>('quickDraw');
  const { state } = useTournamentStore();

  const badges = useMemo<Partial<Record<TabKey, number>>>(() => {
    const checkedInCount = state.players.filter((p) => p.status === 'checked_in').length;
    const activeCourts = state.orderOfPlay.courts.filter((c) => c.currentMatchId !== null).length;
    return {
      players: checkedInCount > 0 ? checkedInCount : undefined,
      rotation: state.rotation.rounds.length > 0 ? state.rotation.rounds.length : undefined,
      orderOfPlay: activeCourts > 0 ? activeCourts : undefined,
    };
  }, [state.players, state.rotation.rounds.length, state.orderOfPlay.courts]);

  return (
    <div className="min-h-dvh bg-slate-100 text-slate-900">
      <div className="mx-auto w-full max-w-[430px] min-h-dvh bg-slate-50 shadow-sm relative pb-20">
        <TopBar />
        <main className="w-full overflow-x-hidden">
          {activeTab === 'quickDraw' && <QuickDrawPage />}
          {activeTab === 'players' && <PlayersPage />}
          {activeTab === 'rotation' && <DoublesRotationPage />}
          {activeTab === 'tournament' && <LeagueTournamentPage />}
          {activeTab === 'orderOfPlay' && <OrderOfPlayPage />}
        </main>
      </div>
      <BottomNav activeTab={activeTab} onChange={setActiveTab} badges={badges} />
    </div>
  );
};

export default function App() {
  return (
    <I18nProvider>
      <TournamentProvider>
        <AppShell />
      </TournamentProvider>
    </I18nProvider>
  );
}
