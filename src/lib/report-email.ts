/**
 * Branded HTML emails for the coach's session report and the trainee's weekly report.
 * Same shell and palette as email-templates.ts (inline styles, table layout, escaped copy).
 * Exactly one link: the button into the app. The text part comes from the report's
 * plain-text summary.
 */
import { escapeHtml, emailFonts, emailPalette, type RenderedEmail } from './email-templates';
import { ISSUE_LABEL, type Weakness } from './corrective-plan';
import { exerciseDefinition, type ExerciseDefinition } from './exercise-library';
import {
  sessionReportText,
  weeklyReportText,
  type SessionReport,
  type WeeklyReport,
} from './session-report';
import type { Block } from './types';

const c = emailPalette;
const { sans, serif } = emailFonts;

type Stat = { value: string; label: string };

function statGrid(stats: Stat[]) {
  const cells = stats
    .map(
      (s) => `<td width="${Math.floor(100 / stats.length)}%" valign="top" style="padding:6px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:16px 14px;background:${c.subtle};border-radius:16px;">
<div style="font:800 26px/1.1 ${sans};color:${c.text1};letter-spacing:-0.6px;">${escapeHtml(s.value)}</div>
<div style="margin-top:6px;font:600 12px/1.3 ${sans};color:${c.text2};">${escapeHtml(s.label)}</div>
</td></tr></table></td>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 -6px;"><tr>${cells}</tr></table>`;
}

function section(title: string, body: string) {
  return `<tr><td class="gs-pad" style="padding:28px 44px 0;">
<div style="margin:0 0 12px;font:800 11px/1 ${sans};letter-spacing:1.4px;text-transform:uppercase;color:${c.text2};">${escapeHtml(title)}</div>
${body}
</td></tr>`;
}

function bulletList(items: string[], dot: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items
    .map(
      (
        item,
      ) => `<tr><td width="22" valign="top" style="padding:3px 0 8px;"><span style="display:inline-block;width:10px;height:10px;border-radius:999px;background:${dot};"></span></td>
<td valign="top" style="padding:0 0 8px;font:500 15px/1.5 ${sans};color:${c.text1};">${escapeHtml(item)}</td></tr>`,
    )
    .join('')}</table>`;
}

function weaknessRows(weaknesses: Weakness[]) {
  const shade = (severity: number) =>
    severity >= 3 ? '#fdecea' : severity === 2 ? '#fbefe6' : c.subtle;
  return weaknesses
    .map(
      (
        w,
      ) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px;"><tr><td style="padding:12px 14px;background:${shade(w.severity)};border-radius:14px;">
<div style="font:700 14px/1.3 ${sans};color:${c.text1};">${escapeHtml(w.name)} · ${escapeHtml(ISSUE_LABEL[w.issue])}</div>
<div style="margin-top:4px;font:400 13px/1.5 ${sans};color:${c.text2};">${escapeHtml(w.detail)}</div>
</td></tr></table>`,
    )
    .join('');
}

function planTable(blocks: Block[], custom: ExerciseDefinition[]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c.text1};border-radius:16px;">
${blocks
  .map((b, i) => {
    const def = exerciseDefinition(b.exercise, custom);
    const amount = def.targetUnit === 'seconds' ? `${b.reps}s` : `${b.reps} reps`;
    return `<tr><td style="padding:${i === 0 ? 16 : 8}px 16px ${i === blocks.length - 1 ? 16 : 8}px;font:600 14px/1.4 ${sans};color:${c.inverse};">${i + 1}. ${escapeHtml(def.name)}</td>
<td align="right" style="padding:${i === 0 ? 16 : 8}px 16px ${i === blocks.length - 1 ? 16 : 8}px;font:700 13px/1.4 ${sans};color:${c.accent};white-space:nowrap;">${b.sets} × ${escapeHtml(amount)}</td></tr>`;
  })
  .join('')}
