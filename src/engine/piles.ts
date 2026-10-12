import type { Card, CardId, GameState, Pile, PileKey, PileRef } from './types';

export const STOCK: PileRef = { type: 'stock', index: 0 };
export const WASTE: PileRef = { type: 'waste', index: 0 };
export const FOUNDATIONS: readonly PileRef[] = [0, 1, 2, 3].map((index): PileRef => ({
  type: 'foundation',
  index,
}));
export const COLUMNS: readonly PileRef[] = [0, 1, 2, 3, 4, 5, 6].map((index): PileRef => ({
  type: 'tableau',
  index,
}));
/** Destinos de soltura, na ordem de desempate (A23): F0–F3, depois T0–T6. */
export const DROP_TARGETS: readonly PileRef[] = [...FOUNDATIONS, ...COLUMNS];
/** As 13 pilhas: estoque, descarte, F0–F3, T0–T6. */
export const ALL_PILES: readonly PileRef[] = [STOCK, WASTE, ...DROP_TARGETS];

const PILE_COUNT = { stock: 1, waste: 1, foundation: 4, tableau: 7 } as const;

/** A referência aponta para uma das 13 pilhas da mesa? */
export const isValidRef = (ref: PileRef): boolean =>
  Object.hasOwn(PILE_COUNT, ref.type) &&
  Number.isInteger(ref.index) &&
  ref.index >= 0 &&
  ref.index < PILE_COUNT[ref.type];

/** A pilha apontada por `ref`, ou undefined se a referência for inválida. */
export function getPile(s: GameState, ref: PileRef): Pile | undefined {
  if (!isValidRef(ref)) return undefined;
  switch (ref.type) {
    case 'stock':
      return s.stock;
    case 'waste':
      return s.waste;
    case 'foundation':
      return s.foundations[ref.index];
    case 'tableau':
      return s.tableau[ref.index];
  }
}

export const topOf = (pile: Pile): Card | undefined => pile[pile.length - 1];

export const samePile = (a: PileRef, b: PileRef): boolean =>
  a.type === b.type && a.index === b.index;

/** 'S', 'W', 'F0'…'F3', 'T0'…'T6'. */
export function pileKey(ref: PileRef): PileKey {
  if (ref.type === 'stock') return 'S';
  if (ref.type === 'waste') return 'W';
  return `${ref.type === 'foundation' ? 'F' : 'T'}${ref.index}` as PileKey;
}

/** Índice da primeira carta visível; `col.length` se não houver nenhuma (= nº de ocultas). */
export function firstFaceUpIndex(col: Pile): number {
  const i = col.findIndex((c) => c.faceUp);
  return i === -1 ? col.length : i;
}

/** Total de cartas ocultas nas colunas. */
export const hiddenCount = (s: Pick<GameState, 'tableau'>): number =>
  s.tableau.reduce((n, col) => n + col.reduce((k, c) => k + (c.faceUp ? 0 : 1), 0), 0);

/** Total de cartas nas fundações. */
export const foundationCount = (s: Pick<GameState, 'foundations'>): number =>
  s.foundations.reduce((n, f) => n + f.length, 0);

export interface CardLocation {
  pile: PileRef;
  index: number;
  card: Card;
}

/** Onde está a carta `id` (procura em todas as pilhas). */
export function findCard(s: GameState, id: CardId): CardLocation | null {
  for (const pile of ALL_PILES) {
    const cards = getPile(s, pile) ?? [];
    const index = cards.findIndex((c) => c.id === id);
    if (index !== -1) return { pile, index, card: cards[index]! };
  }
  return null;
}

/** Novo estado com as pilhas trocadas; as que não mudam são compartilhadas (imutável). */
export function withPiles(
  s: GameState,
  updates: ReadonlyArray<readonly [PileRef, Pile]>,
): GameState {
  let { stock, waste } = s;
  let foundations: Pile[] | null = null;
  let tableau: Pile[] | null = null;
  for (const [ref, pile] of updates) {
    if (!isValidRef(ref)) throw new RangeError(`Pilha inválida: ${ref.type}[${ref.index}]`);
    switch (ref.type) {
      case 'stock':
        stock = pile;
        break;
      case 'waste':
        waste = pile;
        break;
      case 'foundation':
        (foundations ??= [...s.foundations])[ref.index] = pile;
        break;
      case 'tableau':
        (tableau ??= [...s.tableau])[ref.index] = pile;
        break;
    }
  }
  return {
    ...s,
    stock,
    waste,
    foundations: foundations ?? s.foundations,
    tableau: tableau ?? s.tableau,
  };
}
