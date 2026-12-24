import type { MetadataRoute } from 'next';
import { listedArenas } from '@/lib/cafes';
import { languageUrls, localePath } from '@/lib/seo';
import { indexingOn, requestHost, siteUrl } from '@/lib/site';

// Every public page in both languages: home, the arenas the site admin marked
// for Google, and the cities that have one.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!indexingOn(await requestHost())) return [];
  const site = siteUrl() ?? '';
  // No fallback on a database error: a failed sitemap is retried by Google,
  // while one without arenas would tell it that they are gone.
  const arenas = await listedArenas();
  const cities = [...new Set(arenas.map((a) => a.city))];
  const paths = ['/', ...cities.map((c) => `/city/${c}`), ...arenas.map((a) => `/arenas/${a.slug}`), '/join', '/terms', '/privacy'];
  // No lastmod: Cafe.updatedAt also moves with automatic jobs, and Google
  // ignores dates that turn out to be wrong.
  return paths.flatMap((path) =>
    (['ar', 'en'] as const).map((locale) => ({
      url: `${site}${localePath(locale, path)}`,
      alternates: { languages: languageUrls(path, site) },
    })),
  );
}
