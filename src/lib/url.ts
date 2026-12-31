export function withBase(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanPath = path.replace(/^\/+/, '');
  if (!cleanPath) return normalizedBase;
  // Canonical page URLs use a trailing slash (Astro build.format=directory); keep
  // static assets with a file extension and query/hash fragments untouched.
  const [, route = cleanPath, suffix = ''] = cleanPath.match(/^([^?#]*)([?#].*)?$/) ?? [];
  const lastSegment = route.slice(route.lastIndexOf('/') + 1);
  const isAsset = /\.[a-zA-Z0-9]+$/.test(lastSegment);
  const normalizedRoute = route.endsWith('/') || isAsset ? route : `${route}/`;
  return `${normalizedBase}${normalizedRoute}${suffix}`;
}
