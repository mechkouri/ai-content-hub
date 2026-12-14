import type { MembershipWithOrg } from './api';

export const ORG_CACHE_KEY = 'aich.orgs';

export const writeOrgCache = (user: string, list: MembershipWithOrg[]) =>
  JSON.stringify({ user, list });

/** The workspaces seen last time by this person, to show the app before the server answers. */
export function readOrgCache(raw: string | null, user: string): MembershipWithOrg[] | null {
  try {
    const saved = JSON.parse(raw ?? 'null') as { user?: unknown; list?: unknown } | null;
    if (!saved || saved.user !== user || !Array.isArray(saved.list) || !saved.list.length) {
      return null;
    }
    const list = saved.list as MembershipWithOrg[];
    return list.every((m) => m?.organizationId && m.organization?.name) ? list : null;
  } catch {
    return null;
  }
}
