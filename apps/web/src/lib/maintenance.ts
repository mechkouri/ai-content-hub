/**
 * Maintenance mode. Set NEXT_PUBLIC_MAINTENANCE=1 in the hosting settings and redeploy to show a "back soon" page
 * instead of the app; remove it and redeploy to bring the app back. Nothing is deleted.
 */
export const isMaintenance = (value: string | undefined): boolean =>
  ['1', 'true', 'on', 'yes'].includes((value ?? '').trim().toLowerCase());

export const MAINTENANCE_TEXT = {
  en: {
    title: 'We’ll be back soon',
    body: 'AI Content Hub is paused for a short while. Your work is safe. Please come back later.',
  },
  fr: {
    title: 'Nous revenons bientôt',
    body: 'AI Content Hub est en pause pour un court moment. Votre travail est en sécurité. Merci de revenir plus tard.',
  },
  ar: {
    title: 'سنعود قريبًا',
    body: 'منصة AI Content Hub متوقفة مؤقتًا لفترة قصيرة. عملك في أمان. يرجى العودة لاحقًا.',
  },
} as const;
