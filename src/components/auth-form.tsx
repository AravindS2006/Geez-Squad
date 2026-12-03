'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import '@/app/auth.css';
import {
  ArrowUpRight,
  Eye,
  EyeOff,
  ArrowRight,
  CalendarCheck,
  ClipboardPen,
  Globe2,
  Gauge,
} from 'lucide-react';
import { authClient } from '@/lib/auth-client';
import { mailLink, phoneLink, studioContact } from '@/lib/contact';
import { GeezLogo } from './geez-logo';
import { InstallAppCard } from './install-app-card';
import { AssistantButton, AssistantProvider } from './assistant/assistant';
import { accountDestination, loginDestination } from '@/lib/login-destination';
export function AuthForm({
  testingMode,
  signupEnabled,
  passwordResetEnabled,
  verificationRequired = false,
}: {
  testingMode: boolean;
  signupEnabled: boolean;
  passwordResetEnabled: boolean;
  verificationRequired?: boolean;
}) {
  const params = useSearchParams();
  const token = params.get('token'),
    invite = params.get('invite');
  const destination = loginDestination(params.get('next'));
  const signedInDestination = accountDestination(params.get('next'), invite);
  const [mode, setMode] = useState(
      token && passwordResetEnabled
        ? 'reset'
        : verificationRequired || params.get('mode') === 'verify'
          ? 'verify'
          : params.get('mode') === 'signup' && signupEnabled
            ? 'signup'
            : 'login',
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [reference, setReference] = useState(''),
    [visible, setVisible] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    setReference('');
    const requestOptions = {
      onError: (ctx: { response: Response }) =>
        setReference(ctx.response.headers.get('X-Request-ID') || ''),
    };
    if ((mode === 'signup' && !signupEnabled) || (mode === 'forgot' && !passwordResetEnabled)) {
      setError('This account action is temporarily unavailable.');
      setBusy(false);
      return;
    }
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') || '')
        .trim()
        .toLowerCase(),
      password = String(form.get('password') || '');
    const callbackURL = invite
      ? `/login?invite=${encodeURIComponent(invite)}`
      : destination !== '/app'
        ? `/login?next=${encodeURIComponent(destination)}`
        : '/login';
    try {
      if (mode === 'verify') {
        if (!passwordResetEnabled)
          throw new Error('Email delivery is temporarily unavailable. Contact your studio.');
        const r = await authClient.sendVerificationEmail({ email, callbackURL }, requestOptions);
        if (r.error)
          throw new Error(
            r.error.status === 429
              ? 'Please wait a minute before requesting another email.'
              : 'Email could not be sent. Please retry shortly.',
          );
        setNotice(
          'If your account needs verification, a new link is on its way. Check your inbox and spam folder.',
        );
      } else if (mode === 'forgot') {
        const r = await authClient.requestPasswordReset(
          { email, redirectTo: callbackURL },
          requestOptions,
        );
        if (r.error)
          throw new Error(
            r.error.status === 429
              ? 'Please wait a minute before trying again.'
              : 'Email could not be sent. Please retry shortly.',
          );
        setNotice('If this email has an account, you will receive a password reset link.');
      } else if (mode === 'reset') {
        const r = await authClient.resetPassword(
          { newPassword: password, token: token || '' },
          requestOptions,
        );
        if (r.error)
          throw new Error(
            'This reset link is invalid or expired. Request a new link using Forgot password.',
          );
        setNotice('Your password is updated. Sign in to continue.');
        setMode('login');
      } else {
        const result =
          mode === 'signup'
            ? await authClient.signUp.email(
                {
                  email,
                  password,
                  name: String(form.get('name') || ''),
                  callbackURL,
                },
                requestOptions,
              )
            : await authClient.signIn.email(
                { email, password, callbackURL: signedInDestination },
                requestOptions,
              );
        if (result.error) {
          if (result.error.code === 'EMAIL_NOT_VERIFIED' && passwordResetEnabled) {
            setMode('verify');
            setNotice('Check your email for a verification link, then sign in again.');
            return;
          }
          throw new Error(
            result.error.status === 429
              ? 'Too many attempts. Please wait a minute.'
              : result.error.status >= 500
                ? 'Sign-in is temporarily unavailable. Please retry shortly.'
                : result.error.message,
          );
        }
        const session = await authClient.getSession();
        if (session.error)
          throw new Error('Your account could not be loaded. Please retry shortly.');
        if (!session.data) {
          if (mode === 'signup' && passwordResetEnabled) {
            setNotice(
              'Check your inbox to continue. If you already have an account, you can sign in instead.',
            );
            setMode('login');
          } else {
            throw new Error(
              'Your session could not be established. Allow cookies for this site, then sign in again.',
            );
          }
        } else window.location.href = signedInDestination;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not continue. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <AssistantProvider launcher={false}>
      <main className="auth-page auth-studio">
        <section className="auth-story">
          <span className="auth-rings" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <Link href="/" className="auth-logo" aria-label="Geez Squad home">
            <GeezLogo tone="light" size="md" animated label="" />
          </Link>
          <div className="auth-story-body">
            <span className="auth-kicker">Mobility &amp; strength studio · Chennai</span>
            <h2>
              Train. Track. <em>Transform.</em>
            </h2>
            <p>Your studio visits, coaching, live sessions and progress, in one place.</p>
            <ul className="auth-features">
              <li>
                <CalendarCheck size={18} aria-hidden="true" />
                Studio check-in and your attendance calendar
              </li>
              <li>
                <ClipboardPen size={18} aria-hidden="true" />
                Every floor session your coach logs
              </li>
              <li>
                <Gauge size={18} aria-hidden="true" />
                Your Geez mobility score, re-checked as you improve
              </li>
              <li>
                <Globe2 size={18} aria-hidden="true" />
                Live 1-on-1 coaching in your own time zone
              </li>
            </ul>
          </div>
          <div className="auth-story-foot">
            <AssistantButton className="auth-trial" preset={{ intent: 'demo' }}>
              New here? Book a free trial <ArrowUpRight size={16} aria-hidden="true" />
            </AssistantButton>
            <span>
              <a href={phoneLink()}>{studioContact.phone}</a> ·{' '}
              <a href={mailLink('Geez Squad account help')}>{studioContact.email}</a>
            </span>
          </div>
        </section>
        <section className="auth-content">
          <Link href="/demo" className="text-link auth-demo">
            Explore the sample studio <ArrowUpRight size={16} />
          </Link>
          <form onSubmit={submit} className="auth-form">
            <span className="eyebrow">GEEZ SQUAD / YOUR ACCOUNT</span>
            <h1>
              {mode === 'verify'
                ? 'Check your inbox.'
                : mode === 'signup'
                  ? 'Your stronger starts here.'
                  : mode === 'forgot'
                    ? 'A fresh start.'
                    : mode === 'reset'
                      ? 'Set your new password.'
                      : 'Welcome back.'}
            </h1>
            <p>
              {mode === 'verify'
                ? 'Confirm your email to keep your studio records private.'
                : mode === 'signup'
                  ? 'Use your personal email. Your coach can connect you to the studio after you sign up.'
                  : mode === 'login'
                    ? 'Your studio is ready when you are.'
                    : 'Let’s get you back to your studio.'}
            </p>
            {params.get('error') && (
              <p className="inline-error" role="alert">
                This email link is invalid or expired. Request a new verification or password reset
                link.
              </p>
            )}
            {testingMode && (
              <p className="inline-notice" role="status">
                Testing mode: email verification is off. Use your own email and save your password;
                email recovery is unavailable.
              </p>
            )}
            {mode === 'signup' && (
              <label>
                Your name
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete="name"
                  placeholder="Alex Morgan"
                />
              </label>
            )}
            {mode !== 'reset' && (
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                />
              </label>
            )}
            {mode !== 'forgot' && mode !== 'verify' && (
              <label>
                Password
                <div className="password-field">
                  <input
                    name="password"
                    type={visible ? 'text' : 'password'}
                    required
                    minLength={mode === 'login' ? 1 : 12}
                    maxLength={128}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder={mode === 'signup' ? 'At least 12 characters' : 'Your password'}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={visible ? 'Hide password' : 'Show password'}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
            )}
            {mode === 'login' && passwordResetEnabled && (
              <button
                type="button"
                className="text-link forgot"
                onClick={() => {
                  setMode('forgot');
                  setError('');
                }}
              >
                Forgot password?
              </button>
            )}
            {error && (
              <p className="inline-error" role="alert">
                {error}
              </p>
            )}
            {reference && (
              <button
                type="button"
                className="text-link auth-reference"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(reference);
                    setNotice('Support reference copied.');
                  } catch {
                    setNotice(`Support reference: ${reference}`);
                  }
                }}
              >
                Copy support reference
              </button>
            )}
            {notice && (
              <p className="inline-notice" role="status">
                {notice}
              </p>
            )}
            {mode === 'signup' && (
              <p className="microcopy">
                By creating an account you agree to the <Link href="/terms">Terms</Link> and{' '}
                <Link href="/privacy">Privacy</Link> guide.
              </p>
            )}
            <button className="button dark full" disabled={busy}>
              {busy
                ? 'Please wait…'
                : mode === 'verify'
                  ? 'Resend verification email'
                  : mode === 'signup'
                    ? 'Create account'
                    : mode === 'login'
                      ? 'Sign in'
                      : mode === 'forgot'
                        ? 'Send reset link'
                        : 'Update password'}
              <ArrowRight size={17} />
            </button>
            {!signupEnabled && (
              <p className="inline-notice" role="status">
                New account registration and password reset are temporarily unavailable. You can
                explore the sample studio above.
              </p>
            )}
            {mode === 'login' && passwordResetEnabled && (
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setMode('verify');
                  setError('');
                  setNotice('');
                }}
              >
                Need to verify your email?
              </button>
            )}
            {(signupEnabled || mode !== 'login') && (
              <p className="auth-switch">
                {mode === 'login' ? 'New to Geez Squad?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode(mode === 'login' ? 'signup' : 'login');
                    setError('');
                    setNotice('');
                  }}
                >
                  {mode === 'login' ? 'Create account' : 'Sign in'}
                </button>
              </p>
            )}
            <p className="microcopy">
              For adults 18+. Camera coaching supports general fitness; your coach remains in
              charge. <Link href="/privacy">Privacy & camera use</Link> ·{' '}
              <Link href="/terms">Terms</Link>
            </p>
          </form>
          <InstallAppCard />
        </section>
      </main>
    </AssistantProvider>
  );
}
