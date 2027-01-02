import { altFrom, manualPostContent, postLimit } from './manual-post';
import { facebookSchema, instagramSchema, linkedinSchema, titleOf } from './content-schemas';

describe('manual post from a design', () => {
  it.each([
    ['INSTAGRAM', instagramSchema],
    ['FACEBOOK', facebookSchema],
    ['LINKEDIN', linkedinSchema],
  ] as const)('%s content passes its own schema', (kind, schema) => {
    const content = manualPostContent(kind, 'Open day on 5 May\nCome and visit us');
    expect(schema.safeParse(content).success).toBe(true);
  });

  it('keeps the text as written and invents no call to action or hashtags', () => {
    const c = manualPostContent('LINKEDIN', '  Hello team  ') as { postText: string; cta: string };
    expect(c.postText).toBe('Hello team');
    expect(c.cta).toBe('');
    expect(manualPostContent('INSTAGRAM', 'Hi')).toMatchObject({ hashtags: [], carousel: [] });
  });

  it('cuts text to what the network accepts', () => {
    const long = 'a'.repeat(5000);
    const c = manualPostContent('INSTAGRAM', long) as { caption: string };
    expect(c.caption).toHaveLength(postLimit('INSTAGRAM'));
  });

  it('describes the picture from the given text, else the first line', () => {
    expect(altFrom('First line\nSecond', ' Poster ')).toBe('Poster');
    expect(altFrom('First line\nSecond')).toBe('First line');
    expect(altFrom('x'.repeat(300))).toHaveLength(200);
  });

  it('gives the post a title from its first line', () => {
    const c = manualPostContent('FACEBOOK', 'Big news\nmore');
    expect(titleOf('FACEBOOK', c)).toBe('Big news');
  });
});
