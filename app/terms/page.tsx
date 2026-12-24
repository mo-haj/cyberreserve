import type { Metadata } from 'next';
import LegalPage from '@/components/LegalPage';
import { getCurrentUser } from '@/lib/auth/session';
import { termsDoc, supportContact } from '@/lib/legal';
import { getLocale } from '@/lib/locale';
import { pageAlternates } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return { title: termsDoc(locale, '').title, alternates: pageAlternates(locale, '/terms') };
}

export default async function Page() {
  const [locale, user] = await Promise.all([getLocale(), getCurrentUser()]);
  return <LegalPage locale={locale} user={user} path="/terms" doc={termsDoc(locale, supportContact())} />;
}
