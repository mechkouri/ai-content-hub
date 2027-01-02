import type { MessageKey } from './i18n/messages';

/** The pages people open most on a phone. Everything else is in the menu. */
export const MOBILE_TABS: { href: string; label: MessageKey }[] = [
  { href: '/dashboard', label: 'nav.overview' },
  { href: '/studio', label: 'nav.studio' },
  { href: '/calendar', label: 'nav.calendar' },
  { href: '/design', label: 'nav.designStudio' },
];

/** The bottom-bar page that matches the address, or null when it is a page found only in the menu. */
export function activeMobileTab(pathname: string): string | null {
  return (
    MOBILE_TABS.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`))?.href ?? null
  );
}
