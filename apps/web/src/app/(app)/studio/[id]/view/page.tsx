'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Fragment, useEffect, useState } from 'react';
import { AuthImage } from '@/components/auth-image';
import { apiFetch, ArticleContent, ContentDetail } from '@/lib/api';
import { headingId, inlineTokens, tableOfContents, viewBlocks } from '@/lib/article-view';
import { chartOf } from '@/lib/table-chart';
import { useApp } from '@/lib/app-context';
import { describeError } from '@/lib/errors';
import { useI18n } from '@/lib/i18n';

const ARTICLE_LABELS: Record<string, { toc: string; faq: string }> = {
  en: { toc: 'Table of contents', faq: 'Frequently asked questions' },
  fr: { toc: 'Sommaire', faq: 'Questions fréquentes' },
  ar: { toc: 'المحتويات', faq: 'الأسئلة الشائعة' },
};

/** Bold, italic and links inside a line of text. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineTokens(text).map((tok, i) =>
        tok.type === 'b' ? (
          <strong key={i}>{tok.text}</strong>
        ) : tok.type === 'i' ? (
          <em key={i}>{tok.text}</em>
        ) : tok.type === 'a' ? (
          <a
            key={i}
            href={tok.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand underline"
          >
            {tok.text}
          </a>
        ) : (
          <Fragment key={i}>{tok.text}</Fragment>
        ),
      )}
    </>
  );
}

/** A text of the article: paragraphs, lists and pictures in order. */
function Body({ text, orgId }: { text: string; orgId: string }) {
  return (
    <>
      {viewBlocks(text).map((b, i) => {
        if (b.type === 'img') {
          return (
            <figure key={i} className="my-6">
              <AuthImage
                orgId={orgId}
                assetId={b.assetId}
                alt={b.alt}
                className="h-auto min-h-40 w-full rounded-xl bg-slate-100 object-cover"
              />
              {b.caption && (
                <figcaption className="mt-2 text-center text-xs text-muted">{b.caption}</figcaption>
              )}
            </figure>
          );
        }
        if (b.type === 'table') {
          const chart = chartOf(b.head, b.rows);
          return (
            <Fragment key={i}>
              <div className="my-6 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-slate-50 text-start">
                    <tr>
                      {b.head.map((h, n) => (
                        <th
                          key={n}
                          className="border-b border-slate-200 px-4 py-2.5 text-start font-semibold"
                        >
                          <Inline text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((row, r) => (
                      <tr key={r} className="odd:bg-white even:bg-slate-50/60">
                        {row.map((cell, n) => (
                          <td key={n} className="border-t border-slate-100 px-4 py-2.5 align-top">
                            <Inline text={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {chart && (
                <figure className="my-6 rounded-xl border border-slate-200 p-4 text-sm">
                  <figcaption className="font-semibold">{chart.title}</figcaption>
                  {chart.bars.map((bar, n) => (
                    <div key={n} className="mt-3">
                      <div className="flex justify-between gap-3">
                        <span>{bar.name}</span>
                        <span className="font-semibold">{bar.value}</span>
                      </div>
                      <div className="mt-1 h-2.5 rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-brand [print-color-adjust:exact]"
                          style={{ width: `${bar.percent}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </figure>
              )}
            </Fragment>
          );
        }
        if (b.type === 'quote') {
          return (
            <blockquote
              key={i}
              className="my-5 whitespace-pre-line rounded-lg border-s-4 border-brand bg-brand/5 px-4 py-3 leading-7 text-slate-700"
            >
              <Inline text={b.text} />
            </blockquote>
          );
        }
        if (b.type === 'p') {
          return (
            <p key={i} className="my-4 whitespace-pre-line leading-8">
              <Inline text={b.text} />
            </p>
          );
        }
        const List = b.type === 'ul' ? 'ul' : 'ol';
        return (
          <List
            key={i}
            className={`my-4 space-y-1.5 ps-6 leading-8 ${b.type === 'ul' ? 'list-disc' : 'list-decimal'}`}
          >
            {b.items.map((item, n) => (
              <li key={n}>
                <Inline text={item} />
              </li>
            ))}
          </List>
        );
      })}
    </>
  );
}

/** The article as readers will see it: no editing tools, with its pictures. */
export default function FinalArticlePage() {
  const { id } = useParams<{ id: string }>();
  const { currentOrgId } = useApp();
  const { t } = useI18n();
  const [detail, setDetail] = useState<ContentDetail | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!currentOrgId) return;
    apiFetch<ContentDetail>(`/organizations/${currentOrgId}/content/${id}`)
      .then(setDetail)
      .catch((e) => setError(describeError(e)));
  }, [currentOrgId, id]);

  if (error) return <p className="text-sm text-danger-ink">{error}</p>;
  if (!detail || !currentOrgId) return <p className="text-sm text-muted">{t('common.loading')}</p>;
  if (detail.piece.kind !== 'ARTICLE')
    return <p className="text-sm text-muted">{t('view.empty')}</p>;

  const a = detail.piece.content as ArticleContent;
  const rtl = detail.piece.language === 'ar';
  const toc = tableOfContents(a);
  // Labels follow the article's language, not the language of the app around it.
  const labels = ARTICLE_LABELS[detail.piece.language] ?? ARTICLE_LABELS.en;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href={`/studio/${detail.piece.id}`} className="text-sm font-semibold text-brand">
          <span aria-hidden className="rtl:hidden">
            ←
          </span>
          <span aria-hidden className="hidden rtl:inline">
            →
          </span>{' '}
          {t('view.back')}
        </Link>
        <button type="button" className="btn-ghost" onClick={() => window.print()}>
          {t('view.print')}
        </button>
      </div>

      <article
        dir={rtl ? 'rtl' : 'ltr'}
        lang={detail.piece.language}
        className="card px-6 py-8 text-slate-800 sm:px-10"
      >
        <h1 className="font-display text-3xl font-bold leading-tight">{a.h1}</h1>
        {a.excerpt && <p className="mt-3 text-lg text-slate-500">{a.excerpt}</p>}
        <div className="mt-4">
          <Body text={a.introduction} orgId={currentOrgId} />
        </div>
        {toc.length >= 3 && (
          <nav aria-label={labels.toc} className="my-6 rounded-xl bg-slate-50 p-5">
            <h2 className="font-display text-lg font-semibold">{labels.toc}</h2>
            <ol className="mt-2 list-decimal space-y-1 ps-6 text-sm">
              {toc.map((e) => (
                <li key={e.id}>
                  <a href={`#${e.id}`} className="text-brand hover:underline">
                    {e.id === 'faq' ? labels.faq : e.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
        {a.sections.map((s, i) => (
          <section key={i}>
            <h2
              id={headingId(i)}
              className="mt-10 scroll-mt-20 font-display text-2xl font-semibold"
            >
              {s.heading}
            </h2>
            <Body text={s.body} orgId={currentOrgId} />
            {(s.subsections ?? []).map((sub, n) => (
              <div key={n}>
                <h3 className="mt-6 font-display text-xl font-semibold">{sub.heading}</h3>
                <Body text={sub.body} orgId={currentOrgId} />
              </div>
            ))}
          </section>
        ))}
        {a.conclusion && (
          <div className="mt-8">
            <Body text={a.conclusion} orgId={currentOrgId} />
          </div>
        )}
        {a.faq.length > 0 && (
          <section>
            <h2 id="faq" className="mt-10 scroll-mt-20 font-display text-2xl font-semibold">
              {labels.faq}
            </h2>
            {a.faq.map((f, i) => (
              <div key={i}>
                <h3 className="mt-5 font-display text-lg font-semibold">{f.question}</h3>
                <Body text={f.answer} orgId={currentOrgId} />
              </div>
            ))}
          </section>
        )}
      </article>
    </div>
  );
}
