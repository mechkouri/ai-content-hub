'use client';

import Link from 'next/link';
import { useT } from '@/lib/i18n';

const TABS = [
  { href: '/settings', label: 'set.general' },
  { href: '/settings/organizations', label: 'set.yours' },
  { href: '/members', label: 'mem.title' },
  { href: '/settings/account', label: 'set.account' },
] as const;

export function SettingsTabs({ current }: { current: (typeof TABS)[number]['href'] }) {
  const t = useT();
  return (
    <nav className="flex flex-wrap gap-2" aria-label={t('nav.settings')}>
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.href === current ? 'page' : undefined}
          className={tab.href === current ? 'btn-primary btn-sm' : 'btn-ghost btn-sm'}
        >
          {t(tab.label)}
        </Link>
      ))}
    </nav>
  );
}