</table>`;
}

function shell(input: {
  subject: string;
  preheader: string;
  eyebrow: string;
  heading: string;
  intro: string;
  score?: { value: number; grade: string };
  body: string;
  action: { label: string; url: string };
  reason: string;
  text: string;
}): RenderedEmail {
  const subject = input.subject.replace(/[\r\n]+/g, ' ').trim();
  const mark = (size: number, tile: string, letter: string, dot: string) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="${size}" height="${size}" align="center" valign="middle" style="width:${size}px;height:${size}px;background:${tile};border-radius:${Math.round(size / 3.6)}px;font:800 ${Math.round(size * 0.52)}px/${size}px ${sans};color:${letter};">G<span style="color:${dot};">.</span></td></tr></table>`;
  const scoreBadge = input.score
    ? `<td valign="middle" align="right" width="110"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="96" height="96" align="center" valign="middle" style="width:96px;height:96px;border-radius:999px;background:${c.accent};">
<div style="font:900 34px/1 ${sans};color:${c.onAccent};letter-spacing:-1px;">${input.score.value}</div>
<div style="margin-top:4px;font:800 10px/1 ${sans};letter-spacing:1px;text-transform:uppercase;color:${c.onAccent};">${escapeHtml(input.score.grade)}</div>
</td></tr></table></td>`
    : '';
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
<style>
@media (max-width: 520px) {
  .gs-pad { padding-left: 22px !important; padding-right: 22px !important; }
  .gs-hero { padding: 28px 22px 32px !important; }
  .gs-h1 { font-size: 30px !important; }
}
</style>
</head>
<body style="margin:0;padding:0;background:${c.app};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c.app};">
<tr><td align="center" style="padding:32px 12px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;">
<tr><td style="background:${c.card};border:1px solid ${c.border};border-radius:24px;box-shadow:0 2px 6px rgba(17,17,17,0.06),0 18px 48px rgba(17,17,17,0.10);">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="gs-hero" bgcolor="${c.text1}" style="background:${c.text1};background-image:radial-gradient(circle at 100% 0%,rgba(190,242,100,0.30) 0%,rgba(190,242,100,0) 55%);border-radius:24px 24px 0 0;padding:32px 44px 38px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" width="46">${mark(36, c.accent, c.text1, c.text1)}</td>
<td valign="middle" style="font:700 17px/1 ${sans};color:${c.inverse};letter-spacing:-0.3px;">Geez Squad</td>
<td valign="middle" align="right"><span style="display:inline-block;padding:7px 12px;border:1px solid rgba(190,242,100,0.45);border-radius:999px;font:700 10px/1 ${sans};letter-spacing:1.4px;text-transform:uppercase;color:${c.accent};">${escapeHtml(input.eyebrow)}</span></td>
</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:32px;"><tr>
<td valign="middle"><h1 class="gs-h1" style="margin:0;font:400 36px/1.1 ${serif};color:${c.inverse};letter-spacing:-0.6px;">${escapeHtml(input.heading)}</h1>
<p style="margin:12px 0 0;font:400 15px/1.55 ${sans};color:rgba(250,250,249,0.78);">${escapeHtml(input.intro)}</p></td>
${scoreBadge}
</tr></table>
</td></tr>
${input.body}
<tr><td class="gs-pad" style="padding:32px 44px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="${c.accent}" style="background:${c.accent};border:1px solid ${c.accentEdge};border-radius:14px;">
<a href="${escapeHtml(input.action.url)}" target="_blank" rel="noopener" style="display:block;padding:18px 24px;font:800 16px/1.2 ${sans};color:${c.onAccent};text-decoration:none;border-radius:14px;">${escapeHtml(input.action.label)}&nbsp;&rarr;</a>
</td></tr></table>
</td></tr>
<tr><td style="border-top:1px solid ${c.border};padding:18px 44px;border-radius:0 0 24px 24px;" class="gs-pad">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" width="32">${mark(22, c.text1, c.inverse, c.accent)}</td>
<td valign="middle" style="font:700 11px/1 ${sans};letter-spacing:1.4px;text-transform:uppercase;color:${c.text2};">Mobility first. Strength for life.</td>
</tr></table>
</td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:22px 28px 0;font:400 12px/1.6 ${sans};color:${c.text3};">${escapeHtml(input.reason)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return {
    subject,
    text: `${input.text}\n\n${input.action.label}: ${input.action.url}\n\n${input.reason}`,
    html,
  };
}

