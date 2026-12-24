// Read-side data access for the public cafe pages and their live status.
// Pages and API routes go through these functions only.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { Prisma } from '@prisma/client';
import { BookingStatus } from '@/lib/enums';
import { prisma } from '@/lib/prisma';
import { ratings } from '@/lib/engage';
import { hoursLabel, isOpenAt } from '@/lib/hours';
import { now } from '@/lib/time';
import { isPreview } from '@/lib/preview';
import {
  countByType,
  countStatuses,
  derivePcViews,
  type StationType,
  type BookingInput,
  type DeviceInput,
  type PcView,
  type StatusCounts,
} from '@/lib/availability';
import { groupSummary, type GroupView } from '@/lib/groups';
import type { OfferKind } from '@/lib/booking/rules';
import { DEMO_CAFES, demoGroups, demoStations } from '@/prisma/demo-data';
import { DEMO_ARENA_GAMES, GAMES, GENRES } from '@/prisma/games-data';

export interface GameView {
  slug: string;
  name: string;
  genreEn: string;
  genreAr: string;
  imageUrl: string | null;
}

export interface CafeSummary {
  slug: string;
  nameEn: string;
  nameAr: string;
  /** Key from lib/cities.ts. */
  city: string;
  areaEn: string;
  areaAr: string;
  taglineEn: string;
  taglineAr: string;
  hourlyRate: string;
  currency: string;
  coverImage: string;
  /** Uploaded logo, or null. */
  logoImage: string | null;
  isDemo: boolean;
  /** Map pin, or null (used for "near me" sorting). */
  latitude: number | null;
  longitude: number | null;
  /** Open right now by the arena's hours; null = hours not set. */
  openNow: boolean | null;
  /** "10:00–02:00" or "24h"; '' = not set. */
  openHours: string;
  /** Players' average stars, or null before the first rating. */
  rating: { avg: number; count: number } | null;
  counts: StatusCounts;
  /** Games this arena offers, A to Z. */
  games: GameView[];
  /** Stations per type (PC, PS5...), with how many are free. */
  types: { type: StationType; total: number; free: number }[];
  offers: OfferView[];
}

export interface CafeSectionView {
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
  imageUrl: string;
}

export interface OfferView {
  hours: number;
  kind: OfferKind;
  price: string;
  /** '' = every station. */
  stationType: string;
  noteAr: string;
  noteEn: string;
}

export interface CafeDetail extends CafeSummary {
  addressEn: string;
  addressAr: string;
  latitude: number | null;
  longitude: number | null;
  hoursEn: string;
  hoursAr: string;
  nightShiftRate: string;
  sections: CafeSectionView[];
  offers: OfferView[];
  /** Zones with their hardware, in the owner's order. */
  groups: GroupView[];
  pcs: PcView[];
}

export interface CafeLive {
  slug: string;
  at: string;
  counts: StatusCounts;
  pcs: PcView[];
}

const HOLDING: string[] = [BookingStatus.PENDING, BookingStatus.CONFIRMED];

// Preview mode (PREVIEW_MODE=1, see lib/preview.ts) serves the demo cafes from
// prisma/demo-data.ts without a database. Never set it in production.
const useFixture = isPreview;

// ---------------------------------------------------------------- database

function deviceQuery(at: Date) {
  return {
    // Stations removed by the arena are kept for old bookings but never shown.
    where: { archivedAt: null },
    select: {
      id: true,
      pcNumber: true,
      isMaintenance: true,
      specs: true,
      groupId: true,
      group: { select: { type: true, gpu: true, ram: true, screen: true, refreshHz: true } },
      type: true,
      label: true,
      hourlyRate: true,
      nightRate: true,
      bookings: {
        where: { status: { in: HOLDING }, startTime: { lte: at }, endTime: { gt: at } },
        select: { deviceId: true, startTime: true, endTime: true, status: true },
      },
    },
  } as const;
}

