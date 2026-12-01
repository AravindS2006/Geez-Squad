'use client';
import { readBrowserPreference } from '@/lib/browser-preferences';
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  ArrowLeft,
  ArrowUpRight,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Hand,
  Pause,
  Play,
  Send,
  Users,
  Check,
  X,
  MessageSquare,
  ShieldCheck,
  Volume2,
  CheckCircle2,
  Settings2,
  SwitchCamera,
  Maximize,
  Dumbbell,
  PhoneOff,
  CircleStop,
  Pin,
  RefreshCw,
} from 'lucide-react';
import type { Room, Participant, Track } from 'livekit-client';
import type { Analysis } from '@/lib/pose-engine';
import type { ClassView, MessageView, Person, WorkspaceData } from '@/lib/types';
import { apiCommand, fetchJson } from '@/lib/client';
import { enableJoinDevices } from '@/lib/join-devices';
import { exercises, exerciseName } from '@/lib/catalog';
import { isHoldExercise } from '@/lib/exercise-profiles';
import { exerciseDefinition, type ExerciseDefinition } from '@/lib/exercise-library';
import { coachingFeatures, type CoachingFeatures } from '@/lib/coaching-features';
import { reportCoachingHealth } from '@/lib/coaching-health';
import {
  disconnectPolicy,
  mayAutoRejoin,
  rejoinAttemptAfterDrop,
  rejoinDelayMs,
} from '@/lib/room-disconnect';
import {
  nextSummaryDelay,
  summaryChanged,
  summaryUrgentKey,
  summaryWait,
} from '@/lib/summary-sharing';
import { createRefreshLoop } from '@/lib/live-refresh';
import { cueHideDelay } from '@/lib/live-room-a11y';
import { DEFAULT_TILE_ASPECT, tileAspect } from '@/lib/room-layout';
import { Avatar, EmptyState, Modal } from './ui';
import { Presentation, ScreenShareButton } from './meeting-presentation';
import { VideoDevices, type DevicePreferences } from './video-devices';
import { CoachMonitor } from './coach-monitor';
import { useScreenAwake } from './use-screen-awake';
import roomStyles from './meeting-workspace.module.css';
import panelStyles from './room-panel.module.css';
import { RoomPanel, type RoomPanelTab } from './room-panel';
import { useRoomPanel } from './use-room-panel';
import { useCornerDrag } from './use-corner-drag';
import { sessionElapsedSeconds } from '@/lib/session-timing';
import { useTimeFormat } from './time-provider';
import {
  CLASSMATE_PAGE_SIZE,
  cameraQuality,
  shouldSubscribe,
  type MediaSubscription,
} from '@/lib/meeting-policy';
import { IntervalTimer, LiveTargetControls, QuickCues, useIntervalTimer } from './live-coach-kit';
import { effectiveLiveBlock, mergeLiveTarget, type LiveTarget } from '@/lib/live-target';
const CameraAnalyzer = dynamic(() => import('./workout-player').then((m) => m.WorkoutPlayer), {
  ssr: false,
});
type LiveState = Pick<
  ClassView,
  | 'permissions'
  | 'coachId'
  | 'coachName'
  | 'title'
  | 'startsAt'
  | 'duration'
  | 'capacity'
  | 'planId'
  | 'workout'
  | 'participantCount'
  | 'status'
  | 'exercise'
  | 'revision'
  | 'paused'
  | 'startedAt'
  | 'endedAt'
  | 'participants'
  | 'activeBlockId'
  | 'liveTarget'
  | 'controlSequence'
