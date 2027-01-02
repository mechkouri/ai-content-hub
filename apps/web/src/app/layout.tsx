import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { MaintenanceScreen } from '@/components/maintenance-screen';
import { VoiceTyping } from '@/components/voice-typing';
import { AppProvider } from '@/lib/app-context';
import { LocaleProvider } from '@/lib/i18n';
import { LOCALE_BOOT_SCRIPT } from '@/lib/i18n/boot-script';
import { isMaintenance } from '@/lib/maintenance';
// Self-hosted fonts (no network access at build time): Plus Jakarta Sans for display, Inter for body,
// Geist for labels and metrics, and Cairo + Tajawal for Arabic (RTL). The CSS variables are in globals.css.
import '@fontsource/plus-jakarta-sans/latin-600.css';
import '@fontsource/plus-jakarta-sans/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/geist/latin-500.css';
import '@fontsource/geist/latin-600.css';
import '@fontsource/geist/latin-700.css';
import '@fontsource/cairo/arabic-600.css';
import '@fontsource/cairo/arabic-700.css';
import '@fontsource/tajawal/arabic-400.css';
import '@fontsource/tajawal/arabic-500.css';
import '@fontsource/tajawal/arabic-700.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Lumora', template: '%s · Lumora' },
  description: 'One input, a complete digital campaign.',
  applicationName: 'Lumora',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#2563EB',
};

// Read when the app is built: switching it needs the setting changed and a new deploy (see lib/maintenance.ts).
const PAUSED = isMaintenance(process.env.NEXT_PUBLIC_MAINTENANCE);

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The language and direction are set on <html> by a script before paint, and browser extensions often add
    // attributes to <head>, <script> and <body> before React loads, so React must not complain about those.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: LOCALE_BOOT_SCRIPT }} />
      </head>
      <body suppressHydrationWarning>
        {PAUSED ? (
          <MaintenanceScreen />
        ) : (
          <LocaleProvider>
            <AppProvider>{children}</AppProvider>
            <VoiceTyping />
          </LocaleProvider>
        )}
      </body>
    </html>
  );
}
