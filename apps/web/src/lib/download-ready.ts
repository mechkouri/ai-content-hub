/** Everything approved, in one zip, for people who post by hand: articles as Word files, posts as text. */
import type { AnyContent, ArticleContent, ContentKind } from './api';
import { socialToText } from './content-text';
import { articleToDocx, docxName } from './docx';
import { stageOf } from './stages';
import { zipFiles } from './zip';

export interface PackedPiece {
  kind: ContentKind;
  title: string;
  scheduledFor: string | null;
  content: AnyContent;
}

export function readyPieces<T extends { approvalStatus: string; scheduledFor: string | null }>(
  list: T[],
): T[] {
  return list.filter((p) => ['ready', 'scheduled'].includes(stageOf(p)));
}

/** The planned day first, so the files sort in the order they are meant to go out. */
function entryName(p: PackedPiece): string {
  const day = p.scheduledFor ? `${new Date(p.scheduledFor).toLocaleDateString('en-CA')}-` : '';
  const name = `${day}${p.kind.toLowerCase()}-${docxName(p.title)}`;
  return p.kind === 'ARTICLE' ? name : name.replace(/\.docx$/, '.txt');
}

export function readyZip(items: PackedPiece[]): Uint8Array {
  return zipFiles(
    items.map((p) => ({
      name: entryName(p),
      data:
        p.kind === 'ARTICLE'
          ? articleToDocx(p.content as ArticleContent)
          : new TextEncoder().encode(socialToText(p.kind, p.content)),
    })),
  );
}
