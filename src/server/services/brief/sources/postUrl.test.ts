import { describe, expect, it } from 'vitest';
import { shortHash } from '../plan';
import { verifiedPost } from './postUrl';

const now = Date.parse('2026-12-15T20:45:00Z');
const postedAt = '2026-12-15T20:44:47.655Z';
// Both IDs encode the same instant with nonzero sequence bits, using different platform epochs.
const x = '2132939953397631282';
const li = '7538705642941385010';

describe('verified X posts', () => {
  it('maps Twitter aliases to the matching managed search ID and strips tracking', () => {
    const post = verifiedPost('x', `https://mobile.twitter.com/Dev_Tools/status/${x}/?s=20#reply`, now);
    expect(post).toEqual({
      url: `https://x.com/Dev_Tools/status/${x}`, id: 'x:s' + shortHash(`x.com/dev_tools/status/${x}`),
      key: 'x:' + x, who: '@Dev_Tools', postedAt,
    });
    expect(verifiedPost('x', `https://www.x.com/i/status/${x}`, now)).toMatchObject({ key: post!.key, who: '' });
  });

  it.each([
    'http://x.com/abc', 'https://news.x.com/abc', 'https://x.com.evil.org/abc', 'https://name:pass@x.com/abc',
    'https://x.com:443/abc', 'https://x.com:8000/abc', 'https://x.com/abc/../def', 'https://x.com/abc%2fdef',
    'https://x.com/@abc', 'https://x.com/a-b', 'https://x.com/', 'https://x.com/search',
    'https://x.com/abcdefghijklmnop', 'https://x.com/ab\nc', 'https://x.com/abc\\def',
  ])('drops unsafe or non-post prefixes %s', prefix => {
    expect(verifiedPost('x', prefix + '/status/' + x, now)).toBeNull();
  });

  it('does not treat a profile, a malformed ID or a link in a query as a post', () => {
    for (const path of ['abc', 'abc/status/1', 'abc/status/0' + x, 'abc/status/' + x + '/photo/1', 'search?q=/abc/status/' + x]) {
      expect(verifiedPost('x', 'https://x.com/' + path, now)).toBeNull();
    }
  });
});

describe('verified LinkedIn posts', () => {
  it.each(['activity', 'ugcPost', 'share'])('recognizes localized %s posts and groups feed aliases by numeric ID', kind => {
    const path = '/posts/dev-team_docs-as-code-' + kind + '-' + li + '-AbCd';
    const post = verifiedPost('linkedin', 'https://uk.linkedin.com' + path + '/?trk=share#comments', now);
    expect(post).toEqual({
      url: 'https://www.linkedin.com' + path, id: 'linkedin:s' + shortHash('linkedin.com' + path.toLowerCase()),
      key: 'linkedin:' + li, who: '', postedAt,
    });
    expect(verifiedPost('linkedin', 'https://linkedin.com/feed/update/urn:li:activity:' + li + '/', now))
      .toMatchObject({ key: post!.key, url: 'https://www.linkedin.com/feed/update/urn:li:activity:' + li });
  });

  it('accepts indexed slugs ending in a hyphen and URL-encoded names', () => {
    const encoded = verifiedPost('linkedin', `https://ae.linkedin.com/posts/andr%C3%A9_activity-${li}-`, now);
    expect(encoded).toMatchObject({ key: 'linkedin:' + li, postedAt });
    expect(verifiedPost('linkedin', `https://linkedin.com/posts/andré_activity-${li}-`, now)).toEqual(encoded);
  });

  it('rejects lookalike hosts, credentials, malformed paths, profiles, and non-post pages', () => {
    for (const host of ['xx.linkedin.com', 'zz.linkedin.com', 'blog.linkedin.com', 'foo.uk.linkedin.com', 'linkedin.com.net',
      'linkedin.com:443', 'user@www.linkedin.com', 'example.com', 'x.com']) {
      expect(verifiedPost('linkedin', `https://${host}/posts/name_activity-${li}`, now)).toBeNull();
    }
    for (const path of ['company/name', 'in/name', 'pulse/editorial', 'posts/name_article-' + li, 'posts/no-id',
      'posts/name_activity-' + li + '/another', 'posts/%ZZ_activity-' + li, 'posts/name_activity-1',
      'feed/update/urn:li:member:' + li, 'search?q=/posts/name_activity-' + li, 'in/../posts/name_activity-' + li]) {
      expect(verifiedPost('linkedin', 'https://linkedin.com/' + path, now)).toBeNull();
    }
  });
});

it.each([
  ['x', 'https://x.com/abc/status/', '2130403290117114162', '2130403290112919858', '2132940005180508466'],
  ['linkedin', 'https://linkedin.com/posts/name_activity-', '7536168979660867890', '7536168979656673586', '7538705694724262194'],
] as const)('uses a strict seven-day window on %s independent of the index timestamp', (plat, prefix, boundary, stale, future) => {
  expect(verifiedPost(plat, prefix + boundary, now)?.postedAt).toBe('2026-12-08T20:45:00.000Z');
  expect(verifiedPost(plat, prefix + stale + '?date=today', now)).toBeNull();
  expect(verifiedPost(plat, prefix + future, now)).toBeNull();
});
