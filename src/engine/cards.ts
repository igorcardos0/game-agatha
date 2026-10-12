import type { Card, CardId, Color, Rank, Suit, SuitLetter } from './types';

/** Ordem CONGELADA: mudar altera o baralho de todas as seeds (ver DEAL_VERSION). */
export const SUITS: readonly Suit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
export const RANKS: readonly Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export const SUIT_LETTER: Readonly<Record<Suit, SuitLetter>> = {
  hearts: 'H',
  diamonds: 'D',
  clubs: 'C',
  spades: 'S',
};
export const LETTER_SUIT: Readonly<Record<SuitLetter, Suit>> = {
  H: 'hearts',
  D: 'diamonds',
  C: 'clubs',
  S: 'spades',
};

/** Copas e ouros são vermelhos (ouros conta como vermelho mesmo sendo laranja na arte, A38). */
export const colorOf = (s: Suit): Color => (s === 'hearts' || s === 'diamonds' ? 'red' : 'black');

export const cardId = (suit: Suit, rank: Rank): CardId => `${SUIT_LETTER[suit]}${rank}`;

export const isRank = (n: number): n is Rank => Number.isInteger(n) && n >= 1 && n <= 13;

/** "H13" → { suit: 'hearts', rank: 13 }; devolve null se o id não for canônico. */
export function parseCardId(id: string): { suit: Suit; rank: Rank } | null {
  // A regex já garante letra de naipe e valor 1–13.
  const m = /^([HDCS])(1[0-3]|[1-9])$/.exec(id);
  if (!m) return null;
  return { suit: LETTER_SUIT[m[1] as SuitLetter], rank: Number(m[2]) as Rank };
}

export const makeCard = (suit: Suit, rank: Rank, faceUp = false): Card => ({
  id: cardId(suit, rank),
  suit,
  rank,
  faceUp,
});

/** Mesma carta com a face pedida (devolve a própria se já estiver assim). */
export const withFace = (c: Card, faceUp: boolean): Card =>
  c.faceUp === faceUp ? c : { ...c, faceUp };
