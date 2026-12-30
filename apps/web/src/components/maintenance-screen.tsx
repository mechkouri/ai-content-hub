import { MAINTENANCE_TEXT } from '@/lib/maintenance';

/** A plain page with no scripts and no data, shown while the app is paused. */
export function MaintenanceScreen() {
  const langs = ['en', 'fr', 'ar'] as const;
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-8 p-6 text-center">
      {langs.map((l) => (
        <section key={l} lang={l} dir={l === 'ar' ? 'rtl' : 'ltr'} className="space-y-1">
          <h1 className="font-display text-2xl font-semibold">{MAINTENANCE_TEXT[l].title}</h1>
          <p className="text-sm text-muted">{MAINTENANCE_TEXT[l].body}</p>
        </section>
      ))}
    </main>
  );
}
