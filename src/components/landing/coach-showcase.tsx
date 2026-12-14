'use client';
/**
 * Meet the squad leaders. A founder spotlight, then the whole roster as photo cards in the
 * studio's own style (dark portrait, name in condensed caps, bio revealed on hover or focus).
 * Built for 20+ coaches: specialty filters, a snap carousel on phones, "show all" on larger
 * screens, a scrolling wall of faces, and a profile dialog with a "Train with" button that
 * opens the assistant.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowUpRight, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import type { CoachProfile } from '@/lib/landing-content';
import { AssistantButton } from '@/components/assistant/assistant';
import { InstagramGlyph } from './social-icons';
import s from './landing.module.css';

const DESKTOP_LIMIT = 8;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('');
const firstName = (name: string) => name.split(/\s+/)[0] ?? name;
/** Short name for the face wall; mockups keep their number ("Coach 05"). */
const shortName = (coach: CoachProfile) =>
  coach.sample ? coach.name.replace(/^Squad coach /, 'Coach ') : firstName(coach.name);

function Portrait({
  coach,
  sizes,
  priority = false,
}: {
  coach: CoachProfile;
  sizes: string;
  priority?: boolean;
}) {
  if (!coach.photo)
    return (
      <span className={s.portraitFallback} aria-hidden="true">
        <span>{initials(coach.name)}</span>
        <i />
      </span>
    );
  // Uploaded photos come from the API and the mockup portrait is an SVG; bundled raster
  // photos are optimised by next/image.
  const uploaded = coach.photo.startsWith('/api/') || coach.photo.endsWith('.svg');
  return (
    <Image
      src={coach.photo}
      alt={`${coach.name}, ${coach.title}`}
      fill
      sizes={sizes}
      priority={priority}
      unoptimized={uploaded}
      className={s.portraitImage}
    />
  );
}

