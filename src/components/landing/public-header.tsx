'use client';

import { Suspense, useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
  Compass,
  Flame,
  Home,
  Menu,
  PlayCircle,
  ScanLine,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { GeezLogo } from '@/components/geez-logo';
import { ThemeToggle } from './moment';
import { TrialButton } from './trial';
import m from './public-menu.module.css';

type RouteItem = {
  href: string;
  label: string;
  detail: string;
  icon: LucideIcon;
  match: (pathname: string, view: string | null) => boolean;
};

const PRIMARY_ROUTES: RouteItem[] = [
  {
    href: '/',
    label: 'Home',
    detail: 'Trial, quest & studio overview',
    icon: Home,
    match: (p) => p === '/',
  },
  {
    href: '/quests',
    label: 'Quests',
    detail: 'This month’s free coached challenge',
    icon: Flame,
    match: (p) => p === '/quests' || p.startsWith('/quests/'),
  },
  {
    href: '/explore',
    label: 'Explore',
    detail: 'Coaching, plans & Fitness Lab',
    icon: Compass,
    match: (p, view) => (p === '/explore' || p.startsWith('/explore/')) && view !== 'stories',
  },
  {
    href: '/explore?view=stories',
    label: 'Member stories',
    detail: 'Real results, reels & squad wins',
    icon: PlayCircle,
    match: (p, view) => p === '/explore' && view === 'stories',
  },
  {
    href: '/coaches',
    label: 'Coaches',
    detail: 'Search the squad by specialty',
    icon: Users,
    match: (p) => p === '/coaches' || p.startsWith('/coaches/'),
  },
  {
    href: '/scan',
    label: 'Scan',
    detail: '4-minute on-device fitness check',
    icon: ScanLine,
    match: (p) => p === '/scan' || p.startsWith('/scan/'),
  },
];

const PUBLIC_TOOLS = [
  { href: '/explore?view=lab', label: 'Fitness Lab' },
  { href: '/scan', label: 'Free fitness check' },
  { href: '/explore#programs', label: 'Programs' },
  { href: '/explore#plans', label: 'Plans' },
  { href: '/companion', label: 'Phone companion' },
  { href: '/explore#visit', label: 'Visit the studio' },
];

export type ExploreView = 'coaching' | 'stories' | 'lab';

/** Secondary view switcher on /explore so tools and stories stay one tap away on every screen. */
export function ExploreViewNav({ active }: { active: ExploreView }) {
  const items: { href: string; label: string; key: ExploreView | 'scan' | 'visit' }[] = [
    { href: '/explore', label: 'Coaching', key: 'coaching' },
    { href: '/explore?view=stories', label: 'Member stories', key: 'stories' },
    { href: '/explore?view=lab', label: 'Fitness Lab', key: 'lab' },
    { href: '/scan', label: 'Body scan', key: 'scan' },
    { href: '#visit', label: 'Visit', key: 'visit' },
  ];
  return (
    <nav className={m.subNav} aria-label="Explore sections">
      <div className={m.subNavInner}>
        {items.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className={m.subNavLink}
            aria-current={item.key === active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/**
 * Shared public navigation header for /, /quests, /explore, /coaches, /scan and /companion.
 * Desktop exposes all six primary routes inline; phones, tablets and short-landscape screens
 * use one accessible modal route chooser with direct links to every public tool.
 */
function DesktopNavLinks({ pathname, view }: { pathname: string; view: string | null }) {
  return (
    <nav className={m.desktopNav} aria-label="Main navigation">
      {PRIMARY_ROUTES.map((route) => {
        const active = route.match(pathname, view);
        return (
          <Link
            key={route.href}
            href={route.href}
            className={m.navLink}
            aria-current={active ? 'page' : undefined}
          >
            {route.label}
          </Link>
        );
      })}
    </nav>
  );
}

function DrawerRouteLinks({
  pathname,
  view,
  onNavigate,
}: {
  pathname: string;
  view: string | null;
  onNavigate: () => void;
}) {
  return (
    <nav aria-label="Public pages" className={m.routeList}>
      {PRIMARY_ROUTES.map((route) => {
        const Icon = route.icon;
        const active = route.match(pathname, view);
        return (
          <Link
            key={route.href}
            href={route.href}
            className={m.routeCard}
            aria-current={active ? 'page' : undefined}
            onClick={onNavigate}
          >
            <span className={m.routeIcon} aria-hidden="true">
              <Icon size={18} />
            </span>
            <span className={m.routeCopy}>
              <strong>{route.label}</strong>
              <small>{route.detail}</small>
            </span>
            <ArrowUpRight className={m.routeArrow} size={17} aria-hidden="true" />
          </Link>
        );
      })}
    </nav>
  );
}

function ActiveViewDesktopNav({ pathname }: { pathname: string }) {
  const view = useSearchParams().get('view');
  return <DesktopNavLinks pathname={pathname} view={view} />;
}

function ActiveViewDrawerNav({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate: () => void;
}) {
  const view = useSearchParams().get('view');
  return <DrawerRouteLinks pathname={pathname} view={view} onNavigate={onNavigate} />;
}

export function PublicHeader() {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trialHostRef = useRef<HTMLSpanElement>(null);
  const restoreFocusRef = useRef(true);

  const closeMenu = useCallback((restoreFocus = true) => {
    restoreFocusRef.current = restoreFocus;
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const opener = menuButtonRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (restoreFocusRef.current) {
        queueMicrotask(() => {
          if (opener?.isConnected) opener.focus({ preventScroll: true });
        });
      }
      restoreFocusRef.current = true;
    };
  }, [open]);

  function openTrialFromMenu() {
    closeMenu(true);
    window.requestAnimationFrame(() => {
      trialHostRef.current?.querySelector('button')?.click();
    });
  }

  return (
    <header className={m.header}>
      <div className={m.inner}>
        <Link className={m.brand} href="/" aria-label="Geez Squad home">
          <GeezLogo tone="light" size="md" variant="flags" label="" />
        </Link>

        <Suspense fallback={<DesktopNavLinks pathname={pathname} view={null} />}>
          <ActiveViewDesktopNav pathname={pathname} />
        </Suspense>

        <div className={m.actions}>
          <ThemeToggle />
          <Link className={m.loginLink} href="/login" aria-label="Member login">
            <span className={m.loginFull} aria-hidden="true">
              Member login
            </span>
            <span className={m.loginShort} aria-hidden="true">
              Login
            </span>
          </Link>
          <span ref={trialHostRef} className={m.trialHost}>
            <TrialButton className={m.trialButton}>Free trial</TrialButton>
          </span>
          <button
            ref={menuButtonRef}
            type="button"
            className={m.menuButton}
            aria-label="Open navigation menu"
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <Menu size={19} aria-hidden="true" />
            <span className={m.menuLabel}>Menu</span>
          </button>
        </div>
      </div>

      {open && (
        <dialog
          ref={dialogRef}
          className={m.drawer}
          aria-labelledby={titleId}
          onCancel={(event) => {
            event.preventDefault();
            closeMenu(true);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeMenu(true);
          }}
        >
          <div className={m.drawerSurface}>
            <div className={m.drawerHead}>
              <div className={m.drawerBrand}>
                <GeezLogo tone="light" size="sm" variant="flags" label="" />
                <h2 id={titleId} className={m.drawerTitle}>
                  Explore Geez Squad
                </h2>
              </div>
              <button
                type="button"
                className={m.closeButton}
                aria-label="Close navigation menu"
                onClick={() => closeMenu(true)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className={m.drawerBody}>
              <Suspense
                fallback={
                  <DrawerRouteLinks
                    pathname={pathname}
                    view={null}
                    onNavigate={() => closeMenu(false)}
                  />
                }
              >
                <ActiveViewDrawerNav pathname={pathname} onNavigate={() => closeMenu(false)} />
              </Suspense>

              <div className={m.toolsBlock}>
                <p className={m.groupLabel}>Public tools &amp; studio</p>
                <nav aria-label="Public tools and studio" className={m.toolsGrid}>
                  {PUBLIC_TOOLS.map((tool) => (
                    <Link
                      key={`${tool.href}-${tool.label}`}
                      href={tool.href}
                      className={m.toolPill}
                      onClick={() => closeMenu(false)}
                    >
                      {tool.label}
                    </Link>
                  ))}
                </nav>
              </div>
            </div>

            <div className={m.drawerFoot}>
              <button type="button" className={m.drawerTrial} onClick={openTrialFromMenu}>
                Free trial <ArrowUpRight size={17} aria-hidden="true" />
              </button>
              <Link href="/login" className={m.drawerLogin} onClick={() => closeMenu(false)}>
                Member login
              </Link>
              <p className={m.drawerNote}>
                Requesting a trial sends an enquiry. The studio confirms your time.
              </p>
            </div>
          </div>
        </dialog>
      )}
    </header>
  );
}
