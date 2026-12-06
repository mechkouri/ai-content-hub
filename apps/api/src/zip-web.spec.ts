import { crc32 } from 'zlib';

const lib = require('../../web/src/lib/zip') as {
  zipFiles: (files: { name: string; data: Uint8Array }[], when?: Date) => Uint8Array;
  zipName: (title: string) => string;
  slideEntryName: (position: number, total: number, filename: string, type: string) => string;
};

interface Entry {
  name: string;
  data: Buffer;
  crc: number;
  utf8: boolean;
}

/** Reads a zip the way an unzip tool does: through the list at the end of the file. */
function read(zip: Uint8Array): Entry[] {
  const b = Buffer.from(zip);
  const end = b.length - 22;
  expect(b.readUInt32LE(end)).toBe(0x06054b50);
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16);
  const out: Entry[] = [];
  for (let i = 0; i < count; i++) {
    expect(b.readUInt32LE(at)).toBe(0x02014b50);
    const flags = b.readUInt16LE(at + 8);
    expect(b.readUInt16LE(at + 10)).toBe(0); // stored, not compressed
    const crc = b.readUInt32LE(at + 16);
    const size = b.readUInt32LE(at + 24);
    const nameLength = b.readUInt16LE(at + 28);
    const local = b.readUInt32LE(at + 42);
    const name = b.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    expect(b.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    out.push({ name, data: b.subarray(start, start + size), crc, utf8: !!(flags & 0x800) });
    at += 46 + nameLength;
  }
  return out;
}

const bytes = (s: string) => new Uint8Array(Buffer.from(s));

describe('a zip file of the slides', () => {
  it('holds every file whole, in order, with the right checksum', () => {
    const big = new Uint8Array(200000).map((_, i) => (i * 31) % 251);
    const files = [
      { name: '01-slide.jpg', data: big },
      { name: '02-slide.jpg', data: bytes('second picture') },
    ];
    const got = read(lib.zipFiles(files));
    expect(got.map((e) => e.name)).toEqual(['01-slide.jpg', '02-slide.jpg']);
    expect(Buffer.compare(got[0].data, Buffer.from(big))).toBe(0);
    expect(got[1].data.toString()).toBe('second picture');
    expect(got[0].crc).toBe(crc32(Buffer.from(big)));
    expect(got[1].crc).toBe(crc32(Buffer.from('second picture')));
  });

  it('keeps accented and Arabic names readable', () => {
    const got = read(lib.zipFiles([{ name: '01-مراكش-é.jpg', data: bytes('x') }]));
    expect(got[0].name).toBe('01-مراكش-é.jpg');
    expect(got[0].utf8).toBe(true);
  });

  it('can be empty', () => {
    expect(read(lib.zipFiles([]))).toEqual([]);
  });

  it('never repeats a name inside the zip', () => {
    const got = read(
      lib.zipFiles([
        { name: 'a.jpg', data: bytes('1') },
        { name: 'a.jpg', data: bytes('2') },
      ]),
    );
    expect(new Set(got.map((e) => e.name)).size).toBe(2);
    expect(got[1].data.toString()).toBe('2');
  });
});

describe('names in the download', () => {
  it('numbers the slides so they sort in posting order', () => {
    expect(lib.slideEntryName(0, 5, 'slide-abcd1234-1-warm.jpg', 'image/jpeg')).toBe(
      '1-slide-abcd1234-1-warm.jpg',
    );
    expect(lib.slideEntryName(2, 12, 'holiday.png', 'image/png')).toBe('03-holiday.png');
    expect(lib.slideEntryName(0, 5, '../../etc/passwd', 'image/jpeg')).toBe('1-etc-passwd.jpg');
  });

  it('names the zip after the post, safely', () => {
    expect(lib.zipName('Said Mechkouri: développeur / Marrakech?')).toBe(
      'Said-Mechkouri-développeur-Marrakech-slides.zip',
    );
    expect(lib.zipName('   ')).toBe('instagram-slides.zip');
    expect(lib.zipName('x'.repeat(300)).length).toBeLessThanOrEqual(80);
  });
});
