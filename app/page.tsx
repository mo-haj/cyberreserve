import type { Metadata } from 'next';
import Link from 'next/link';
import ArenaBrowser from '@/components/ArenaBrowser';
import JsonLd from '@/components/JsonLd';
import { SiteFooter, SiteHeader } from '@/components/SiteChrome';
import { getCurrentUser } from '@/lib/auth/session';
import { getCafeLive, listCafes } from '@/lib/cafes';
import { cookies } from 'next/headers';
import { CITIES, CITY_COOKIE, cityName, resolveStartCity } from '@/lib/cities';
import { dictionary } from '@/lib/i18n';
import { getLocale } from '@/lib/locale';
import { localePath, pageAlternates } from '@/lib/seo';
import { siteUrl } from '@/lib/site';

// Reads live data on every request.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: pageAlternates(await getLocale(), '/') };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ city?: string | string[]; open?: string }> }) {
  const locale = await getLocale();
  const t = dictionary(locale);
  const cityParam = (await searchParams).city;
  const openOnly = (await searchParams).open === '1';
  const [arenas, user, jar] = await Promise.all([listCafes(), getCurrentUser(), cookies()]);
  const city = resolveStartCity(cityParam, jar.get(CITY_COOKIE)?.value, user?.homeCity);
  const first = arenas.find((a) => !city || a.city === city) ?? null;
  const firstLive = first ? await getCafeLive(first.slug) : null;
  const totals = arenas.reduce(
    (acc, a) => ({ stations: acc.stations + a.counts.total, free: acc.free + a.counts.free }),
    { stations: 0, free: 0 },
  );

  const cities = CITIES.filter((c) => arenas.some((a) => a.city === c.key));
  const site = siteUrl();

  return (
    <>
      {site && <JsonLd data={{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'L3ib', alternateName: 'L3ib.com', url: `${site}/` }} />}
      <SiteHeader locale={locale} user={user} path="/" />

      <main className="mx-auto w-full max-w-site px-4 lg:px-8">
        {/* Intro: short, so the arena list is visible without scrolling. */}
        <section className="grid grid-cols-1 items-end gap-5 pb-5 pt-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:pt-1">
          <div>
            <h1 className="font-display text-4xl font-extrabold leading-[1.1] text-ink neon sm:text-5xl lg:text-[3.4rem]">
              {t.home.title}
            </h1>
            <p className="mt-2 max-w-prose text-base text-muted lg:text-lg">{t.home.lead}</p>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center sm:gap-3">
            {[
              { n: arenas.length, label: t.home.statArenas, tone: 'text-violet-soft' },
              { n: totals.stations, label: t.home.statStations, tone: 'text-cyan' },
              { n: totals.free, label: t.home.statFree, tone: 'text-free' },
            ].map((s) => (
              <div key={s.label} className="hud min-w-0 px-2 py-2 sm:min-w-[6.5rem] sm:px-4">
                <dt className="sr-only">{s.label}</dt>
                <dd className={`font-hud text-3xl font-bold ${s.tone}`}>{s.n}</dd>
                <dd className="text-xs text-muted">{s.label}</dd>
              </div>
            ))}
          </dl>
        </section>

        <ArenaBrowser
          locale={locale}
          initial={arenas}
          initialCity={openOnly ? null : city}
          initialOpen={openOnly}
          initialLive={firstLive}
          signedIn={!!user}
          profileComplete={!!user?.profileComplete}
        />

        {/* Plain links to the city pages, for visitors and search engines. */}
        {cities.length > 0 && (
          <nav aria-labelledby="cities-title" className="mt-8">
            <h2 id="cities-title" className="font-display text-xl font-bold text-ink">
              {t.city.byCity}
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {cities.map((c) => (
                <li key={c.key}>
                  <Link href={localePath(locale, `/city/${c.key}`)} className="btn-ghost text-sm">
                    {t.city.title(cityName(c.key, locale))}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </main>

      <SiteFooter locale={locale} />
    </>
  );
}
