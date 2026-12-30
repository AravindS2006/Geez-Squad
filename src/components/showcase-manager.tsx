'use client';
/**
 * Administration → Showcase. Studio admins manage what the public home page shows: the
 * coach roster, monthly achievers, monthly challenges, every landing video (celebrity
 * sessions, member stories, squad life), the "Who we are" photos, written testimonials and
 * celebrity portraits. Photos
 * are resized in the browser before upload. Sections without entries fall back to the
 * built-in content, so the page is never empty.
 */
import { useCallback, useEffect, useId, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { fetchJson } from '@/lib/client';
import { landingVideos, KIND_LABEL } from '@/lib/landing-videos';
import { studioGallery } from '@/lib/landing-content';
import {
  LIBRARY_VIDEO_IDS,
  missingBuiltInCoaches,
  studioMonth,
  showcaseImageUrl,
  SHOWCASE_IMAGE_MAX_BYTES,
  type ShowcaseEntry,
  type ShowcaseKind,
} from '@/lib/showcase';
import { useToast } from './primitives/toast';
import { EmptyState, Modal, PageHeading } from './ui';
import s from './showcase-manager.module.css';

const SECTIONS: { kind: ShowcaseKind; label: string; single: string; text: string }[] = [
  {
    kind: 'coach',
    label: 'Coaches',
    single: 'coach',
    text: 'The roster on the home page, in this order. The first coach is the spotlight.',
  },
  {
    kind: 'achiever',
    label: 'Monthly achievers',
    single: 'achiever',
    text: 'The wall of fame shows this month’s achievers, or the most recent month you added.',
  },
  {
    kind: 'challenge',
    label: 'Challenges',
    single: 'challenge',
    text: 'Schedule a challenge for a month. One without a month runs whenever none is scheduled.',
  },
  {
    kind: 'video',
    label: 'Videos',
    single: 'video',
    text: 'Celebrity sessions, member stories and squad life. Once a rail has a video here, it replaces the built-in clips for that rail.',
  },
  {
    kind: 'gallery',
    label: 'Who we are photos',
    single: 'photo',
    text: 'The rotating photos beside “Who we are”. Once you add one, they replace the built-in photos.',
  },
  {
    kind: 'testimonial',
    label: 'Testimonials',
    single: 'testimonial',
    text: 'Written reviews from members, shown beside the member story videos. Add only real words, with the member’s permission.',
  },
  {
    kind: 'celebrity',
    label: 'Celebrities',
    single: 'celebrity',
    text: 'Portraits shown in the celebrity sessions band, with permission from each person.',
  },
];

const VIDEO_SECTION_LABEL: Record<string, string> = {
  star: 'Celebrity sessions',
  story: 'Member stories',
  challenge: 'Squad life · Challenge',
  award: 'Squad life · Award',
  squad: 'Squad life · Studio floor',
};
const GALLERY_SOURCE_LABEL: Record<string, string> = {
  studio: 'At the studio',
  instagram: 'Instagram',
  facebook: 'Facebook',
  google: 'Google',
  maps: 'Google Maps',
};

/** The picture a list row shows: an upload, or the built-in clip's poster or photo. */
function thumbFor(entry: Pick<ShowcaseEntry, 'kind' | 'imageId' | 'extra'>) {
  if (entry.imageId) return showcaseImageUrl(entry.imageId);
  if (entry.kind === 'video' && LIBRARY_VIDEO_IDS.has(entry.extra))
    return `/videos/${entry.extra}.webp`;
  if (entry.kind === 'gallery' && studioGallery.some((shot) => shot.src === entry.extra))
    return entry.extra;
  return null;
}

type Draft = {
  id?: string;
  kind: ShowcaseKind;
  name: string;
  role: string;
  body: string;
  metric: string;
  extra: string;
  tags: string;
  instagram: string;
  month: string;
  imageId: string | null;
  published: boolean;
};

const emptyDraft = (kind: ShowcaseKind): Draft => ({
  kind,
  name: '',
  role: '',
  body: '',
  metric: '',
  extra: '',
  tags: '',
  instagram: '',
  month: '',
  imageId: null,
  published: true,
});

const FIELDS: Record<
  ShowcaseKind,
  {
    name: string;
    role: string;
    body: string;
    metric?: string;
    extra?: string;
    tags?: string;
    instagram?: boolean;
    month?: string;
    photo: string;
    /** A fixed list for the role field instead of free text. */
    roleOptions?: Record<string, string>;
    bodyRows?: number;
  }
> = {
  coach: {
    name: 'Name',
    role: 'Role (for example Head coach)',
    body: 'Bio',
    metric: 'Experience (for example 9 years)',
    extra: 'Credentials (for example ACE · 10× Mr. Tamil Nadu)',
    tags: 'Specialties, separated by commas',
    instagram: true,
    photo: 'Portrait photo',
  },
  achiever: {
    name: 'Member’s name',
    role: 'Award (for example Achiever of the month)',
    body: 'What they achieved',
    metric: 'Headline number (for example 26 sessions)',
    month: 'Month',
    photo: 'Photo',
  },
  challenge: {
    name: 'Challenge title',
    role: 'Tagline',
    body: 'Description',
    metric: 'Goal (for example 1,000 squats this month)',
    extra: 'Daily target',
    tags: 'Drills, separated by commas',
    month: 'Month (leave empty to run any month)',
    photo: 'Poster photo',
  },
  video: {
    name: 'Title (for example Deepa Balu)',
    role: 'Shows in',
    roleOptions: VIDEO_SECTION_LABEL,
    body: 'Caption (for example Her transformation story)',
    metric: 'Length (for example 1:26)',
    photo: 'Cover photo (optional for studio clips)',
    bodyRows: 2,
  },
  gallery: {
    name: 'Caption (for example After the session)',
    role: 'Where it came from',
    roleOptions: GALLERY_SOURCE_LABEL,
    body: 'Describe the photo for screen readers',
    metric: 'Focus point, optional (for example 50% 30% keeps faces in frame)',
    photo: 'Photo',
    bodyRows: 2,
  },
  testimonial: {
    name: 'Member’s name',
    role: 'Where they train (for example Online · London)',
    body: 'What they said, in their words',
    metric: 'Headline result (for example −12 kg in 16 weeks)',
    extra: 'Program (for example Transformation)',
    instagram: true,
    photo: 'Photo (optional)',
  },
  celebrity: {
    name: 'Name',
    role: 'Known for (for example Actor)',
    body: 'Short note (optional)',
    instagram: true,
    photo: 'Portrait photo',
    bodyRows: 2,
  },
};

/** Downscale a photo to at most 1000 px on its longest side and encode it as WebP or JPEG. */
async function resizePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const [type, quality] of [
    ['image/webp', 0.84],
    ['image/jpeg', 0.84],
    ['image/jpeg', 0.7],
  ] as const) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    if (blob && blob.type === type && blob.size <= SHOWCASE_IMAGE_MAX_BYTES) return blob;
  }
  throw new Error('This photo is too large. Try a smaller one.');
}

