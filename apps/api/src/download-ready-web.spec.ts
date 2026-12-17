/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { readyPieces, readyZip } = require('../../web/src/lib/download-ready') as {
  readyPieces: <T extends Ready>(list: T[]) => T[];
  readyZip: (items: Packed[]) => Uint8Array;
};

interface Ready {
  approvalStatus: string;
  scheduledFor: string | null;
}

interface Packed {
  kind: string;
  title: string;
  scheduledFor: string | null;
  content: unknown;
}

/** The names and texts inside a stored zip, read from the list at its end. */
function opened(zip: Uint8Array): [string, Buffer][] {
  const b = Buffer.from(zip);
  const end = b.length - 22;
  let at = b.readUInt32LE(end + 16);
  return Array.from({ length: b.readUInt16LE(end + 10) }, () => {
    const size = b.readUInt32LE(at + 24);
    const nameLength = b.readUInt16LE(at + 28);
    const local = b.readUInt32LE(at + 42);
    const name = b.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    at += 46 + nameLength;
    return [name, b.subarray(start, start + size)];
  });
}

const post = (over: Partial<Packed> = {}): Packed => ({
  kind: 'LINKEDIN',
  title: 'Hygiene in the kitchen',
  scheduledFor: null,
  content: { postText: 'Wash hands.', cta: 'Read more', hashtags: ['#haccp'] },
  ...over,
});

describe('downloading everything that is ready', () => {
  it('takes only approved pieces, scheduled or not', () => {
    const list = [
      { approvalStatus: 'APPROVED', scheduledFor: null },
      { approvalStatus: 'APPROVED', scheduledFor: '2026-12-20T12:00:00.000Z' },
      { approvalStatus: 'IN_REVIEW', scheduledFor: null },
      { approvalStatus: 'DRAFT', scheduledFor: null },
    ];
    expect(readyPieces(list)).toEqual(list.slice(0, 2));
  });

  it('writes a post as text that is ready to paste, named by network and title', () => {
    const [[name, data]] = opened(readyZip([post()]));
    expect(name).toBe('linkedin-Hygiene-in-the-kitchen.txt');
    expect(data.toString('utf8')).toBe('Wash hands.\n\nRead more\n\n#haccp');
  });

  it('writes an article as a Word file and puts the date first when there is one', () => {
    const article = post({
      kind: 'ARTICLE',
      title: 'مطبخ نظيف',
      scheduledFor: '2026-12-20T12:00:00.000Z',
      content: { h1: 'مطبخ نظيف', introduction: 'نص', sections: [], conclusion: '', faq: [] },
    });
    const [[name, data]] = opened(readyZip([article]));
    expect(name).toBe('2026-12-20-article-مطبخ-نظيف.docx');
    expect(data.subarray(0, 2).toString()).toBe('PK');
  });

  it('keeps both files when two pieces share a title', () => {
    expect(opened(readyZip([post(), post()])).map(([name]) => name)).toEqual([
      'linkedin-Hygiene-in-the-kitchen.txt',
      'linkedin-Hygiene-in-the-kitchen-2.txt',
    ]);
  });
});
