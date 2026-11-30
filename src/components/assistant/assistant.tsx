'use client';
/**
 * The Geez Squad assistant: a floating "Ask Geez" button that opens a guided chat (four or
 * five taps) and hands the visitor to WhatsApp with a ready-made message, or to a call or
 * email. Any button on the page can open it pre-filled through `AssistantButton`.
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
import { ArrowLeft, Mail, Phone, RotateCcw, Send, X } from 'lucide-react';
import {
  assistantMessage,
  assistantSteps,
  assistantTip,
  INTENTS,
  type AssistantAnswers,
  type AssistantIntent,
  type AssistantOption,
  type AssistantStep,
} from '@/lib/assistant-flow';
import { mailLink, phoneLink, studioContact, whatsappLink } from '@/lib/contact';
import { formatTime, isStudioOpen, zoneCity } from '@/lib/studio-time';
import { useVisitorZone } from '@/components/use-visitor-zone';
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

function Dots() {
  return (
    <span className={s.dotsLogo} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

type Entry = { from: 'bot' | 'you'; text: string; key: string };

/** The first step at or after `from` that the opening button did not already answer. */
function skipAnswered(steps: AssistantStep[], from: number, preset: AssistantPreset) {
  let index = from;
  while (index < steps.length && preset[steps[index].id] !== undefined) index += 1;
  return index;
}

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
  const [draft, setDraft] = useState('');
  const zone = useVisitorZone();
  const [now, setNow] = useState(() => new Date());
  const [settledKey, setSettledKey] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const open = useCallback(
    (next?: AssistantPreset) => {
      const time = new Date();
      opener.current = document.activeElement as HTMLElement | null;
      setNow(time);
      setPreset(next ?? {});
      setAnswers(next ?? {});
      setStepIndex(
        next?.intent ? skipAnswered(assistantSteps(next.intent, zone, time), 0, next) : 0,
      );
      setDraft('');
      setOpen(true);
    },
    [zone],
  );
  const close = useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => opener.current?.focus?.());
  }, []);

  const steps = useMemo(
    () => (answers.intent ? assistantSteps(answers.intent, zone, now) : []),
    [answers.intent, zone, now],
  );
  const done = !!answers.intent && stepIndex >= steps.length;
  const step = answers.intent && !done ? steps[stepIndex] : null;

  // A short "typing" pause before each new question.
  const typingKey = `${answers.intent ?? ''}:${stepIndex}`;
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
          'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled)',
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
  }, [isOpen, typing, stepIndex, answers.intent, done]);

  const history: Entry[] = [];
  history.push({
    from: 'bot',
    text: 'Hi! I’m the Geez Squad assistant. How can we help?',
    key: 'hi',
  });
  if (answers.intent)
    history.push({
      from: 'you',
      text: INTENTS.find((intent) => intent.id === answers.intent)!.label,
      key: 'intent',
    });
  for (const [index, item] of steps.entries()) {
    if (index >= stepIndex) break;
    const value = answers[item.id];
    history.push({ from: 'bot', text: item.prompt, key: `${item.id}-q` });
    history.push({
      from: 'you',
      text:
        item.kind === 'choice'
          ? (item.options?.find((option) => option.id === value)?.label ?? String(value ?? ''))
          : String(value || 'Skipped'),
      key: `${item.id}-a`,
    });
  }

  function choose(option: AssistantOption) {
    if (!step) return;
    setAnswers((current) => ({ ...current, [step.id]: option.id }));
    setStepIndex(skipAnswered(steps, stepIndex + 1, preset));
  }
  function submitText(skip = false) {
    if (!step) return;
    const value = skip ? '' : draft.trim();
    if (!value && !step.optional && !skip) return;
    setAnswers((current) => ({ ...current, [step.id]: value }));
    setDraft('');
    setStepIndex(skipAnswered(steps, stepIndex + 1, preset));
  }
  function back() {
    let index = stepIndex - 1;
    while (index >= 0 && preset[steps[index].id] !== undefined) index -= 1;
    if (index >= 0) {
      const id = steps[index].id;
      setAnswers((current) => ({ ...current, [id]: undefined }));
      setStepIndex(index);
    } else {
      setAnswers({ ...preset, intent: undefined });
      setStepIndex(0);
    }
  }

  const message = done ? assistantMessage(answers, zone, now) : '';
  const tip = done ? assistantTip(answers) : null;
  const openNow = isStudioOpen(now, 6, 23);
  const progress = answers.intent ? Math.min(1, (stepIndex + 1) / (steps.length + 1)) : 0.06;

  return (
    <AssistantContext.Provider value={{ open }}>
      {/* The page behind the open assistant is inert, so focus and screen readers stay in it. */}
      <div className={s.pageWrap} inert={isOpen || undefined}>
        {children}
      </div>
      {launcher && !isOpen && (
        <button
          type="button"
          className={s.launcher}
          data-assistant-launcher
          aria-label="Ask Geez: book a trial or ask a question"
          onClick={() => open()}
          aria-haspopup="dialog"
        >
          <Dots />
          <span>Ask Geez</span>
        </button>
      )}
      {isOpen && (
        <div className={s.layer}>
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
              <Dots />
              <div>
                <strong id={titleId}>Geez Squad assistant</strong>
                <small>
                  <span className={openNow ? s.open : s.closed} aria-hidden="true" />
                  {openNow ? 'Studio open now' : 'Studio closed, we reply first thing'} ·{' '}
                  {formatTime(now, zone)} {zoneCity(zone)}
                </small>
              </div>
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
              aria-valuenow={Math.round((done ? 1 : progress) * 100)}
            >
              <i style={{ width: `${(done ? 1 : progress) * 100}%` }} />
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
              {!typing && step && (
                <p className={s.bot} key={`${step.id}-prompt`}>
                  {step.prompt}
                </p>
              )}
              {!typing && done && (
                <>
                  <p className={s.bot}>
                    Perfect. Here is your message. Send it on WhatsApp and the studio office will
                    reply, usually within the hour while we are open.
                  </p>
                  {tip && (
                    <aside className={s.tip}>
                      <strong>{tip.title}</strong>
                      <span>{tip.text}</span>
                    </aside>
                  )}
                  <pre className={s.preview}>{message}</pre>
                </>
              )}
            </div>
            <footer className={s.foot}>
              {!answers.intent && !typing && (
                <div className={s.options} data-options>
                  {INTENTS.map((intent) => (
                    <button
                      type="button"
                      key={intent.id}
                      className={s.option}
                      onClick={() => {
                        setAnswers((current) => ({ ...current, intent: intent.id }));
                        setStepIndex(skipAnswered(assistantSteps(intent.id, zone, now), 0, preset));
                      }}
                    >
                      <span aria-hidden="true">{intent.emoji}</span>
                      <b>{intent.label}</b>
                      {intent.hint && <small>{intent.hint}</small>}
                    </button>
                  ))}
                </div>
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
              {step?.kind === 'text' && !typing && (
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
                  {step.id === 'question' ? (
                    <textarea
                      id={`${titleId}-text`}
                      data-autofocus
                      value={draft}
                      maxLength={500}
                      rows={3}
                      placeholder={step.placeholder}
                      onChange={(event) => setDraft(event.target.value)}
                    />
                  ) : (
                    <input
                      id={`${titleId}-text`}
                      data-autofocus
                      value={draft}
                      maxLength={60}
                      autoComplete="given-name"
                      placeholder={step.placeholder}
                      onChange={(event) => setDraft(event.target.value)}
                    />
                  )}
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
                      <Phone size={16} aria-hidden="true" /> {studioContact.phone}
                    </a>
                    <a
                      className={s.ghost}
                      href={mailLink('Geez Squad enquiry', message)}
                      aria-label={`Email ${studioContact.email}`}
                    >
                      <Mail size={16} aria-hidden="true" /> Email
                    </a>
                  </div>
                </div>
              )}
              {answers.intent && (
                <div className={s.navRow}>
                  <button type="button" className={s.link} onClick={back}>
                    <ArrowLeft size={14} aria-hidden="true" /> Back
                  </button>
                  <button
                    type="button"
                    className={s.link}
                    onClick={() => {
                      setAnswers({ ...preset, intent: undefined });
                      setStepIndex(0);
                    }}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> Start over
                  </button>
                </div>
              )}
            </footer>
          </div>
        </div>
      )}
    </AssistantContext.Provider>
  );
}
