import { Logger } from '@nestjs/common';
import { Env, loadEnv } from '../config/env';

/** Removes a person's sign-in (their login), which lives with the identity provider and not in our database. */
export interface AccountRemover {
  /** False when this server has no way to remove logins, so nothing should be deleted. */
  available(): boolean;
  remove(userId: string): Promise<void>;
}

export const ACCOUNT_REMOVER = Symbol('ACCOUNT_REMOVER');

export function createAccountRemover(env: Env = loadEnv()): AccountRemover {
  const logger = new Logger('AccountRemover');
  const url = env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  return {
    available: () => Boolean(url && key),
    async remove(userId) {
      const res = await fetch(`${url}/auth/v1/admin/users/${userId}`, {
        method: 'DELETE',
        headers: { apikey: key!, Authorization: `Bearer ${key}` },
      });
      // 404: the login is already gone, which is what was wanted
      if (!res.ok && res.status !== 404) {
        logger.warn(`Removing a login failed with status ${res.status}`);
        throw new Error('The login could not be removed');
      }
    },
  };
}