function CoachDialog({ coach, onClose }: { coach: CoachProfile; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  // The coach card that opened the dialog; focus goes back to it on close.
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    opener.current = previous;
    panel.current?.querySelector<HTMLElement>('button')?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'Tab') {
        const items = Array.from(
          panel.current?.querySelectorAll<HTMLElement>('button, a[href]') ?? [],
        );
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
    return () => {
      window.removeEventListener('keydown', handle);
      previous?.focus?.();
    };
  }, [onClose]);
  return (
    <div className={s.dialogLayer}>
      <button
        type="button"
        className={s.dialogBackdrop}
        aria-label="Close profile"
        tabIndex={-1}
        onClick={onClose}
      />
      <div
        ref={panel}
        className={s.coachDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <button type="button" className={s.dialogClose} aria-label="Close" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
        <div className={s.coachDialogPhoto}>
          <Portrait coach={coach} sizes="(max-width: 760px) 100vw, 420px" />
        </div>
        <div className={s.coachDialogCopy}>
          <span className={s.kicker}>{coach.title}</span>
          <h3 id={titleId}>{coach.name}</h3>
          <p>{coach.bio}</p>
          {coach.stats.length > 0 && (
            <dl className={s.coachStats}>
              {coach.stats.map((stat) => (
                <div key={stat.label}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                </div>
              ))}
            </dl>
          )}
          {coach.specialties.length > 0 && (
            <ul className={s.chips} aria-label="Specialties">
              {coach.specialties.map((tag) => (
                <li key={tag}>{tag}</li>
              ))}
            </ul>
          )}
          <div className={s.coachDialogActions}>
            {/* The profile closes first: the assistant makes the page behind it inert, so a
                dialog left open would sit there unusable, with a dead Close button. */}
            <AssistantButton
              className={s.ctaPrimary}
              preset={{ intent: 'demo', coach: coach.name }}
              onBeforeOpen={() => {
                onClose();
                return opener.current;
              }}
            >
              Train with {firstName(coach.name)} <ArrowUpRight size={17} aria-hidden="true" />
            </AssistantButton>
            {coach.instagram && (
              <a
                className={s.ctaGhost}
                href={`https://www.instagram.com/${coach.instagram}/`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <InstagramGlyph /> @{coach.instagram}
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function specialtyFilters(coaches: CoachProfile[]) {
  const counts = new Map<string, number>();
  for (const coach of coaches)
    for (const tag of new Set([coach.focus, ...coach.specialties].filter(Boolean) as string[]))
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6)
    .map(([tag]) => tag);
}

export function CoachShowcase({
  coaches,
  directory = false,
}: {
  coaches: CoachProfile[];
  /** The /coaches page: every coach in a searchable grid, no spotlight. */
  directory?: boolean;
}) {
  const spotlight = coaches.find((coach) => coach.featured) ?? coaches[0];
  const filters = useMemo(() => specialtyFilters(coaches), [coaches]);
  const [query, setQuery] = useState('');
  const roster = useMemo(() => {
    const words = query.trim().toLowerCase();
    if (!words) return coaches;
    return coaches.filter((coach) =>
      [coach.name, coach.title, coach.focus ?? '', ...coach.specialties]
        .join(' ')
        .toLowerCase()
        .includes(words),
    );
  }, [coaches, query]);
  const [filter, setFilter] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(directory);
  const [open, setOpen] = useState<CoachProfile | null>(null);
  const closeDialog = useCallback(() => setOpen(null), []);
  const track = useRef<HTMLUListElement>(null);
  const [page, setPage] = useState(0);
  const visible = filter
    ? roster.filter(
        (coach) =>
          coach.focus === filter ||
          coach.specialties.some((tag) => tag.toLowerCase() === filter.toLowerCase()),
      )
    : roster;
  const limited = showAll ? visible : visible.slice(0, DESKTOP_LIMIT);

  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const update = () => {
      const card = node.querySelector('li');
      const width = card ? card.getBoundingClientRect().width + 14 : node.clientWidth;
      setPage(Math.round(node.scrollLeft / Math.max(1, width)));
    };
    node.addEventListener('scroll', update, { passive: true });
    return () => node.removeEventListener('scroll', update);
  }, [filter, showAll]);

  const scrollBy = (direction: number) => {
    const node = track.current;
    const card = node?.querySelector('li');
    if (!node || !card) return;
    node.scrollBy({
      left: direction * (card.getBoundingClientRect().width + 14),
      behavior: 'smooth',
    });
  };

  if (!spotlight) return null;
  return (
    <div className={s.squad}>
      {!directory && (
        <article className={s.spotlight}>
          <div className={s.spotlightPhoto}>
            <Portrait coach={spotlight} sizes="(max-width: 760px) 92vw, 40vw" priority />
            <span className={s.spotlightBadge}>{spotlight.title}</span>
          </div>
          <div className={s.spotlightCopy}>
            <span className={s.kicker}>Meet the founder</span>
            <h3>{spotlight.name}</h3>
            <p>{spotlight.bio}</p>
            {spotlight.stats.length > 0 && (
              <dl className={s.coachStats}>
                {spotlight.stats.map((stat) => (
                  <div key={stat.label}>
                    <dt>{stat.label}</dt>
                    <dd>{stat.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className={s.coachDialogActions}>
              <AssistantButton
                className={s.ctaPrimary}
                preset={{ intent: 'demo', coach: spotlight.name }}
              >
                Train with {firstName(spotlight.name)} <ArrowUpRight size={17} aria-hidden="true" />
              </AssistantButton>
              {spotlight.instagram && (
                <a
                  className={s.ctaGhost}
                  href={`https://www.instagram.com/${spotlight.instagram}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <InstagramGlyph /> @{spotlight.instagram}
                </a>
              )}
            </div>
          </div>
        </article>
      )}

      <div className={s.rosterHead}>
        <h3>
          {directory ? 'Coach directory' : 'The roster'} <span>{coaches.length}</span>
        </h3>
        {directory && (
          <label className={s.coachSearch}>
            <Search size={16} aria-hidden="true" />
            <span className={s.visuallyHidden}>Search coaches</span>
            <input
              type="search"
              value={query}
              placeholder="Search by name or specialty"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
        {coaches.length >= 8 && filters.length > 1 && (
          <div className={s.filterRow} role="group" aria-label="Filter coaches by specialty">
            <button
              type="button"
              aria-pressed={filter === null}
              className={s.filterChip}
              onClick={() => setFilter(null)}
            >
              All
            </button>
            {filters.map((tag) => (
              <button
                key={tag}
                type="button"
                aria-pressed={filter === tag}
                className={s.filterChip}
                onClick={() => setFilter(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
        {!directory && (
          <div className={s.carouselNav}>
            <button type="button" aria-label="Previous coaches" onClick={() => scrollBy(-1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Next coaches" onClick={() => scrollBy(1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <ul
        className={`${s.roster} ${showAll ? s.rosterAll : ''}`}
        ref={track}
        aria-label="Geez Squad coaches"
      >
        {limited.map((coach, index) => (
          <li key={coach.id} style={{ '--i': index } as React.CSSProperties}>
            <button
              type="button"
              className={s.coachCard}
              onClick={() => setOpen(coach)}
              aria-label={`${coach.name}, ${coach.title}. Open profile`}
            >
              <span className={s.coachCardPhoto}>
                <Portrait
                  coach={coach}
                  priority={directory && index < 2}
                  sizes={
                    directory ? '(max-width: 760px) 45vw, 270px' : '(max-width: 760px) 72vw, 24vw'
                  }
                />
              </span>
              <span className={s.coachCardShade} aria-hidden="true" />
              <span className={s.coachCardText}>
                <strong>{coach.name}</strong>
                <small>{coach.title}</small>
                <span className={s.coachCardBio}>{coach.bio}</span>
              </span>
              {coach.sample && <span className={s.sampleTag}>Sample</span>}
            </button>
          </li>
        ))}
      </ul>
      {directory && !visible.length && (
        <p className={s.directoryEmpty}>No coach matches “{query}”. Try another specialty.</p>
      )}
      {!directory && (
        <p className={s.carouselCount} aria-hidden="true">
          {String(Math.min(page + 1, limited.length)).padStart(2, '0')} /{' '}
          {String(limited.length).padStart(2, '0')}
        </p>
      )}
      {!directory && visible.length > DESKTOP_LIMIT && (
        <div className={s.rosterMore}>
          <button
            type="button"
            className={s.ctaGhost}
            aria-expanded={showAll}
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll ? 'Show fewer coaches' : `Show all ${visible.length} coaches`}
          </button>
          <Link className={s.ctaGhost} href="/coaches">
            Open the coach directory <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      )}

      {!directory && roster.length >= 6 && (
        <div className={s.faceWall} aria-hidden="true">
          <div className={s.faceTrack}>
            {[...roster, ...roster].map((coach, index) => (
              <span key={`${coach.id}-${index}`} className={s.face}>
                <span className={s.faceImage}>
                  <Portrait coach={coach} sizes="56px" />
                </span>
                {shortName(coach)}
              </span>
            ))}
          </div>
        </div>
      )}
      {open && <CoachDialog coach={open} onClose={closeDialog} />}
    </div>
  );
}