// D1 stores the station type as text; the database trigger keeps it to the four known values.
type DeviceRow = Omit<DeviceInput, 'hourlyRate' | 'nightRate' | 'type'> & {
  type: string;
  group: (Omit<Parameters<typeof groupSummary>[0], 'type'> & { type: string }) | null;
  hourlyRate: Prisma.Decimal | null;
  nightRate: Prisma.Decimal | null;
  bookings: BookingInput[];
};

interface CafeRates {
  hourlyRate: Prisma.Decimal;
  nightShiftRate: Prisma.Decimal;
}

export const GROUP_SELECT = {
  id: true,
  type: true,
  nameAr: true,
  nameEn: true,
  noteAr: true,
  noteEn: true,
  isVip: true,
  imageUrl: true,
  cpu: true,
  gpu: true,
  ram: true,
  storage: true,
  screen: true,
  refreshHz: true,
  controllers: true,
  keyboard: true,
  mouse: true,
  headset: true,
  chair: true,
} as const;

const gamesQuery = {
  select: { game: { select: { slug: true, name: true, genreEn: true, genreAr: true, imageUrl: true } } },
} as const;

// A cover saved as public/games/<slug>.webp (or .jpg/.png) is used when the
// database has no imageUrl. Served from our own server: fast, cached, and not
// blocked the way some foreign image hosts are in Syria.
const COVER_DIR = path.join(process.cwd(), 'public', 'games');
const coverCache = new Map<string, string | null>();
function localCover(slug: string): string | null {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  if (!coverCache.has(slug)) {
    const ext = ['webp', 'jpg', 'png'].find((e) => existsSync(path.join(COVER_DIR, `${slug}.${e}`)));
    coverCache.set(slug, ext ? `/games/${slug}.${ext}` : null);
  }
  return coverCache.get(slug)!;
}

function withCover(g: GameView): GameView {
  return g.imageUrl ? g : { ...g, imageUrl: localCover(g.slug) };
}

