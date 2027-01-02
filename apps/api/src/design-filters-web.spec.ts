/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
const { IMAGE_FILTERS, imageFilterCss, flipScale } =
  require('../../web/src/lib/design/filters') as {
    IMAGE_FILTERS: string[];
    imageFilterCss: (f: string | undefined) => string;
    flipScale: (x?: boolean, y?: boolean) => [number, number];
  };

describe('image filters', () => {
  it('has a css filter for every look', () => {
    for (const f of IMAGE_FILTERS) expect(imageFilterCss(f)).toEqual(expect.any(String));
    expect(imageFilterCss('grayscale')).toBe('grayscale(1)');
  });

  it('does nothing for none, missing or unknown looks', () => {
    expect(imageFilterCss('none')).toBe('none');
    expect(imageFilterCss(undefined)).toBe('none');
    expect(imageFilterCss('toString')).toBe('none');
    expect(imageFilterCss('evil(); x')).toBe('none');
  });

  it('mirrors only the flipped axes', () => {
    expect(flipScale()).toEqual([1, 1]);
    expect(flipScale(true)).toEqual([-1, 1]);
    expect(flipScale(false, true)).toEqual([1, -1]);
    expect(flipScale(true, true)).toEqual([-1, -1]);
  });
});
