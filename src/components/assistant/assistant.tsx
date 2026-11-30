'use client';
/**
 * The Geez Squad assistant: a floating "Ask Geez" button (the G mark) that opens a guided chat.
 * It asks for the visitor's name and contact number (both required), then three or four taps
 * (or a typed question), with optional height and weight where a coach would use them. It ends
 * with a summary card and a ready-made WhatsApp message, or a call or email. Any button on the
 * page can open it pre-filled through `AssistantButton`. Answers live in memory for the visit
 * only; nothing is written to the device.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Mail,
  Phone,
  PhoneCall,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  assistantCheer,
  assistantGreeting,
  assistantMessage,
  assistantSteps,
  assistantSummary,
  assistantTip,
  cleanBody,
  cleanName,
  DIAL_CODES,
  dialCodeForZone,
  guessTopic,
  INTENTS,
  NAME_STEP,
  normalizePhone,
  PHONE_STEP,
  type AssistantAnswers,
  type AssistantIntent,
  type AssistantOption,
  type AssistantStep,
} from '@/lib/assistant-flow';
import { mailLink, phoneLink, studioContact, whatsappLink } from '@/lib/contact';
import { formatTime, isStudioOpen, zoneCity } from '@/lib/studio-time';
import { useVisitorZone } from '@/components/use-visitor-zone';
import { GeezMark } from '@/components/geez-mark';
import s from './assistant.module.css';

export type AssistantPreset = Omit<AssistantAnswers, 'intent'> & { intent?: AssistantIntent };

const AssistantContext = createContext<{ open: (preset?: AssistantPreset) => void } | null>(null);

export function useAssistant() {
  const value = useContext(AssistantContext);
  if (!value) throw new Error('useAssistant must be used inside AssistantProvider');
  return value;
}

/** A button that opens the assistant, optionally pre-filled (intent, program, plan, ...). */
export function AssistantButton({
  preset,
  className,
  children,
  ariaLabel,
}: {
  preset?: AssistantPreset;
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
}) {
  const { open } = useAssistant();
  return (
    <button
      type="button"
      className={className}
      aria-label={ariaLabel}
      aria-haspopup="dialog"
      onClick={() => open(preset)}
    >
      {children}
    </button>
  );
}

function WhatsAppIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z" />
    </svg>
  );
}

type Entry = { from: 'bot' | 'you'; text: string; key: string };

/** The first step at or after `from` that the opening button did not already answer. */
function skipAnswered(steps: AssistantStep[], from: number, preset: AssistantPreset) {
  let index = from;
  while (index < steps.length && preset[steps[index].id] !== undefined) index += 1;
  return index;
}

/** The visitor's hour (0-23) in their own time zone. */
function zoneHour(now: Date, zone: string) {
  try {
    return Number(
      new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: zone })
        .format(now)
        .slice(0, 2),
    );
  } catch {
    return now.getHours();
  }
}

/**
 * Keeps the open panel inside the visible viewport, so the on-screen keyboard on a phone never
 * covers the text field (the name and question steps).
 */
function useVisibleViewport(active: boolean, layer: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!active || !view) return;
    const update = () => {
      const node = layer.current;
      if (!node) return;
      node.style.setProperty('--as-vh', `${Math.round(view.height)}px`);
      node.style.setProperty('--as-top', `${Math.round(view.offsetTop)}px`);
    };
    update();
    view.addEventListener('resize', update);
    view.addEventListener('scroll', update);
    return () => {
      view.removeEventListener('resize', update);
      view.removeEventListener('scroll', update);
    };
  }, [active, layer]);
}

const NUDGE_KEY = 'geez-assistant-nudge:v1';

