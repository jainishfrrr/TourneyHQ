import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '@/hooks/useToast';
import { RouteFallback } from '@/components/ui/RouteFallback';
import { MainLayout } from '@/layouts/MainLayout';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { NotFound } from '@/pages/NotFound';
const Dashboard = lazy(() => import('@/pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Tournaments = lazy(() => import('@/pages/Tournaments').then((m) => ({ default: m.Tournaments })));
const CreateTournament = lazy(() => import('@/pages/CreateTournament').then((m) => ({ default: m.CreateTournament })));
const SportPage = lazy(() => import('@/pages/SportPage').then((m) => ({ default: m.SportPage })));
const GlobalSettings = lazy(() => import('@/pages/GlobalSettings').then((m) => ({ default: m.GlobalSettings })));
const JoinTournament = lazy(() => import('@/pages/JoinTournament').then((m) => ({ default: m.JoinTournament })));
const TournamentLayout = lazy(() => import('@/pages/tournament/TournamentLayout').then((m) => ({ default: m.TournamentLayout })));
const Overview = lazy(() => import('@/pages/tournament/Overview').then((m) => ({ default: m.Overview })));
const EventsPage = lazy(() => import('@/pages/tournament/EventsPage').then((m) => ({ default: m.EventsPage })));
const ParticipantsPage = lazy(() => import('@/pages/tournament/ParticipantsPage').then((m) => ({ default: m.ParticipantsPage })));
const DrawsPage = lazy(() => import('@/pages/tournament/DrawsPage').then((m) => ({ default: m.DrawsPage })));
const MatchesPage = lazy(() => import('@/pages/tournament/MatchesPage').then((m) => ({ default: m.MatchesPage })));
const ResultsPage = lazy(() => import('@/pages/tournament/ResultsPage').then((m) => ({ default: m.ResultsPage })));
const SettingsPage = lazy(() => import('@/pages/tournament/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const EventLayout = lazy(() => import('@/pages/event/EventLayout').then((m) => ({ default: m.EventLayout })));
const EventOverview = lazy(() => import('@/pages/event/EventOverview').then((m) => ({ default: m.EventOverview })));
const EventDraw = lazy(() => import('@/pages/event/EventDraw').then((m) => ({ default: m.EventDraw })));
const EventMatches = lazy(() => import('@/pages/event/EventMatches').then((m) => ({ default: m.EventMatches })));
const EventParticipants = lazy(() => import('@/pages/event/EventParticipants').then((m) => ({ default: m.EventParticipants })));
const EventResults = lazy(() => import('@/pages/event/EventResults').then((m) => ({ default: m.EventResults })));
import { PublicTournamentLayout } from '@/pages/public/PublicTournamentLayout';
const PublicOverview = lazy(() => import('@/pages/public/PublicOverview').then((m) => ({ default: m.PublicOverview })));
const PublicSchedule = lazy(() => import('@/pages/public/PublicSchedule').then((m) => ({ default: m.PublicSchedule })));
const PublicLive = lazy(() => import('@/pages/public/PublicLive').then((m) => ({ default: m.PublicLive })));
const PublicDraws = lazy(() => import('@/pages/public/PublicDraws').then((m) => ({ default: m.PublicDraws })));
const PublicResults = lazy(() => import('@/pages/public/PublicResults').then((m) => ({ default: m.PublicResults })));
const PublicMatch = lazy(() => import('@/pages/public/PublicMatch').then((m) => ({ default: m.PublicMatch })));

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <ErrorBoundary>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/tournaments" element={<Tournaments />} />
            <Route path="/tournaments/new" element={<CreateTournament />} />
            <Route path="/tournaments/:id" element={<TournamentLayout />}>
              <Route index element={<Overview />} />
              <Route path="events" element={<EventsPage />} />
              <Route path="participants" element={<ParticipantsPage />} />
              <Route path="draws" element={<DrawsPage />} />
              <Route path="matches" element={<MatchesPage />} />
              <Route path="results" element={<ResultsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="bracket" element={<Navigate to="../events" replace />} />
            </Route>
            <Route path="/tournaments/:id/events/:eventId" element={<EventLayout />}>
              <Route index element={<EventOverview />} />
              <Route path="draw" element={<EventDraw />} />
              <Route path="matches" element={<EventMatches />} />
              <Route path="participants" element={<EventParticipants />} />
              <Route path="results" element={<EventResults />} />
            </Route>
            <Route path="/sports/:sportId" element={<SportPage />} />
            <Route path="/join" element={<JoinTournament />} />
            <Route path="/settings" element={<GlobalSettings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="/tournament/:code" element={<PublicTournamentLayout />}>
            <Route index element={<PublicOverview />} />
            <Route path="schedule" element={<PublicSchedule />} />
            <Route path="live" element={<PublicLive />} />
            <Route path="draws" element={<PublicDraws />} />
            <Route path="results" element={<PublicResults />} />
          </Route>
          <Route path="/tournament/:code/match/:matchId" element={<PublicMatch />} />
          <Route path="/tournament/*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </BrowserRouter>
    </ToastProvider>
  );
}
