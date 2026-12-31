import Link from 'next/link';
import { ArrowDownToLine, Footprints, Moon, Flame, Smartphone } from 'lucide-react';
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
          <strong className={s.label}>Geez Squad / Android and iPhone</strong>
          <h1>
            Your week
            <br />
            <em>in motion.</em>
          </h1>
          <p>
            Sync daily totals from Android Health Connect or iPhone Apple Health with your
            permission, or enter a day manually.
          </p>
          <div className={s.metrics}>
            <span>
              <Footprints aria-hidden />
              Steps
            </span>
            <span>
              <Moon aria-hidden />
              Sleep
            </span>
            <span>
              <Flame aria-hidden />
              Active kcal
            </span>
          </div>
          {apk ? (
            <>
              <a className={s.download} href={apk.url}>
                <ArrowDownToLine size={19} aria-hidden />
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
          <div className={s.callout}>
            <strong>
              <Smartphone size={16} aria-hidden /> iPhone works today with Apple Shortcuts
            </strong>
            <p>
              No Apple Developer account or app install needed. Generate an upload-only key in your
              dashboard and run a daily personal automation that posts to{' '}
              <code>/api/health-sync</code>.
            </p>
            <Link href="/app?view=dashboard">Open dashboard to set up Shortcuts →</Link>
          </div>
        </section>
        <section className={s.steps}>
          <h2>From phone to dashboard</h2>
          <ol>
            <li>
              <strong>Android: install the companion</strong>
              <p>
                Use Health Connect with the signed Geez-Squad.apk from our GitHub release. If
                Android asks, allow installation for this download and turn that permission off
                afterwards.
              </p>
            </li>
            <li>
              <strong>Android: pair for automatic sync</strong>
              <p>
                In your member dashboard, open Phone activity → Manage activity, create a pairing
                code, and paste it into the companion app. Disconnect anytime.
              </p>
            </li>
            <li>
              <strong>iPhone: use Apple Shortcuts (available now)</strong>
              <p>
                Open Phone activity → Manage activity and create an{' '}
                <strong>iPhone Shortcut key</strong> (upload-only, valid for 90 days, never placed
                in a URL). In Apple <strong>Shortcuts</strong>, read Steps, Sleep, and Active Energy
                from Apple Health, then add <strong>Get Contents of URL</strong> (POST to your
                copied <code>/api/health-sync</code> endpoint with <code>Authorization</code> and{' '}
                <code>Content-Type: application/json</code> headers, cookies off) using the example
                JSON body. Schedule a daily Personal Automation set to{' '}
                <strong>Run Immediately</strong>.
              </p>
            </li>
            <li>
              <strong>Or enter a day manually</strong>
              <p>
                Anytime you prefer not to automate, open Phone activity → Manage activity →{' '}
                <strong>Enter a day manually</strong> (or import a JSON file) and save privately.
                Leave unknown metrics blank instead of typing 0.
              </p>
            </li>
            <li>
              <strong>Share on your terms</strong>
              <p>
                Uploaded and manual totals stay private until you share them with the coach shown on
                screen. Credentials expire after 90 days and can be revoked immediately with{' '}
                <strong>Disconnect phone</strong>.
              </p>
            </li>
          </ol>
          <Link href="/app?view=dashboard">Open my dashboard →</Link>
          <p>
            The native iOS HealthKit companion app remains available in source for later signing and
            App Store / TestFlight distribution. This page only distributes Android APK releases.
          </p>
        </section>
      </article>
    </PublicShell>
  );
}
