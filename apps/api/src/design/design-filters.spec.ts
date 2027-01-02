import { specSchema } from './design.controller';

const image = (extra: Record<string, unknown>) => ({
  format: 'square',
  background: '#ffffff',
  elements: [
    {
      id: 'a1',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      rotation: 0,
      opacity: 1,
      type: 'image',
      assetId: '3f2b8a1e-1111-4222-8333-444455556666',
      fit: 'cover',
      radius: 0,
      ...extra,
    },
  ],
});

describe('design spec: flip and filter', () => {
  it('accepts a flipped picture with a filter', () => {
    expect(
      specSchema.safeParse(image({ flipX: true, flipY: false, filter: 'sepia' })).success,
    ).toBe(true);
  });
  it('still accepts old designs without them', () => {
    expect(specSchema.safeParse(image({})).success).toBe(true);
  });
  it('rejects an unknown filter', () => {
    expect(specSchema.safeParse(image({ filter: 'url(x)' })).success).toBe(false);
  });
});