function gamesFrom(rows: { game: GameView }[]): GameView[] {
  return rows.map((r) => withCover(r.game)).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** A station's own price, or the arena's when it has none. */
function viewsFrom(devices: DeviceRow[], cafe: CafeRates, at: Date): PcView[] {
  return derivePcViews(
    devices.map(({ group, ...d }) => ({
      ...d,
      type: d.type as StationType,
      // The group's hardware wins; the old one-line specs are the fallback.
      specs: (group && groupSummary({ ...group, type: group.type as StationType })) || d.specs,
      hourlyRate: (d.hourlyRate ?? cafe.hourlyRate).toFixed(0),
      nightRate: (d.nightRate ?? cafe.nightShiftRate).toFixed(0),
    })),
    devices.flatMap((d) => d.bookings),
    at,
  );
}

export async function listCafes(): Promise<CafeSummary[]> {
  if (useFixture()) return fixtureCafes().map(toSummary);
  const at = now();
  const cafes = await prisma.cafe.findMany({
    where: { isPublished: true },
    orderBy: [{ isDemo: 'asc' }, { createdAt: 'asc' }, { slug: 'asc' }],
    include: { devices: deviceQuery(at), games: gamesQuery, offers: { orderBy: [{ hours: 'asc' }, { createdAt: 'asc' }] } },
  });
  const stars = await ratings(cafes.map((c) => c.id));
  return cafes.map((c) => {
    const pcs = viewsFrom(c.devices, c, at);
    return {
      slug: c.slug,
      nameEn: c.nameEn,
      nameAr: c.nameAr,
      city: c.city,
      areaEn: c.areaEn,
      areaAr: c.areaAr,
      taglineEn: c.taglineEn,
      taglineAr: c.taglineAr,
      hourlyRate: c.hourlyRate.toFixed(0),
      currency: c.currency,
      coverImage: c.coverImage,
      logoImage: c.logoImage,
      isDemo: c.isDemo,
      latitude: c.latitude,
      longitude: c.longitude,
      openNow: isOpenAt(c.openMin, c.closeMin, at),
      openHours: hoursLabel(c.openMin, c.closeMin),
      rating: stars.get(c.id) ?? null,
      counts: countStatuses(pcs),
      games: gamesFrom(c.games),
      types: countByType(pcs),
      offers: c.offers.map(offerView),
    };
  });
}

/** Real arenas the site admin marked "show on Google" (sitemap and city pages). */
export async function listedArenas(): Promise<{ slug: string; city: string; nameEn: string; nameAr: string }[]> {
  if (useFixture()) return [];
  return prisma.cafe.findMany({
    where: { isPublished: true, isDemo: false, searchVisible: true },
    orderBy: [{ createdAt: 'asc' }, { slug: 'asc' }],
    select: { slug: true, city: true, nameEn: true, nameAr: true },
  });
}

function offerView(o: { hours: number; kind: string; price: Prisma.Decimal; stationType: string; noteAr: string; noteEn: string }): OfferView {
  return { hours: o.hours, kind: o.kind as OfferKind, price: o.price.toFixed(0), stationType: o.stationType, noteAr: o.noteAr, noteEn: o.noteEn };
}

export async function getCafe(slug: string): Promise<CafeDetail | null> {
  if (useFixture()) return fixtureCafes().find((c) => c.slug === slug) ?? null;
  const at = now();
  const c = await prisma.cafe.findFirst({
    where: { slug, isPublished: true },
    include: {
      devices: deviceQuery(at),
      sections: { where: { hidden: false }, orderBy: { position: 'asc' } },
      offers: { orderBy: [{ hours: 'asc' }, { createdAt: 'asc' }] },
      games: gamesQuery,
      stationGroups: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }], select: GROUP_SELECT },
    },
  });
  if (!c) return null;
  const pcs = viewsFrom(c.devices, c, at);
  return {
    openNow: isOpenAt(c.openMin, c.closeMin, at),
    openHours: hoursLabel(c.openMin, c.closeMin),
    rating: (await ratings([c.id])).get(c.id) ?? null,
    slug: c.slug,
    nameEn: c.nameEn,
    nameAr: c.nameAr,
    city: c.city,
    areaEn: c.areaEn,
    areaAr: c.areaAr,
    taglineEn: c.taglineEn,
    taglineAr: c.taglineAr,
    hourlyRate: c.hourlyRate.toFixed(0),
    nightShiftRate: c.nightShiftRate.toFixed(0),
    currency: c.currency,
    coverImage: c.coverImage,
    logoImage: c.logoImage,
    isDemo: c.isDemo,
    addressEn: c.addressEn,
    addressAr: c.addressAr,
    latitude: c.latitude,
    longitude: c.longitude,
    hoursEn: c.hoursEn,
    hoursAr: c.hoursAr,
    sections: c.sections.map((s) => ({
      titleEn: s.titleEn,
      titleAr: s.titleAr,
      bodyEn: s.bodyEn,
      bodyAr: s.bodyAr,
      imageUrl: s.imageUrl,
    })),
    offers: c.offers.map(offerView),
    groups: c.stationGroups.map((g) => ({ ...g, type: g.type as StationType })),
    pcs,
    counts: countStatuses(pcs),
    games: gamesFrom(c.games),
    types: countByType(pcs),
  };
}

export async function getCafeLive(slug: string): Promise<CafeLive | null> {
  if (useFixture()) {
    const c = fixtureCafes().find((x) => x.slug === slug);
    return c ? { slug, at: now().toISOString(), counts: c.counts, pcs: c.pcs } : null;
  }
  const at = now();
  const c = await prisma.cafe.findFirst({
    where: { slug, isPublished: true },
    select: { slug: true, hourlyRate: true, nightShiftRate: true, devices: deviceQuery(at) },
  });
  if (!c) return null;
  const pcs = viewsFrom(c.devices, c, at);
  return { slug: c.slug, at: at.toISOString(), counts: countStatuses(pcs), pcs };
}

