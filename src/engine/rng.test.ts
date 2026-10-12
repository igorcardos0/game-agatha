// @vitest-environment node
import { describe, expect, it, test } from 'vitest';
import goldens from './__goldens__/newGame.goldens.json';
import { fmix32, fnv1a32, mulberry32, normalizeSeed, shuffle } from './rng';

const SLOW = import.meta.env.SLOW === '1';

describe('normalizeSeed', () => {
  test.each([
    [1, 1],
    [482913, 482913],
    [-1, 4294967295],
    [2 ** 32, 0],
    [2 ** 32 + 5, 5],
    [1.9, 1],
    [Number.NaN, 0],
  ])('normalizeSeed(%d) = %d', (n, expected) => {
    expect(normalizeSeed(n)).toBe(expected);
  });
});

describe('mulberry32', () => {
  // Vetores gerados rodando o JS puro da spec (ver __goldens__/newGame.goldens.json).
  test.each([1, 482913])('5 primeiros valores da seed %d', (seed) => {
    const rand = mulberry32(seed);
    const expected = goldens.mulberry32[String(seed) as '1' | '482913'];
    expect(Array.from({ length: 5 }, rand)).toEqual(expected);
  });

  it('gera valores em [0, 1) e é determinístico', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = a();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
      expect(b()).toBe(x);
    }
  });
});

describe('shuffle', () => {
  it('devolve uma permutação sem mudar a entrada', () => {
    const input = Array.from({ length: 52 }, (_, i) => i);
    const copy = [...input];
    const out = shuffle(input, mulberry32(7));
    expect(input).toEqual(copy);
    expect(out).not.toBe(input);
    expect([...out].sort((x, y) => x - y)).toEqual(input);
    expect(out).not.toEqual(input);
  });

  it('chama rand() exatamente length − 1 vezes', () => {
    let calls = 0;
    const rand = () => {
      calls++;
      return 0.5;
    };
    shuffle([1, 2, 3, 4, 5], rand);
    expect(calls).toBe(4);
    expect(shuffle([], rand)).toEqual([]);
    expect(shuffle(['x'], rand)).toEqual(['x']);
    expect(calls).toBe(4);
  });

  it('segue a troca da spec: rand() = 0 leva cada a[i] para a frente em ordem', () => {
    // j = 0 em toda iteração: i=3 troca 0↔3, i=2 troca 0↔2, i=1 troca 0↔1
    expect(shuffle(['a', 'b', 'c', 'd'], () => 0)).toEqual(['b', 'c', 'd', 'a']);
  });

  it('as 24 permutações de 4 itens saem com frequência uniforme (qui-quadrado)', () => {
    const rand = mulberry32(2024);
    const counts = new Map<string, number>();
    const N = 24_000;
    for (let i = 0; i < N; i++) {
      const key = shuffle([0, 1, 2, 3], rand).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    const e = N / 24;
    const chi2 = [...counts.values()].reduce((acc, o) => acc + (o - e) ** 2 / e, 0);
    expect(chi2).toBeLessThan(49.73); // gl = 23, p = 0,001
  });

  test.skipIf(!SLOW)('(slow) cada carta cai em cada posição com frequência uniforme', () => {
    const rand = mulberry32(99);
    const N = 52_000;
    const counts = Array.from({ length: 52 }, () => new Array<number>(52).fill(0));
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let n = 0; n < N; n++) shuffle(deck, rand).forEach((c, pos) => counts[c]![pos]!++);
    const e = N / 52;
    for (const row of counts) {
      const chi2 = row.reduce((acc, o) => acc + (o - e) ** 2 / e, 0);
      expect(chi2).toBeLessThan(97); // gl = 51, p ≈ 0,0001
    }
  });
});

describe('hashes', () => {
  test.each([
    [0, 0],
    [1, 1364076727],
    [2, 821347078],
    [0xdeadbeef, 233162409],
  ])('fmix32(%d) = %d', (h, expected) => {
    expect(fmix32(h)).toBe(expected);
  });

  test.each([
    ['', 0x811c9dc5],
    ['a', 0xe40c292c],
    ['foobar', 0xbf9cf968],
  ])('fnv1a32(%j) segue o FNV-1a de referência', (text, expected) => {
    expect(fnv1a32(text)).toBe(expected);
  });

  it('fnv1a32 usa os bytes UTF-8', () => {
    expect(fnv1a32('ç')).not.toBe(fnv1a32('c'));
    expect(fnv1a32('2026-10-02')).toBe(fnv1a32('2026-10-02'));
  });
});
