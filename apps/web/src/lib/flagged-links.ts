/** The flagged web addresses, each with what a browser needs to open it. */
export function flaggedLinks(warnings: { type: string; value: string }[]) {
  return warnings
    .filter((w) => w.type === 'url' && /^(https?:\/\/|www\.)/i.test(w.value))
    .map((w) => ({
      value: w.value,
      href: /^www\./i.test(w.value) ? `https://${w.value}` : w.value,
    }));
}