// ---------------------------------------------------------------- fixture

function toSummary(c: CafeDetail): CafeSummary {
  return {
    slug: c.slug,
    nameEn: c.nameEn,
    nameAr: c.nameAr,
    city: c.city,
    areaEn: c.areaEn,
    areaAr: c.areaAr,
    taglineEn: c.taglineEn,
    taglineAr: c.taglineAr,
    hourlyRate: c.hourlyRate,
    currency: c.currency,
    coverImage: c.coverImage,
    logoImage: c.logoImage,
    isDemo: c.isDemo,
    latitude: c.latitude,
    longitude: c.longitude,
    openNow: null,
    openHours: '',
    rating: null,
    counts: c.counts,
    games: c.games,
    types: c.types,
    offers: c.offers,
  };
}

function fixtureCafes(): CafeDetail[] {
  const at = now();
  const start = new Date(at.getTime() - 30 * 60_000);
  const end = new Date(at.getTime() + 90 * 60_000);
  return DEMO_CAFES.map((d) => {
    const groups: GroupView[] = demoGroups(d).map((g, i) => ({ id: `${d.id}-g${i}`, ...g.fields }));
    const groupOf = (specs: string | null) => {
      const i = demoGroups(d).findIndex((g) => g.match === specs);
      return i >= 0 ? groups[i] : null;
    };
    const devices: DeviceInput[] = demoStations(d).map((st) => ({
      id: `${d.id}-pc-${st.pcNumber}`,
      pcNumber: st.pcNumber,
      isMaintenance: d.maintenance.includes(st.pcNumber),
      specs: (groupOf(st.specs) && groupSummary(groupOf(st.specs)!)) || st.specs,
      groupId: groupOf(st.specs)?.id ?? null,
      type: st.type,
      label: st.label,
      hourlyRate: Number(st.hourlyRate ?? d.hourlyRate).toFixed(0),
      nightRate: Number(st.nightRate ?? d.nightShiftRate).toFixed(0),
    }));
    const bookings: BookingInput[] = d.demoBusy.map((n) => ({
      deviceId: `${d.id}-pc-${n}`,
      startTime: start,
      endTime: end,
      status: 'CONFIRMED',
    }));
    const pcs = derivePcViews(devices, bookings, at);
    return {
      slug: d.slug,
      nameEn: d.nameEn,
      nameAr: d.nameAr,
      city: d.city,
      areaEn: d.areaEn,
      areaAr: d.areaAr,
      taglineEn: d.taglineEn,
      taglineAr: d.taglineAr,
      hourlyRate: Number(d.hourlyRate).toFixed(0),
      nightShiftRate: Number(d.nightShiftRate).toFixed(0),
      currency: 'SYP',
      coverImage: d.coverImage,
      logoImage: null,
      isDemo: true,
      addressEn: d.addressEn,
      addressAr: d.addressAr,
      openNow: null,
      openHours: '',
      rating: null,
      latitude: d.latitude,
      longitude: d.longitude,
      hoursEn: d.hoursEn,
      hoursAr: d.hoursAr,
      sections: d.sections,
      offers: [],
      groups,
      pcs,
      counts: countStatuses(pcs),
      types: countByType(pcs),
      games: (DEMO_ARENA_GAMES[d.slug] ?? [])
        .flatMap((slug) => GAMES.filter((g) => g.slug === slug))
        .map((g) => withCover({ slug: g.slug, name: g.name, genreEn: GENRES[g.genre].en, genreAr: GENRES[g.genre].ar, imageUrl: null }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en')),
    };
  });
}

/** The badge ('' | 'loyal' | 'vip') this arena gave this player. */
export async function playerBadgeAt(userId: string, slug: string): Promise<string> {
  if (useFixture()) return '';
  const b = await prisma.playerBadge.findFirst({ where: { userId, cafe: { slug } }, select: { badge: true } });
  return b?.badge ?? '';
}