export function AssistantProvider({
  children,
  launcher = true,
}: {
  children: React.ReactNode;
  launcher?: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  const [answers, setAnswers] = useState<AssistantAnswers>({});
  const [preset, setPreset] = useState<AssistantPreset>({});
  const [stepIndex, setStepIndex] = useState(0);
  // Intro: 0 asks the name, 1 the contact number, 2 is done. Both are kept in memory for this
  // visit only (never stored on the device), so a shared phone or the studio's reception tablet
  // never shows the next person someone else's details.
  const [intro, setIntro] = useState(0);
  const known = useRef<{ name: string | null; phone: string | null }>({ name: null, phone: null });
  const [draft, setDraft] = useState('');
  const [dial, setDial] = useState('+91');
  const [body, setBody] = useState({ height: '', weight: '' });
  const [fieldError, setFieldError] = useState('');
  const [ask, setAsk] = useState('');
  const [copied, setCopied] = useState(false);
  // True when the visitor typed a question instead of tapping through the choices.
  const [freeAsk, setFreeAsk] = useState(false);
  const [nudge, setNudge] = useState(false);
  const zone = useVisitorZone();
  const [now, setNow] = useState(() => new Date());
  const [settledKey, setSettledKey] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useVisibleViewport(isOpen, layer);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [isOpen]);

  // A small "Hi" bubble beside the launcher, once per browser session, after a few seconds.
  useEffect(() => {
    if (!launcher) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(NUDGE_KEY) === 'yes';
    } catch {}
    if (seen) return;
    const show = setTimeout(() => setNudge(true), 6000);
    const hide = setTimeout(() => setNudge(false), 16000);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [launcher]);
  const dismissNudge = useCallback(() => {
    setNudge(false);
    try {
      sessionStorage.setItem(NUDGE_KEY, 'yes');
    } catch {}
  }, []);

  const open = useCallback(
    (next?: AssistantPreset) => {
      const time = new Date();
      const { name, phone } = known.current;
      opener.current = document.activeElement as HTMLElement | null;
      dismissNudge();
      setNow(time);
      setPreset(next ?? {});
      setAnswers({ ...(next ?? {}), name: name ?? undefined, phone: phone ?? undefined });
      setIntro(name === null ? 0 : phone === null ? 1 : 2);
      setStepIndex(
        next?.intent ? skipAnswered(assistantSteps(next.intent, zone, time), 0, next) : 0,
      );
      setDraft('');
      setDial((current) => (phone ? current : dialCodeForZone(zone)));
      setBody({ height: '', weight: '' });
      setFieldError('');
      setAsk('');
      setCopied(false);
      setFreeAsk(false);
      setOpen(true);
    },
    [zone, dismissNudge],
  );
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => opener.current?.focus?.());
  }, []);

  const steps = useMemo(
    () => (answers.intent ? assistantSteps(answers.intent, zone, now, answers.topic) : []),
    [answers.intent, answers.topic, zone, now],
  );
  const name = cleanName(answers.name);
  const introDone = intro >= 2;
  const done = introDone && !!answers.intent && stepIndex >= steps.length;
  const step: AssistantStep | null =
    intro === 0
      ? NAME_STEP
      : intro === 1
        ? PHONE_STEP
        : answers.intent && !done
          ? steps[stepIndex]
          : null;
  const phonePrompt = `Thanks${name ? `, ${name}` : ''}! ${PHONE_STEP.prompt}`;

  // A short "typing" pause before each new question.
  const typingKey = `${intro}:${answers.intent ?? ''}:${stepIndex}`;
  const typing = isOpen && settledKey !== typingKey;
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => setSettledKey(typingKey), 420);
    return () => clearTimeout(timer);
  }, [isOpen, typingKey]);

  useEffect(() => {
    if (!isOpen) return;
    const node = panel.current;
    const focusable = () =>
      Array.from(
        node?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary',
        ) ?? [],
      );
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'Tab') {
        const items = focusable();
        const first = items[0];
        const last = items.at(-1);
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
    return () => window.removeEventListener('keydown', handle);
  }, [isOpen, close]);

  useEffect(() => {
    if (!isOpen || typing) return;
    const node = panel.current;
    const target =
      node?.querySelector<HTMLElement>('[data-autofocus]') ??
      node?.querySelector<HTMLElement>('[data-options] button') ??
      node?.querySelector<HTMLElement>('button');
    target?.focus({ preventScroll: true });
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: 'smooth' });
  }, [isOpen, typing, stepIndex, answers.intent, done, intro]);

  const greeting = assistantGreeting(name, zoneHour(now, zone));
  const history: Entry[] = [{ from: 'bot', text: NAME_STEP.prompt, key: 'hi' }];
  if (intro >= 1) {
    history.push({ from: 'you', text: name ?? '', key: 'name' });
    history.push({ from: 'bot', text: phonePrompt, key: 'phone-q' });
  }
  if (introDone) {
    history.push({ from: 'you', text: answers.phone ?? '', key: 'phone' });
    history.push({ from: 'bot', text: greeting, key: 'greeting' });
  }
  if (introDone && answers.intent && !freeAsk)
    history.push({
      from: 'you',
      text: INTENTS.find((intent) => intent.id === answers.intent)!.label,
      key: 'intent',
    });
  if (introDone && freeAsk && answers.question)
    history.push({ from: 'you', text: answers.question, key: 'free-question' });
  for (const [index, item] of steps.entries()) {
    if (!introDone || index >= stepIndex) break;
    if (freeAsk && (item.id === 'topic' || item.id === 'question')) continue;
    if (preset[item.id] !== undefined) continue;
    history.push({
      from: 'bot',
      text: index === 0 ? item.prompt : `${assistantCheer(index, name)} ${item.prompt}`,
      key: `${item.id}-q`,
    });
    history.push({ from: 'you', text: answerText(item), key: `${item.id}-a` });
  }
  const prompt =
    step === NAME_STEP
      ? null
      : step === PHONE_STEP
        ? null
        : step && stepIndex > 0
          ? `${assistantCheer(stepIndex, name)} ${step.prompt}`
          : step?.prompt;

  function answerText(item: AssistantStep) {
    if (item.kind === 'body') {
      const parts = [
        answers.heightCm && `${answers.heightCm} cm`,
        answers.weightKg && `${answers.weightKg} kg`,
      ].filter(Boolean);
      return parts.length ? parts.join(' · ') : 'Skipped';
    }
    const value = answers[item.id];
    if (item.kind === 'choice')
      return item.options?.find((option) => option.id === value)?.label ?? String(value ?? '');
    return String(value || 'Skipped');
  }

  function advance() {
    setFieldError('');
    setStepIndex(skipAnswered(steps, stepIndex + 1, preset));
  }
  function pickIntent(intent: AssistantIntent) {
    setAnswers((current) => ({ ...current, intent }));
    setStepIndex(skipAnswered(assistantSteps(intent, zone, now), 0, preset));
  }
  function askFreely() {
    const text = ask.trim();
    if (!text) return;
    const topic = guessTopic(text);
    setAnswers((current) => ({ ...current, intent: 'question', topic, question: text }));
    setFreeAsk(true);
    // Topic and question are answered; any later step (body details) still follows.
    setStepIndex(2);
    setAsk('');
  }
  function choose(option: AssistantOption) {
    if (!step || step.kind !== 'choice') return;
    setAnswers((current) => ({ ...current, [step.id]: option.id }));
    advance();
  }
  function submitName() {
    const given = cleanName(draft);
    if (!given || given.length < 2) {
      setFieldError('Please tell us your name so the coach knows who to reply to.');
      return;
    }
    known.current.name = given;
    setAnswers((current) => ({ ...current, name: given }));
    setDraft(known.current.phone ?? '');
    setFieldError('');
    setIntro(1);
  }
  function submitPhone() {
    const phone = normalizePhone(dial, draft);
    if (!phone) {
      setFieldError(
        dial === '+91'
          ? 'Enter a 10-digit mobile number, for example 98765 43210.'
          : 'Enter a valid phone number (6–12 digits after the country code).',
      );
      return;
    }
    known.current.phone = phone;
    setAnswers((current) => ({ ...current, phone }));
    setDraft('');
    setFieldError('');
    setIntro(2);
  }
  function submitText(skip = false) {
    if (!step) return;
    const value = skip ? '' : draft.trim();
    if (!value && !step.optional && !skip) return;
    setAnswers((current) => ({ ...current, [step.id]: value }));
    setDraft('');
    advance();
  }
  function submitBody(skip = false) {
    if (skip) {
      setAnswers((current) => ({ ...current, heightCm: undefined, weightKg: undefined }));
      advance();
      return;
    }
    const checked = cleanBody(body.height, body.weight);
    if (checked.error) {
      setFieldError(checked.error);
      return;
    }
    setAnswers((current) => ({
      ...current,
      heightCm: checked.heightCm === null ? undefined : String(checked.heightCm),
      weightKg: checked.weightKg === null ? undefined : String(checked.weightKg),
    }));
    advance();
  }
  function back() {
    setFieldError('');
    if (intro === 1) {
      setIntro(0);
      setDraft(name ?? '');
      return;
    }
    if (freeAsk) {
      setFreeAsk(false);
      setAnswers((current) => ({
        ...current,
        intent: preset.intent,
        topic: undefined,
        question: undefined,
      }));
      setStepIndex(0);
      return;
    }
    let index = stepIndex - 1;
    while (index >= 0 && preset[steps[index].id] !== undefined) index -= 1;
    if (answers.intent && index >= 0) {
      const item = steps[index];
      setAnswers((current) =>
        item.kind === 'body'
          ? { ...current, heightCm: undefined, weightKg: undefined }
          : { ...current, [item.id]: undefined },
      );
      setStepIndex(index);
    } else if (answers.intent && !preset.intent) {
      setAnswers((current) => ({ ...current, intent: undefined }));
      setStepIndex(0);
    } else {
      // Back to the contact number, already filled in.
      setIntro(1);
      setDraft(answers.phone ?? '');
    }
  }
  function startOver() {
    setFreeAsk(false);
    setAnswers({ ...preset, name: answers.name, phone: answers.phone, intent: preset.intent });
    setStepIndex(
      preset.intent ? skipAnswered(assistantSteps(preset.intent, zone, now), 0, preset) : 0,
    );
    setBody({ height: '', weight: '' });
    setFieldError('');
    setCopied(false);
  }
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      setCopied(false);
    }
  }

  const message = done ? assistantMessage(answers, zone, now) : '';
  const summary = done ? assistantSummary(answers, zone, now) : [];
  const tip = done ? assistantTip(answers) : null;
  const openNow = isStudioOpen(now, 6, 23);
  const total = steps.length + 3;
  const position = !introDone ? intro : !answers.intent ? 2 : 3 + stepIndex;
  const progress = done ? 1 : Math.max(0.06, position / total);

  return (
    <AssistantContext.Provider value={{ open }}>
      {/* The page behind the open assistant is inert, so focus and screen readers stay in it. */}
      <div className={s.pageWrap} inert={isOpen || undefined}>
        {children}
      </div>
      {launcher && !isOpen && (
        <div className={s.launchWrap}>
          {nudge && (
            <div className={s.nudge} role="status">
              <button type="button" className={s.nudgeText} onClick={() => open()}>
                <b>Hi there 👋</b> Free trial this week? Ask me anything.
              </button>
              <button
                type="button"
                className={s.nudgeClose}
                aria-label="Hide the assistant greeting"
                onClick={dismissNudge}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          <button
            type="button"
            className={s.launcher}
            data-assistant-launcher
            aria-label="Ask Geez: book a trial or ask a question"
            onClick={() => open()}
            aria-haspopup="dialog"
          >
            <span className={s.launcherMark} aria-hidden="true">
              <GeezMark size={34} animated />
              <i className={s.liveDot} />
            </span>
            <span className={s.launcherLabel}>Ask Geez</span>
          </button>
        </div>
      )}
      {isOpen && (
        <div className={s.layer} ref={layer} data-assistant>
          <button
            type="button"
            className={s.backdrop}
            aria-label="Close the assistant"
            tabIndex={-1}
            onClick={close}
          />
          <div
            ref={panel}
            className={s.panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
          >
            <header className={s.head}>
              <span className={s.headMark} aria-hidden="true">
                <GeezMark size={40} animated />
                <i className={openNow ? s.open : s.closed} />
              </span>
              <div>
                <strong id={titleId}>Geez Squad assistant</strong>
                <small>
                  {openNow
                    ? 'Studio open now · replies within the hour'
                    : 'Studio closed · we reply first thing'}{' '}
                  · {formatTime(now, zone)} {zoneCity(zone)}
                </small>
              </div>
              <a
                className={s.iconButton}
                href={whatsappLink(
                  `Hi Geez Squad!${name ? ` I'm ${name}.` : ''} I have a quick question.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Chat on WhatsApp now"
              >
                <WhatsAppIcon size={20} />
              </a>
              <button type="button" className={s.iconButton} aria-label="Close" onClick={close}>
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div
              className={s.progress}
              role="progressbar"
              aria-label="Conversation progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <i style={{ width: `${progress * 100}%` }} />
            </div>
            <div className={s.log} ref={log} aria-live="polite">
              {history.map((entry) => (
                <p key={entry.key} className={entry.from === 'bot' ? s.bot : s.you}>
                  {entry.text}
                </p>
              ))}
              {typing && (
                <p className={`${s.bot} ${s.typing}`} aria-label="Typing">
                  <i />
                  <i />
                  <i />
                </p>
              )}
              {!typing && prompt && (
                <p className={s.bot} key={`${step?.id}-prompt`}>
                  {prompt}
                </p>
              )}
              {!typing && done && (
                <>
                  <p className={s.bot}>
                    {name ? `All set, ${name}! ` : 'All set! '}Check your details, then send it on
                    WhatsApp. The studio office usually replies within the hour while we are open.
                  </p>
                  <section className={s.summary} aria-label="Your details">
                    <dl>
                      {summary.map((row) => (
                        <div key={row.label}>
                          <dt>{row.label}</dt>
                          <dd>{row.value}</dd>
                        </div>
                      ))}
                    </dl>
                    <label className={s.callback}>
                      <input
                        type="checkbox"
                        checked={answers.callback === 'yes'}
                        onChange={(event) =>
                          setAnswers((current) => ({
                            ...current,
                            callback: event.target.checked ? 'yes' : undefined,
                          }))
                        }
                      />
                      <PhoneCall size={15} aria-hidden="true" /> Ask the office to call me back
                    </label>
                    <p className={s.privacy}>
                      <ShieldCheck size={14} aria-hidden="true" /> Sent only to the studio, from
                      your own WhatsApp. Nothing is saved on this device.
                    </p>
                  </section>
                  {tip && (
                    <aside className={s.tip}>
                      <strong>{tip.title}</strong>
                      <span>{tip.text}</span>
                    </aside>
                  )}
                  <details className={s.previewBox}>
                    <summary>Preview the message</summary>
                    <pre className={s.preview}>{message}</pre>
                  </details>
                </>
              )}
            </div>
            <footer className={s.foot}>
              {introDone && !answers.intent && !typing && (
                <>
                  <div className={s.options} data-options>
                    {INTENTS.map((intent) => (
                      <button
                        type="button"
                        key={intent.id}
                        className={s.option}
                        onClick={() => pickIntent(intent.id)}
                      >
                        <span aria-hidden="true">{intent.emoji}</span>
                        <b>{intent.label}</b>
                        {intent.hint && <small>{intent.hint}</small>}
                      </button>
                    ))}
                  </div>
                  <form
                    className={s.askRow}
                    onSubmit={(event) => {
                      event.preventDefault();
                      askFreely();
                    }}
                  >
                    <label className={s.visuallyHidden} htmlFor={`${titleId}-ask`}>
                      Or type your question
                    </label>
                    <input
                      id={`${titleId}-ask`}
                      value={ask}
                      maxLength={500}
                      placeholder="Or just type your question…"
                      onChange={(event) => setAsk(event.target.value)}
                    />
                    <button
                      type="submit"
                      className={s.sendIcon}
                      aria-label="Ask the coaches"
                      disabled={!ask.trim()}
                    >
                      <Send size={18} aria-hidden="true" />
                    </button>
                  </form>
                </>
              )}
              {step === NAME_STEP && !typing && (
                <form
                  className={s.textRow}
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitName();
                  }}
                >
                  <label className={s.fieldLabel} htmlFor={`${titleId}-name`}>
                    Your name <span className={s.required}>Required</span>
                  </label>
                  <input
                    id={`${titleId}-name`}
                    data-autofocus
                    value={draft}
                    maxLength={40}
                    required
                    autoComplete="name"
                    enterKeyHint="next"
                    aria-invalid={fieldError ? true : undefined}
                    aria-describedby={fieldError ? `${titleId}-error` : undefined}
                    placeholder={NAME_STEP.placeholder}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      setFieldError('');
                    }}
                  />
                  {fieldError && (
                    <p id={`${titleId}-error`} className={s.fieldError} role="alert">
                      {fieldError}
                    </p>
                  )}
                  <div className={s.textActions}>
                    <button
                      type="submit"
                      className={s.primary}
                      disabled={(cleanName(draft)?.length ?? 0) < 2}
                    >
                      <Send size={16} aria-hidden="true" /> Continue
                    </button>
                  </div>
                </form>
              )}
              {step === PHONE_STEP && !typing && (
                <form
                  className={s.textRow}
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitPhone();
                  }}
                >
                  <label className={s.fieldLabel} htmlFor={`${titleId}-phone`}>
                    Contact number <span className={s.required}>Required</span>
                  </label>
                  <div className={s.phoneRow}>
                    <select
                      aria-label="Country code"
                      value={dial}
                      onChange={(event) => {
                        setDial(event.target.value);
                        setFieldError('');
                      }}
                    >
                      {DIAL_CODES.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <input
                      id={`${titleId}-phone`}
                      data-autofocus
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      enterKeyHint="next"
                      required
                      value={draft}
                      maxLength={10}
                      pattern="[6-9][0-9]{9}"
                      aria-invalid={fieldError ? true : undefined}
                      aria-describedby={fieldError ? `${titleId}-error` : `${titleId}-phone-hint`}
                      placeholder={PHONE_STEP.placeholder}
                      onChange={(event) => {
                        setDraft(event.target.value);
                        setFieldError('');
                      }}
                    />
                  </div>
                  {fieldError ? (
                    <p id={`${titleId}-error`} className={s.fieldError} role="alert">
                      {fieldError}
                    </p>
                  ) : (
                    <p id={`${titleId}-phone-hint`} className={s.fieldHint}>
                      Your WhatsApp number works best. Used only to reply to you.
                    </p>
                  )}
                  <div className={s.textActions}>
                    <button type="submit" className={s.primary} disabled={!draft.trim()}>
                      <Send size={16} aria-hidden="true" /> Continue
                    </button>
                  </div>
                </form>
              )}
              {step?.kind === 'choice' && !typing && (
                <div className={s.options} data-options>
                  {step.options?.map((option) => (
                    <button
                      type="button"
                      key={option.id}
                      className={s.option}
                      onClick={() => choose(option)}
                    >
                      <span aria-hidden="true">{option.emoji}</span>
                      <b>{option.label}</b>
                      {option.hint && <small>{option.hint}</small>}
                    </button>
                  ))}
                </div>
              )}
              {step?.kind === 'body' && !typing && (
                <form
                  className={s.textRow}
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitBody();
                  }}
                >
                  <div className={s.bodyRow}>
                    <label className={s.unitField}>
                      <span className={s.fieldLabel}>Height</span>
                      <span className={s.unitInput}>
                        <input
                          data-autofocus
                          inputMode="decimal"
                          value={body.height}
                          maxLength={5}
                          placeholder="170"
                          onChange={(event) => {
                            setBody((current) => ({ ...current, height: event.target.value }));
                            setFieldError('');
                          }}
                        />
                        <i>cm</i>
                      </span>
                    </label>
                    <label className={s.unitField}>
                      <span className={s.fieldLabel}>Weight</span>
                      <span className={s.unitInput}>
                        <input
                          inputMode="decimal"
                          value={body.weight}
                          maxLength={5}
                          placeholder="70"
                          onChange={(event) => {
                            setBody((current) => ({ ...current, weight: event.target.value }));
                            setFieldError('');
                          }}
                        />
                        <i>kg</i>
                      </span>
                    </label>
                  </div>
                  {fieldError ? (
                    <p className={s.fieldError} role="alert">
                      {fieldError}
                    </p>
                  ) : (
                    <p className={s.fieldHint}>Optional. Shared only with your coach.</p>
                  )}
                  <div className={s.textActions}>
                    <button type="button" className={s.ghost} onClick={() => submitBody(true)}>
                      Skip
                    </button>
                    <button
                      type="submit"
                      className={s.primary}
                      disabled={!body.height.trim() && !body.weight.trim()}
                    >
                      <Send size={16} aria-hidden="true" /> Next
                    </button>
                  </div>
                </form>
              )}
              {step?.kind === 'text' && step !== NAME_STEP && !typing && (
                <form
                  className={s.textRow}
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitText();
                  }}
                >
                  <label className={s.visuallyHidden} htmlFor={`${titleId}-text`}>
                    {step.prompt}
                  </label>
                  <textarea
                    id={`${titleId}-text`}
                    data-autofocus
                    value={draft}
                    maxLength={500}
                    rows={3}
                    placeholder={step.placeholder}
                    onChange={(event) => setDraft(event.target.value)}
                  />
                  <div className={s.textActions}>
                    {step.optional && (
                      <button type="button" className={s.ghost} onClick={() => submitText(true)}>
                        Skip
                      </button>
                    )}
                    <button
                      type="submit"
                      className={s.primary}
                      disabled={!step.optional && !draft.trim()}
                    >
                      <Send size={16} aria-hidden="true" /> Next
                    </button>
                  </div>
                </form>
              )}
              {done && !typing && (
                <div className={s.handoff}>
                  <a
                    className={s.whatsapp}
                    href={whatsappLink(message)}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-autofocus
                  >
                    <WhatsAppIcon /> Send on WhatsApp
                  </a>
                  <div className={s.handoffRow}>
                    <a className={s.ghost} href={phoneLink()}>
                      <Phone size={16} aria-hidden="true" /> Call
                    </a>
                    <a
                      className={s.ghost}
                      href={mailLink('Geez Squad enquiry', message)}
                      aria-label={`Email ${studioContact.email}`}
                    >
                      <Mail size={16} aria-hidden="true" /> Email
                    </a>
                    <button type="button" className={s.ghost} onClick={() => void copyMessage()}>
                      {copied ? (
                        <Check size={16} aria-hidden="true" />
                      ) : (
                        <Copy size={16} aria-hidden="true" />
                      )}{' '}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
              {intro >= 1 && (
                <div className={s.navRow}>
                  <button type="button" className={s.link} onClick={back}>
                    <ArrowLeft size={14} aria-hidden="true" /> Back
                  </button>
                  {answers.intent && (
                    <button type="button" className={s.link} onClick={startOver}>
                      <RotateCcw size={14} aria-hidden="true" /> Start over
                    </button>
                  )}
                </div>
              )}
            </footer>
          </div>
        </div>
      )}
    </AssistantContext.Provider>
  );
}
