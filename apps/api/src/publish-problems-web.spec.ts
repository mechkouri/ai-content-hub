/* eslint-disable @typescript-eslint/no-require-imports -- pure web helper, tested here */
interface Channel {
  id: string;
  name: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  lastError: string | null;
}
interface Job {
  id: string;
  contentId: string;
  channelId: string;
  status: 'QUEUED' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED' | 'CANCELLED';
  lastError: string | null;
  payload: { title?: string } | null;
}
interface Problem {
  key: string;
  kind: 'channel' | 'job';
  href: string;
  title: string;
  detail: string | null;
}
const problemsLib = require('../../web/src/lib/publish-problems') as {
  publishProblems: (
    channels: Channel[],
    jobs: Job[],
    titleOf: (contentId: string) => string | undefined,
  ) => Problem[];
};

const channel = (id: string, over: Partial<Channel> = {}): Channel => ({
  id,
  name: `Channel ${id}`,
  status: 'CONNECTED',
  lastError: null,
  ...over,
});
const job = (id: string, over: Partial<Job> = {}): Job => ({
  id,
  contentId: `content-${id}`,
  channelId: 'a',
  status: 'PUBLISHED',
  lastError: null,
  payload: null,
  ...over,
});
const titleOf = (id: string) => (id === 'content-1' ? 'Open day article' : undefined);

describe('what needs attention in publishing', () => {
  it('has nothing to show when everything works', () => {
    const list = problemsLib.publishProblems(
      [channel('a'), channel('b', { status: 'DISCONNECTED' })],
      [job('1'), job('2', { status: 'QUEUED' }), job('3', { status: 'CANCELLED' })],
      titleOf,
    );
    expect(list).toEqual([]); // a paused channel and a cancelled post were chosen, not problems
  });

  it('lists a channel that needs reconnecting, with the reason, and links to the channels page', () => {
    const [p] = problemsLib.publishProblems(
      [channel('a', { status: 'ERROR', lastError: 'The token has expired' })],
      [],
      titleOf,
    );
    expect(p).toEqual({
      key: 'channel-a',
      kind: 'channel',
      href: '/channels',
      title: 'Channel a',
      detail: 'The token has expired',
    });
  });

  it('lists a failed post with the article title, and links to that piece', () => {
    const [p] = problemsLib.publishProblems(
      [channel('a')],
      [job('1', { status: 'FAILED', lastError: 'Your site is not available right now (503).' })],
      titleOf,
    );
    expect(p).toMatchObject({
      key: 'job-1',
      kind: 'job',
      href: '/studio/content-1',
      title: 'Open day article',
      detail: 'Your site is not available right now (503).',
    });
  });

  it('falls back to the title saved with the post, then to nothing', () => {
    const list = problemsLib.publishProblems(
      [channel('a')],
      [
        job('2', { status: 'FAILED', payload: { title: 'Saved title' } }),
        job('3', { status: 'FAILED' }),
      ],
      titleOf,
    );
    expect(list.map((p) => p.title)).toEqual(['Saved title', '']);
    expect(list[1].detail).toBeNull();
  });

  it('does not repeat a failed post when its channel already needs reconnecting', () => {
    const list = problemsLib.publishProblems(
      [channel('a', { status: 'ERROR', lastError: 'expired' }), channel('b')],
      [
        job('1', { status: 'FAILED', channelId: 'a' }),
        job('2', { status: 'FAILED', channelId: 'b' }),
      ],
      titleOf,
    );
    expect(list.map((p) => p.key)).toEqual(['channel-a', 'job-2']); // channels first
  });
});
