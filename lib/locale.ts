// Server-only: the page's language. An /en address is always English (header set
// by the middleware); elsewhere the cr_lang cookie decides (Arabic by default).
import { cookies, headers } from 'next/headers';
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from '@/lib/i18n';
import { LOCALE_HEADER } from '@/lib/seo';

export async function getLocale(): Promise<Locale> {
  const fromAddress = (await headers()).get(LOCALE_HEADER);
  if (isLocale(fromAddress)) return fromAddress;
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
