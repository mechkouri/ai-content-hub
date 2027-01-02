import { specSchema } from './design.controller';

const base = { x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1 };
const shape = (s: string) => ({
  ...base,
  id: 'a',
  type: 'shape',
  shape: s,
  fill: '#ff0000',
  radius: 0,
  stroke: null,
  strokeWidth: 0,
});
const doc = (els: unknown[]) => ({ format: 'square', background: '#ffffff', elements: els });

describe('template shapes and text shadow', () => {
  it.each(['triangle', 'diamond', 'star', 'arrow', 'heart'])('accepts a %s', (s) => {
    expect(specSchema.safeParse(doc([shape(s)])).success).toBe(true);
  });

  it('still rejects an unknown shape', () => {
    expect(specSchema.safeParse(doc([shape('blob')])).success).toBe(false);
  });

  it('accepts text with or without a shadow', () => {
    const text = {
      ...base,
      id: 't',
      type: 'text',
      text: 'Hi',
      font: 'heading',
      size: 40,
      bold: true,
      italic: false,
      uppercase: false,
      color: '#000000',
      align: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      box: null,
      boxRadius: 0,
      padding: 0,
    };
    expect(specSchema.safeParse(doc([text])).success).toBe(true);
    expect(specSchema.safeParse(doc([{ ...text, shadow: true }])).success).toBe(true);
    expect(specSchema.safeParse(doc([{ ...text, shadow: 'yes' }])).success).toBe(false);
  });
});
