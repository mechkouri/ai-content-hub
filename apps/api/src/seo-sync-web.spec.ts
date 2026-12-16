export {};

const { syncSeo, saveSeo, localKey } = require('../../web/src/lib/seo-sync');

function device(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

function server() {
  const rows: Record<string, { value: string; at: string }> = {};
  let n = 0;
  return {
    rows,
    down: false,
    async list() {
      if (this.down) throw new Error('offline');
      return JSON.parse(JSON.stringify(rows));
    },
    async put(key: string, value: string) {
      if (this.down) throw new Error('offline');
      rows[key] = { value, at: `t${++n}` };
      return { at: rows[key].at };
    },
  };
}

const PLAN = localKey('o1', 'seoPlan');

describe('keeping SEO data on the account', () => {
  it('uses the same places in the browser as before', () => {
    expect(PLAN).toBe('aich.seoPlan.o1');
    expect(localKey('o1', 'siteReport')).toBe('aich.siteReport.o1');
    expect(localKey('o1', 'searches.bing.changed')).toBe('aich.searches.o1.bing.changed');
  });

  it('sends what a browser already had, and another browser receives it', async () => {
    const s = server();
    const first = device({ [PLAN]: '"one"' });
    expect(await syncSeo('o1', first, s)).toBe(false);
    expect(s.rows.seoPlan.value).toBe('"one"');
    const second = device();
    expect(await syncSeo('o1', second, s)).toBe(true);
    expect(second.getItem(PLAN)).toBe('"one"');
    expect(await syncSeo('o1', second, s)).toBe(false);
  });

  it('takes the newer copy from the account over an old one in the browser', async () => {
    const s = server();
    const a = device();
    const b = device({ [PLAN]: '"old"' });
    await saveSeo('o1', 'seoPlan', '"new"', a, s);
    expect(await syncSeo('o1', b, s)).toBe(true);
    expect(b.getItem(PLAN)).toBe('"new"');
  });

  it('keeps a change made offline and sends it later', async () => {
    const s = server();
    const a = device();
    await saveSeo('o1', 'seoPlan', '"one"', a, s);
    s.down = true;
    await saveSeo('o1', 'seoPlan', '"two"', a, s);
    expect(a.getItem(PLAN)).toBe('"two"');
    expect(await syncSeo('o1', a, s)).toBe(false);
    s.down = false;
    await syncSeo('o1', a, s);
    expect(s.rows.seoPlan.value).toBe('"two"');
    expect(a.getItem(PLAN)).toBe('"two"');
  });

  it('keeps the organizations apart', async () => {
    const s = server();
    const a = device({ 'aich.seoPlan.o2': '"other"' });
    await syncSeo('o1', a, s);
    expect(s.rows).toEqual({});
  });
});
