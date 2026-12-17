'use client';

import { useState } from 'react';
import { describeError } from '@/lib/errors';

/** One button press at a time, with its error or its "done" message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function run(action: () => Promise<unknown>, message = '') {
    setBusy(true);
    setError('');
    setDone('');
    try {
      await action();
      setDone(message);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, done, run };
}
