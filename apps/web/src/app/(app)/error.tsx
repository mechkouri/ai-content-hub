'use client';

import { ProblemPage } from '@/components/problem-page';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <ProblemPage kind="error" retry={reset} />;
}
