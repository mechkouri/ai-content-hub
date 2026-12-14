'use client';

import { useEffect, useState } from 'react';
import { useT } from '@/lib/i18n';
import { onSlow } from '@/lib/slow-requests';

export function WakingNote() {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => onSlow(setSlow), []);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 px-4">
      {slow && (
        <p className="mx-auto w-fit rounded-lg bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
          {t('app.waking')}
        </p>
      )}
    </div>
  );
}
