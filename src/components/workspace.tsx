'use client';
import { useState, useEffect, useRef, useId } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import {
  LayoutDashboard,
  Moon,
  Sun,
  Utensils,
  Images,
  Radar,
  UserRound,
  ClipboardPen,
  Users,
  CalendarDays,
  Dumbbell,
  ChartNoAxesCombined,
  Settings2,
  Search,
  Bell,
  ChevronDown,
  ArrowUpRight,
  ArrowRight,
  Plus,
  Video,
  Activity,
  Check,
  LogOut,
  CircleHelp,
  X,
  Copy,
  CheckCircle2,
  Menu,
  ScanLine,
  Smartphone,
  Download,
  ShieldCheck,
  Pencil,
  Trash2,
  CreditCard,
  CalendarCheck,
  Wallet,
  ContactRound,
  Building2,
  UserRoundCog,
  ClipboardCheck,
  ClipboardList,
  TrendingUp,
  MessageCircle,
  Sparkles,
} from 'lucide-react';
import {
  Brand,
  PageHeading,
  Avatar,
  ExerciseArt,
  EmptyState,
  Modal,
  SectionTitle,
  TextAction,
} from './ui';
import { exercises, starterBlocks, exerciseName } from '@/lib/catalog';
import type { WorkspaceData, ClassView, Block, ClientView, Plan } from '@/lib/types';
import { apiCommand, fetchJson } from '@/lib/client';
import { authClient } from '@/lib/auth-client';
import { useTimeFormat } from './time-provider';
import { TrainingProgress, ClientCoaching } from './training-progress';
import { CheckInForm } from './check-in-journal';
import { CheckInRegister } from './check-in-register';
import {
  dailyCheckInSkipKey,
  shouldOpenDailyCheckIn,
  type CheckInJournal,
} from '@/lib/daily-check-in';
import { ScheduleForm } from './session-form';
import { ClientManagement } from './client-management';
import { FoodLibrary } from './food-library';
import { CoachDayPanel } from './coach-day';
import { CoachDailyHome, MemberDailyHome } from './daily-dashboard';
import dashboardStyles from './daily-dashboard.module.css';
import { WeekAgenda } from './week-agenda';
import { HealthDays } from './health-days';
import { PlanHistory } from './plan-history';
import { CoachTasks } from './coach-tasks';
import { CoachReview } from './coach-review';
import { WhatsAppPreferences } from './whatsapp-preferences';
import { NotificationPreferences, useWorkspaceNotifications } from './workspace-notifications';
import { coachingOverview, isUpcomingSession } from '@/lib/coaching-insights';
import { compareSessions } from '@/lib/session-timing';
import { StudioOperations } from './studio-operations';
import { studioToday } from '@/lib/studio-operations';
import { StudioJoinRequests } from './studio-join-requests';
import { InPersonTrainees } from './in-person-trainees';
import { HostedClasses } from './hosted-classes';
import { MyBookings } from './my-bookings';
import { ExerciseLibraryManager } from './exercise-library-manager';
import {
  exerciseDefinition,
  limbModeLabel,
  usesHoldTime,
  type ExerciseDefinition,
} from '@/lib/exercise-library';
import { planBlocks } from '@/lib/workout-run';
import { MemberMembership } from './member-membership';
import { NutritionManager } from './nutrition-manager';
import { CameraPractice } from './camera-practice';
import { AccountDeletion } from './account-deletion';
import { StudioOwnership, StudioRequests } from './studio-lifecycle';
import { SessionReports } from './session-reports';
import { WeeklyProgress } from './weekly-report';
import { Community } from './community';
import { Feedback } from './feedback';
import { Messages } from './messages';
import { ShowcaseManager } from './showcase-manager';
import { SiteTraffic } from './site-traffic';
import { ExerciseTile, PlanCard } from './plan-library';
import { StudioFloor } from './studio-floor';
import { StudioResources } from './studio-resources';
import { Reception } from './reception';
import { TraineeProfile } from './trainee-profile';
const Studio = dynamic(() => import('./studio').then((m) => m.Studio), {
  ssr: false,
  loading: () => <div className="page-loading">Opening your studio…</div>,
});
const nav = [
  { id: 'food-library', name: 'Food library', icon: Utensils },
  { id: 'exercise-library', name: 'Exercise library', icon: Dumbbell },
  { id: 'nutrition', name: 'Nutrition', icon: Activity },
  { id: 'dashboard', name: 'Dashboard', icon: LayoutDashboard },
  { id: 'members', name: 'Members', icon: Users },
  { id: 'memberships', name: 'Memberships', icon: CreditCard },
  { id: 'attendance', name: 'Attendance', icon: CalendarCheck },
  { id: 'payments', name: 'Payments', icon: Wallet },
  { id: 'enquiries', name: 'Enquiries', icon: ContactRound },
  { id: 'resources', name: 'Staff & equipment', icon: ClipboardCheck },
  { id: 'staff', name: 'Team', icon: UserRoundCog },
  { id: 'classes', name: 'Studio classes', icon: CalendarDays },
  { id: 'sessions', name: 'Live sessions', icon: Video },
  { id: 'calendar', name: 'Training calendar', icon: CalendarDays },
  { id: 'follow-ups', name: 'Follow-ups & notes', icon: ClipboardCheck },
  { id: 'coaching', name: 'Coaching overview', icon: Activity },
  { id: 'clients', name: 'Coaching clients', icon: Users },
  { id: 'check-ins', name: 'Check-ins', icon: ClipboardCheck },
  { id: 'plans', name: 'Workout plans', icon: Dumbbell },
  { id: 'analytics', name: 'Insights', icon: ChartNoAxesCombined },
  { id: 'studio-details', name: 'Studio details', icon: Building2 },
  { id: 'benefits', name: 'My membership & classes', icon: CreditCard },
  { id: 'practice', name: 'Practice', icon: ScanLine },
  { id: 'reports', name: 'Session reports', icon: ClipboardList },
  { id: 'weekly', name: 'Weekly progress', icon: TrendingUp },
  { id: 'feedback', name: 'Feedback', icon: ClipboardPen },
  { id: 'community', name: 'Community', icon: Sparkles },
  { id: 'messages', name: 'Messages', icon: MessageCircle },
  { id: 'showcase', name: 'Showcase', icon: Images },
  { id: 'site-traffic', name: 'Site visitors', icon: Radar },
  { id: 'profile', name: 'My profile', icon: UserRound },
  { id: 'reception', name: 'Reception', icon: ClipboardCheck },
  { id: 'floor', name: 'Coach logbook', icon: ClipboardPen },
];
type Command = Record<string, unknown>;
export function Workspace({ initial, view }: { initial: WorkspaceData; view: string }) {
  const { dateLabel, timeZone } = useTimeFormat();
  const searchInput = useRef<HTMLInputElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const navigationId = useId();
  const [smallScreen, setSmallScreen] = useState(false);
  const mutationVersion = useRef(0);
  const pendingMutations = useRef(0);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInput.current?.focus();
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);
  const router = useRouter(),
    [data, setData] = useState(initial),
    [search, setSearch] = useState(''),
    [modal, setModal] = useState<string | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState(''),
    [syncWarning, setSyncWarning] = useState(''),
    [mobileMenu, setMobileMenu] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const update = () => {
      setSmallScreen(media.matches);
      if (!media.matches) setMobileMenu(false);
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!mobileMenu || !smallScreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () =>
      Array.from(
        sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [],
      ).filter((el) => el.getClientRects().length > 0);
    focusable()[0]?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenu(false);
      if (event.key === 'Tab') {
        const elements = focusable();
        const first = elements[0],
          last = elements.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener('keydown', handle);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handle);
      menuTrigger.current?.focus();
    };
  }, [mobileMenu, smallScreen]);
  useEffect(() => {
    if (initial.demo) return;
    let active = true;
    let fetching = false;
    const controller = new AbortController();
    async function update() {
      if (fetching || pendingMutations.current || document.hidden) return;
      fetching = true;
      const version = mutationVersion.current;
      try {
        const fresh = await fetchJson<WorkspaceData>('/api/workspace', {
          signal: controller.signal,
        });
        if (active && version === mutationVersion.current) {
          setData(fresh);
          setSyncWarning('');
        }
      } catch {
        if (active) setSyncWarning('Studio updates are delayed. We’ll reconnect automatically.');
      } finally {
        fetching = false;
      }
    }
    void update();
    const interval = setInterval(() => void update(), 30000);
    const onFocus = () => void update();
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      controller.abort();
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [initial.demo, view]);
  const [selectedClient, setSelectedClient] = useState<ClientView | null>(null),
    [followUpOnly, setFollowUpOnly] = useState(false),
    [selectedSession, setSelectedSession] = useState<ClassView | null>(null),
    [selectedPlan, setSelectedPlan] = useState<Plan | null>(null),
    [activeClass, setActiveClass] = useState<ClassView | null>(null),
    [inviteResult, setInviteResult] = useState(''),
    [filter, setFilter] = useState('upcoming'),
    [progressClient, setProgressClient] = useState('all'),
    [coachHubTab, setCoachHubTab] = useState<'tasks' | 'desk'>('tasks');
  const coachHubTabId = useId();
  const base = data.demo ? '/demo' : '/app',
    coach = data.permissions?.coach ?? data.user.role === 'coach',
    admin = data.permissions?.admin ?? (data.demo && coach),
    trainee = data.permissions?.trainee ?? !coach;
  const navigationGroups = admin
    ? [
        {
          name: 'Daily studio',
          items: ['dashboard', 'floor', 'members', 'attendance', 'classes', 'sessions'],
        },
        { name: 'Memberships & payments', items: ['memberships', 'payments'] },
        {
          name: 'Coaching',
          items: [
            'coaching',
            ...(!data.demo ? ['calendar', 'follow-ups'] : []),
            'clients',
            'check-ins',
            'reports',
          ],
        },
        {
          name: 'Training & library',
          items: [
            'plans',
            'exercise-library',
            'analytics',
            'nutrition',
            'food-library',
            'practice',
          ],
        },
        { name: 'Squad', items: ['feedback', 'community', 'messages'] },
        {
          name: 'Administration',
          items: [
            'enquiries',
            'staff',
            ...(!data.demo ? ['resources'] : []),
            'studio-details',
            'showcase',
            'site-traffic',
          ],
        },
      ]
    : coach
      ? [
          {
            name: 'Daily coaching',
            items: [
              'coaching',
              ...(!data.demo ? ['calendar', 'follow-ups'] : []),
              'floor',
              'clients',
              'sessions',
              'reports',
              'check-ins',
              'classes',
            ],
          },
          {
            name: 'Training & library',
            items: [
              'plans',
              'exercise-library',
              'analytics',
              'nutrition',
              'food-library',
              'practice',
            ],
          },
          { name: 'Squad', items: ['feedback', 'community', 'messages'] },
        ]
      : [
          { name: 'Your studio', items: ['dashboard', 'profile', 'benefits', 'sessions'] },
          {
            name: 'Your training',
            items: ['weekly', 'plans', 'practice', 'analytics', 'nutrition', 'food-library'],
          },
          { name: 'Squad', items: ['feedback', 'community', 'messages'] },
        ];
  if (coach && trainee && !data.demo)
    navigationGroups.push({ name: 'Your membership', items: ['benefits'] });
  if (data.permissions?.reception) navigationGroups[0].items.unshift('reception');
  const allowedViews = navigationGroups.flatMap((group) => group.items);
  const quickAccess = (
    admin
      ? [
          ['dashboard', 'Home'],
          ['members', 'Members'],
          ['attendance', 'Attendance'],
          ['payments', 'Payments'],
        ]
      : coach
        ? [
            ['coaching', 'Overview'],
            ['clients', 'Trainees'],
            ['sessions', 'Live sessions'],
            ['floor', 'Logbook'],
          ]
        : [
            ['dashboard', 'Home'],
            ['profile', 'Profile'],
            ['sessions', 'Live sessions'],
            ['practice', 'Practice'],
          ]
  ).map(([id, label]) => ({ ...nav.find((item) => item.id === id)!, label }));
  const currentClient = data.clients.find((person) => person.id === selectedClient?.id);
  const overview = coachingOverview(data, timeZone);
  const activeView =
    [
      'dashboard',
      'clients',
      'check-ins',
      'sessions',
      'plans',
      'analytics',
      'settings',
      'studio',
      'practice',
      'nutrition',
      'food-library',
      'exercise-library',
      'setup',
      'members',
      'memberships',
      'attendance',
      'payments',
      'enquiries',
      'staff',
      'studio-details',
      'coaching',
      'calendar',
      'follow-ups',
      'classes',
      'benefits',
      'reports',
      'weekly',
      'feedback',
      'community',
      'messages',
      'showcase',
      'site-traffic',
      'profile',
      'floor',
      'reception',
      'resources',
    ].includes(view) &&
    (allowedViews.includes(view) ||
      ['settings', 'studio', 'practice', 'setup', 'benefits', 'weekly', 'profile'].includes(view))
      ? view
      : coach && !admin
        ? 'coaching'
        : 'dashboard';
  const [practiceExercise, setPracticeExercise] = useState<ClassView['exercise']>();
  // Deep links: ?view=reports&class=<id>, ?view=weekly&trainee=<id>, ?view=messages&with=<id>.
  // Every route is rendered per request (root layout awaits connection()), so the query
  // string is available on the server too.
  const query = useSearchParams();
  useEffect(() => {
    if (activeView !== 'practice') setPracticeExercise(undefined);
  }, [activeView]);
  const showQuickAccess = !['studio', 'practice'].includes(activeView);
  const upcoming = data.classes.filter((c) => isUpcomingSession(c)).sort(compareSessions);
  const activeCoachTab = data.demo ? 'tasks' : coachHubTab;
  const sessionLive = upcoming[0]?.status === 'live';
  const history = data.classes
    .filter((c) => c.status === 'completed' && +new Date(c.startsAt) >= Date.now() - 30 * 86400000)
    .sort(compareSessions);
  function go(next: string) {
    if (next === 'analytics') setProgressClient('all');
    setMobileMenu(false);
    setSearch('');
    router.push(`${base}?view=${next}`);
  }
  const notifications = useWorkspaceNotifications({
    data,
    activeView,
    onNavigate: (url) => {
      setModal(null);
      setMobileMenu(false);
      setSearch('');
      router.push(url);
    },
  });
  function notify(message: string) {
    setToast(message);
    setTimeout(() => setToast(''), 5000);
  }
  function show(name: string) {
    if (name === 'schedule') setSelectedSession(null);
    setMobileMenu(false);
    setError('');
    setInviteResult('');
    setModal(name);
  }
  // A trainee who has not checked in yet today gets the daily check-in once a day, on arriving
  // at Home. Opening it records the studio day on this device, so closing it without saving
  // does not bring it back on every reload. Leave live sessions unobstructed and keep
  // the manual check-in under "Your training focus" available at all times.
  const dailyPromptShown = useRef(false);
  useEffect(() => {
    if (dailyPromptShown.current) return;
    if (data.demo || coach || data.user.role === 'unset') return;
    if (activeView !== 'dashboard' || sessionLive) return;
    // Opens after the first paint so Home is visible behind the dialog.
    const frame = requestAnimationFrame(() => {
      let skippedDay: string | null = null;
      try {
        skippedDay = localStorage.getItem(dailyCheckInSkipKey(data.user.id));
      } catch {}
      if (!shouldOpenDailyCheckIn({ userId: data.user.id, checkIns: data.checkIns, skippedDay }))
        return;
      dailyPromptShown.current = true;
      try {
        localStorage.setItem(dailyCheckInSkipKey(data.user.id), studioToday());
      } catch {}
      setModal((current) => current ?? 'checkIn');
    });
    return () => cancelAnimationFrame(frame);
    // Re-checks on each arrival at Home, using the check-ins loaded at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView, sessionLive]);
  function editSession(session: ClassView) {
    show('schedule');
    setSelectedSession(session);
  }
  const [night, setNight] = useState(false);
  useEffect(() => {
    function preferenceChanged() {
      try {
        setNight(localStorage.getItem('geez-squad:appearance') === 'dark');
      } catch {
        /* Storage can be blocked in private browsing. */
      }
    }
    const frame = requestAnimationFrame(preferenceChanged);
    window.addEventListener('storage', preferenceChanged);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('storage', preferenceChanged);
    };
  }, []);
  function switchTheme() {
    setNight(!night);
    try {
      localStorage.setItem('geez-squad:appearance', night ? 'light' : 'dark');
    } catch {
      /* The current tab still switches. */
    }
  }
  const [deskRevision, setDeskRevision] = useState(0);
  async function refresh() {
    if (!data.demo) setData(await fetchJson<WorkspaceData>('/api/workspace'));
  }
  async function command(payload: Command): Promise<Record<string, unknown>> {
    mutationVersion.current++;
    pendingMutations.current++;
    setBusy(true);
    setError('');
    try {
      if (!data.demo) {
        const result = await apiCommand(payload);
        await refresh();
        setDeskRevision((v) => v + 1);
        return result;
      }
      const id = `sample-${crypto.randomUUID()}`;
      if (payload.action === 'invite')
        return { url: 'Sample preview — create an account to generate a real invitation.' };
      setData((current) => {
        if (payload.action === 'clientProfile')
          return {
            ...current,
            clients: current.clients.map((person) =>
              person.id === payload.userId
                ? { ...person, name: payload.name as string, goal: payload.goal as string }
                : person,
            ),
            classes: current.classes.map((item) => ({
              ...item,
              participants: item.participants.map((person) =>
                person.id === payload.userId ? { ...person, name: payload.name as string } : person,
              ),
            })),
          };
        if (payload.action === 'removeClient')
          return {
            ...current,
            clients: current.clients.filter((person) => person.id !== payload.userId),
            assignments: current.assignments.filter((item) => item.userId !== payload.userId),
            classes: current.classes.map((item) =>
              item.status === 'scheduled'
                ? {
                    ...item,
                    participants: item.participants.filter(
                      (person) => person.id !== payload.userId,
                    ),
                  }
                : item,
            ),
            workoutSets: current.workoutSets.filter((set) => set.userId !== payload.userId),
            checkIns: current.checkIns.filter((entry) => entry.userId !== payload.userId),
          };
        if (payload.action === 'updateClass')
          return {
            ...current,
            classes: current.classes.map((item) =>
              item.id === payload.id
                ? {
                    ...item,
                    title: payload.title as string,
                    startsAt: payload.startsAt as string,
                    duration: payload.duration as number,
                    capacity: payload.capacity as number,
                    planId: payload.planId as string | null,
                    revision: item.revision + 1,
                    participants: current.clients
                      .filter(
                        (person) =>
                          payload.includeAllClients ||
                          (payload.participantIds as string[]).includes(person.id),
                      )
                      .map(
                        (person) =>
                          item.participants.find((p) => p.id === person.id) ?? {
                            id: person.id,
                            name: person.name,
                            helpRequested: false,
                            metric: null,
                            summary: null,
                          },
                      ),
                  }
                : item,
            ),
          };
        if (payload.action === 'savePlan') {
          const plan = {
            id: (payload.id as string) || id,
            name: payload.name as string,
            description: payload.description as string,
            blocks: payload.blocks as Block[],
          };
          return {
            ...current,
            plans: payload.id
              ? current.plans.map((p) => (p.id === payload.id ? plan : p))
              : [plan, ...current.plans],
          };
        }
        if (payload.action === 'deletePlan')
          return { ...current, plans: current.plans.filter((p) => p.id !== payload.id) };
        if (payload.action === 'assignPlan') {
          const remaining = current.assignments.filter((a) => a.userId !== payload.userId);
          const plan = current.plans.find((p) => p.id === payload.planId);
          return {
            ...current,
            assignments: plan
              ? [
                  ...remaining,
                  {
                    userId: payload.userId as string,
                    planId: plan.id,
                    planName: plan.name,
                    assignedAt: new Date().toISOString(),
                  },
                ]
              : remaining,
          };
        }
        if (payload.action === 'coachNote')
          return {
            ...current,
            clients: current.clients.map((c) =>
              c.id === payload.userId ? { ...c, coachNote: payload.note as string } : c,
            ),
          };
        if (payload.action === 'checkIn')
          return {
            ...current,
            checkIns: [
              {
                id,
                userId: current.user.id,
                userName: current.user.name,
                energy: payload.energy as number,
                soreness: payload.soreness as number,
                effort: payload.effort as number | null,
                sleepHours: payload.sleepHours as number | null,
                bodyweightKg: payload.bodyweightKg as number | null,
                note: payload.note as string,
                journal: (payload.journal as CheckInJournal | null) ?? null,
                createdAt: new Date().toISOString(),
              },
              ...current.checkIns,
            ],
          };
        if (payload.action === 'profile')
          return {
            ...current,
            user: { ...current.user, name: payload.name as string, goal: payload.goal as string },
          };
        if (payload.action === 'createClass') {
          const item: ClassView = {
            id,
            title: payload.title as string,
            startsAt: payload.startsAt as string,
            duration: payload.duration as number,
            capacity: payload.capacity as number,
            planId: (payload.planId as string) || null,
            status: 'scheduled',
            exercise: 'squat',
            revision: 0,
            paused: false,
            coachId: current.user.id,
            coachName: current.user.name,
            startedAt: null,
            endedAt: null,
            participants: current.clients
              .filter(
                (c) =>
                  payload.includeAllClients || (payload.participantIds as string[]).includes(c.id),
              )
              .map((c) => ({
                id: c.id,
                name: c.name,
                helpRequested: false,
                metric: null,
                summary: null,
              })),
          };
          return { ...current, classes: [item, ...current.classes] };
        }
        if (payload.action === 'classControl')
          return {
            ...current,
            classes: current.classes.map((c) =>
              c.id === payload.id
                ? {
                    ...c,
                    status:
                      payload.control === 'start'
                        ? 'live'
                        : payload.control === 'end'
                          ? 'completed'
                          : payload.control === 'cancel'
                            ? 'cancelled'
                            : c.status,
                    paused:
                      payload.control === 'pause'
                        ? true
                        : payload.control === 'resume'
                          ? false
                          : c.paused,
                    exercise: (payload.exercise as ClassView['exercise']) || c.exercise,
                    revision: c.revision + 1,
                    startedAt: payload.control === 'start' ? new Date().toISOString() : c.startedAt,
                    endedAt: payload.control === 'end' ? new Date().toISOString() : c.endedAt,
                  }
                : c,
            ),
          };
        return current;
      });
      return { ok: true, id };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Please retry.';
      setError(message);
      throw err;
    } finally {
      mutationVersion.current++;
      pendingMutations.current--;
      setBusy(false);
    }
  }
  async function openClass(c: ClassView) {
    if (data.demo) {
      // The sample room previews a running class; finished classes open as they are.
      setActiveClass(
        c.status === 'scheduled' || c.status === 'live'
          ? { ...c, status: 'live', startedAt: c.startedAt ?? new Date().toISOString() }
          : c,
      );
      go('studio');
      return;
    }
    window.location.href = `/studio/${c.id}`;
  }
  const desk =
    coach &&
    !data.demo &&
    (activeView === 'coaching' || activeView === 'calendar' || activeView === 'follow-ups') ? (
      <CoachDayPanel
        key={activeView + query.get('trainee')}
        revision={deskRevision}
        mode={activeView === 'coaching' ? 'overview' : activeView}
        clientId={query.get('trainee') ?? undefined}
        profile={(id) => {
          const client = data.clients.find((c) => c.id === id);
          if (client) {
            setSelectedClient(client);
            show('client');
          } else notify('Refresh to view current client details.');
        }}
        go={go}
        schedule={() => show('schedule')}
      />
    ) : null;
  const searchClients = data.clients.filter(
    (c) =>
      (c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.email.includes(search.toLowerCase())) &&
      (activeView !== 'clients' ||
        !followUpOnly ||
        overview.followUps.some((item) => item.person.id === c.id)),
  );
  const searchPlans = data.plans.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="app-layout" data-appearance={night && showQuickAccess ? 'dark' : 'light'}>
      {smallScreen && mobileMenu && (
        <button
          className="navigation-backdrop"
          aria-label="Dismiss navigation"
          onClick={() => setMobileMenu(false)}
          tabIndex={-1}
        />
      )}
      <aside
        ref={sidebar}
        id={navigationId}
        className={`sidebar ${mobileMenu ? 'open' : ''}`}
        inert={smallScreen && !mobileMenu}
        role={smallScreen && mobileMenu ? 'dialog' : undefined}
        aria-modal={smallScreen && mobileMenu ? true : undefined}
        aria-label="Workspace navigation"
      >
        <button
          className="icon-button navigation-close"
          aria-label="Close navigation"
          onClick={() => setMobileMenu(false)}
        >
          <X size={22} />
        </button>
        <Link href={base} className="brand-link">
          <Brand />
        </Link>
        <button className="studio-selector" onClick={() => show('studioInfo')}>
          <span className="studio-monogram">{data.studio?.name[0] || 'Y'}</span>
          <span>
            <strong>{data.studio?.name || 'Your studio'}</strong>
            <small>
              {data.demo
                ? 'Sample studio'
                : admin
                  ? 'Studio management'
                  : coach
                    ? 'Coaching workspace'
                    : 'Member workspace'}
            </small>
          </span>
          <ChevronDown size={14} />
        </button>
        <nav className="workspace-navigation" aria-label="Main menu">
          {navigationGroups.map((group) => (
            <div className="nav-group" role="group" aria-label={group.name} key={group.name}>
              <span className="nav-label" aria-hidden="true">
                {group.name}
              </span>
              {group.items
                .map((id) => nav.find((item) => item.id === id)!)
                .map((n) => (
                  <Link
                    key={n.id}
                    href={`${base}?view=${n.id}`}
                    className={`nav-item ${activeView === n.id ? 'active' : ''}`}
                    aria-current={activeView === n.id ? 'page' : undefined}
                    onClick={() => {
                      setMobileMenu(false);
                      setSearch('');
                    }}
                  >
                    <n.icon size={19} />
                    <span>{n.name}</span>
                    {n.id === 'clients' && <small>{data.clients.length}</small>}
                    {n.id === 'sessions' && sessionLive && (
                      <span className={dashboardStyles.navLiveDot} aria-hidden="true" />
                    )}
                  </Link>
                ))}
              {(group.name === 'Training & library' || group.name === 'Your training') && (
                <Link
                  href="/companion"
                  prefetch={false}
                  className="nav-item"
                  onClick={() => {
                    setMobileMenu(false);
                    setSearch('');
                  }}
                >
                  <Smartphone size={19} aria-hidden="true" />
                  <span>Android companion</span>
                  <ArrowUpRight
                    size={14}
                    aria-hidden="true"
                    className={dashboardStyles.navExternalIcon}
                  />
                </Link>
              )}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom sidebar-account">
          <button className="profile-button" onClick={() => go('settings')}>
            <Avatar name={data.user.name} small />
            <span>
              <strong>{data.user.name}</strong>
              <small>{admin ? 'Admin' : coach ? 'Coach' : 'Trainee'}</small>
            </span>
          </button>
          <button
            className={`icon-button sidebar-account-action ${activeView === 'settings' ? 'active' : ''}`}
            aria-label="Settings"
            aria-current={activeView === 'settings' ? 'page' : undefined}
            title="Settings"
            onClick={() => go('settings')}
          >
            <Settings2 size={18} />
          </button>
          <button
            className="icon-button sidebar-account-action"
            aria-label="Help & resources"
            title="Help & resources"
            onClick={() => show('help')}
          >
            <CircleHelp size={18} />
          </button>
        </div>
      </aside>
      <div
        className={`main-shell ${showQuickAccess ? 'has-quick-access' : ''}`}
        inert={smallScreen && mobileMenu}
      >
        <header className="topbar">
          <button
            className="icon-button mobile-toggle"
            ref={menuTrigger}
            aria-label="Open navigation"
            aria-expanded={mobileMenu}
            aria-controls={navigationId}
            onClick={() => setMobileMenu(!mobileMenu)}
          >
            <Menu size={21} />
          </button>
          <div className="breadcrumb">
            <span className="breadcrumb-root">
              {coach ? 'Geez Squad studio' : 'Your workspace'}
            </span>
            <span aria-hidden="true">/</span>
            <strong>
              {activeView === 'studio'
                ? 'Live studio'
                : activeView === 'practice' && coach
                  ? 'Camera coaching'
                  : nav.find((n) => n.id === activeView)?.name || 'Settings'}
            </strong>
          </div>
          <div className="top-actions">
            {showQuickAccess && (
              <button
                type="button"
                className="icon-button"
                onClick={switchTheme}
                aria-label={night ? 'Use light theme' : 'Use dark theme'}
              >
                {night ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            )}
            <div className="search-wrap">
              <Search size={17} />
              <input
                ref={searchInput}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search your workspace…"
                aria-label="Search your workspace"
              />
              <kbd>⌘ K</kbd>
            </div>
            <button
              className="icon-button notification-button"
              aria-label="Session and workspace notifications"
              onClick={() => show('notifications')}
            >
              <Bell size={19} />
              {upcoming.length > 0 && <i />}
            </button>
            <Avatar name={data.user.name} small />
          </div>
        </header>
        {data.demo && (
          <div className="demo-banner">
            <span>
              <span className="status-dot" /> Sample studio · All client data and history are
              illustrative. Changes reset on refresh.
            </span>
            <Link href="/login">
              Make it yours
              <ArrowUpRight size={14} />
            </Link>
          </div>
        )}
        <main className={`workspace-content ${activeView === 'studio' ? 'studio-content' : ''}`}>
          {!data.demo && !['studio', 'practice'].includes(activeView) && (
            <>
              <StudioJoinRequests />
              <StudioJoinRequests kind="coach" />
            </>
          )}
          {syncWarning && (
            <p className="inline-notice" role="status">
              {syncWarning}
            </p>
          )}
          {search &&
            ![
              'clients',
              'plans',
              ...(admin ? ['dashboard'] : []),
              'members',
              'memberships',
              'attendance',
              'payments',
              'enquiries',
              'staff',
              'studio-details',
              ...(admin ? ['classes'] : []),
            ].includes(activeView) && (
              <div className="search-results panel">
                <SectionTitle
                  title={`Results for “${search}”`}
                  action={
                    <button
                      className="icon-button"
                      aria-label="Clear search"
                      onClick={() => setSearch('')}
                    >
                      <X size={16} />
                    </button>
                  }
                />
                {searchClients.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedClient(c);
                      show('client');
                    }}
                  >
                    <Avatar name={c.name} small />
                    {c.name}
                    <ArrowUpRight size={15} />
                  </button>
                ))}
                {searchPlans.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedPlan(p);
                      show('plan');
                    }}
                  >
                    <Dumbbell size={17} />
                    {p.name}
                    <ArrowUpRight size={15} />
                  </button>
                ))}
                {!searchClients.length && !searchPlans.length && (
                  <p>No clients or plans match your search.</p>
                )}
              </div>
            )}
          {admin && data.studio && (
            <StudioOperations view={activeView} workspace={data} search={search} onNavigate={go} />
          )}
          {coach && !admin && activeView === 'classes' && <HostedClasses />}
          {activeView === 'benefits' && !data.demo && (
            <>
              <PageHeading
                eyebrow="YOUR STUDIO"
                title="My membership & classes"
                text="Your membership, studio class bookings and visits."
              />
              <MemberMembership />
              <MyBookings />
            </>
          )}
          {activeView !== 'coaching' && desk}
          {activeView === 'coaching' && (
            <>
              <CoachDailyHome
                data={data}
                base={base}
                onSchedule={() => show('schedule')}
                onEditSession={editSession}
                onOpenClass={(session) => void openClass(session)}
                onClient={(person) => {
                  setSelectedClient(person);
                  show('client');
                }}
                onProgress={(person) => {
                  setMobileMenu(false);
                  setSearch('');
                  router.push(`${base}?view=analytics`);
                  setProgressClient(person.id);
                }}
                onNavigate={go}
                onReviewFollowUps={() => {
                  go('clients');
                  setFollowUpOnly(true);
                }}
              />
              {data.demo ? (
                <div className={dashboardStyles.actionHub}>
                  <CoachTasks data={data} />
                </div>
              ) : (
                <section className={dashboardStyles.actionHub} aria-label="Coach tasks and desk">
                  <div className={dashboardStyles.actionHubBar}>
                    <div
                      className={dashboardStyles.actionTabs}
                      role="tablist"
                      aria-label="Coach workspace tools"
                    >
                      {(
                        [
                          ['tasks', 'Follow-up tasks'],
                          ['desk', 'IST desk & records'],
                        ] as const
                      ).map(([tabId, label], index, allTabs) => {
                        const selected = activeCoachTab === tabId;
                        return (
                          <button
                            key={tabId}
                            id={`${coachHubTabId}-tab-${tabId}`}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            aria-controls={`${coachHubTabId}-panel-${tabId}`}
                            tabIndex={selected ? 0 : -1}
                            className={dashboardStyles.actionTab}
                            onClick={() => setCoachHubTab(tabId)}
                            onKeyDown={(event) => {
                              let nextIndex = index;
                              if (event.key === 'ArrowRight')
                                nextIndex = (index + 1) % allTabs.length;
                              else if (event.key === 'ArrowLeft')
                                nextIndex = (index - 1 + allTabs.length) % allTabs.length;
                              else if (event.key === 'Home') nextIndex = 0;
                              else if (event.key === 'End') nextIndex = allTabs.length - 1;
                              else return;
                              event.preventDefault();
                              const nextTab = allTabs[nextIndex][0];
                              setCoachHubTab(nextTab);
                              document.getElementById(`${coachHubTabId}-tab-${nextTab}`)?.focus();
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <div className={dashboardStyles.actionHubLinks}>
                      <Link href={`${base}?view=calendar`} className={dashboardStyles.inlineLink}>
                        <CalendarDays size={13} aria-hidden="true" />
                        Calendar
                      </Link>
                      <Link href={`${base}?view=follow-ups`} className={dashboardStyles.inlineLink}>
                        <ClipboardCheck size={13} aria-hidden="true" />
                        Follow-ups & notes
                      </Link>
                    </div>
                  </div>
                  <div
                    id={`${coachHubTabId}-panel-${activeCoachTab}`}
                    role="tabpanel"
                    aria-labelledby={`${coachHubTabId}-tab-${activeCoachTab}`}
                    className={dashboardStyles.actionHubPanel}
                  >
                    {activeCoachTab === 'tasks' ? <CoachTasks data={data} /> : desk}
                  </div>
                </section>
              )}
              {coach && !data.demo && <CoachReview data={data} />}
              <div className="dashboard-bottom">
                <section className="panel">
                  <SectionTitle
                    title="Recent completed sessions"
                    action={<TextAction onClick={() => go('reports')}>Reports</TextAction>}
                  />
                  <SessionRows classes={history.slice(0, 3)} onOpen={openClass} />
                </section>
                <section className="panel plan-spotlight">
                  <SectionTitle
                    title="Built for better movement"
                    action={<TextAction onClick={() => go('plans')}>Plans</TextAction>}
                  />
                  <div className="spotlight-art lavender">
                    <ExerciseArt exercise="pushup" />
                    <span className="pill">WORKOUT LIBRARY</span>
                  </div>
                  <h3>{data.plans[0]?.name || 'Your next plan'}</h3>
                  <p>
                    {data.plans[0]?.description ||
                      'Create intentional sessions with clear sets, reps, and recovery.'}
                  </p>
                  <button
                    className="text-link"
                    onClick={() => {
                      setSelectedPlan(data.plans[0] ?? null);
                      show('plan');
                    }}
                  >
                    {data.plans[0]
                      ? `${data.plans[0].blocks.length} exercises · View plan`
                      : 'Create a plan'}
                    <ArrowRight size={16} />
                  </button>
                </section>
              </div>
            </>
          )}
          {activeView === 'dashboard' && !coach && (
            <>
              <MemberDailyHome
                data={data}
                base={base}
                onOpenClass={(session) => void openClass(session)}
                onCheckIn={() => show('checkIn')}
                onOpenPlan={(plan) => {
                  setSelectedPlan(plan);
                  show('plan');
                }}
                onNavigate={go}
              />
              {!data.demo && <HealthDays key={data.user.id} userId={data.user.id} own />}
              <div className="dashboard-bottom">
                <section className="panel">
                  <SectionTitle
                    title="Recent sessions"
                    action={<TextAction onClick={() => go('analytics')}>View all</TextAction>}
                  />
                  <SessionRows classes={history.slice(0, 3)} onOpen={openClass} />
                </section>
                <section className="panel plan-spotlight">
                  <SectionTitle
                    title="Built for better movement"
                    action={<TextAction onClick={() => go('plans')}>Plans</TextAction>}
                  />
                  <div className="spotlight-art lavender">
                    <ExerciseArt exercise="pushup" />
                    <span className="pill">WORKOUT LIBRARY</span>
                  </div>
                  <h3>{data.plans[0]?.name || 'Your next plan'}</h3>
                  <p>
                    {data.plans[0]?.description ||
                      'Create intentional sessions with clear sets, reps, and recovery.'}
                  </p>
                  <button
                    className="text-link"
                    onClick={() => {
                      if (data.plans[0]) {
                        setSelectedPlan(data.plans[0]);
                        show('plan');
                      } else go('plans');
                    }}
                  >
                    {data.plans[0]
                      ? `${data.plans[0].blocks.length} exercises · View plan`
                      : 'Explore the movement library'}
                    <ArrowRight size={16} />
                  </button>
                </section>
              </div>
              {!data.demo && (
                <div className={dashboardStyles.memberBottomGrid}>
                  <MemberMembership />
                  <MyBookings />
                </div>
              )}
            </>
          )}
          {coach && !data.demo && activeView === 'clients' && <InPersonTrainees />}
          {coach && activeView === 'check-ins' && (
            <>
              <PageHeading
                eyebrow="DAILY COACHING"
                title="Check-ins"
                text="How each trainee is feeling today: energy, soreness, sleep and recovery."
              />
              <CheckInRegister data={data} />
            </>
          )}
          {activeView === 'clients' && (
            <>
              <PageHeading
                eyebrow="COACHING"
                title="Coaching clients"
                text="A clear view of every person you coach."
                action={
                  admin ? (
                    <button className="button dark" onClick={() => go('members')}>
                      <Plus size={17} /> Add member
                    </button>
                  ) : undefined
                }
              />
              <div className="list-toolbar">
                <span>
                  {searchClients.length === data.clients.length
                    ? `${data.clients.length} ${admin ? 'clients in your studio' : 'trainees assigned to you'}`
                    : `${searchClients.length} of ${data.clients.length} shown`}
                </span>
                <span className="pill">
                  <Users size={14} /> Active members
                </span>
                <label className="follow-up-filter">
                  <input
                    type="checkbox"
                    checked={followUpOnly}
                    onChange={(event) => setFollowUpOnly(event.target.checked)}
                  />{' '}
                  Follow-ups only
                </label>
              </div>
              <div className="client-card-grid">
                {searchClients.map((c, i) => (
                  <button
                    className="panel client-card"
                    key={c.id}
                    onClick={() => {
                      setSelectedClient(c);
                      show('client');
                    }}
                  >
                    <div>
                      <Avatar name={c.name} index={i} />
                      <ArrowUpRight size={18} />
                    </div>
                    <h3>{c.name}</h3>
                    <p>{c.email}</p>
                    <span className="goal-pill">{c.goal}</span>
                    <p className="client-action-summary">
                      {overview.trainees
                        .find((item) => item.person.id === c.id)
                        ?.reasons.join(' · ') || 'No current follow-ups'}
                    </p>
                    <footer>
                      <span>
                        {overview.trainees.find((item) => item.person.id === c.id)
                          ?.completedSetsThisWeek ?? 0}{' '}
                        completed sets in 7 days
                      </span>
                    </footer>
                  </button>
                ))}
              </div>
              {!searchClients.length && (
                <EmptyState
                  title={
                    search || followUpOnly ? 'No matching clients.' : 'Your people will be here.'
                  }
                  text={
                    search || followUpOnly
                      ? 'Try another name or email, or turn off the follow-up filter.'
                      : admin
                        ? 'Add a member and connect their account to start coaching together.'
                        : 'An admin can connect and assign trainees to you from Team.'
                  }
                  action={
                    admin ? (
                      <button className="button lime" onClick={() => go('members')}>
                        Add member
                      </button>
                    ) : undefined
                  }
                />
              )}
            </>
          )}
          {activeView === 'sessions' && (
            <>
              <PageHeading
                eyebrow="LIVE COACHING"
                title="Live sessions"
                text="Your coaching calendar, all in one place."
                action={
                  coach ? (
                    <button className="button dark" onClick={() => show('schedule')}>
                      <Plus size={17} /> Schedule session
                    </button>
                  ) : undefined
                }
              />
              <WeekAgenda data={data} timeZone={timeZone} />
              <div className="list-toolbar">
                <div className="segmented">
                  {['upcoming', 'completed', 'cancelled'].map((f) => (
                    <button
                      key={f}
                      className={filter === f ? 'selected' : ''}
                      onClick={() => setFilter(f)}
                    >
                      {f[0].toUpperCase() + f.slice(1)}
                    </button>
                  ))}
                </div>
                <span className="subtle">
                  <CalendarDays size={16} />
                  {timeZone}
                </span>
              </div>
              <div className="panel">
                <SessionRows
                  classes={data.classes
                    .filter((c) =>
                      filter === 'upcoming'
                        ? ['scheduled', 'live'].includes(c.status)
                        : c.status === filter,
                    )
                    .sort(compareSessions)}
                  onOpen={openClass}
                  onEdit={coach ? editSession : undefined}
                  onCancel={
                    coach
                      ? async (c) => {
                          try {
                            await command({ action: 'classControl', id: c.id, control: 'cancel' });
                            notify('Session cancelled.');
                          } catch {}
                        }
                      : undefined
                  }
                />
              </div>
            </>
          )}
          {activeView === 'plans' && (
            <>
              <PageHeading
                eyebrow="PROGRAMMING"
                title="Workout plans"
                text="Give every session a clear purpose."
                action={
                  coach ? (
                    <button
                      className="button dark"
                      onClick={() => {
                        setSelectedPlan(null);
                        show('plan');
                      }}
                    >
                      <Plus size={17} /> Create plan
                    </button>
                  ) : undefined
                }
              />
              <SectionTitle
                title="Your workout plans"
                detail={
                  coach
                    ? `${searchPlans.length} plans ready for your studio`
                    : 'Plans shared by your coach'
                }
              />
              {coach && <ExerciseLibraryManager data={data} onRefresh={refresh} />}
              {!coach && !data.demo && <PlanHistory userId={data.user.id} />}
              <div className="plan-grid">
                {searchPlans.map((p, i) => (
                  <PlanCard
                    key={p.id}
                    plan={p}
                    index={i}
                    name={(id) => exerciseName(id)}
                    onOpen={() => {
                      setSelectedPlan(p);
                      show('plan');
                    }}
                  />
                ))}
              </div>
              {!searchPlans.length && (
                <EmptyState
                  title={
                    search
                      ? 'No matching plans'
                      : coach
                        ? 'A strong session starts with a plan.'
                        : 'No plans assigned yet'
                  }
                  text={
                    search
                      ? 'Try a different plan name.'
                      : coach
                        ? 'Add exercises, set a comfortable pace, and make recovery part of the work.'
                        : 'Your coach can assign a plan. You can explore movements below.'
                  }
                  action={
                    coach ? (
                      <button
                        className="button lime"
                        onClick={() => {
                          setSelectedPlan(null);
                          show('plan');
                        }}
                      >
                        Create plan
                      </button>
                    ) : undefined
                  }
                />
              )}
              <SectionTitle
                title="Movement library"
                detail={`${exercises.length} tracked movements. Clear guidance for each one.`}
              />
              <div className="exercise-grid">
                {exercises.map((e) => (
                  <ExerciseTile
                    key={e.id}
                    exercise={e}
                    coach={coach}
                    onPractice={() => {
                      setPracticeExercise(e.id as ClassView['exercise']);
                      go('practice');
                    }}
                  />
                ))}
              </div>
            </>
          )}
          {activeView === 'analytics' && (
            <>
              <TrainingProgress
                key={progressClient}
                initialClient={progressClient}
                data={data}
                onPractice={() => go('practice')}
                onRefresh={refresh}
              />
              <section className="panel">
                <SectionTitle title="Session history" />
                <SessionRows classes={history} onOpen={openClass} />
              </section>
            </>
          )}
          {activeView === 'settings' && (
            <>
              <PageHeading
                eyebrow="ACCOUNT"
                title="Settings"
                text="Manage your profile, membership, and privacy."
              />
              <div className="settings-grid">
                {!data.demo && <WhatsAppPreferences />}
                <section className="panel">
                  <SectionTitle title="Your profile" />
                  <form
                    className="form-stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      try {
                        await command({
                          action: 'profile',
                          name: f.get('name'),
                          goal: f.get('goal'),
                        });
                        notify('Profile saved.');
                      } catch {}
                    }}
                  >
                    <label>
                      Name
                      <input
                        name="name"
                        defaultValue={data.user.name}
                        minLength={2}
                        maxLength={80}
                        required
                      />
                    </label>
                    <label>
                      Email
                      <input value={data.user.email} disabled />
                    </label>
                    <label>
                      My focus
                      <input
                        name="goal"
                        defaultValue={data.user.goal}
                        maxLength={160}
                        minLength={2}
                        required
                      />
                    </label>
                    <button className="button dark" disabled={busy}>
                      Save profile
                    </button>
                  </form>
                </section>
                <section className="panel">
                  <SectionTitle title="Privacy, by design" />
                  <div className="settings-feature">
                    <ShieldCheck size={21} />
                    <div>
                      <h3>Analysis stays close to you.</h3>
                      <p>
                        Camera frames are processed on your device. Live video is shared only after
                        you join a class and consent to its group setting. No video is recorded.
                      </p>
                    </div>
                  </div>
                  <Link href="/privacy" className="text-link">
                    Read the privacy guide
                    <ArrowUpRight size={16} />
                  </Link>
                  <div className="settings-feature">
                    <Download size={21} />
                    <div>
                      <h3>Your data belongs with you.</h3>
                      <p>Download your profile, memberships, and workout summaries.</p>
                    </div>
                  </div>
                  {data.demo ? (
                    <button
                      className="button outline"
                      onClick={() => notify('Create an account to export your own data.')}
                    >
                      Export my data
                    </button>
                  ) : (
                    <a className="button outline" href="/api/export">
                      Export my data
                    </a>
                  )}
                  <AccountDeletion demo={data.demo} notify={notify} />
                </section>
                {!data.demo && <StudioRequests hasStudio={!!data.studio} notify={notify} />}
                {!data.demo && admin && <StudioOwnership notify={notify} />}
                {admin && (
                  <section className="panel">
                    <SectionTitle
                      title="Studio membership"
                      action={<span className="pill">{data.billing}</span>}
                    />
                    <p>
                      Payment services are{' '}
                      {data.services.billing
                        ? 'configured for your studio.'
                        : 'not connected yet. Online payments will be available once a payment provider is configured for this studio. Record payments manually in Payments meanwhile.'}
                    </p>
                    <button
                      className="button outline"
                      disabled={!data.services.billing || data.demo}
                      onClick={async () => {
                        try {
                          const r = await fetchJson<{ url: string }>('/api/billing', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              action: data.billing === 'active' ? 'portal' : 'checkout',
                            }),
                          });
                          window.location.href = r.url;
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Please retry.');
                        }
                      }}
                    >
                      {data.billing === 'active'
                        ? 'Manage subscription'
                        : 'View subscription checkout'}
                      <ArrowUpRight size={16} />
                    </button>
                  </section>
                )}
                <section className="panel">
                  <SectionTitle title="Account" />
                  <p>
                    {data.demo
                      ? 'You’re exploring the sample studio. Create an account for your own workspace.'
                      : 'Your personal profile is separate from studio permissions. An admin manages coach invitations and assignments.'}
                  </p>
                  {data.demo ? (
                    <Link href="/login" className="button lime">
                      Create an account
                      <ArrowRight size={16} />
                    </Link>
                  ) : (
                    <button
                      className="button outline"
                      onClick={async () => {
                        await authClient.signOut();
                        window.location.href = '/login';
                      }}
                    >
                      <LogOut size={17} /> Sign out
                    </button>
                  )}
                </section>
              </div>
            </>
          )}
          {activeView === 'practice' && (
            <CameraPractice
              key={practiceExercise ?? 'default'}
              data={data}
              initialExercise={practiceExercise}
            />
          )}
          {activeView === 'food-library' && <FoodLibrary />}
          {activeView === 'exercise-library' && coach && (
            <>
              <PageHeading
                eyebrow="COACHING"
                title="Exercise library"
                text="Search by movement, muscle group or equipment."
              />
              <ExerciseLibraryManager data={data} onRefresh={refresh} expanded />
            </>
          )}
          {activeView === 'nutrition' && (
            <NutritionManager
              key={query.get('trainee')}
              workspace={data}
              initialClient={query.get('trainee')}
            />
          )}
          {activeView === 'reports' && (
            <SessionReports
              workspace={data}
              initialClassId={query?.get('class')}
              key={query?.get('class') ?? 'reports'}
            />
          )}
          {activeView === 'weekly' && (
            <WeeklyProgress
              workspace={data}
              userId={coach ? query?.get('trainee') : null}
              onPractice={(exercise) => {
                setPracticeExercise(exercise as ClassView['exercise']);
                go('practice');
              }}
            />
          )}
          {activeView === 'feedback' && (
            <Feedback admin={admin} coach={coach} trainee={trainee} demo={!!data.demo} />
          )}
          {activeView === 'community' && <Community workspace={data} />}
          {activeView === 'showcase' && admin && <ShowcaseManager demo={data.demo} />}
          {activeView === 'site-traffic' && admin && <SiteTraffic demo={data.demo} />}
          {activeView === 'profile' && <TraineeProfile workspace={data} />}
          {activeView === 'resources' && admin && !data.demo && <StudioResources />}
          {activeView === 'reception' && data.permissions?.reception && <Reception />}
          {activeView === 'floor' && coach && (
            <StudioFloor key={query.get('log')} workspace={data} logMember={query.get('log')} />
          )}
          {activeView === 'messages' && (
            <Messages workspace={data} initialPeerId={query?.get('with') ?? null} />
          )}
          {activeView === 'studio' && (
            <Studio
              initialClass={activeClass || upcoming[0]}
              user={data.user}
              demo={data.demo}
              services={data.services}
              customExercises={data.customExercises}
              features={data.features}
              onExit={() => {
                setActiveClass(null);
                go('sessions');
              }}
              onDemoControl={command}
            />
          )}
        </main>
        <footer className="workspace-footer">
          <span>Small steps. Stronger tomorrows.</span>
          <span>
            Geez Squad <span className="brand-period">✳</span>
          </span>
        </footer>
        {showQuickAccess && (
          <nav className="mobile-quick-access" aria-label="Quick access">
            {quickAccess.map((item) => (
              <Link
                key={item.id}
                href={`${base}?view=${item.id}`}
                aria-label={item.label}
                aria-current={activeView === item.id ? 'page' : undefined}
                onClick={() => {
                  setMobileMenu(false);
                  setSearch('');
                }}
              >
                <item.icon size={20} aria-hidden="true" />
                <span>{item.id === 'sessions' ? 'Live' : item.label}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 size={18} />
          {toast}
          <button aria-label="Dismiss notification" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {error && !modal && (
        <div className="toast error" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {data.user.role === 'unset' && (
        <Onboarding
          invited={view === 'setup'}
          userName={data.user.name}
          busy={busy}
          error={error}
          onSubmit={async (payload) => {
            try {
              await command(payload);
              const invite = new URLSearchParams(window.location.search).get('invite');
              window.location.href = invite ? `/invite?code=${encodeURIComponent(invite)}` : '/app';
            } catch {}
          }}
        />
      )}
      {modal && (
        <Modal
          title={
            modal === 'invite'
              ? 'Invite someone to move better.'
              : modal === 'schedule'
                ? selectedSession
                  ? 'Edit scheduled session'
                  : 'Make time for a great session.'
                : modal === 'plan'
                  ? selectedPlan?.name || 'Build your next workout.'
                  : modal === 'client'
                    ? currentClient?.name || 'Client profile'
                    : modal === 'checkIn'
                      ? 'Daily check-in'
                      : modal === 'notifications'
                        ? 'Coming up in your studio'
                        : modal === 'studioInfo'
                          ? 'Your studio'
                          : 'A little guidance goes a long way.'
          }
          wide={modal === 'plan' || modal === 'schedule'}
          onClose={() => setModal(null)}
        >
          {modal === 'invite' && (
            <form
              className="form-stack"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const r = await command({
                    action: 'invite',
                    email: new FormData(e.currentTarget).get('email'),
                  });
                  setInviteResult(String(r.url));
                } catch {}
              }}
            >
              <p>
                Share a personal invite link with your client. It is bound to their email and
                expires after 7 days.
              </p>
              <label>
                Client’s email
                <input name="email" type="email" placeholder="client@example.com" required />
              </label>
              <button className="button dark" disabled={busy}>
                Create invite link
                <ArrowRight size={17} />
              </button>
              {inviteResult && (
                <div className="invite-result">
                  <p>
                    {data.demo
                      ? inviteResult
                      : 'Your invite link is ready. Share it directly with your client.'}
                  </p>
                  {!data.demo && (
                    <>
                      <input aria-label="Invitation link" readOnly value={inviteResult} />
                      <button
                        type="button"
                        className="button outline"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(inviteResult);
                            notify('Invite link copied.');
                          } catch {
                            notify('Select the link and copy it manually.');
                          }
                        }}
                      >
                        <Copy size={16} /> Copy link
                      </button>
                    </>
                  )}
                </div>
              )}
            </form>
          )}
          {modal === 'schedule' && (
            <ScheduleForm
              key={selectedSession?.id ?? 'new'}
              session={selectedSession}
              data={data}
              busy={busy}
              onSubmit={async (payload) => {
                try {
                  await command(payload);
                  setModal(null);
                  notify(
                    selectedSession
                      ? 'Session updated.'
                      : data.demo
                        ? 'Sample session added.'
                        : 'Session scheduled.',
                  );
                } catch {}
              }}
            />
          )}
          {modal === 'plan' && (
            <PlanForm
              customExercises={data.customExercises}
              plan={selectedPlan}
              canCopy={coach}
              editable={coach && selectedPlan?.canEdit !== false}
              busy={busy}
              onSubmit={async (payload) => {
                try {
                  await command(payload);
                  setModal(null);
                  notify('Workout plan saved.');
                } catch {}
              }}
              onDelete={async () => {
                if (!selectedPlan) return;
                try {
                  await command({ action: 'deletePlan', id: selectedPlan.id });
                  setModal(null);
                  notify('Workout plan deleted.');
                } catch {}
              }}
            />
          )}
          {modal === 'client' && currentClient && (
            <div className="client-detail">
              <Avatar name={currentClient.name} />
              <p>{currentClient.email}</p>
              <div className="goal-pill">{currentClient.goal}</div>
              {!data.demo && (
                <>
                  <HealthDays key={currentClient.id} userId={currentClient.id} own={false} />
                  <PlanHistory userId={currentClient.id} />
                </>
              )}
              <ClientManagement
                key={currentClient.id}
                client={currentClient}
                data={data}
                busy={busy}
                onSave={command}
                onRemoved={() => {
                  setModal(null);
                  setSelectedClient(null);
                  notify('Trainee removed from studio.');
                }}
              />
              <ClientCoaching
                client={currentClient}
                data={data}
                onSave={command}
                busy={busy}
                onProgress={() => {
                  setModal(null);
                  go('analytics');
                  setProgressClient(currentClient.id);
                }}
              />
              <div className="client-quick-links">
                {coach && !data.demo && (
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => {
                      setModal(null);
                      go('follow-ups&trainee=' + encodeURIComponent(currentClient.id));
                    }}
                  >
                    Follow-ups & private notes
                  </button>
                )}
                <button
                  type="button"
                  className="button lime"
                  onClick={() => {
                    setModal(null);
                    setMobileMenu(false);
                    router.push(
                      `${base}?view=weekly&trainee=${encodeURIComponent(currentClient.id)}`,
                    );
                  }}
                >
                  <TrendingUp size={16} /> Weekly report
                </button>
                <button
                  type="button"
                  className="button outline"
                  onClick={() => {
                    setModal(null);
                    setMobileMenu(false);
                    router.push(
                      `${base}?view=messages&with=${encodeURIComponent(currentClient.id)}`,
                    );
                  }}
                >
                  <MessageCircle size={16} /> Message
                </button>
              </div>
              <SectionTitle
                title="Training together"
                detail={`Joined ${dateLabel(currentClient.joinedAt)}`}
              />
              <SessionRows
                classes={data.classes.filter((c) =>
                  c.participants.some((p) => p.id === currentClient.id),
                )}
                onOpen={async (c) => {
                  setModal(null);
                  await openClass(c);
                }}
              />
            </div>
          )}
          {modal === 'checkIn' && (
            <CheckInForm
              onSave={command}
              busy={busy}
              onSaved={(message) => {
                setModal(null);
                notify(message);
              }}
            />
          )}
          {modal === 'notifications' && (
            <>
              <NotificationPreferences controller={notifications} demo={data.demo} />
              <SessionRows
                classes={upcoming.slice(0, 5)}
                onOpen={async (c) => {
                  setModal(null);
                  await openClass(c);
                }}
              />
            </>
          )}
          {modal === 'studioInfo' && (
            <div className="form-stack">
              <p>
                <strong>{data.studio?.name || 'Your studio is being set up'}</strong>
              </p>
              <p>
                {data.demo
                  ? 'This sample shows the coaching experience. All people and history are illustrative. Use camera practice for actual local pose analysis.'
                  : `You’re signed in as ${data.user.name}, with the ${admin ? 'admin' : coach ? 'coach' : 'trainee'} role.`}
              </p>
              <Link
                className="button lime"
                href={data.demo ? '/login' : '/app?view=settings'}
                onClick={() => setModal(null)}
              >
                {data.demo ? 'Create your own studio' : 'Manage your profile'}
                <ArrowRight size={16} />
              </Link>
            </div>
          )}
          {modal === 'help' && (
            <div className="resource-list">
              <h3>Get camera-ready</h3>
              <p>
                Use a side view, good lighting, and a stable camera. Keep the required joints in
                frame and leave space around you.
              </p>
              <h3>Understand your estimates</h3>
              <p>
                Tracking confidence measures visibility. Form estimates compare a limited set of
                joint angles and alignment rules. Your coach can adapt guidance to you.
              </p>
              <h3>A shared space to train</h3>
              <p>
                Your camera and microphone are shared with the group only after you join and agree.
                Movement summaries are visible to you and your coach. You can leave video at any
                time.
              </p>
              <Link href="/privacy" className="text-link">
                Camera use & privacy
                <ArrowUpRight size={16} />
              </Link>
              <button
                className="button lime"
                onClick={() => {
                  setModal(null);
                  go('practice');
                }}
              >
                Try camera practice
                <ScanLine size={17} />
              </button>
            </div>
          )}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
    </div>
  );
}
function SessionRows({
  classes,
  onOpen,
  onCancel,
  onEdit,
}: {
  classes: ClassView[];
  onOpen: (c: ClassView) => void;
  onCancel?: (c: ClassView) => void;
  onEdit?: (c: ClassView) => void;
}) {
  const { timeLabel, timeZone, studioTimeLabel } = useTimeFormat();
  if (!classes.length)
    return (
      <EmptyState
        title="No sessions here yet"
        text="Sessions will appear here when they’re scheduled or completed."
      />
    );
  return (
    <div className="session-list">
      {classes.map((c) => (
        <div className="session-row" key={c.id}>
          <div className="session-date">
            <strong>
              {Number(
                new Date(c.startsAt).toLocaleDateString('en-IN', { day: 'numeric', timeZone }),
              )}
            </strong>
            <span>
              {new Date(c.startsAt).toLocaleDateString('en-IN', { month: 'short', timeZone })}
            </span>
          </div>
          <div className="session-info">
            <strong>{c.title}</strong>
            <span>
              {timeLabel(c.startsAt)}–
              {timeLabel(new Date(Date.parse(c.startsAt) + c.duration * 60000).toISOString())} ·{' '}
              {c.duration} min ·{' '}
              {c.capacity === 1
                ? '1-on-1'
                : `${c.participantCount ?? c.participants.length} ${(c.participantCount ?? c.participants.length) === 1 ? 'participant' : 'participants'}`}
            </span>
            {studioTimeLabel(c.startsAt) && (
              <small className="session-zone">
                Your time · studio {studioTimeLabel(c.startsAt)}
              </small>
            )}
          </div>
          <span className={`pill ${c.status === 'live' ? 'live-pill' : ''}`}>{c.status}</span>
          <button className="button outline small-button" onClick={() => onOpen(c)}>
            {['completed', 'cancelled'].includes(c.status)
              ? 'View'
              : c.status === 'live'
                ? 'Join session'
                : 'Open studio'}
            <ArrowUpRight size={15} />
          </button>
          {c.status === 'scheduled' && onEdit && c.permissions?.canManage !== false && (
            <button
              className="button outline small-button"
              onClick={() => onEdit(c)}
              aria-label={`Edit ${c.title}`}
            >
              <Pencil size={15} />
              Edit
            </button>
          )}
          {c.status === 'scheduled' && onCancel && c.permissions?.canManage !== false && (
            <button
              className="icon-button"
              aria-label={`Cancel ${c.title}`}
              onClick={() => onCancel(c)}
            >
              <X size={17} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
function PlanForm({
  canCopy,
  customExercises = [],
  plan,
  editable,
  busy,
  onSubmit,
  onDelete,
}: {
  canCopy: boolean;
  customExercises?: ExerciseDefinition[];
  plan: Plan | null;
  editable: boolean;
  busy: boolean;
  onSubmit: (c: Command) => void;
  onDelete: () => void;
}) {
  const [blocks, setBlocks] = useState<Block[]>(
      plan ? planBlocks(plan) : starterBlocks.map((b) => ({ ...b, id: crypto.randomUUID() })),
    ),
    [confirm, setConfirm] = useState(false);
  return (
    <form
      className="form-stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const copy = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'copy';
        onSubmit({
          action: 'savePlan',
          id: copy ? undefined : plan?.id,
          name: copy ? String(f.get('name') ?? plan?.name).slice(0, 73) + ' (copy)' : f.get('name'),
          description: f.get('description') ?? plan?.description,
          blocks: copy ? blocks.map((b) => ({ ...b, id: crypto.randomUUID() })) : blocks,
        });
      }}
    >
      <label>
        Plan name
        <input
          name="name"
          defaultValue={plan?.name}
          placeholder="Full body foundations"
          minLength={2}
          maxLength={80}
          required
          disabled={!editable}
        />
      </label>
      <label>
        A little context
        <textarea
          name="description"
          defaultValue={plan?.description}
          placeholder="What will this session focus on?"
          maxLength={400}
          disabled={!editable}
        />
      </label>
      <div className="plan-blocks">
        {blocks.map((b, i) => (
          <div className="plan-block" key={b.id ?? i}>
            <span className="block-number">{String(i + 1).padStart(2, '0')}</span>
            <label>
              Exercise
              <select
                aria-label={`Exercise ${i + 1}`}
                value={b.exercise}
                disabled={!editable}
                onChange={(e) =>
                  setBlocks((s) =>
                    s.map((x, j) =>
                      j === i
                        ? {
                            ...x,
                            exercise: e.target.value as Block['exercise'],
                            armMode: undefined,
                            targetUnit: exerciseDefinition(e.target.value, customExercises)
                              .targetUnit,
                          }
                        : x,
                    ),
                  )
                }
              >
                {[...exercises, ...customExercises].map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            {(['sets', 'reps', 'rest'] as const).map((key) => (
              <label key={key}>
                {key === 'reps' && usesHoldTime(b.exercise, customExercises)
                  ? 'Hold (s)'
                  : key === 'rest'
                    ? 'Rest (s)'
                    : key}
                <input
                  type="number"
                  aria-label={`${key} for exercise ${i + 1}`}
                  min={key === 'rest' ? 0 : 1}
                  max={key === 'sets' ? 10 : key === 'rest' ? 300 : 120}
                  value={b[key]}
                  disabled={!editable}
                  onChange={(e) =>
                    setBlocks((s) =>
                      s.map((x, j) => (j === i ? { ...x, [key]: Number(e.target.value) } : x)),
                    )
                  }
                />
              </label>
            ))}
            <label>
              Load (kg, optional)
              <input
                type="number"
                aria-label={`Load for exercise ${i + 1}`}
                min={0}
                max={500}
                step={0.5}
                value={b.loadKg ?? ''}
                disabled={!editable}
                onChange={(event) =>
                  setBlocks((values) =>
                    values.map((block, index) =>
                      index === i
                        ? {
                            ...block,
                            loadKg:
                              event.target.value === '' ? undefined : Number(event.target.value),
                          }
                        : block,
                    ),
                  )
                }
              />
            </label>
            {exerciseDefinition(b.exercise, customExercises).modes.length > 1 && (
              <label>
                Curl mode
                <select
                  aria-label={`Curl mode for exercise ${i + 1}`}
                  value={b.armMode ?? ''}
                  disabled={!editable}
                  onChange={(e) =>
                    setBlocks((s) =>
                      s.map((x, j) =>
                        j === i ? { ...x, armMode: e.target.value as Block['armMode'] } : x,
                      ),
                    )
                  }
                >
                  <option value="">Trainee chooses before starting</option>
                  {exerciseDefinition(b.exercise, customExercises).modes.map((id) => (
                    <option key={id} value={id}>
                      {limbModeLabel(b.exercise, id)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Load basis
              <select
                value={b.loadBasis ?? ''}
                disabled={!editable}
                onChange={(e) =>
                  setBlocks((s) =>
                    s.map((x, j) =>
                      j === i
                        ? { ...x, loadBasis: (e.target.value || undefined) as Block['loadBasis'] }
                        : x,
                    ),
                  )
                }
              >
                <option value="">Unspecified</option>
                <option value="per-hand">Per hand</option>
                <option value="total">Total external load</option>
              </select>
            </label>
            {editable && (
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove exercise ${i + 1}`}
                onClick={() => setBlocks((s) => s.filter((_, j) => j !== i))}
                disabled={blocks.length === 1}
              >
                <X size={16} />
              </button>
            )}
            <div className="plan-prescription">
              <label>
                Coaching cue
                <input
                  value={b.cue ?? ''}
                  aria-label={'Coaching cue for exercise ' + (i + 1)}
                  disabled={!editable}
                  maxLength={240}
                  onChange={(e) =>
                    setBlocks((list) =>
                      list.map((item, j) => (j === i ? { ...item, cue: e.target.value } : item)),
                    )
                  }
                />
              </label>
              <label>
                RPE (1–10)
                <input
                  type="number"
                  aria-label={'Target exertion for exercise ' + (i + 1)}
                  value={b.targetRpe ?? ''}
                  min={1}
                  max={10}
                  disabled={!editable}
                  onChange={(e) =>
                    setBlocks((list) =>
                      list.map((item, j) =>
                        j === i
                          ? {
                              ...item,
                              targetRpe: e.target.value ? Number(e.target.value) : undefined,
                            }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              {editable && i > 0 && (
                <button
                  type="button"
                  className="button outline"
                  aria-label={'Move exercise ' + (i + 1) + ' up'}
                  onClick={() =>
                    setBlocks((list) => {
                      const result = [...list];
                      result.splice(i - 1, 0, ...result.splice(i, 1));
                      return result;
                    })
                  }
                >
                  Move up
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {editable && (
        <>
          <button
            type="button"
            className="button outline"
            onClick={() =>
              setBlocks((s) => [
                ...s,
                { id: crypto.randomUUID(), exercise: 'squat', sets: 3, reps: 12, rest: 60 },
              ])
            }
            disabled={blocks.length >= 20}
          >
            <Plus size={16} /> Add exercise
          </button>
          <div className="form-actions">
            <button className="button dark" disabled={busy}>
              Save workout plan
              <Check size={17} />
            </button>
            {plan && (
              <button
                type="button"
                className={`button ${confirm ? 'danger' : 'outline'}`}
                disabled={busy}
                onClick={() => (confirm ? onDelete() : setConfirm(true))}
              >
                <Trash2 size={16} />
                {confirm ? 'Confirm delete' : 'Delete plan'}
              </button>
            )}
          </div>
        </>
      )}
      {canCopy && plan && (
        <button className="button outline" type="submit" value="copy" disabled={busy}>
          <Copy size={16} /> Save as a new plan
        </button>
      )}
    </form>
  );
}
function Onboarding({
  invited,
  userName,
  busy,
  error,
  onSubmit,
}: {
  invited: boolean;
  userName: string;
  busy: boolean;
  error: string;
  onSubmit: (c: Command) => void;
}) {
  const role = 'trainee';
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={headingId}
      className="onboarding-overlay"
      onCancel={(event) => event.preventDefault()}
    >
      <section className="onboarding-card panel">
        <Brand />
        <span className="eyebrow">LET’S FIND YOUR PLACE</span>
        <h1 id={headingId}>How do you want to move?</h1>
        <p>
          {invited
            ? 'Your coach invited you as a trainee. Set up your profile to join.'
            : 'Create your personal training profile. Coaches receive an invitation from a studio admin. Running a studio? Request one in Settings after setup.'}
        </p>
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            onSubmit({
              action: 'onboard',
              role,
              name: f.get('name'),
              studioName: f.get('studioName') || undefined,
              adult: f.get('adult') === 'on',
            });
          }}
        >
          <label>
            Your name
            <input name="name" defaultValue={userName} required minLength={2} maxLength={80} />
          </label>
          <label className="checkbox-label">
            <input type="checkbox" name="adult" required />I am 18 or older. I understand this is
            general fitness coaching.
          </label>
          <p className="microcopy">
            Your personal profile stays yours. Studio access is granted separately. Camera use and
            sharing have their own consent step.
          </p>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
          <button className="button dark full" disabled={busy}>
            Create my workspace
            <ArrowRight size={17} />
          </button>
        </form>
        <button
          className="text-link"
          onClick={async () => {
            await authClient.signOut();
            window.location.href = '/login';
          }}
        >
          Back to sign in
        </button>
      </section>
    </dialog>
  );
}
