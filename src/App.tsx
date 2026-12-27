import { navigate, useRoute } from './hooks/useHashRoute';
import { AthletesView } from './views/AthletesView';
import { WeekTemplateView } from './views/WeekTemplateView';
import { AthleteDetailView } from './views/AthleteDetailView';
import { ConnectedAthleteView } from './views/ConnectedAthleteView';
import { ConnectedPlanView } from './views/ConnectedPlanView';
import { CoachOverview } from './views/CoachOverview';
import { ActivityView } from './views/ActivityView';
import { PlanBuilderView } from './views/PlanBuilderView';
import { PlanCalendarView } from './views/PlanCalendarView';
import { PlansView } from './views/PlansView';
import { TemplateEditorView } from './views/TemplateEditorView';
import { ExercisesView } from './views/ExercisesView';
import { BillingView } from './views/BillingView';
import { SeasonMakerView } from './views/SeasonMakerView';
import { SessionFileView } from './views/SessionFileView';
import { BlockCreateView } from './views/BlockCreateView';
import { BlockEditorView } from './views/BlockEditorView';
import { AuthBar } from './components/AuthBar';
import { CompletionBell } from './components/CompletionBell';
import { BillingDueReminder } from './components/BillingDueReminder';
import { ThemeToggle } from './components/ThemeToggle';
import { AppFooter } from './components/AppFooter';
import { useT } from './i18n';
import { useAuth } from './lib/supabase/AuthProvider';
import { useLibrarySync } from './lib/supabase/planLibrary';
import { useTemplateMigration } from './lib/supabase/templateLibrary';
import { useInviteLinking } from './lib/supabase/useInviteLinking';
import { LanguageSwitcher } from './i18n/LanguageSwitcher';

const NAV: { id: string; label: string; to: string }[] = [
  { id: 'athletes', label: 'Athletes', to: '/athletes' },
  { id: 'activity', label: 'Activity', to: '/activity' },
  { id: 'overview', label: 'Overview', to: '/overview' },
  { id: 'exercises', label: 'Exercises', to: '/exercises' },
  { id: 'plan', label: 'Library', to: '/plan' },
  { id: 'billing', label: 'Billing', to: '/billing' },
];

export function App() {
  const route = useRoute();
  const { session, isCoach } = useAuth();
  useLibrarySync(!!session && isCoach);
  useTemplateMigration(!!session && isCoach);
  useInviteLinking(!!session && isCoach);
  // The block editor belongs to the Library.
  const top = route.segments[0] === 'block' ? 'plan' : route.segments[0] === 'season' ? 'athletes' : (route.segments[0] ?? 'athletes');
  const t = useT();

  return (
    <div className="min-h-screen pb-28">
      <header className="border-b border-border px-5 py-4">
        <div className="mx-auto max-w-4xl flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <button onClick={() => navigate('/athletes')} className="text-left">
            <h1 className="text-2xl font-heading tracking-wider">
              E<span className="text-accent">|</span>08{' '}
              <span className="text-textDim font-body text-base align-middle">{t('Coach')}</span>
            </h1>
          </button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <nav className="flex flex-wrap gap-1.5">
              {NAV.map((n) => (
                <button
                  key={n.id}
                  onClick={() => navigate(n.to)}
                  aria-current={top === n.id ? 'page' : undefined}
                  className={`pill px-3 py-1.5 text-sm sm:px-4 ${top === n.id ? 'pill-on' : ''}`}
                >
                  {t(n.label)}
                </button>
              ))}
            </nav>
            <LanguageSwitcher />
            <AuthBar />
            <CompletionBell />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <Outlet />
      <AppFooter />
      <BillingDueReminder />
    </div>
  );
}

function Outlet() {
  const route = useRoute();
  const [top, second, third, fourth] = route.segments;

  if (top === 'overview') {
    return <CoachOverview />;
  }

  if (top === 'activity') {
    return <ActivityView />;
  }

  if (top === 'exercises') {
    // /exercises/week-template/new, /exercises/week-template/:id → the week template builder
    if (second === 'week-template') {
      const templateId = !third || third === 'new' ? null : decodeURIComponent(third);
      return <WeekTemplateView key={templateId ?? 'new'} templateId={templateId} />;
    }
    return <ExercisesView />;
  }

  if (top === 'billing') {
    return <BillingView />;
  }

  if (top === 'session-file') {
    return <SessionFileView />;
  }

  // /season/a:ID or /season/s:STUDENT → an athlete's season page
  if (top === 'season' && second) {
    const key = decodeURIComponent(second);
    return <SeasonMakerView key={key} personKey={key} />;
  }

  if (top === 'block') {
    // /block/new?athlete=ID → pick an app block for a paired athlete
    // /block/:cloudPlanId   → coach an app block from the library
    if (second === 'new' || !second)
      return <BlockCreateView presetStudentId={route.query.get('athlete')} />;
    return <BlockEditorView key={second} cloudPlanId={second} />;
  }

  if (top === 'plan') {
    // /plan               → the saved-plans list (findable drafts)
    // /plan/new?athlete=ID → fresh plan (optionally for an athlete)
    // /plan/:planId        → edit a saved plan
    if (!second) return <PlansView />;
    // /plan/template/new, /plan/template/:id → the session template editor
    if (second === 'template') {
      const id = route.segments[2];
      const templateId = !id || id === 'new' ? null : decodeURIComponent(id);
      return <TemplateEditorView key={templateId ?? 'new'} templateId={templateId} />;
    }
    const planId = second === 'new' ? null : second;
    const presetAthleteId = route.query.get('athlete');
    return (
      // The calendar (Philipp, 2026-11-21); ?classic=1 keeps the old builder
      // reachable from "Plan details" while the calendar is new.
      route.query.get('classic') === '1' ? (
        <PlanBuilderView
          key={`classic:${planId ?? `new:${presetAthleteId ?? ''}`}`}
          planId={planId}
          presetAthleteId={presetAthleteId}
        />
      ) : (
        <PlanCalendarView
          key={planId ?? `new:${presetAthleteId ?? ''}`}
          planId={planId}
          presetAthleteId={presetAthleteId}
        />
      )
    );
  }

  // Cloud (paired) athlete — distinct from the local notebook detail below.
  if (top === 'connected' && second) {
    // /connected/:studentId/plan/:assignmentId → one assigned plan + completions
    //   ?session=ID scrolls to that session's card and opens what was attached
    if (third === 'plan' && fourth) {
      return (
        <ConnectedPlanView
          key={fourth}
          studentId={second}
          assignmentId={fourth}
          focusSessionId={route.query.get('session')}
        />
      );
    }
    return <ConnectedAthleteView key={second} studentId={second} />;
  }

  if (top === 'athletes' && second) {
    return <AthleteDetailView key={second} athleteId={second} />;
  }

  return <AthletesView />;
}