export function sessionReportEmail(
  report: SessionReport,
  options: { appUrl: string; note?: string; studioName?: string; custom?: ExerciseDefinition[] },
): RenderedEmail {
  const first = report.trainee.name.trim().split(/\s+/)[0] || 'there';
  const stats: Stat[] = [
    { value: `${report.activeMinutes}`, label: 'active minutes' },
    { value: `~${report.calories.kcal}`, label: 'kcal (estimate)' },
    {
      value:
        report.scores.form === null ? `${report.scores.completion}%` : `${report.scores.form}%`,
      label: report.scores.form === null ? 'of target done' : 'form estimate',
    },
  ];
  const progress = report.progress
    ? `${report.progress.amountDelta >= 0 ? '+' : ''}${report.progress.amountDelta} reps/seconds vs your previous session${report.progress.formDelta !== null ? `, form ${report.progress.formDelta >= 0 ? '+' : ''}${report.progress.formDelta} points` : ''}.`
    : '';
  const body = [
    `<tr><td class="gs-pad" style="padding:30px 44px 0;">${statGrid(stats)}
<p style="margin:16px 0 0;font:500 14px/1.6 ${sans};color:${c.text2};">${escapeHtml(`${report.totals.completedSets} of ${report.totals.sets} sets complete · ${report.totals.reps} reps${report.totals.holdSeconds ? ` · ${report.totals.holdSeconds}s of holds` : ''}. ${progress}`)}</p></td></tr>`,
    options.note
      ? section(
          `A note from coach ${report.coachName}`,
          `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:16px 18px;background:${c.accentSoft};border-left:4px solid ${c.accent};border-radius:12px;font:500 15px/1.6 ${sans};color:${c.text1};">${escapeHtml(options.note)}</td></tr></table>`,
        )
      : '',
    report.strengths.length
      ? section('What went great', bulletList(report.strengths, c.accent))
      : '',
    report.weaknesses.length ? section('What to work on', weaknessRows(report.weaknesses)) : '',
    section(
      report.corrective.title,
      `<p style="margin:0 0 12px;font:400 14px/1.55 ${sans};color:${c.text2};">${escapeHtml(report.corrective.summary)}</p>${planTable(report.corrective.blocks, options.custom ?? [])}`,
    ),
    `<tr><td class="gs-pad" style="padding:18px 44px 0;font:400 12px/1.6 ${sans};color:${c.text3};">Calories are an estimate from active time and ${report.calories.basis === 'check-in' ? 'your latest check-in bodyweight' : 'an average bodyweight'}. Form figures estimate visible movement from your camera and are not a medical assessment.</td></tr>`,
  ].join('\n');
  return shell({
    subject: `Your ${options.studioName ?? 'Geez Squad'} session report: ${report.scores.overall}/100`,
    preheader: `${report.headline} ${report.activeMinutes} active minutes, about ${report.calories.kcal} kcal.`,
    eyebrow: 'Session report',
    heading: `Great work, ${first}.`,
    intro: `${report.title} with coach ${report.coachName}. ${report.headline}`,
    score: { value: report.scores.overall, grade: report.grade },
    body,
    action: { label: 'Open my progress', url: `${options.appUrl}/app?view=weekly` },
    reason: `Your coach at ${options.studioName ?? 'Geez Squad'} sent you this report after your session.`,
    text: [
      options.note ? `Coach note: ${options.note}\n` : '',
      sessionReportText(report, options.studioName),
    ].join(''),
  });
}

export function weeklyReportEmail(
  report: WeeklyReport,
  options: { appUrl: string; studioName?: string; custom?: ExerciseDefinition[] },
): RenderedEmail {
  const first = report.trainee.name.trim().split(/\s+/)[0] || 'there';
  const w = report.thisWeek;
  const delta = (now: number, before: number) =>
    before ? ` (${now >= before ? '+' : ''}${now - before})` : '';
  const body = [
    `<tr><td class="gs-pad" style="padding:30px 44px 0;">${statGrid([
      { value: `${w.sessions}${delta(w.sessions, report.lastWeek.sessions)}`, label: 'sessions' },
      { value: `${w.activeMinutes}`, label: 'active minutes' },
      { value: `${report.consistency.streakDays}d`, label: 'current streak' },
    ])}
<p style="margin:16px 0 0;font:500 14px/1.6 ${sans};color:${c.text2};">${escapeHtml(`${w.sets} sets · ${w.reps} reps · about ${w.kcal} kcal (estimate)${w.form !== null ? ` · form ${w.form}%` : ''}.`)}</p></td></tr>`,
    report.improvements.length
      ? section('Improvements this week', bulletList(report.improvements, c.accent))
      : '',
    report.weaknesses.length ? section('Weak spots to fix', weaknessRows(report.weaknesses)) : '',
    section(
      report.corrective.title,
      `<p style="margin:0 0 12px;font:400 14px/1.55 ${sans};color:${c.text2};">${escapeHtml(report.corrective.summary)}</p>${planTable(report.corrective.blocks, options.custom ?? [])}`,
    ),
  ].join('\n');
  return shell({
    subject: `Your weekly progress at ${options.studioName ?? 'Geez Squad'}: ${w.sessions} session${w.sessions === 1 ? '' : 's'}`,
    preheader: report.headline,
    eyebrow: 'Weekly progress',
    heading: `Your week, ${first}.`,
    intro: `${report.weekStart} to ${report.weekEnd}. ${report.headline}`,
    body,
    action: { label: 'Start my corrective workout', url: `${options.appUrl}/app?view=weekly` },
    reason: `You get this weekly summary because you trained with ${options.studioName ?? 'Geez Squad'}.`,
    text: weeklyReportText(report, options.studioName),
  });
}
