// Public addresses per language, for search engines and shared links.
// Arabic keeps the plain addresses (/, /arenas/x); English has its own under
// /en (/en, /en/arenas/x). middleware.ts serves /en/... from the same pages.
//
// Pure module: safe to import from client components and the middleware.

import type { Locale } from '@/lib/i18n';

/** Request header the middleware sets so pages under /en render in English. */
export const LOCALE_HEADER = 'x-l3ib-locale';

const EN_PREFIX = '/en';

// Pages that exist in both languages at their own address. The rest (sign-in,
// profile, dashboard, API) have one address and follow the language cookie.
const LOCALIZED = /^\/(?:(?:arenas|city)\/[^/]+|join|terms|privacy)?$/;

function isLocalized(path: string): boolean {
  return LOCALIZED.test(path.split(/[?#]/)[0]);
}

/** The address of a page in one language: localePath('en', '/arenas/x') = '/en/arenas/x'. */
export function localePath(locale: Locale, path: string): string {
  if (locale !== 'en' || !isLocalized(path)) return path;
  return path.startsWith('/') && !/^\/(?:$|[?#])/.test(path) ? `${EN_PREFIX}${path}` : `${EN_PREFIX}${path.slice(1)}`;
}

/** hreflang map of a page. Visitors in any other language get Arabic. */
export function languageUrls(path: string, site = ''): Record<string, string> {
  return {
    ar: `${site}${path}`,
    en: `${site}${localePath('en', path)}`,
    'x-default': `${site}${path}`,
  };
}

/** `alternates` metadata: each language is its own canonical and points to the other. */
export function pageAlternates(locale: Locale, path: string): { canonical: string; languages: Record<string, string> } {
  return { canonical: localePath(locale, path), languages: languageUrls(path) };
}

export type LocaleRoute =
  /** Serve this page as it is. */
  | { kind: 'pass' }
  /** An /en address: render `path` in English. */
  | { kind: 'english'; path: string }
  /** Send the visitor to `path`. */
  | { kind: 'redirect'; path: string };

/** What the middleware does with an address, given the visitor's saved language. */
export function localeRoute(path: string, savedLocale: string | undefined): LocaleRoute {
  if (path === EN_PREFIX || path.startsWith(`${EN_PREFIX}/`)) {
    // One leading slash only, whatever was typed after /en.
    const page = `/${path.slice(EN_PREFIX.length).replace(/^\/+/, '')}`;
    return isLocalized(page) ? { kind: 'english', path: page } : { kind: 'redirect', path: page };
  }
  // A visitor who chose English gets the English address (crawlers send no cookie).
  if (savedLocale === 'en' && isLocalized(path)) return { kind: 'redirect', path: localePath('en', path) };
  return { kind: 'pass' };
}
