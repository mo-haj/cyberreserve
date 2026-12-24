import { test } from 'node:test';
import assert from 'node:assert/strict';
import { languageUrls, localePath, localeRoute, pageAlternates } from '../lib/seo';

test('Arabic keeps the plain address, English gets /en', () => {
  assert.equal(localePath('ar', '/arenas/secret-shop'), '/arenas/secret-shop');
  assert.equal(localePath('en', '/arenas/secret-shop'), '/en/arenas/secret-shop');
  assert.equal(localePath('en', '/city/damascus'), '/en/city/damascus');
  assert.equal(localePath('en', '/'), '/en');
  assert.equal(localePath('en', '/?city=homs'), '/en?city=homs');
  assert.equal(localePath('en', '/join?again=1'), '/en/join?again=1');
});

test('pages with a single address are never prefixed', () => {
  for (const p of ['/login?next=%2Fjoin', '/profile', '/admin/secret-shop', '/api/lang', '/arenas', '/en/join']) {
    assert.equal(localePath('en', p), p);
  }
});

test('each language is canonical to itself and lists both', () => {
  const languages = { ar: '/join', en: '/en/join', 'x-default': '/join' };
  assert.deepEqual(pageAlternates('ar', '/join'), { canonical: '/join', languages });
  assert.deepEqual(pageAlternates('en', '/join'), { canonical: '/en/join', languages });
  assert.equal(languageUrls('/', 'https://l3ib.com').en, 'https://l3ib.com/en');
});

test('/en addresses render the same page in English, whatever language is saved', () => {
  for (const saved of [undefined, 'ar', 'en']) {
    assert.deepEqual(localeRoute('/en', saved), { kind: 'english', path: '/' });
    assert.deepEqual(localeRoute('/en/arenas/secret-shop', saved), { kind: 'english', path: '/arenas/secret-shop' });
  }
});

test('/en in front of a single-address page goes to that page, never to another site', () => {
  assert.deepEqual(localeRoute('/en/login', undefined), { kind: 'redirect', path: '/login' });
  assert.deepEqual(localeRoute('/en//evil.example', undefined), { kind: 'redirect', path: '/evil.example' });
});

test('plain addresses: Arabic for crawlers, moved to /en only for a saved English choice', () => {
  assert.deepEqual(localeRoute('/', undefined), { kind: 'pass' });
  assert.deepEqual(localeRoute('/arenas/secret-shop', 'ar'), { kind: 'pass' });
  assert.deepEqual(localeRoute('/', 'en'), { kind: 'redirect', path: '/en' });
  assert.deepEqual(localeRoute('/arenas/secret-shop', 'en'), { kind: 'redirect', path: '/en/arenas/secret-shop' });
  assert.deepEqual(localeRoute('/login', 'en'), { kind: 'pass' });
  assert.deepEqual(localeRoute('/enter', undefined), { kind: 'pass' });
});
