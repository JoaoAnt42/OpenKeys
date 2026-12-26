const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);
const PATHS = new Set(['shorts', 'live', 'embed']);
const ID = /^[\w-]{11}$/;

export function videoId(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const [, first, second] = url.pathname.split('/');
  let id: string | null | undefined = null;
  if (url.hostname === 'youtu.be') id = first;
  else if (HOSTS.has(url.hostname)) {
    if (first === 'watch') id = url.searchParams.get('v');
    else if (PATHS.has(first)) id = second;
  }
  return id && ID.test(id) ? id : null;
}
