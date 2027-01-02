'use client';

import { CalendarDays, LayoutGrid, Menu, PenLine, Plus, Wand2, LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { activeMobileTab, MOBILE_TABS } from '@/lib/mobile-nav';
import { useT } from '@/lib/i18n';

const ICONS: Record<string, LucideIcon> = {
  '/dashboard': LayoutGrid,
  '/studio': PenLine,
  '/calendar': CalendarDays,
  '/design': Wand2,
};

/** Bottom navigation for phones: the main pages, a create button and the full menu. */
export function MobileNav({ pathname, onMenu }: { pathname: string; onMenu: () => void }) {
  const t = useT();
  const active = activeMobileTab(pathname);
  const item = (href: string, label: string, Icon: LucideIcon) => (
    <Link
      key={href}
      href={href}
      aria-current={active === href ? 'page' : undefined}
      className={`flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
        active === href ? 'text-brand-dark' : 'text-slate-500'
      }`}
    >
      <Icon size={21} strokeWidth={active === href ? 2.3 : 1.8} aria-hidden />
      <span className="max-w-full truncate px-1">{label}</span>
    </Link>
  );
  const [a, b, c, d] = MOBILE_TABS;
  return (
    <nav
      aria-label={t('nav.main')}
      className="fixed inset-x-0 bottom-0 z-30 flex items-center border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden print:hidden"
    >
      {item(a.href, t(a.label), ICONS[a.href])}
      {item(b.href, t(b.label), ICONS[b.href])}
      <Link
        href="/studio"
        aria-label={t('topbar.create')}
        className="-mt-5 flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand text-white shadow-glow active:scale-95"
      >
        <Plus size={26} aria-hidden />
      </Link>
      {item(c.href, t(c.label), ICONS[c.href])}
      {item(d.href, t(d.label), ICONS[d.href])}
      <button
        type="button"
        onClick={onMenu}
        aria-label={t('nav.openMenu')}
        className="flex min-h-[3.25rem] w-14 shrink-0 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-slate-500"
      >
        <Menu size={21} strokeWidth={1.8} aria-hidden />
        <span>{t('nav.more')}</span>
      </button>
    </nav>
  );
}