async function uploadPhoto(file: Blob) {
  const blob = await resizePhoto(file);
  return fetchJson<{ id: string; url: string }>('/api/showcase/images', {
    method: 'POST',
    headers: { 'Content-Type': blob.type },
    body: blob,
  });
}

function command(body: unknown) {
  return fetchJson<{ ok: true; id: string }>('/api/showcase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function Editor({
  draft: initial,
  onClose,
  onSaved,
}: {
  draft: Draft;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [preview, setPreview] = useState<string | null>(
    initial.imageId ? showcaseImageUrl(initial.imageId) : null,
  );
  const fallbackThumb = thumbFor({ ...draft, imageId: null });
  const linked = draft.kind === 'video' && !LIBRARY_VIDEO_IDS.has(draft.extra);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = useId();
  const fields = FIELDS[draft.kind];
  const toast = useToast();
  const set =
    (key: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setDraft((current) => ({ ...current, [key]: event.target.value }));
  useEffect(
    () => () => {
      if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const image = await uploadPhoto(file);
      setPreview(URL.createObjectURL(file));
      setDraft((current) => ({ ...current, imageId: image.id }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be uploaded.');
    } finally {
      setBusy(false);
    }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await command({
        action: 'save',
        entry: {
          ...(draft.id ? { id: draft.id } : {}),
          kind: draft.kind,
          name: draft.name,
          role: draft.role,
          body: draft.body,
          metric: draft.metric,
          extra: draft.extra,
          tags: draft.tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean)
            .slice(0, 6),
          instagram: draft.instagram,
          month: draft.month,
          imageId: draft.imageId,
          published: draft.published,
        },
      });
      toast.show(
        draft.published ? 'Saved and live on the home page.' : 'Saved as a draft.',
        'success',
      );
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={draft.id ? 'Edit entry' : 'Add entry'} onClose={onClose} wide>
      <form className={s.editor} onSubmit={save}>
        <div className={s.photoField}>
          <span className={s.photoPreview} data-kind={draft.kind}>
            {preview || fallbackThumb ? (
              // eslint-disable-next-line @next/next/no-img-element -- local preview or API photo
              <img src={preview ?? fallbackThumb ?? ''} alt="" />
            ) : (
              <ImagePlus size={28} aria-hidden="true" />
            )}
          </span>
          <div>
            <strong>{fields.photo}</strong>
            <small>JPEG, PNG or WebP. Resized automatically.</small>
            <div className={s.photoActions}>
              <label className="button outline">
                <Upload size={16} aria-hidden="true" />
                {preview ? 'Replace photo' : 'Upload photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className={s.fileInput}
                  disabled={busy}
                  onChange={(event) => void choosePhoto(event.target.files?.[0])}
                />
              </label>
              {preview && (
                <button
                  type="button"
                  className="button outline"
                  onClick={() => {
                    setPreview(null);
                    setDraft((current) => ({ ...current, imageId: null }));
                  }}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
        <div className={s.grid}>
          <label>
            {fields.name}
            <input required maxLength={80} value={draft.name} onChange={set('name')} />
          </label>
          {fields.roleOptions ? (
            <label>
              {fields.role}
              <select
                required={draft.kind === 'video'}
                value={draft.role}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, role: event.target.value }))
                }
              >
                {draft.kind === 'video' && !draft.role && <option value="">Choose…</option>}
                {Object.entries(fields.roleOptions).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              {fields.role}
              <input maxLength={80} value={draft.role} onChange={set('role')} />
            </label>
          )}
          {draft.kind === 'video' && (
            <>
              <label>
                Video
                <select
                  value={linked ? '' : draft.extra}
                  onChange={(event) => {
                    const clip = landingVideos.find((video) => video.id === event.target.value);
                    setDraft((current) => ({
                      ...current,
                      extra: event.target.value,
                      ...(clip
                        ? {
                            name: current.name || clip.title,
                            body: current.body || clip.caption,
                            role: current.role || clip.kind,
                            metric:
                              current.metric ||
                              `${Math.floor(clip.seconds / 60)}:${String(clip.seconds % 60).padStart(2, '0')}`,
                            tags: clip.landscape ? 'landscape' : '',
                          }
                        : {}),
                    }));
                  }}
                >
                  <option value="">Link to a video file (paste below)</option>
                  {landingVideos.map((video) => (
                    <option key={video.id} value={video.id}>
                      Studio clip · {KIND_LABEL[video.kind]} · {video.title} ({video.caption})
                    </option>
                  ))}
                </select>
              </label>
              {linked && (
                <label>
                  Video link (https, MP4 or WebM)
                  <input
                    type="url"
                    required
                    maxLength={400}
                    inputMode="url"
                    placeholder="https://cdn.example.com/session.mp4"
                    value={draft.extra}
                    onChange={set('extra')}
                  />
                </label>
              )}
              <label className={`${s.publish} ${s.full}`}>
                <input
                  type="checkbox"
                  checked={draft.tags.includes('landscape')}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      tags: event.target.checked ? 'landscape' : '',
                    }))
                  }
                />
                <span>
                  <strong>Landscape video (16:9)</strong>
                  <small>Leave unticked for phone reels (9:16).</small>
                </span>
              </label>
            </>
          )}
          {fields.metric && (
            <label>
              {fields.metric}
              <input maxLength={60} value={draft.metric} onChange={set('metric')} />
            </label>
          )}
          {fields.extra && (
            <label>
              {fields.extra}
              <input maxLength={120} value={draft.extra} onChange={set('extra')} />
            </label>
          )}
          {fields.tags && (
            <label>
              {fields.tags}
              <input maxLength={240} value={draft.tags} onChange={set('tags')} />
            </label>
          )}
          {fields.instagram && (
            <label>
              Instagram handle
              <input
                maxLength={40}
                value={draft.instagram}
                onChange={set('instagram')}
                placeholder="geezsquad2.0"
              />
            </label>
          )}
          {fields.month && (
            <label>
              {fields.month}
              <input type="month" value={draft.month} onChange={set('month')} />
            </label>
          )}
          <label className={s.full}>
            {fields.body}
            <textarea
              rows={fields.bodyRows ?? 4}
              maxLength={600}
              required={draft.kind === 'testimonial'}
              value={draft.body}
              onChange={set('body')}
            />
          </label>
        </div>
        <label className={s.publish} htmlFor={`${id}-published`}>
          <input
            id={`${id}-published`}
            type="checkbox"
            checked={draft.published}
            onChange={(event) =>
              setDraft((current) => ({ ...current, published: event.target.checked }))
            }
          />
          <span>
            <strong>Show on the home page</strong>
            <small>Untick to keep it as a draft.</small>
          </span>
        </label>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        <div className={s.editorActions}>
          <button type="button" className="button outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button dark" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ShowcaseManager({ demo = false }: { demo?: boolean }) {
  const [entries, setEntries] = useState<ShowcaseEntry[] | null>(demo ? [] : null);
  const [kind, setKind] = useState<ShowcaseKind>('coach');
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const load = useCallback(async () => {
    if (demo) return;
    try {
      const data = await fetchJson<{ entries: ShowcaseEntry[] }>('/api/showcase');
      setEntries(data.entries);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The showcase could not be loaded.');
    }
  }, [demo]);
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);
  const section = SECTIONS.find((item) => item.kind === kind)!;
  const list = (entries ?? []).filter((entry) => entry.kind === kind);
  // Real built-in coaches with no Showcase entry yet (published or not).
  const missing = entries ? missingBuiltInCoaches(entries) : [];

  const canImport = (kind === 'video' || kind === 'gallery') && !demo && entries !== null;

  async function run(body: unknown, message: string) {
    setBusy(true);
    try {
      await command(body);
      toast.show(message, 'success');
      await load();
    } catch (e) {
      toast.show(e instanceof Error ? e.message : 'That did not work.', 'error');
    } finally {
      setBusy(false);
    }
  }

  /** Copies the built-in coaches (with their photos) so the admin can edit them. */
  async function importBuiltIn() {
    setBusy(true);
    const added: string[] = [];
    const withoutPhoto: string[] = [];
    const failed: string[] = [];
    try {
      // Real coaches the Showcase does not have yet; mockups are never copied. One coach
      // that fails does not stop the rest, and a photo that cannot be copied leaves the
      // coach in place to add a photo from Edit.
      for (const coach of missingBuiltInCoaches(entries ?? [])) {
        let imageId: string | null = null;
        if (coach.photo) {
          try {
            const response = await fetch(coach.photo);
            if (!response.ok) throw new Error('Photo unavailable');
            imageId = (await uploadPhoto(await response.blob())).id;
          } catch {
            withoutPhoto.push(coach.name);
          }
        }
        try {
          await command({
            action: 'save',
            entry: {
              kind: 'coach',
              name: coach.name,
              role: coach.title,
              body: coach.bio,
              metric: coach.stats[0]?.value ?? '',
              extra: coach.stats[1]?.value ?? '',
              tags: coach.specialties.slice(0, 6),
              instagram: coach.instagram ?? '',
              month: '',
              imageId,
              published: true,
            },
          });
          added.push(coach.name);
        } catch {
          failed.push(coach.name);
        }
      }
      const notes = [
        withoutPhoto.length && `Add a photo for ${withoutPhoto.join(', ')} from Edit.`,
        failed.length && `${failed.join(', ')} could not be added; try again in a minute.`,
      ].filter(Boolean);
      toast.show(
        `${added.length} coach${added.length === 1 ? '' : 'es'} added. ${notes.join(' ')}`.trim(),
        failed.length ? 'error' : 'success',
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={s.manager}>
      <PageHeading
        eyebrow="ADMINISTRATION"
        title="Showcase"
        text="Manage public photos, coaches, stories and monthly quests."
        action={
          <a className="button outline" href="/?preview=1" target="_blank" rel="noopener">
            <Eye size={16} aria-hidden="true" /> View home page
          </a>
        }
      />
      {demo && (
        <p className="inline-notice">
          The sample studio is read-only. In your studio, entries you add here replace the built-in
          content on the home page.
        </p>
      )}
      <div className={s.tabs} role="tablist" aria-label="Showcase sections">
        {SECTIONS.map((item) => {
          const count = (entries ?? []).filter((entry) => entry.kind === item.kind).length;
          return (
            <button
              key={item.kind}
              type="button"
              role="tab"
              aria-selected={kind === item.kind}
              className={s.tab}
              onClick={() => setKind(item.kind)}
            >
              {item.label}
              <span>{count}</span>
            </button>
          );
        })}
      </div>
      <section className={s.panel} role="tabpanel" aria-label={section.label}>
        <header className={s.panelHead}>
          <p>{section.text}</p>
          <div className={s.panelActions}>
            {kind === 'challenge' && (
              <>
                <a
                  className="button outline"
                  href="/quests?preview=1"
                  target="_blank"
                  rel="noopener"
                >
                  Preview quest
                </a>
                {!demo && (
                  <button
                    className="button outline"
                    type="button"
                    onClick={async () => {
                      const url = new URL('/quests', window.location.origin);
                      url.searchParams.set('from', 'instagram');
                      url.searchParams.set('month', studioMonth(new Date()));
                      try {
                        await navigator.clipboard.writeText(url.href);
                        toast.show('This month’s Instagram link copied.', 'success');
                      } catch {
                        window.prompt('Copy this month’s Instagram link', url.href);
                      }
                    }}
                  >
                    Copy this month’s Instagram link
                  </button>
                )}
              </>
            )}
            {kind === 'coach' && missing.length > 0 && !demo && (
              <button
                type="button"
                className="button outline"
                disabled={busy || entries === null}
                onClick={() => void importBuiltIn()}
              >
                <Sparkles size={16} aria-hidden="true" />{' '}
                {list.length
                  ? `Add ${missing.length} missing coach${missing.length === 1 ? '' : 'es'}`
                  : 'Start from current coaches'}
              </button>
            )}
            {canImport && list.length === 0 && (
              <button
                type="button"
                className="button outline"
                disabled={busy}
                onClick={() =>
                  void run(
                    { action: 'import', kind },
                    kind === 'video'
                      ? 'The current videos are now yours to edit, reorder or hide.'
                      : 'The current photos are now yours to edit, reorder or hide.',
                  )
                }
              >
                <Sparkles size={16} aria-hidden="true" /> Start from current{' '}
                {kind === 'video' ? 'videos' : 'photos'}
              </button>
            )}
            <button
              type="button"
              className="button dark"
              disabled={demo || entries === null}
              onClick={() =>
                setEditing({
                  ...emptyDraft(kind),
                  ...(kind === 'gallery' ? { role: 'studio' } : {}),
                })
              }
            >
              <Plus size={16} aria-hidden="true" /> Add {section.single}
            </button>
          </div>
        </header>
        {error && (
          <p className="inline-error" role="alert">
            {error}
          </p>
        )}
        {entries === null && !error && <p className={s.loading}>Loading the showcase…</p>}
        {entries !== null && !list.length && (
          <EmptyState
            title={`No ${section.label.toLowerCase()} yet`}
            text="Until you add one, the home page shows the built-in content for this section."
          />
        )}
        {list.length > 0 && (
          <ol className={s.list}>
            {list.map((entry, index) => (
              <li key={entry.id} className={s.item} data-draft={!entry.published || undefined}>
                <span className={s.thumb} data-kind={entry.kind}>
                  {thumbFor(entry) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- showcase API photo
                    <img src={thumbFor(entry) ?? ''} alt="" loading="lazy" />
                  ) : (
                    <span aria-hidden="true">{entry.name.slice(0, 1).toUpperCase()}</span>
                  )}
                </span>
                <div className={s.itemText}>
                  <strong>{entry.name}</strong>
                  <small>
                    {[
                      entry.kind === 'video'
                        ? VIDEO_SECTION_LABEL[entry.role]
                        : entry.kind === 'gallery'
                          ? GALLERY_SOURCE_LABEL[entry.role]
                          : entry.role,
                      entry.month,
                      entry.kind === 'gallery' ? '' : entry.metric,
                      entry.kind === 'video' && !LIBRARY_VIDEO_IDS.has(entry.extra)
                        ? 'Linked file'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No details yet'}
                  </small>
                  <span className={entry.published ? s.live : s.draft}>
                    {entry.published
                      ? index === 0 && kind === 'coach'
                        ? 'Spotlight'
                        : 'Live'
                      : 'Draft'}
                  </span>
                </div>
                <div className={s.itemActions}>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${entry.name} up`}
                    disabled={busy || index === 0}
                    onClick={() =>
                      void run({ action: 'move', id: entry.id, direction: 'up' }, 'Order updated.')
                    }
                  >
                    <ArrowUp size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${entry.name} down`}
                    disabled={busy || index === list.length - 1}
                    onClick={() =>
                      void run(
                        { action: 'move', id: entry.id, direction: 'down' },
                        'Order updated.',
                      )
                    }
                  >
                    <ArrowDown size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={entry.published ? `Hide ${entry.name}` : `Publish ${entry.name}`}
                    disabled={busy}
                    onClick={() =>
                      void run(
                        { action: 'publish', id: entry.id, published: !entry.published },
                        entry.published ? 'Hidden from the home page.' : 'Live on the home page.',
                      )
                    }
                  >
                    {entry.published ? (
                      <EyeOff size={17} aria-hidden="true" />
                    ) : (
                      <Eye size={17} aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Edit ${entry.name}`}
                    disabled={busy}
                    onClick={() =>
                      setEditing({
                        id: entry.id,
                        kind: entry.kind,
                        name: entry.name,
                        role: entry.role,
                        body: entry.body,
                        metric: entry.metric,
                        extra: entry.extra,
                        tags: entry.tags.join(', '),
                        instagram: entry.instagram,
                        month: entry.month,
                        imageId: entry.imageId,
                        published: entry.published,
                      })
                    }
                  >
                    <Pencil size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove ${entry.name}`}
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`Remove ${entry.name} from the showcase?`))
                        void run({ action: 'remove', id: entry.id }, 'Removed.');
                    }}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      {editing && (
        <Editor
          draft={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
