import Link from 'next/link';
import { ArrowDownToLine, Footprints, Moon, Flame } from 'lucide-react';
import { PublicShell } from '@/components/landing/public-shell';
import { latestAndroid, repository } from '@/lib/companion-release';
import s from './page.module.css';
export const metadata = {
  title: 'Phone companion · Geez Squad',
  description: 'Bring steps, sleep and active energy into your private Geez Squad dashboard.',
};
export default async function Companion() {
  const apk = await latestAndroid();
  return (
    <PublicShell path="/companion" now={new Date()}>
      <article className={s.layout}>
        <section>
          <strong className={s.label}>Geez Squad / Android</strong>
          <h1>
            Your week
            <br />
            <em>in motion.</em>
          </h1>
          <p>
            Bring the last seven days from Health Connect into your dashboard. Review your totals
            before anything leaves your phone.
          </p>
          <div className={s.metrics}>
            <span>
              <Footprints />
              Steps
            </span>
            <span>
              <Moon />
              Sleep
            </span>
            <span>
              <Flame />
              Active kcal
            </span>
          </div>
          {apk ? (
            <>
              <a className={s.download} href={apk.url}>
                <ArrowDownToLine size={19} />
                Download Android APK · {apk.size} MB
              </a>
              <a href={apk.notes}>{apk.tag} · Release notes and checksum</a>
            </>
          ) : (
            <>
              <p>We can’t confirm a published Android build right now.</p>
              <a className={s.download} href={repository + '/releases'}>
                Check GitHub releases
              </a>
            </>
          )}
        </section>
        <section className={s.steps}>
          <h2>From phone to dashboard</h2>
          <ol>
            <li>
              <strong>Install the companion</strong>
              <p>
                Use an Android phone with Health Connect. Open the signed Geez-Squad.apk from our
                GitHub release. If Android asks, allow installation for this download and turn that
                permission off afterwards.
              </p>
            </li>
            <li>
              <strong>Choose what to read</strong>
              <p>
                Grant only the permissions you want. Read the last seven days, check the preview and
                save the JSON file in a private location.
              </p>
            </li>
            <li>
              <strong>Import your file</strong>
              <p>
                Sign in as a member. Open Phone activity → Manage activity, select your file and
                choose Save privately. Delete the file from your phone when you’re done.
              </p>
            </li>
            <li>
              <strong>Share on your terms</strong>
              <p>
                Only share with the coach shown on screen. Stop sharing or delete imported records
                at any time. New imports start private.
              </p>
            </li>
          </ol>
          <Link href="/app?view=dashboard">Open my dashboard →</Link>
          <p>
            Using an iPhone? The Android APK won’t run on iOS. You can still record a daily check-in
            in your browser.
          </p>
        </section>
      </article>
    </PublicShell>
  );
}
