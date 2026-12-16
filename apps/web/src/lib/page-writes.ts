/** The parts of a failed page check that the app can write for the person. */
export function pageWrites(checks: { id: string; ok: boolean }[]) {
  const missing = (id: string) => checks.some((c) => c.id === id && !c.ok);
  const writes: ('heading' | 'title')[] = [];
  if (missing('h1')) writes.push('heading');
  // One suggestion covers both.
  if (missing('title') || missing('description')) writes.push('title');
  return writes;
}
