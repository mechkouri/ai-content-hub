/** Which search engines and AI assistants a robots.txt shuts out of the whole site. */

const READERS: [string, string][] = [
  ['Google', 'googlebot'],
  ['Bing', 'bingbot'],
  ['ChatGPT', 'oai-searchbot'],
  ['Perplexity', 'perplexitybot'],
  ['Claude', 'claude-searchbot'],
];

export function blockedBots(robots: string): string[] {
  const groups = new Map<string, { field: string; value: string }[]>();
  let agents: string[] = [];
  let ruled = false;
  for (const line of robots.split(/\r?\n/)) {
    const found = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!found) continue;
    const field = found[1].toLowerCase();
    const value = found[2].trim();
    if (field === 'user-agent') {
      // Names listed one after the other share the rules that follow.
      if (ruled) agents = [];
      ruled = false;
      agents.push(value.toLowerCase());
      continue;
    }
    ruled = true;
    for (const a of agents) groups.set(a, [...(groups.get(a) ?? []), { field, value }]);
  }
  return READERS.filter(([, bot]) => {
    const rules = groups.get(bot) ?? groups.get('*') ?? [];
    const has = (field: string) => rules.some((r) => r.field === field && r.value === '/');
    return has('disallow') && !has('allow');
  }).map(([name]) => name);
}
