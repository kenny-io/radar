import { shortHash } from '../plan';

const WEEK = 7 * 864e5;
const X_EPOCH = 1288834974657;
const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

function linkedinHost(host: string) {
  if (host === 'linkedin.com' || host === 'www.linkedin.com') return true;
  const country = /^([a-z]{2})\.linkedin\.com$/.exec(host)?.[1];
  return !!country && country !== 'zz' && !!regions.of(country.toUpperCase());
}

/** Only direct public post permalinks from search results. Use the timestamp embedded in the post ID,
 * never the search index date. Aliases share a key, while id retains the existing search hash format. */
export function verifiedPost(plat: 'x' | 'linkedin', link: string, now = Date.now()) {
  if (typeof link !== 'string' || !Number.isFinite(now) || /[\s\\\x00-\x1f\x7f]/.test(link)) return null;
  // Inspect the raw authority and path first. URL parsing silently strips :443 and resolves dot segments.
  const parts = /^https:\/\/([a-z0-9.]+)(\/[^?#]*?)(?:[?#].*)?$/i.exec(link);
  if (!parts) return null;
  const host = parts[1].toLowerCase(), path = parts[2].replace(/\/$/, '');
  let postId: string, url: string, who = '';
  if (plat === 'x') {
    if (!/^(?:(?:www|mobile)\.)?(?:x|twitter)\.com$/.test(host)) return null;
    const match = /^\/([a-z0-9_]{1,15})\/status\/([1-9]\d{18})$/i.exec(path);
    if (!match || /^(home|intent|search|settings|explore|login|logout|notifications|messages|share|compose)$/i.test(match[1])) return null;
    postId = match[2];
    if (match[1].toLowerCase() !== 'i') who = '@' + match[1];
    url = `https://x.com/${match[1]}/status/${postId}`;
  } else {
    if (!linkedinHost(host)) return null;
    let slug: string;
    try { slug = decodeURIComponent(path); } catch { return null; }
    const match = /^\/posts\/[\p{L}\p{N}][\p{L}\p{N}\p{M}_-]*[-_](?:activity|ugcPost|share)-([1-9]\d{18})(?:-[a-z0-9_-]*)?$/iu.exec(slug)
      || /^\/feed\/update\/urn:li:activity:([1-9]\d{18})$/.exec(slug);
    if (!match || /%2f/i.test(path)) return null;
    postId = match[1];
    url = new URL('https://www.linkedin.com' + path).href;
  }

  const time = Number(BigInt(postId) >> 22n) + (plat === 'x' ? X_EPOCH : 0);
  if (time < now - WEEK || time > now) return null;
  const normalized = url.replace(/^https:\/\/(?:www\.)?/, '').toLowerCase();
  return {
    url, id: `${plat}:s${shortHash(normalized)}`, postedAt: new Date(time).toISOString(),
    who, key: `${plat}:${postId}`,
  };
}
