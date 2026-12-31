'use client';

import { useRef, useState } from 'react';
import { CheckCircle2, Copy } from 'lucide-react';
import { useToast } from '@/components/primitives/toast';
import { buildQuestReferralUrl, questMonthWindow } from '@/lib/quest-participation';
import { Modal } from './ui';
import s from './quest-host.module.css';

const stages = ['Waiting', 'Observed', 'Tip given', 'Retry seen'] as const;
const actions = ['Mark observed', 'Mark tip given', 'Mark retry seen'] as const;
type Seat = { step: number; deferred: boolean };

// A temporary attention checklist, separate from attendance, exercise evidence and paid member records.
export function QuestHost() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [inviteStatus, setInviteStatus] = useState('');
  const [fallbackInviteUrl, setFallbackInviteUrl] = useState('');
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const finished = seats.filter((seat) => seat.step === 3).length;
  const waiting = seats.filter((seat) => seat.deferred).length;
  const next = seats.findIndex((seat) => !seat.deferred && seat.step < 3);
  const allComplete = seats.length > 0 && finished === seats.length && waiting === 0;
  const progressPct = seats.length ? Math.round((finished / seats.length) * 100) : 0;
  const update = (index: number, seat: Seat) =>
    setSeats((list) => list.map((item, i) => (i === index ? seat : item)));

  function close() {
    setConfirm(false);
    setInviteStatus('');
    setFallbackInviteUrl('');
    setOpen(false);
  }

  async function copyPublicInvite() {
    const month = questMonthWindow(new Date()).month;
    const url = buildQuestReferralUrl(window.location.origin, month);
    try {
      await navigator.clipboard.writeText(url);
      setFallbackInviteUrl('');
      setInviteStatus('Anonymous referral link copied (no guest details included).');
      toast.show('Public quest invite link copied.', 'success');
    } catch {
      setFallbackInviteUrl(url);
      setInviteStatus('Select and copy the anonymous quest link below.');
      queueMicrotask(() => {
        fallbackInputRef.current?.focus();
        fallbackInputRef.current?.select();
      });
    }
  }

  return (
    <>
      <button type="button" className={`button outline ${s.launch}`} onClick={() => setOpen(true)}>
        {seats.length ? 'Resume quest' : 'Coach a quest'}
      </button>
      {open && (
        <Modal title="Coach a quest" onClose={close} className={s.dialog}>
          <div className={s.content}>
            {confirm ? (
              <>
                <p>
                  Clear this group? The checklist cannot be recovered. Agree on a follow-up for any
                  guest still waiting.
                </p>
                <div className={s.confirmRow}>
                  <button
                    type="button"
                    className="button dark"
                    onClick={() => {
                      setSeats([]);
                      setConfirm(false);
                      setInviteStatus('');
                      setFallbackInviteUrl('');
                    }}
                  >
                    Clear checklist
                  </button>
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => setConfirm(false)}
                  >
                    Keep group
                  </button>
                </div>
              </>
            ) : !seats.length ? (
              <>
                <p>
                  Give each guest a number. Track one observation, one private tip and a retry for
                  each person.
                </p>
                <strong>How many guests are here?</strong>
                <div className={s.numbers}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      className="button outline"
                      key={n}
                      aria-label={n + ' ' + (n === 1 ? 'guest' : 'guests')}
                      onClick={() =>
                        setSeats(Array.from({ length: n }, () => ({ step: 0, deferred: false })))
                      }
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className={s.summary} data-complete={allComplete || undefined}>
                  <p role="status">
                    <strong className={s.summaryTitle}>
                      {allComplete && <CheckCircle2 size={16} aria-hidden="true" />}
                      {allComplete
                        ? seats.length === 1
                          ? 'Retry seen · group complete'
                          : `All ${seats.length} retries seen · group complete`
                        : `${finished} of ${seats.length} retries seen · ${waiting} deferred`}
                    </strong>
                    <span className={s.summaryNext}>
                      {next >= 0
                        ? `Next up • Guest ${next + 1}: ${actions[seats[next].step]}`
                        : waiting
                          ? 'Check back with deferred guests before finishing.'
                          : 'Agree on a return date with each interested guest.'}
                    </span>
                  </p>
                  <div
                    className={s.meter}
                    role="progressbar"
                    aria-label="Quest group retries seen"
                    aria-valuemin={0}
                    aria-valuemax={seats.length}
                    aria-valuenow={finished}
                  >
                    <span style={{ width: `${progressPct}%` }} />
                  </div>
                </div>
                <ul className={s.list}>
                  {seats.map(({ step, deferred }, i) => {
                    const isNext = i === next;
                    const isDone = !deferred && step === 3;
                    return (
                      <li
                        key={i}
                        data-next={isNext || undefined}
                        data-done={isDone || undefined}
                        data-deferred={deferred || undefined}
                      >
                        <div className={s.guestHead}>
                          <strong>Guest {i + 1}</strong>
                          <span className={s.badgeWrap}>
                            {isNext && <span className={s.nextChip}>Next</span>}
                            <span className={s.badge}>{deferred ? 'Deferred' : stages[step]}</span>
                          </span>
                        </div>
                        <div className={s.dots} aria-hidden="true">
                          {[1, 2, 3].map((stageNum) => (
                            <span
                              key={stageNum}
                              data-filled={(!deferred && step >= stageNum) || undefined}
                            />
                          ))}
                        </div>
                        <div role="group" aria-label={'Guest ' + (i + 1)}>
                          {deferred ? (
                            <button
                              type="button"
                              className="button outline"
                              onClick={() => update(i, { step, deferred: false })}
                            >
                              Resume
                            </button>
                          ) : (
                            <>
                              {step < 3 && (
                                <>
                                  <button
                                    type="button"
                                    className="button dark"
                                    onClick={() => update(i, { step: step + 1, deferred: false })}
                                  >
                                    {actions[step]}
                                  </button>
                                  <button
                                    type="button"
                                    className="button outline"
                                    onClick={() => update(i, { step, deferred: true })}
                                  >
                                    Defer
                                  </button>
                                </>
                              )}
                              {step > 0 && (
                                <button
                                  type="button"
                                  className="button outline"
                                  onClick={() => update(i, { step: step - 1, deferred: false })}
                                >
                                  Undo
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className={s.footerActions}>
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => void copyPublicInvite()}
                  >
                    <Copy size={15} aria-hidden="true" /> Copy public quest link
                  </button>
                  <button type="button" className="button outline" onClick={() => setConfirm(true)}>
                    End group
                  </button>
                </div>
                {inviteStatus && (
                  <p className={s.note} role="status">
                    {inviteStatus}
                  </p>
                )}
                {fallbackInviteUrl && (
                  <label className={s.note}>
                    Public quest invite link
                    <input
                      ref={fallbackInputRef}
                      className={s.inviteInput}
                      readOnly
                      value={fallbackInviteUrl}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                  </label>
                )}
              </>
            )}
            <p className={s.note}>
              Temporary checklist only. Closing this panel keeps your place. Leaving Logbook or
              reloading clears it. Record attendance and booked sessions separately.
            </p>
          </div>
        </Modal>
      )}
    </>
  );
}
