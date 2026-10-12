import { describe, expect, it, test } from 'vitest';
import {
  cardId,
  colorOf,
  isRank,
  LETTER_SUIT,
  makeCard,
  parseCardId,
  RANKS,
  SUIT_LETTER,
  SUITS,
  withFace,
} from './cards';

describe('cards', () => {
  it('SUITS tem a ordem congelada da spec', () => {
    expect(SUITS).toEqual(['hearts', 'diamonds', 'clubs', 'spades']);
    expect(RANKS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  test.each([
    ['hearts', 'red'],
    ['diamonds', 'red'],
    ['clubs', 'black'],
    ['spades', 'black'],
  ] as const)('colorOf(%s) = %s', (suit, color) => {
    expect(colorOf(suit)).toBe(color);
  });

  it('SUIT_LETTER e LETTER_SUIT são inversos', () => {
    for (const s of SUITS) expect(LETTER_SUIT[SUIT_LETTER[s]]).toBe(s);
  });

  it('cardId usa a letra do naipe e o valor inteiro', () => {
    expect(cardId('hearts', 13)).toBe('H13');
    expect(cardId('diamonds', 1)).toBe('D1');
    expect(cardId('clubs', 10)).toBe('C10');
    expect(cardId('spades', 7)).toBe('S7');
  });

  it('parseCardId desfaz cardId para as 52 cartas', () => {
    for (const s of SUITS)
      for (const r of RANKS) expect(parseCardId(cardId(s, r))).toEqual({ suit: s, rank: r });
  });

  test.each(['', 'H', 'H0', 'H14', 'X5', 'h5', 'H05', 'H1 ', 'HA', '13H'])(
    'parseCardId(%j) = null',
    (id) => {
      expect(parseCardId(id)).toBeNull();
    },
  );

  it('isRank aceita só inteiros de 1 a 13', () => {
    expect([0, 1, 13, 14, 2.5, -1].map(isRank)).toEqual([false, true, true, false, false, false]);
  });

  it('makeCard nasce virada para baixo por padrão', () => {
    expect(makeCard('spades', 12)).toEqual({ id: 'S12', suit: 'spades', rank: 12, faceUp: false });
    expect(makeCard('hearts', 1, true).faceUp).toBe(true);
  });

  it('withFace devolve a mesma carta se a face já é a pedida', () => {
    const c = makeCard('clubs', 3);
    expect(withFace(c, false)).toBe(c);
    const up = withFace(c, true);
    expect(up).toEqual({ ...c, faceUp: true });
    expect(c.faceUp).toBe(false);
  });
});