> & {
  messages: MessageView[];
  participationAllowed: boolean;
  participationReason: string;
};
type CoachVideoLayout = {
  /** small: floating coach (picture in picture); medium: coach beside the trainee's camera;
   * large: the coach fills the stage and the trainee's own camera floats. */
  size: 'small' | 'medium' | 'large';
  position: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left';
};
const COACH_VIEWS: { value: CoachVideoLayout['size']; label: string }[] = [
  { value: 'small', label: 'Picture in picture' },
  { value: 'medium', label: 'Coach and me' },
  { value: 'large', label: 'Full coach view' },
];
const coachVideoPreferenceKey = 'geez-squad:coach-video-layout:v1';
/** Phones keep the coach floating so the trainee's own camera stays the main view. */
const compactRoomQuery = '(max-width: 760px), (max-height: 550px)';
const COACH_CONTROLS_MS = 4000;
/** Polling interval while the tab is hidden (analysis is already stopped there). */
const HIDDEN_POLL_MS = 15000;
/** Wait before retrying the room camera after the analyzer releases its local camera. */
const CAMERA_RETRY_MS = 400;
export function Studio({
  initialClass,
  user,
  demo,
  services,
  onExit,
  onDemoControl,
  customExercises = [],
  features,
}: {
  initialClass?: ClassView;
  user: Person;
  demo: boolean;
  services: WorkspaceData['services'];
  onExit: () => void;
  onDemoControl?: (c: Record<string, unknown>) => Promise<Record<string, unknown>>;
  customExercises?: ExerciseDefinition[];
  features?: CoachingFeatures;
}) {
  const [item, setItem] = useState(initialClass),
    [hydrated, setHydrated] = useState(false),
    [messages, setMessages] = useState<MessageView[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [connected, setConnected] = useState(false),
    [connecting, setConnecting] = useState(false),
    [consent, setConsent] = useState(false),
    [showConsent, setShowConsent] = useState(false),
    [remote, setRemote] = useState<Participant[]>([]),
    [stream, setStream] = useState<MediaStream | null>(null),
    [mic, setMic] = useState(false),
    [camera, setCamera] = useState(false),
    [focus, setFocus] = useState<string | null>(null),
    [draft, setDraft] = useState(''),
    [cue, setCue] = useState(''),
    [ending, setEnding] = useState(false),
    [now, setNow] = useState(() => Date.now()),
    [connectionState, setConnectionState] = useState('Not connected'),
    [analysisWarning, setAnalysisWarning] = useState('');
  // Coach or trainee: a sleeping screen drops the class even with the camera off.
  useScreenAwake(connected);
  const [syncWarning, setSyncWarning] = useState('');
  /** Ask the snapshot loop for an early refetch (coalesced; set while the loop runs). */
  const requestRefresh = useRef<(() => void) | null>(null);
  const [roomFeatures] = useState(() => features ?? coachingFeatures());
  const lastNotification = useRef({ sequence: -1, nonces: [] as string[] });
  const [participationReason, setParticipationReason] = useState('');
  const [diagnostics, setDiagnostics] = useState(false);
  const [diagnosticsNotice, setDiagnosticsNotice] = useState('');
  const { dateLabel, timeLabel, timeZone } = useTimeFormat();
  const [linkMessage, setLinkMessage] = useState('');
  const controlVersion = useRef(0);
  const controlPending = useRef(false);
  const [presenting, setPresenting] = useState(false);
  const [coachVideoLayout, setCoachVideoLayout] = useState<CoachVideoLayout>({
    size: roomFeatures.meeting ? 'medium' : 'small',
    position: 'top-right',
  });
  const [dismissedCueId, setDismissedCueId] = useState<string | null>(null);
  // Each hold names the cue it applies to, so a new cue starts with a fresh timer.
  const [keptCueId, setKeptCueId] = useState<string | null>(null);
  const [hoveredCueId, setHoveredCueId] = useState<string | null>(null);
  const [focusedCueId, setFocusedCueId] = useState<string | null>(null);
  // True once the server records consent on join; summaries depend on it, not on video,
  // so they keep flowing through a network drop or a failed join. It is cleared when
  // this tab stops being the trainee's place in class (left, moved to another tab or
  // device, removed, ended or access lost) so two tabs never both send summaries.
  const [sharingSummaries, setSharingSummaries] = useState(false);
  const [disconnectNotice, setDisconnectNotice] = useState<{
    message: string;
    offerRejoin: boolean;
    automatic: boolean;
  } | null>(null);
  const rejoinAttempt = useRef(0);
  /** When the current room reached connected; a drop soon after keeps the attempt count. */
  const connectedAt = useRef<number | null>(null);
  const cancelRejoin = useRef<(() => void) | null>(null);
  const [cameraHeight, setCameraHeight] = useState(0);
  const [cameraTop, setCameraTop] = useState(0);
  const onCameraBounds = useCallback((height: number, top: number) => {
    setCameraHeight(height);
    setCameraTop(top);
  }, []);
  const [mirror, setMirror] = useState(true);
  const [coachVolume, setCoachVolume] = useState(1);
  const meetingRef = useRef<HTMLDivElement>(null);
  const [preferences, setPreferences] = useState<DevicePreferences>({
    cameraId: '',
    microphoneId: '',
    cameraOn: true,
    microphoneOn: false,
  });
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  // Secondary tools live in one side panel; classmates' cameras are subscribed only
  // while their tab is showing.
  const panel = useRoomPanel();
  const showClassmates = panel.open && panel.tab === 'people';
  const [classmatePage, setClassmatePage] = useState(0);
  const [visibleCameraIds, setVisibleCameraIds] = useState<string[]>([]);
  const onVisibleCameras = useCallback(
    (ids: string[]) =>
      setVisibleCameraIds((previous) => (previous.join(',') === ids.join(',') ? previous : ids)),
    [],
  );
  const subscriptionPolicy = useRef<MediaSubscription>({
    isCoach: false,
    coachId: '',
    cameraIds: [],
  });
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const room = useRef<Room | null>(null),
    current = useRef(item),
    latestAnalysis = useRef<{ value: Analysis; at: number } | null>(null),
    /** Count/hold/tracking key of the last summary sent (see summaryUrgentKey). */
    sentSummaryKey = useRef(''),
    shareNow = useRef<((urgent: boolean) => Promise<void>) | null>(null),
    lastShared = useRef(0),
    lastSharedBody = useRef(''),
    metricBusy = useRef(false),
    mounted = useRef(true),
    joinGeneration = useRef(0);
  const coach = item?.permissions?.canManage ?? user.id === item?.coachId;
  current.current = item;
  const classmates = remote.filter((p) => p.identity !== item?.coachId);
  const lastClassmatePage = Math.max(0, Math.ceil(classmates.length / CLASSMATE_PAGE_SIZE) - 1);
  const safeClassmatePage = Math.min(classmatePage, lastClassmatePage);
  const visibleClassmates = classmates.slice(
    safeClassmatePage * CLASSMATE_PAGE_SIZE,
    (safeClassmatePage + 1) * CLASSMATE_PAGE_SIZE,
  );
  subscriptionPolicy.current = {
    isCoach: coach,
    coachId: item?.coachId || '',
    presenterIds: item?.permissions?.presenterIds,
    focusId: focus,
    cameraIds: coach
      ? visibleCameraIds
      : showClassmates
        ? visibleClassmates.map((p) => p.identity)
        : [],
  };
  const subscriptionKey = `${subscriptionPolicy.current.cameraIds.join(',')}:${subscriptionPolicy.current.presenterIds?.join(',') ?? ''}`;
  const syncSubscriptions = useCallback(() => {
    for (const person of room.current?.remoteParticipants.values() || [])
      for (const publication of person.trackPublications.values()) {
        const desired = shouldSubscribe(
          subscriptionPolicy.current,
          person.identity,
          publication.source,
          publication.isMuted,
        );
        if (publication.isDesired !== desired) publication.setSubscribed(desired);
        if (desired && publication.source === 'camera')
          publication.setVideoQuality(cameraQuality(subscriptionPolicy.current, person.identity));
      }
  }, []);
  useEffect(() => {
    syncSubscriptions();
  }, [connected, coach, item?.coachId, focus, subscriptionKey, syncSubscriptions]);
  useEffect(() => {
    mounted.current = true;
    try {
      const saved = JSON.parse(readBrowserPreference(coachVideoPreferenceKey) || 'null');
      // Layouts saved before the three coach views keep their size; the old minimized flag
      // is ignored.
      if (saved && ['small', 'medium', 'large'].includes(saved.size))
        setCoachVideoLayout({
          size: saved.size,
          position: ['top-right', 'top-left', 'bottom-right', 'bottom-left'].includes(
            saved.position,
          )
            ? saved.position
            : 'top-right',
        });
      else if (window.matchMedia?.(compactRoomQuery).matches)
        setCoachVideoLayout((layout) => ({ ...layout, size: 'small' }));
    } catch {
      // The meeting remains usable when device storage is unavailable.
    }
    setHydrated(true);
    return () => {
      mounted.current = false;
      joinGeneration.current++;
      cancelRejoin.current?.();
      void room.current?.disconnect();
      room.current = null;
    };
  }, []);
  useEffect(() => {
    if (demo || !item?.id) return;
    let active = true;
    let failures = 0;
    /** One snapshot fetch; resolves the delay until the next regular one. */
    async function poll(): Promise<number> {
      const version = controlVersion.current;
      try {
        const state = await fetchJson<LiveState>(`/api/classes/${initialClass!.id}`);
        if (!active) return 0;
        failures = 0;
        if (controlPending.current || version !== controlVersion.current) return 3000;
        setItem((p) => (p ? { ...p, ...state } : p));
        setMessages(state.messages);
        setParticipationReason(state.participationAllowed ? '' : state.participationReason);
        if (!state.participationAllowed) {
          joinGeneration.current++;
          setSharingSummaries(false);
          setShowConsent(false);
          void room.current?.disconnect();
        }
        if (state.status === 'completed' || state.status === 'cancelled') {
          joinGeneration.current++;
          setShowConsent(false);
          void room.current?.disconnect();
          setConnected(false);
          setStream(null);
        }
        setSyncWarning('');
      } catch (err) {
        if (active) {
          if (
            err &&
            typeof err === 'object' &&
            'status' in err &&
            (err.status === 403 || err.status === 404)
          ) {
            joinGeneration.current++;
            setSharingSummaries(false);
            void room.current?.disconnect();
            setConnected(false);
            setShowConsent(false);
            setRemote([]);
            setItem((p) =>
              p
                ? { ...p, participants: [], permissions: { canManage: false, hostId: p.coachId } }
                : p,
            );
          }
          failures++;
          setSyncWarning(
            err instanceof Error
              ? `Session updates: ${err.message}`
              : 'Session updates are delayed. Reconnecting…',
          );
        }
      }
      return document.hidden ? HIDDEN_POLL_MS : Math.min(15000, 3000 * (failures + 1));
    }
    // LiveKit nudges and a returning tab ask for an early fetch; the loop coalesces
    // them and never drops a fetch already in flight.
    const loop = createRefreshLoop(poll);
    const resume = () => {
      if (active && !document.hidden) loop.request();
    };
    requestRefresh.current = loop.request;
    loop.start();
    document.addEventListener('visibilitychange', resume);
    return () => {
      active = false;
      loop.stop();
      requestRefresh.current = null;
      document.removeEventListener('visibilitychange', resume);
    };
  }, [demo, initialClass?.id]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    latestAnalysis.current = null;
    lastShared.current = 0;
    lastSharedBody.current = '';
    sentSummaryKey.current = '';
  }, [item?.revision, item?.exercise]);
  useEffect(() => {
    if (demo || coach) return;
    let pending: ReturnType<typeof setTimeout> | null = null;
    /** One urgent send at the earliest moment the spacing allows. */
    function shareSoon(delay: number) {
      if (pending) return;
      pending = setTimeout(() => {
        pending = null;
        void share(true);
      }, delay);
    }
    // A changed count, hold or tracking state is sent right away (onAnalysis) within the
    // minimum spacing; the 3 s interval carries score/cue changes and the heartbeat.
    async function share(urgent: boolean) {
      const snapshot = latestAnalysis.current,
        c = current.current,
        now = Date.now();
      if (!snapshot || !c) return;
      // Video is not required: local counting keeps feeding the coach over HTTP
      // while the room is reconnecting, dropped or unavailable.
      const wait = summaryWait({
        consentRecorded: sharingSummaries,
        classLive: c.status === 'live',
        classPaused: c.paused,
        hasSnapshot: true,
        requestInFlight: metricBusy.current,
        now,
        lastSentAt: lastShared.current,
      });
      if (wait !== 0) {
        if (urgent && wait !== null) shareSoon(wait);
        return;
      }
      const a =
        now - snapshot.at < 2000
          ? snapshot.value
          : {
              ...snapshot.value,
              score: null,
              confidence: 0,
              phase: 'tracking unavailable',
              cue: 'Camera analysis is unavailable. Re-enable your camera.',
            };
      if (now - snapshot.at >= 2000)
        reportCoachingHealth('stale_summary', !demo, { classId: c.id });
      const summary = {
        classId: c.id,
        exercise: c.exercise,
        revision: c.revision,
        reps: a.reps,
        holdSeconds: a.holdSeconds,
        score: a.score,
        confidence: a.confidence,
        phase: a.phase,
        cue: a.cue,
        quality: a.lastRepQuality ?? null,
        rangeDegrees: a.rangeDegrees ?? null,
        repSeconds: a.lastRepSeconds ?? null,
        trackingCoverage: a.trackingCoverage ?? null,
        rejectedReps: a.rejectedReps ?? 0,
        schemaVersion: 2,
        blockId: c.activeBlockId ?? null,
        armMode: a.armMode ?? null,
        arms: a.arms ?? null,
        technique: a.technique ?? null,
        measurementSource: a.measurementSource ?? 'automatic',
        targetUnit: a.targetUnit,
      };
      const body = JSON.stringify(summary);
      // An unchanged summary is only re-sent as a heartbeat, often enough that the
      // coach view (12 s freshness window) keeps showing the trainee as live.
      if (!summaryChanged(body, lastSharedBody.current, now, lastShared.current)) return;
      metricBusy.current = true;
      lastShared.current = now;
      sentSummaryKey.current = summaryUrgentKey(a);
      try {
        await fetchJson('/api/metrics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        });
        lastSharedBody.current = body;
        setAnalysisWarning('');
      } catch (err) {
        setAnalysisWarning(
          err instanceof Error ? `Summary sharing: ${err.message}` : 'Summary sharing is delayed.',
        );
      } finally {
        metricBusy.current = false;
      }
      // The count moved while this request was in flight: follow up as soon as allowed.
      const latest = latestAnalysis.current;
      if (latest && summaryUrgentKey(latest.value) !== sentSummaryKey.current)
        shareSoon(nextSummaryDelay(Date.now(), lastShared.current));
    }
    shareNow.current = share;
    const timer = setInterval(() => void share(false), 3000);
    return () => {
      clearInterval(timer);
      if (pending) clearTimeout(pending);
      shareNow.current = null;
    };
  }, [demo, coach, sharingSummaries]);
  async function control(
    control: string,
    exercise?: string,
    blockId?: string,
    target?: LiveTarget,
  ) {
    if (!item || controlPending.current) return;
    controlPending.current = true;
    controlVersion.current++;
    setBusy(true);
    setError('');
    try {
      if (demo) {
        await onDemoControl?.({
          action: 'classControl',
          id: item.id,
          control,
          exercise,
          blockId,
          ...target,
        });
        setItem((c) => {
          if (!c) return c;
          const merged =
            control === 'target'
              ? mergeLiveTarget(c.liveTarget ?? null, target ?? {})
              : {
                  next: control === 'exercise' ? null : (c.liveTarget ?? null),
                  modeChanged: false,
                };
          return {
            ...c,
            status: control === 'start' ? 'live' : control === 'end' ? 'completed' : c.status,
            paused: control === 'pause' ? true : control === 'resume' ? false : c.paused,
            exercise: (exercise as ClassView['exercise']) || c.exercise,
            revision: control === 'exercise' || merged.modeChanged ? c.revision + 1 : c.revision,
            liveTarget: merged.next,
            activeBlockId: control === 'exercise' ? (blockId ?? null) : c.activeBlockId,
            startedAt: control === 'start' ? new Date().toISOString() : c.startedAt,
            endedAt: control === 'end' ? new Date().toISOString() : c.endedAt,
          };
        });
      } else {
        await apiCommand({
          action: 'classControl',
          id: item.id,
          control,
          exercise,
          blockId,
          ...target,
        });
        const s = await fetchJson<LiveState>(`/api/classes/${item.id}`);
        setItem((c) => (c ? { ...c, ...s } : c));
      }
      if (control === 'end') {
        joinGeneration.current++;
        setShowConsent(false);
        await room.current?.disconnect();
        setConnected(false);
        setStream(null);
        setEnding(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please retry.');
    } finally {
      controlVersion.current++;
      controlPending.current = false;
      setBusy(false);
    }
  }
  /** Rejoin after a transient network loss, with bounded backoff and never while offline. */
  function scheduleRejoin(generation: number) {
    cancelRejoin.current?.();
    cancelRejoin.current = null;
    const delay = rejoinDelayMs(rejoinAttempt.current);
    if (delay === null) {
      setDisconnectNotice({
        message: 'Video could not reconnect on its own. Rejoin when your connection is steady.',
        offerRejoin: true,
        automatic: false,
      });
      return;
    }
    const attempt = () => {
      cancelRejoin.current = null;
      if (
        !mounted.current ||
        joinGeneration.current !== generation ||
        room.current ||
        current.current?.status !== 'live'
      )
        return;
      if (navigator.onLine === false) {
        window.addEventListener('online', attempt, { once: true });
        cancelRejoin.current = () => window.removeEventListener('online', attempt);
        return;
      }
      rejoinAttempt.current++;
      void connectRef.current({ automatic: true });
    };
    const timer = window.setTimeout(attempt, delay);
    cancelRejoin.current = () => window.clearTimeout(timer);
  }
  function rejoin() {
    void connect();
  }
  async function connect({ automatic = false }: { automatic?: boolean } = {}) {
    if (!item || demo) return;
    cancelRejoin.current?.();
    cancelRejoin.current = null;
    // A tap gives a fresh automatic budget; automatic attempts keep counting.
    if (!automatic) rejoinAttempt.current = 0;
    setShowConsent(false);
    setConnecting(true);
    setError('');
    const run = ++joinGeneration.current;
    let reachedConnected = false;
    try {
      await apiCommand({ action: 'consent', id: item.id, consent: true });
      setConsent(true);
      setSharingSummaries(true);
      const credentials = await fetchJson<{ token: string; url: string }>('/api/video/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId: item.id }),
      });
      const { Room, RoomEvent, Track, VideoPresets } = await import('livekit-client');
      const instance = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: { width: 1280, height: 720, frameRate: 24 },
          deviceId: preferences.cameraId || undefined,
          facingMode: facing,
        },
        audioCaptureDefaults: {
          deviceId: preferences.microphoneId || undefined,
          echoCancellation: true,
          noiseSuppression: true,
        },
        publishDefaults: {
          simulcast: true,
          videoEncoding: { maxBitrate: coach ? 1_500_000 : 900_000, maxFramerate: 24 },
          videoSimulcastLayers: [
            {
              ...VideoPresets.h180,
              resolution: VideoPresets.h180.resolution,
              encoding: { maxBitrate: 120_000, maxFramerate: 12 },
            },
            {
              ...VideoPresets.h360,
              resolution: VideoPresets.h360.resolution,
              encoding: { maxBitrate: 350_000, maxFramerate: 20 },
            },
          ],
        },
      });
      if (!mounted.current || joinGeneration.current !== run) {
        await instance.disconnect();
        return;
      }
      room.current = instance;
      const update = () => {
        if (mounted.current && room.current === instance) {
          syncSubscriptions();
          setRemote([...instance.remoteParticipants.values()]);
          const track = instance.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
          const mediaTrack = instance.localParticipant.isCameraEnabled
            ? track?.mediaStreamTrack
            : undefined;
          setStream((previous) =>
            mediaTrack
              ? previous?.getVideoTracks()[0] === mediaTrack
                ? previous
                : new MediaStream([mediaTrack])
              : null,
          );
          setCamera(instance.localParticipant.isCameraEnabled);
          setMic(instance.localParticipant.isMicrophoneEnabled);
        }
      };
      instance
        .on(RoomEvent.ParticipantConnected, update)
        .on(RoomEvent.ParticipantDisconnected, update)
        .on(RoomEvent.TrackPublished, update)
        .on(RoomEvent.TrackUnpublished, update)
        .on(RoomEvent.Reconnected, update)
        .on(RoomEvent.Reconnected, () => reportCoachingHealth('media_reconnected', true))
        .on(RoomEvent.TrackSubscribed, update)
        .on(RoomEvent.TrackUnsubscribed, update)
        .on(RoomEvent.LocalTrackPublished, update)
        .on(RoomEvent.LocalTrackUnpublished, update)
        .on(RoomEvent.TrackMuted, update)
        .on(RoomEvent.TrackUnmuted, update);
      instance.on(RoomEvent.ActiveSpeakersChanged, update);
      instance.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (participant || topic !== 'geez-coaching-v2' || payload.byteLength > 1000) return;
        try {
          const event = JSON.parse(new TextDecoder().decode(payload));
          if (
            event.version !== 2 ||
            event.classId !== current.current?.id ||
            !Number.isInteger(event.sequence) ||
            typeof event.nonce !== 'string'
          )
            return;
          const last = lastNotification.current;
          if (event.sequence < last.sequence || last.nonces.includes(event.nonce)) return;
          lastNotification.current = {
            sequence: event.sequence,
            nonces: [...last.nonces.slice(-63), event.nonce],
          };
          requestRefresh.current?.();
        } catch {
          /* Ignore malformed notifications; authenticated snapshots reconcile state. */
        }
      });
      instance.on(RoomEvent.ConnectionQualityChanged, update);
      instance.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        if (mounted.current && room.current === instance)
          setAudioBlocked(!instance.canPlaybackAudio);
      });
      instance.on(RoomEvent.ConnectionStateChanged, (s) => {
        if (mounted.current && room.current === instance) setConnectionState(s);
      });
      instance.on(RoomEvent.Disconnected, (reason) => {
        if (mounted.current && room.current === instance) {
          const policy = disconnectPolicy(reason);
          const generation = joinGeneration.current;
          setConnected(false);
          setStream(null);
          setCamera(false);
          setMic(false);
          setRemote([]);
          setFocus(null);
          setAudioBlocked(false);
          setPresenting(false);
          setConnectionState('Not connected');
          room.current = null;
          // Only a network loss keeps this tab sharing summaries (local counting goes on);
          // after leaving, a second tab or device, removal or the class ending it stops.
          if (policy.kind !== 'network') setSharingSummaries(false);
          // A join that never connected reports its own error from the catch below.
          if (!reachedConnected) return;
          setDisconnectNotice(
            policy.message
              ? {
                  message: policy.message,
                  offerRejoin: policy.offerRejoin,
                  automatic: policy.autoRejoin,
                }
              : null,
          );
          if (mayAutoRejoin(policy, reachedConnected)) {
            rejoinAttempt.current = rejoinAttemptAfterDrop(
              rejoinAttempt.current,
              connectedAt.current,
              Date.now(),
            );
            scheduleRejoin(generation);
          }
        }
      });
      await instance.connect(credentials.url, credentials.token, { autoSubscribe: false });
      if (!mounted.current || joinGeneration.current !== run) {
        await instance.disconnect();
        return;
      }
      setConnected(true);
      reachedConnected = true;
      connectedAt.current = Date.now();
      setDisconnectNotice(null);
      try {
        await instance.startAudio();
      } catch {
        setAudioBlocked(true);
      }
      if (!mounted.current || joinGeneration.current !== run) {
        await instance.disconnect();
        return;
      }
      const isCurrent = () => mounted.current && joinGeneration.current === run;
      let deviceErrors = await enableJoinDevices(instance.localParticipant, preferences, isCurrent);
      // After a drop the analyzer may have held a local fallback camera. It releases it
      // while the room is connecting, but a phone that cannot open two cameras can still
      // refuse the first publish, so give the room camera one more try.
      if (
        isCurrent() &&
        preferences.cameraOn &&
        !instance.localParticipant.isCameraEnabled &&
        deviceErrors.some((message) => message.startsWith('Camera'))
      ) {
        await new Promise((resolve) => window.setTimeout(resolve, CAMERA_RETRY_MS));
        if (isCurrent())
          try {
            await instance.localParticipant.setCameraEnabled(true);
            deviceErrors = deviceErrors.filter((message) => !message.startsWith('Camera'));
          } catch {
            /* Keep the original camera message. */
          }
      }
      if (!isCurrent()) {
        await instance.disconnect();
        return;
      }
      if (deviceErrors.length) setError(deviceErrors.join(' '));
      update();
    } catch (err) {
      if (mounted.current && joinGeneration.current === run) {
        reportCoachingHealth('media_join_failed', true, { classId: item.id });
        const message =
          err instanceof Error ? err.message : 'Could not join video. Check permissions and retry.';
        if (room.current?.state !== 'connected') {
          await room.current?.disconnect();
          room.current = null;
        }
        if (automatic) {
          setDisconnectNotice({
            message: `Video connection lost. ${message}`,
            offerRejoin: true,
            automatic: true,
          });
          scheduleRejoin(run);
        } else setError(message);
      }
    } finally {
      if (mounted.current) setConnecting(false);
    }
  }
  const connectRef = useRef(connect);
  connectRef.current = connect;
  async function toggleCamera() {
    if (!room.current || deviceBusy) return;
    setDeviceBusy(true);
    try {
      await room.current?.localParticipant.setCameraEnabled(!camera);
      setCamera(!camera);
      const { Track } = await import('livekit-client');
      const track = room.current?.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
      const mediaTrack = !camera ? track?.mediaStreamTrack : undefined;
      setStream((previous) =>
        mediaTrack
          ? previous?.getVideoTracks()[0] === mediaTrack
            ? previous
            : new MediaStream([mediaTrack])
          : null,
      );
    } catch {
      setError('Camera could not be enabled. Check your browser permissions.');
    } finally {
      setDeviceBusy(false);
    }
  }
  async function toggleMic() {
    if (!room.current || deviceBusy) return;
    setDeviceBusy(true);
    try {
      await room.current?.localParticipant.setMicrophoneEnabled(!mic);
      setMic(!mic);
    } catch {
      setError('Microphone could not be enabled. Check your browser permissions.');
    } finally {
      setDeviceBusy(false);
    }
  }
  async function changeDevices(next: DevicePreferences) {
    if (!room.current || deviceBusy) return;
    setDeviceBusy(true);
    setError('');
    const instance = room.current;
    try {
      if (
        next.cameraId !== preferences.cameraId &&
        !(await instance.switchActiveDevice('videoinput', next.cameraId || 'default'))
      )
        throw new Error('This camera could not be selected.');
      if (
        next.microphoneId !== preferences.microphoneId &&
        !(await instance.switchActiveDevice('audioinput', next.microphoneId || 'default'))
      )
        throw new Error('This microphone could not be selected.');
      setPreferences(next);
      const { Track } = await import('livekit-client');
      const track = instance.localParticipant.getTrackPublication(Track.Source.Camera)?.track
        ?.mediaStreamTrack;
      setStream((previous) =>
        camera && track
          ? previous?.getVideoTracks()[0] === track
            ? previous
            : new MediaStream([track])
          : null,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Device could not be switched.');
    } finally {
      setDeviceBusy(false);
    }
  }
  async function flipCamera() {
    const instance = room.current;
    if (!instance || !camera || deviceBusy) return;
    setDeviceBusy(true);
    setError('');
    try {
      const { Track } = await import('livekit-client');
      const track = instance.localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
      if (!track) throw new Error('Turn on your camera first.');
      const next = facing === 'user' ? 'environment' : 'user';
      await track.restartTrack({ facingMode: next, deviceId: undefined });
      const actual = track.mediaStreamTrack.getSettings().facingMode;
      if (actual && actual !== next) throw new Error('The requested camera is unavailable.');
      setFacing(next);
      setPreferences((p) => ({ ...p, cameraId: '' }));
      setStream(new MediaStream([track.mediaStreamTrack]));
    } catch {
      setError('The other camera is unavailable. Choose a camera in Devices.');
    } finally {
      setDeviceBusy(false);
    }
  }
  /** `keepDraft`: an automatic cue (the interval timer) leaves the coach's typed cue alone. */
  async function send(text: string, kind = 'chat', recipientId?: string, keepDraft = false) {
    if (!item || !text.trim()) return false;
    setError('');
    try {
      if (demo)
        setMessages((s) => [
          ...s,
          {
            id: crypto.randomUUID(),
            senderId: user.id,
            senderName: user.name,
            recipientId: recipientId || null,
            text: text.trim(),
            kind,
            createdAt: new Date().toISOString(),
          },
        ]);
      else {
        await apiCommand({ action: 'message', id: item.id, text, kind, recipientId });
        const s = await fetchJson<LiveState>(`/api/classes/${item.id}`);
        setMessages(s.messages);
      }
      if (keepDraft) return true;
      if (kind === 'chat') setDraft('');
      else setCue('');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message could not be sent.');
      return false;
    }
  }
  // Owned by the room, not by the Coach tools tab, so tab switches and closing the panel never
  // stop a running interval timer.
  const intervalTimer = useIntervalTimer({
    live: item?.status === 'live',
    onAnnounce: (text) => send(text, 'cue', undefined, true),
  });
  async function help(requested: boolean, target?: string) {
    if (!item) return;
    try {
      if (demo)
        setItem((c) =>
          c
            ? {
                ...c,
                participants: c.participants.map((p) =>
                  p.id === target ? { ...p, helpRequested: requested } : p,
                ),
              }
            : c,
        );
      else await apiCommand({ action: 'help', id: item.id, requested, userId: target });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please retry.');
    }
  }
  async function muteParticipants(participantId?: string) {
    if (!item || deviceBusy) return;
    setDeviceBusy(true);
    setError('');
    try {
      await apiCommand({ action: 'muteParticipants', id: item.id, participantId });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphones could not be muted.');
    } finally {
      setDeviceBusy(false);
    }
  }
  function onAnalysis(a: Analysis) {
    latestAnalysis.current = { value: a, at: Date.now() };
    if (summaryUrgentKey(a) !== sentSummaryKey.current) void shareNow.current?.(true);
  }
  function updateCoachVideoLayout(next: CoachVideoLayout) {
    setCoachVideoLayout(next);
    try {
      localStorage.setItem(coachVideoPreferenceKey, JSON.stringify(next));
    } catch {
      // Sizing still works without saving a device preference.
    }
  }
  const latestCueId = [...messages]
    .reverse()
    .find((m) => m.kind === 'cue' && (!m.recipientId || m.recipientId === user.id))?.id;
  const cueDelay = latestCueId
    ? cueHideDelay({
        kept: keptCueId === latestCueId,
        hovered: hoveredCueId === latestCueId,
        focused: focusedCueId === latestCueId,
      })
    : null;
  useEffect(() => {
    if (!latestCueId || cueDelay === null) return;
    const timer = window.setTimeout(() => setDismissedCueId(latestCueId), cueDelay);
    return () => window.clearTimeout(timer);
  }, [latestCueId, cueDelay]);
  // The floating tile can be dragged to any corner: the coach in Picture in picture, or the
  // trainee's own camera in Full coach view. The Options panel keeps the keyboard path.
  const coachDrag = useCornerDrag({
    enabled: coachVideoLayout.size === 'small',
    bounds: (tile) => tile.closest('.trainee-video-layout'),
    onDrop: (position) => updateCoachVideoLayout({ ...coachVideoLayout, position }),
  });
  const selfDrag = useCornerDrag({
    enabled: coachVideoLayout.size === 'large',
    bounds: (tile) => tile.closest('.trainee-video-layout'),
    onDrop: (position) => updateCoachVideoLayout({ ...coachVideoLayout, position }),
  });
  // On a phone the floating coach tile hides its controls until it is tapped.
  const [coachControls, setCoachControls] = useState(false);
  useEffect(() => {
    if (!coachControls) return;
    const timer = window.setTimeout(() => setCoachControls(false), COACH_CONTROLS_MS);
    return () => window.clearTimeout(timer);
  }, [coachControls]);
  if (!item)
    return (
      <EmptyState
        title="Your studio is ready to begin."
        text="Schedule a session or open one from your calendar."
        action={
          <button className="button lime" onClick={onExit}>
            Back to sessions
          </button>
        }
      />
    );
  const ended = item.status === 'completed' || item.status === 'cancelled';
  const seconds = hydrated ? sessionElapsedSeconds(item, now) : 0;
  const focused = item.participants.find((p) => p.id === focus);
  const me = item.participants.find((p) => p.id === user.id);
  const coachParticipant = remote.find((p) => p.identity === item.coachId);
  const lastCue = [...messages]
    .reverse()
    .find((m) => m.kind === 'cue' && (!m.recipientId || m.recipientId === user.id));
  const visibleCue = lastCue && lastCue.id !== dismissedCueId ? lastCue : null;
  const sessionDetails = (
    <>
      <div className="meeting-schedule-bar">
        <div>
          <strong>
            {dateLabel(item.startsAt)} · {timeLabel(item.startsAt)}–
            {timeLabel(new Date(Date.parse(item.startsAt) + item.duration * 60000).toISOString())}
          </strong>
          <span>
            {timeZone} · {item.duration} min planned
          </span>
        </div>
        <p>
          {item.status === 'scheduled'
            ? coach
              ? 'Start the session when you are ready. Anyone who joins early waits here.'
              : 'Waiting for your coach to start. This page updates automatically.'
            : item.status === 'live'
              ? seconds >= item.duration * 60
                ? 'Past the planned duration · the coach will end the session.'
                : item.paused
                  ? 'Exercise tracking is paused. Meeting time includes pauses.'
                  : connected
                    ? 'Connected · your meeting controls are below.'
                    : coach
                      ? 'Session is live. Join video to connect with your trainees.'
                      : 'Session is live. Join video to see and hear your coach.'
              : 'This session has ended.'}
        </p>
        {!demo && !ended && (
          <button
            className="button outline small-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(`${window.location.origin}/studio/${item.id}`);
                setLinkMessage(
                  'Session link copied. Only enrolled trainees and the coach can open it.',
                );
              } catch {
                setLinkMessage(
                  `Copy this session link: ${window.location.origin}/studio/${item.id}`,
                );
              }
            }}
          >
            Copy session link
          </button>
        )}
      </div>
      {linkMessage && (
        <p className="meeting-notice meeting-link-message" role="status">
          {linkMessage}
        </p>
      )}
      {!demo && !services.video && !ended && (
        <p className="inline-notice meeting-notice">
          Live video is unavailable in this studio. Scheduling and exercise history are still
          available.
        </p>
      )}
    </>
  );
  const hasWorkoutPanel = (roomFeatures.meeting && coach) || !!item.workout?.length;
  const closeIfOverlay = () => {
    if (panel.presentation === 'sheet' || panel.presentation === 'side-sheet') panel.close();
  };
  const workoutContent = (
    <nav className="room-workout-list" aria-label="Session workout sequence">
      {roomFeatures.meeting && coach && (
        <label>
          Movement
          <select
            aria-label="Workout exercise"
            value={item.exercise}
            disabled={busy || item.status !== 'live'}
            onChange={(e) => {
              void control('exercise', e.target.value);
              closeIfOverlay();
            }}
          >
            {[...exercises, ...customExercises]
              .filter((e) => roomFeatures.library || e.profileId)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        </label>
      )}
      {roomFeatures.meeting && coach && (
        <LiveTargetControls
          exercise={item.exercise}
          customExercises={customExercises}
          block={effectiveLiveBlock(
            item.workout,
            item.activeBlockId,
            item.exercise,
            item.liveTarget,
          )}
          chosenMode={item.liveTarget?.armMode ?? null}
          disabled={busy || item.status !== 'live'}
          onChange={(target) => void control('target', undefined, undefined, target)}
        />
      )}
      {!item.workout?.length && (
        <p>Choose a movement, then its side, sets and reps. The assistant counts for you.</p>
      )}
      {item.workout?.map((block, index) => (
        <button
          type="button"
          key={block.id ?? index}
          aria-current={item.activeBlockId === block.id ? 'step' : undefined}
          disabled={!coach || busy || item.status !== 'live'}
          onClick={() => {
            void control('exercise', block.exercise, block.id);
            closeIfOverlay();
          }}
        >
          <small>{String(index + 1).padStart(2, '0')}</small>
          <span>
            {exerciseDefinition(block.exercise, customExercises).name}
            <small>
              {block.sets} × {block.reps}
              {block.targetUnit === 'seconds' || isHoldExercise(block.exercise) ? 's' : ' reps'}
            </small>
          </span>
        </button>
      ))}
    </nav>
  );
  const coachToolsContent = coach ? (
    <div className="form-stack">
      <div className="coach-roster" aria-label="Trainee monitoring roster">
        {item.participants.map((person) => {
          const fresh =
            person.metric &&
            person.metric.revision === item.revision &&
            person.metric.exercise === item.exercise &&
            !item.paused &&
            Date.now() - Date.parse(person.metric.updatedAt) < 12000;
          return (
            <button
              type="button"
              key={person.id}
              className={`coach-roster-row ${focus === person.id ? 'selected' : ''}`}
              onClick={() => setFocus(person.id)}
              aria-pressed={focus === person.id}
            >
              <strong>
                {person.name}
                {person.helpRequested ? ' · Help requested' : ''}
              </strong>
              <span>
                {fresh
                  ? `${Math.round(person.metric!.confidence * 100)}% tracking · ${person.metric!.quality == null ? 'No completed rep' : `${Math.round(person.metric!.quality)} /100 last rep`}`
                  : 'No recent tracking'}
              </span>
            </button>
          );
        })}
      </div>
      <label>
        Send guidance to
        <select
          aria-label="Cue recipient"
          value={focus || ''}
          onChange={(e) => setFocus(e.target.value || null)}
        >
          <option value="">Everyone in the session</option>
          {item.participants.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.helpRequested ? ' · Help requested' : ''}
            </option>
          ))}
        </select>
      </label>
      {focused?.metric && (
        <div className="coach-observation">
          <strong>{focused.name}</strong>
          <p>{focused.metric.cue}</p>
          <small>
            {new Date(focused.metric.updatedAt).toLocaleTimeString()} · last reported feedback
          </small>
          <p className="microcopy">
            {focused.metric.rangeDegrees == null
              ? 'Range unavailable'
              : `${Math.round(focused.metric.rangeDegrees)}° last range`}{' '}
            ·{' '}
            {focused.metric.repSeconds == null
              ? 'Tempo unavailable'
              : `${focused.metric.repSeconds.toFixed(1)}s last rep`}{' '}
            ·{' '}
            {focused.metric.trackingCoverage == null
              ? 'Coverage unavailable'
              : `${Math.round(focused.metric.trackingCoverage)}% set tracking`}
          </p>
        </div>
      )}
      <QuickCues
        disabled={item.status !== 'live'}
        targetName={focused?.name}
        onSend={(text) => send(text, 'cue', focus || undefined)}
      />
      <IntervalTimer timer={intervalTimer} />
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          void send(cue, 'cue', focus || undefined);
        }}
      >
        <label htmlFor="coaching-cue">Coaching cue</label>
        <textarea
          id="coaching-cue"
          value={cue}
          onChange={(e) => setCue(e.target.value)}
          placeholder="Give one clear correction…"
          maxLength={600}
          rows={3}
        />
        <button className="button lime full" disabled={!cue.trim() || item.status !== 'live'}>
          <Send size={17} />
          Send {focus ? 'personal' : 'session'} cue
        </button>
      </form>
      {focused?.helpRequested && (
        <button className="button outline full" onClick={() => void help(false, focused.id)}>
          <Check size={17} />
          Mark help request addressed
        </button>
      )}
      {focused && connected && (
        <button
          className="button outline full"
          disabled={deviceBusy}
          onClick={() => void muteParticipants(focused.id)}
        >
          <MicOff size={17} />
          Mute {focused.name.split(' ')[0]}’s microphone
        </button>
      )}
      <button
        className="button outline full"
        disabled={!connected || deviceBusy}
        onClick={() => void muteParticipants()}
      >
        <MicOff size={17} />
        Mute trainee microphones
      </button>
      <p className="microcopy">
        Speak through your microphone to coach the whole class. Select a trainee to send a private
        text cue. Microphones can be muted; each trainee decides when to unmute.
      </p>
    </div>
  ) : null;
  const chatContent = (
    <section className="chat-panel meeting-chat">
      <div className="chat-messages" aria-live="polite">
        {!messages.length ? (
          <p className="microcopy">Send a message to this session.</p>
        ) : (
          messages.map((m) => (
            <div
              className={`message ${m.senderId === user.id ? 'mine' : ''} ${m.kind === 'cue' ? 'cue-message' : ''}`}
              key={m.id}
            >
              <span>
                {m.senderName}
                {m.recipientId ? ' · Private' : ''}
                {m.kind === 'cue' ? ' · Coach cue' : ''}
              </span>
              <p>{m.text}</p>
              <time>
                {new Date(m.createdAt).toLocaleTimeString(undefined, {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            </div>
          ))
        )}
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <input
          aria-label="Session message"
          placeholder="Message this session…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={600}
        />
        <button
          aria-label="Send session message"
          className="icon-button"
          disabled={!draft.trim() || item.status !== 'live'}
        >
          <Send size={18} />
        </button>
      </form>
    </section>
  );
  const optionsContent = (
    <>
      {item.status === 'live' && sessionDetails}
      <div className="form-stack">
        <details
          className="meeting-diagnostics"
          onToggle={(event) => setDiagnostics(event.currentTarget.open)}
        >
          <summary>Connection diagnostics</summary>
          {diagnostics && (
            <div>
              <p>
                Connection: {connectionState} · Camera: {camera ? 'on' : 'off'} · Microphone:{' '}
                {mic ? 'on' : 'off'}
              </p>
              <button
                className="text-link"
                onClick={async () => {
                  const report = JSON.stringify(
                    {
                      connection: connectionState,
                      camera,
                      microphone: mic,
                      audioBlocked,
                      sessionSync: Boolean(syncWarning),
                      summarySharing: Boolean(analysisWarning),
                      timestamp: new Date().toISOString(),
                    },
                    null,
                    2,
                  );
                  try {
                    await navigator.clipboard.writeText(report);
                    setDiagnosticsNotice('Diagnostics copied.');
                  } catch {
                    setDiagnosticsNotice('Copy is unavailable in this browser.');
                  }
                }}
              >
                Copy diagnostics
              </button>
              <p role="status">{diagnosticsNotice}</p>
            </div>
          )}
        </details>
        {connected && (
          <fieldset disabled={deviceBusy}>
            <VideoDevices preferences={preferences} onChange={(next) => void changeDevices(next)} />
          </fieldset>
        )}
        <button
          className="button outline full"
          disabled={!connected || !camera || deviceBusy}
          onClick={() => void flipCamera()}
        >
          <SwitchCamera size={17} />
          Flip camera
        </button>
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={mirror}
            onChange={(event) => setMirror(event.target.checked)}
          />
          Mirror my camera preview
        </label>
        {!coach && (
          <>
            <label>
              Floating video position
              <select
                aria-label="Floating video position"
                value={coachVideoLayout.position}
                onChange={(event) =>
                  updateCoachVideoLayout({
                    ...coachVideoLayout,
                    position: event.target.value as CoachVideoLayout['position'],
                  })
                }
              >
                <option value="top-right">Top right</option>
                <option value="top-left">Top left</option>
                <option value="bottom-right">Bottom right</option>
                <option value="bottom-left">Bottom left</option>
              </select>
            </label>
            <label>
              Coach audio volume: {Math.round(coachVolume * 100)}%
              <input
                aria-label="Coach audio volume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={coachVolume}
                onChange={(event) => setCoachVolume(Number(event.target.value))}
              />
            </label>
            <p className="microcopy">
              Position applies to the floating video in Picture in picture and Full coach view.
              Volume changes only what you hear.
            </p>
          </>
        )}
        <button
          className="button outline full"
          disabled={!connected}
          onClick={async () => {
            try {
              await room.current?.startAudio();
              setAudioBlocked(false);
            } catch {
              setAudioBlocked(true);
            }
          }}
        >
          <Volume2 size={17} />
          Enable room audio
        </button>
        {coach && (
          <ScreenShareButton
            room={connected ? room.current : null}
            connected={connected}
            onError={setError}
          />
        )}
        <button
          className="button outline full"
          onClick={async () => {
            try {
              if (!document.fullscreenElement) await meetingRef.current?.requestFullscreen();
              else await document.exitFullscreen();
            } catch {
              setError('Fullscreen is unavailable in this browser.');
            }
          }}
        >
          <Maximize size={17} />
          Fullscreen
        </button>
        {!coach && (
          <button className="button outline full" onClick={() => panel.setTab('people')}>
            <Users size={17} />
            Show classmates
          </button>
        )}
        <p className="microcopy">
          {demo
            ? 'Sample mode has no live participants. Try Camera practice to analyze your own movement.'
            : !services.video
              ? 'Live video is unavailable. Your coach can enable it in studio configuration.'
              : `Video connection: ${connectionState}. Camera analysis stays on your device. No class recording.`}
        </p>
      </div>
    </>
  );
  const classmatesContent = (
    <>
      <div className="monitor-pagination">
        <span>
          {classmates.length} classmates · Page {safeClassmatePage + 1}/{lastClassmatePage + 1}
        </span>
        <button
          disabled={safeClassmatePage === 0}
          onClick={() => setClassmatePage(safeClassmatePage - 1)}
        >
          Previous
        </button>
        <button
          disabled={safeClassmatePage === lastClassmatePage}
          onClick={() => setClassmatePage(safeClassmatePage + 1)}
        >
          Next
        </button>
      </div>
      <div className="classmate-gallery">
        {visibleClassmates.map((p) => (
          <div key={p.identity} className="classmate-feed">
            <ParticipantVideo participant={p} />
            <span>
              {p.name || 'Classmate'} · {p.isMicrophoneEnabled ? 'Mic on' : 'Muted'}
            </span>
          </div>
        ))}
        {!remote.some((p) => p.identity !== item.coachId) && (
          <p>No classmates have joined video yet.</p>
        )}
      </div>
    </>
  );
  const panelTabs: RoomPanelTab[] = [
    ...(coachToolsContent
      ? [{ id: 'coach' as const, label: 'Coach tools', content: coachToolsContent }]
      : []),
    {
      id: 'chat',
      label: 'Chat',
      badge: messages.length,
      content: chatContent,
    },
    ...(hasWorkoutPanel
      ? [{ id: 'workout' as const, label: 'Workout', content: workoutContent }]
      : []),
    ...(!coach ? [{ id: 'people' as const, label: 'Classmates', content: classmatesContent }] : []),
    { id: 'options', label: 'Options', content: optionsContent },
  ];
  return (
    <div
      ref={meetingRef}
      className={`live-studio meeting-room ${roomFeatures.meeting ? `meeting-v2 ${roomStyles.room}` : ''} ${coach ? 'coach-meeting' : 'trainee-meeting'}`}
      inert={!hydrated}
      aria-busy={!hydrated}
    >
      <header className="meeting-header">
        <button
          className="icon-button"
          aria-label="Back to sessions"
          onClick={async () => {
            joinGeneration.current++;
            await room.current?.disconnect();
            onExit();
          }}
        >
          <ArrowLeft size={21} />
        </button>
        <div className="meeting-title">
          <span>{demo ? 'ILLUSTRATIVE STUDIO PREVIEW' : 'GEEZ SQUAD LIVE'}</span>
          <h1>{item.title}</h1>
        </div>
        <div className="meeting-presence">
          <span className={`meeting-status ${item.status === 'live' ? 'is-live' : ''}`}>
            <i />
            {item.status === 'live' && item.paused ? 'Paused' : item.status}
          </span>
          <span>
            <Users size={15} />
            {item.participantCount ?? item.participants.length} trainees
          </span>
          <time aria-label="Session elapsed time" title="Elapsed meeting time, including pauses">
            {String(Math.floor(seconds / 60)).padStart(2, '0')}:
            {String(seconds % 60).padStart(2, '0')}
          </time>
        </div>
        {/* The coach picks the movement in one place: the Workout panel. */}
        <div className="meeting-movement" hidden={coach && roomFeatures.meeting}>
          {coach && roomFeatures.meeting ? null : coach ? (
            <select
              aria-label="Current exercise"
              value={item.exercise}
              disabled={busy || item.status !== 'live'}
              onChange={(e) => void control('exercise', e.target.value)}
            >
              {[...exercises, ...customExercises]
                .filter((e) => roomFeatures.library || e.profileId)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
            </select>
          ) : (
            <strong>{exerciseDefinition(item.exercise, customExercises).name}</strong>
          )}
        </div>
        {hasWorkoutPanel && (
          <button
            className="meeting-workout-toggle icon-button"
            aria-label="Workout queue"
            aria-expanded={panel.open && panel.tab === 'workout'}
            aria-controls={panel.open && panel.tab === 'workout' ? 'room-panel' : undefined}
            onClick={() => panel.toggle('workout')}
          >
            <Dumbbell size={20} />
            <span>
              {coach ? exerciseDefinition(item.exercise, customExercises).name : 'Workout'}
            </span>
          </button>
        )}
      </header>
      <div
        ref={panel.bodyRef}
        className={`meeting-shell ${panelStyles.shell}`}
        data-panel={panel.open ? panel.presentation : 'closed'}
        style={{ '--room-panel-width': `${panel.width}px` } as React.CSSProperties}
      >
        <div className={`meeting-main ${panelStyles.main}`}>
          <div className={`meeting-overlay ${panelStyles.overlay}`}>
            {error && (
              <p className="inline-error meeting-notice" role="alert">
                {error}
                <button aria-label="Dismiss error" onClick={() => setError('')}>
                  <X size={16} />
                </button>
              </p>
            )}
            {analysisWarning && (
              <p className="inline-notice meeting-notice" role="status">
                {analysisWarning}
              </p>
            )}
            {syncWarning && (
              <p className="inline-notice meeting-notice" role="status">
                {syncWarning}
              </p>
            )}
            {participationReason && !coach && (
              <p className="inline-notice meeting-notice" role="status">
                {participationReason}
              </p>
            )}

            {audioBlocked && connected && (
              <p className="inline-notice meeting-notice" role="status">
                Class audio is paused by your browser.
                <button
                  onClick={async () => {
                    try {
                      await room.current?.startAudio();
                      setAudioBlocked(false);
                    } catch {
                      setAudioBlocked(true);
                    }
                  }}
                >
                  Enable room audio
                </button>
              </p>
            )}
            {!connected && !ended && disconnectNotice && (
              <p className="inline-notice meeting-notice meeting-disconnect-notice" role="status">
                <span>
                  {disconnectNotice.message}
                  {disconnectNotice.automatic && !connecting ? ' Reconnecting automatically…' : ''}
                </span>
                {disconnectNotice.offerRejoin && (
                  <button
                    className="meeting-rejoin"
                    disabled={connecting || Boolean(participationReason) || item.status !== 'live'}
                    onClick={rejoin}
                  >
                    <RefreshCw size={15} aria-hidden="true" />
                    {connecting ? 'Rejoining…' : 'Rejoin video'}
                  </button>
                )}
              </p>
            )}
            {connected && connectionState !== 'connected' && (
              <p className="inline-notice meeting-notice" role="status">
                Reconnecting… wait for video and tracking to recover.
              </p>
            )}
            {!ended && !coach && visibleCue && (
              <div
                className="human-cue meeting-human-cue"
                role="status"
                onPointerEnter={() => setHoveredCueId(visibleCue.id)}
                onPointerLeave={() => setHoveredCueId(null)}
                onFocus={() => setFocusedCueId(visibleCue.id)}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                    setFocusedCueId(null);
                }}
              >
                <strong>{item.coachName}</strong>
                <p>{visibleCue.text}</p>
                <button
                  className="meeting-cue-keep"
                  aria-pressed={keptCueId === visibleCue.id}
                  aria-label="Keep coach message on screen"
                  title={
                    keptCueId === visibleCue.id
                      ? 'Kept until you dismiss it'
                      : 'Keep on screen (otherwise it hides after 20 seconds)'
                  }
                  onClick={() => setKeptCueId(keptCueId === visibleCue.id ? null : visibleCue.id)}
                >
                  <Pin size={16} />
                </button>
                <button
                  className="meeting-cue-dismiss"
                  aria-label="Dismiss coach message"
                  title="Dismiss (the message stays in chat)"
                  onClick={() => setDismissedCueId(visibleCue.id)}
                >
                  <X size={16} />
                </button>
              </div>
            )}
          </div>
          {item.status !== 'live' && sessionDetails}
          {ended ? (
            <div className="session-finished meeting-finished">
              <CheckCircle2 size={42} />
              <h2>{item.status === 'completed' ? 'Session complete' : 'Session cancelled'}</h2>
              <p>
                {item.status === 'completed'
                  ? coach
                    ? 'Each trainee’s detailed report is ready: performance, calories, form, weak spots and a corrective plan to share by email or WhatsApp.'
                    : 'Great work! Your coach will share your session report. Your weekly progress report updates automatically.'
                  : 'This session was cancelled.'}
              </p>
              {!demo && item.status === 'completed' && coach && (
                <a className="button dark" href={`/app?view=reports&class=${item.id}`}>
                  Open session reports <ArrowUpRight size={17} />
                </a>
              )}
              {!demo && item.status === 'completed' && !coach && (
                <a className="button dark" href="/app?view=weekly">
                  See my weekly progress <ArrowUpRight size={17} />
                </a>
              )}
              {!demo && item.status === 'completed' && (
                <a className="button outline" href="/app?view=analytics">
                  View exercise records
                </a>
              )}
              {coach && item.status === 'completed' && !demo && (
                <button
                  className="button outline"
                  disabled={busy}
                  onClick={() => void control('end')}
                >
                  Retry video room cleanup
                </button>
              )}
              <button className="button lime" onClick={onExit}>
                Back to my studio <ArrowUpRight size={17} />
              </button>
            </div>
          ) : (
            <div className={`meeting-stage ${presenting ? 'with-presentation' : ''}`}>
              <Presentation room={connected ? room.current : null} onActive={setPresenting} />
              {coach ? (
                <CoachMonitor
                  item={item}
                  remote={remote}
                  demo={demo}
                  customExercises={customExercises}
                  focus={focus}
                  onFocus={setFocus}
                  onVisible={onVisibleCameras}
                  renderVideo={(person, onAspect) => (
                    <ParticipantVideo participant={person} onAspect={onAspect} />
                  )}
                  renderConnection={(person) => <ConnectionBadge participant={person} />}
                  onCue={(text, recipient) => send(text, 'cue', recipient)}
                  onHelp={(id) => void help(false, id)}
                  onMute={(id) => void muteParticipants(id)}
                  connected={connected}
                  busy={deviceBusy}
                  selfVideo={
                    connected && camera && room.current ? (
                      <ParticipantVideo
                        participant={room.current.localParticipant}
                        mirror={mirror}
                      />
                    ) : (
                      <div className="meeting-empty-video">
                        <Avatar name={user.name} />
                        <span>{demo ? 'Preview · no live devices' : 'Camera off'}</span>
                      </div>
                    )
                  }
                />
              ) : (
                <div
                  className={`trainee-video-layout coach-video-${coachVideoLayout.size}`}
                  data-coach-position={coachVideoLayout.position}
                  style={
                    {
                      '--trainee-camera-height': `${cameraHeight}px`,
                      '--trainee-camera-top': `${cameraTop}px`,
                    } as React.CSSProperties
                  }
                >
                  <div
                    className="trainee-self-stage"
                    data-dragging={selfDrag.dragging || undefined}
                    {...selfDrag.handlers}
                  >
                    <CameraAnalyzer
                      // Trainees see a normal video call; counting runs quietly for the coach.
                      discreet
                      customExercises={customExercises}
                      features={roomFeatures}
                      exercise={item.exercise}
                      paused={item.paused || item.status !== 'live'}
                      revision={item.revision}
                      stream={stream}
                      cameraId={preferences.cameraId}
                      facingMode={facing}
                      mirror={mirror}
                      onCameraHeight={onCameraBounds}
                      saveForUser={!demo && consent ? user.id : undefined}
                      historyUserId={!demo ? user.id : undefined}
                      classId={item.id}
                      // The active plan block with the coach's live mode, sets and reps.
                      block={effectiveLiveBlock(
                        item.workout,
                        item.activeBlockId,
                        item.exercise,
                        item.liveTarget,
                      )}
                      // After consent, a dropped or failed room lets the trainee track with a
                      // local camera; the room's camera replaces it once video rejoins.
                      sessionCamera={
                        !demo && services.video && (connected || connecting || !sharingSummaries)
                      }
                      onEnableCamera={
                        item.status === 'live'
                          ? connected
                            ? () => void toggleCamera()
                            : () => setShowConsent(true)
                          : undefined
                      }
                      onAnalysis={sharingSummaries ? onAnalysis : undefined}
                      initialReps={me?.metric?.revision === item.revision ? me.metric.reps : 0}
                      initialHoldSeconds={
                        me?.metric?.revision === item.revision ? me.metric.holdSeconds : 0
                      }
                      initialArms={
                        me?.metric?.revision === item.revision
                          ? (me.metric.arms ?? undefined)
                          : undefined
                      }
                    />
                  </div>
                  <div
                    className={`coach-stage meeting-tile${coachControls ? ' coach-controls-open' : ''}`}
                    role="group"
                    aria-label="Coach video"
                    data-dragging={coachDrag.dragging || undefined}
                    {...coachDrag.handlers}
                  >
                    <div className="coach-video-toolbar">
                      <strong title={item.coachName}>
                        {item.coachName} <small>Coach</small>
                      </strong>
                      <select
                        aria-label="Coach view"
                        value={coachVideoLayout.size}
                        onChange={(event) =>
                          updateCoachVideoLayout({
                            ...coachVideoLayout,
                            size: event.target.value as CoachVideoLayout['size'],
                          })
                        }
                      >
                        {COACH_VIEWS.map((view) => (
                          <option key={view.value} value={view.value}>
                            {view.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div
                      id="coach-video-feed"
                      className="coach-primary-feed"
                      // Pointer shortcut only: the buttons stay keyboard reachable and
                      // show themselves on focus.
                      onClick={() => setCoachControls((open) => !open)}
                    >
                      {coachParticipant ? (
                        <ParticipantVideo participant={coachParticipant} />
                      ) : (
                        <div className="meeting-empty-video">
                          <Avatar name={item.coachName} />
                          <span>
                            {connected
                              ? 'Waiting for your coach'
                              : 'Join to see and hear your coach'}
                          </span>
                        </div>
                      )}
                      <div className="meeting-tile-name">
                        <span>
                          {coachVideoLayout.size === 'small'
                            ? item.coachName
                            : coachParticipant?.isSpeaking
                              ? 'Speaking'
                              : 'Coach audio'}
                        </span>
                        {coachParticipant && <ConnectionBadge participant={coachParticipant} />}
                        {coachParticipant?.isMicrophoneEnabled ? (
                          <Mic size={15} />
                        ) : (
                          <MicOff size={15} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        {panel.open && <RoomPanel state={panel} tabs={panelTabs} />}
      </div>
      {!ended && (
        <>
          <footer className="meeting-dock" aria-label="Meeting controls">
            <div
              className="meeting-call-buttons meeting-device-buttons"
              role="group"
              aria-label="Your devices"
            >
              <button
                className={`meeting-control ${!mic ? 'device-off' : ''}`}
                aria-label={mic ? 'Mute microphone' : 'Enable microphone'}
                aria-pressed={mic}
                disabled={!connected || deviceBusy}
                onClick={() => void toggleMic()}
              >
                {mic ? <Mic size={21} /> : <MicOff size={21} />}
                <span>Mic</span>
              </button>
              <button
                className={`meeting-control ${!camera ? 'device-off' : ''}`}
                aria-label={camera ? 'Disable video camera' : 'Enable video camera'}
                aria-pressed={camera}
                disabled={!connected || deviceBusy}
                onClick={() => void toggleCamera()}
              >
                {camera ? <Video size={21} /> : <VideoOff size={21} />}
                <span>Camera</span>
              </button>
            </div>
            <div
              className="meeting-call-buttons meeting-class-buttons"
              role="group"
              aria-label="Session"
            >
              {!coach && (
                <button
                  className={`meeting-control ${me?.helpRequested ? 'has-help' : ''}`}
                  aria-label={me?.helpRequested ? 'Cancel help request' : 'Ask my coach for help'}
                  aria-pressed={!!me?.helpRequested}
                  disabled={item.status !== 'live'}
                  onClick={() => void help(!me?.helpRequested)}
                >
                  <Hand size={21} />
                  <span>{me?.helpRequested ? 'Hand raised' : 'Raise hand'}</span>
                </button>
              )}
              {coach && item.status === 'scheduled' && (
                <button
                  className="button lime"
                  disabled={busy}
                  onClick={() => void control('start')}
                >
                  <Play size={16} />
                  Start session
                </button>
              )}
              {coach && item.status === 'live' && (
                <button
                  className="button outline"
                  disabled={busy}
                  aria-label={item.paused ? 'Resume' : 'Pause session'}
                  onClick={() => void control(item.paused ? 'resume' : 'pause')}
                >
                  {item.paused ? <Play size={17} /> : <Pause size={17} />}
                  <span>{item.paused ? 'Resume' : 'Pause session'}</span>
                </button>
              )}
              {!demo && !connected && item.status === 'live' && (
                <button
                  className="button lime meeting-join"
                  aria-label={
                    !services.video
                      ? 'Live video unavailable'
                      : connecting
                        ? 'Connecting live video'
                        : 'Join live video'
                  }
                  disabled={connecting || !services.video}
                  onClick={() => setShowConsent(true)}
                >
                  <Video size={17} />
                  <span className="meeting-full-label">
                    {connecting ? 'Connecting…' : 'Join live video'}
                  </span>
                  <span className="meeting-mobile-label" aria-hidden="true">
                    {connecting ? '…' : 'Join'}
                  </span>
                </button>
              )}
            </div>
            <div className={`meeting-dock-end ${panelStyles.dockEnd}`}>
              <div
                className="meeting-call-buttons meeting-panel-buttons"
                role="group"
                aria-label="Room tools"
              >
                <button
                  className="meeting-control"
                  aria-label="Chat"
                  onClick={() => panel.toggle('chat')}
                  aria-expanded={panel.open && panel.tab === 'chat'}
                  aria-controls={panel.open && panel.tab === 'chat' ? 'room-panel' : undefined}
                >
                  <MessageSquare size={21} />
                  <span>Chat{messages.length ? ` (${messages.length})` : ''}</span>
                </button>
                {coach && (
                  <button
                    className={`meeting-control ${item.participants.some((p) => p.helpRequested) ? 'has-help' : ''}`}
                    aria-label="Coach tools"
                    onClick={() => panel.toggle('coach')}
                    aria-expanded={panel.open && panel.tab === 'coach'}
                    aria-controls={panel.open && panel.tab === 'coach' ? 'room-panel' : undefined}
                  >
                    <Users size={21} />
                    <span>Coach tools</span>
                  </button>
                )}
                <button
                  className="meeting-control"
                  aria-label="More options"
                  onClick={() => panel.toggle('options')}
                  aria-expanded={panel.open && panel.tab === 'options'}
                  aria-controls={panel.open && panel.tab === 'options' ? 'room-panel' : undefined}
                >
                  <Settings2 size={21} />
                  <span>Options</span>
                </button>
              </div>
              <div className="meeting-session-buttons">
                {connected && (
                  <button
                    className="button meeting-leave"
                    aria-label="Leave video"
                    title="Leave the video call. The session keeps running for everyone else."
                    onClick={async () => {
                      joinGeneration.current++;
                      cancelRejoin.current?.();
                      setDisconnectNotice(null);
                      setSharingSummaries(false);
                      await room.current?.disconnect();
                      setConnected(false);
                      setStream(null);
                    }}
                  >
                    <PhoneOff size={17} />
                    <span className="meeting-full-label">Leave video</span>
                    <span className="meeting-mobile-label" aria-hidden="true">
                      Leave
                    </span>
                  </button>
                )}
                {coach && item.status === 'live' && (
                  <button
                    className="button danger meeting-end"
                    aria-label="End session"
                    title="End this session for everyone in it"
                    onClick={() => setEnding(true)}
                  >
                    <CircleStop size={17} />
                    <span className="meeting-full-label">End session</span>
                    <span className="meeting-mobile-label" aria-hidden="true">
                      End
                    </span>
                  </button>
                )}
              </div>
            </div>
          </footer>
          {remote.map((p) => (
            <ParticipantAudio
              key={p.identity}
              participant={p}
              volume={!coach && p.identity === item.coachId ? coachVolume : 1}
            />
          ))}
        </>
      )}
      {showConsent && (
        <Modal title="A shared space to move together." onClose={() => setShowConsent(false)}>
          <div className="form-stack">
            <VideoDevices preview preferences={preferences} onChange={setPreferences} />
            <p className="prejoin-framing">
              {exerciseDefinition(item.exercise, customExercises).view}
            </p>
            <p>
              Your enabled camera and microphone are shared with this class. Movement summaries are
              visible to you and your coach.
            </p>
            <div className="privacy-note">
              <ShieldCheck size={20} />
              <p>
                Camera analysis runs locally. Geez Squad does not record the class. You can stop
                your devices or leave at any time.
              </p>
            </div>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              I agree to group video sharing and movement summary sharing.
            </label>
            <button
              className="button lime full"
              disabled={!consent || connecting || Boolean(participationReason)}
              onClick={() => void connect()}
            >
              <Video size={17} />
              Join live video
            </button>
          </div>
        </Modal>
      )}
      {ending && (
        <Modal title="Wrap up this session?" onClose={() => setEnding(false)}>
          <p>
            End the session for everyone in it and close the video room. Tracked summaries stay in
            your studio history.
          </p>
          <div className="form-actions">
            <button className="button outline" onClick={() => setEnding(false)}>
              Keep training
            </button>
            <button className="button danger" disabled={busy} onClick={() => void control('end')}>
              {busy ? 'Ending…' : 'End session for everyone'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ConnectionBadge({ participant }: { participant: Participant }) {
  const quality = participant.connectionQuality;
  if (!quality || quality === 'unknown') return null;
  return (
    <span
      className={`connection-quality quality-${quality}`}
      role="img"
      aria-label={`${quality} video connection`}
      title={`${quality} connection`}
    >
      <i />
      <i />
      <i />
    </span>
  );
}
function ParticipantVideo({
  participant,
  mirror = false,
  onAspect,
}: {
  participant: Participant;
  mirror?: boolean;
  /** Reports the decoded video's width / height, again whenever it changes (a phone rotating). */
  onAspect?: (aspect: number) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const aspectListener = useRef(onAspect);
  useEffect(() => {
    aspectListener.current = onAspect;
  });
  // Separate from the attach effect, so a new callback never re-attaches the track.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const report = () => {
      const aspect = tileAspect(element.videoWidth, element.videoHeight);
      if (aspect) aspectListener.current?.(aspect);
    };
    report();
    element.addEventListener('loadedmetadata', report);
    element.addEventListener('resize', report);
    return () => {
      element.removeEventListener('loadedmetadata', report);
      element.removeEventListener('resize', report);
    };
  }, []);
  useEffect(() => {
    const tracks = Array.from(participant.videoTrackPublications.values());
    const track = tracks.find((p) => p.source === 'camera' && !p.isMuted)?.track;
    if (track && ref.current) {
      track.attach(ref.current);
      setReady(true);
    } else {
      setReady(false);
      // With no camera the tile shows "Camera off"; it should not keep a phone's narrow shape.
      aspectListener.current?.(DEFAULT_TILE_ASPECT);
    }
    const element = ref.current;
    return () => {
      if (track && element) track.detach(element);
    };
  }, [
    participant,
    participant.videoTrackPublications.size,
    Array.from(participant.videoTrackPublications.values())
      .map((p) => `${p.trackSid}:${p.isMuted}:${p.track?.sid || 'none'}`)
      .join(','),
  ]);
  return (
    <>
      <video
        className={`participant-video${mirror ? ' mirrored-preview' : ''}`}
        ref={ref}
        autoPlay
        playsInline
        muted
      />
      {!ready && (
        <div className="video-disabled">
          <VideoOff size={23} />
          <span>Camera off</span>
        </div>
      )}
    </>
  );
}
function ParticipantAudio({
  participant,
  volume = 1,
}: {
  participant: Participant;
  volume?: number;
}) {
  const tracks = Array.from(participant.audioTrackPublications.values()).flatMap((p) =>
    p.track ? [p.track] : [],
  );
  return (
    <>
      {tracks.map((track) => (
        <MeetingAudioTrack
          key={track.sid || track.mediaStreamTrack.id}
          track={track}
          volume={volume}
        />
      ))}
    </>
  );
}
function MeetingAudioTrack({ track, volume }: { track: Track; volume: number }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    track.attach(element);
    return () => {
      track.detach(element);
      element.srcObject = null;
    };
  }, [track]);
  useEffect(() => {
    if (ref.current) ref.current.volume = Math.min(1, Math.max(0, volume));
  }, [volume]);
  return <audio ref={ref} autoPlay />;
}
