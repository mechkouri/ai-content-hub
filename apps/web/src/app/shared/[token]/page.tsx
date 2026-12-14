import type { Metadata } from 'next';
import { SharedArticle } from '@/components/studio/shared-article';

// A shared draft must never show up in search results, or pass its address to other websites.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  return <SharedArticle token={(await params).token} />;
}
