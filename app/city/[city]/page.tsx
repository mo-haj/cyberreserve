import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/JsonLd';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { getCurrentUser } from '@/lib/auth/session';
import { listCafes, listedArenas, type CafeSummary } from '@/lib/cafes';
import { cityByKey, cityName } from '@/lib/cities';
import { dictionary, pick, type Locale } from '@/lib/i18n';
import { getLocale } from '@/lib/locale';
import { localePath, pageAlternates } from '@/lib/seo';
import { indexingOn, requestHost, siteUrl } from '@/lib/site';

// One page per city ("gaming arenas in Damascus"), fully rendered on the server.
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ city: string }> };

const MAX_NAMES_IN_DESCRIPTION = 5;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { city } = await params;
  const locale = await getLocale();
  const t = dictionary(locale);
  if (!cityByKey(city)) return { title: t.notFound.title, robots: { index: false } };
  const path = `/city/${city}`;
  const listed = (await listedArenas()).filter((a) => a.city === city);
  const names = listed.slice(0, MAX_NAMES_IN_DESCRIPTION).map((a) => pick(locale, a.nameEn, a.nameAr));
  const title = t.city.title(cityName(city, locale));
  const description = t.city.description(cityName(city, locale), names.join(locale === 'ar' ? '، ' : ', '));
  // A city with no real arena yet is an empty page: usable, but not for search results.
  const indexed = listed.length > 0 && indexingOn(await requestHost());
  return {
    title,
    description,
    alternates: pageAlternates(locale, path),
    openGraph: { type: 'website', siteName: 'L3ib', title, description, url: localePath(locale, path) },
    ...(indexed ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function CityPage({ params }: Params) {
  const { city } = await params;
  if (!cityByKey(city)) notFound();
  const [locale, all, allListed, user] = await Promise.all([getLocale(), listCafes(), listedArenas(), getCurrentUser()]);
  const t = dictionary(locale);
  const name = cityName(city, locale);
  const arenas = all.filter((a) => a.city === city);
  // Search engines are told only about arenas marked for them.
  const listed = allListed.filter((a) => a.city === city);
  const site = siteUrl() ?? '';

  return (
    <>
      {listed.length > 0 && (
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: t.city.title(name),
            itemListElement: listed.map((a, i) => ({
              '@type': 'ListItem',
              position: i + 1,
              name: pick(locale, a.nameEn, a.nameAr),
              url: `${site}${localePath(locale, `/arenas/${a.slug}`)}`,
            })),
          }}
        />
      )}
      <SiteHeader locale={locale} user={user} path={`/city/${city}`} />
      <main className="mx-auto w-full max-w-site px-4 py-4 lg:px-8">
        <Link href={localePath(locale, '/')} className="text-sm text-muted hover:text-ink">
          {t.arena.back}
        </Link>
        <h1 className="mt-4 font-display text-4xl font-extrabold leading-tight text-ink neon sm:text-5xl">{t.city.title(name)}</h1>
        <p className="mt-3 max-w-prose text-lg text-muted">{arenas.length > 0 ? t.city.lead(name) : t.home.noneInCity(name)}</p>
        {arenas.length > 0 ? (
          <ul className="mt-8 grid gap-5 lg:grid-cols-2">
            {arenas.map((a) => (
              <ArenaRow key={a.slug} arena={a} locale={locale} />
            ))}
          </ul>
        ) : (
          <Link href={localePath(locale, '/join')} className="btn-neon mt-6">
            {t.join.footerLink}
          </Link>
        )}
      </main>
      <SiteFooter locale={locale} />
    </>
  );
}

function ArenaRow({ arena: a, locale }: { arena: CafeSummary; locale: Locale }) {
  const t = dictionary(locale);
  return (
    <li className="hud flex flex-col gap-4 p-5 sm:flex-row">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={a.logoImage ?? a.coverImage} alt="" className="h-24 w-24 shrink-0 object-cover" />
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-2xl font-bold text-ink">
          <Link href={localePath(locale, `/arenas/${a.slug}`)} className="hover:text-cyan">
            {pick(locale, a.nameEn, a.nameAr)}
          </Link>
        </h2>
        <p className="text-sm text-muted">
          {pick(locale, a.areaEn, a.areaAr)}
          {a.openHours && (
            <>
              {' · '}
              {a.openHours === '24h' ? t.engage.open24 : <bdi dir="ltr">{a.openHours}</bdi>}
            </>
          )}
        </p>
        <p className="mt-2 text-sm text-ink">
          {t.arena.perHour(a.hourlyRate)}
          {a.types.map((x) => (
            <span key={x.type}>
              {' · '}
              <bdi dir="ltr" className="font-hud text-cyan">
                {t.station.typeShort[x.type] ?? x.type} ×{x.total}
              </bdi>
            </span>
          ))}
        </p>
        <p className="mt-1 text-sm text-free">{t.arena.freeOf(a.counts.free, a.counts.total)}</p>
        {a.games.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {t.city.games}: <bdi dir="ltr">{a.games.map((g) => g.name).join(', ')}</bdi>
          </p>
        )}
      </div>
    </li>
  );
}
