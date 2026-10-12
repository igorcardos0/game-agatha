// Construtores de estados à mão para os testes do motor.
//
// Notação curta de carta: naipe (H D C S) + valor (1–13 ou A J Q K): 'H7', 'SK', 'DA', 'C10'.
// Um '#' na frente marca carta virada para baixo: '#C9'. Pilha = cartas separadas por espaço,
// do fundo para o topo: 'C9 #H2' não é válido numa coluna, mas '#C9 S7 H6' é.

import { cardId, LETTER_SUIT } from '@/engine/cards';
import { DEFAULT_CONFIG, maxRecyclesFor } from '@/engine/config';
import { createDeck } from '@/engine/deck';
import { getPile } from '@/engine/piles';
import type {
  Card,
  CardId,
  GameConfig,
  GameState,
  GameStatus,
  Move,
  Pile,
  PileRef,
  Rank,
  SuitLetter,
} from '@/engine/types';

const RANK_ALIAS: Readonly<Record<string, Rank>> = { A: 1, J: 11, Q: 12, K: 13 };

/** 'H7' → 7♥ virada para cima; '#H7' → virada para baixo. Aceita A/J/Q/K. */
export function card(token: string): Card {
  const m = /^(#?)([HDCS])(A|J|Q|K|1[0-3]|[1-9])$/.exec(token.trim());
  if (!m) throw new Error(`Carta inválida na fixture: "${token}"`);
  const [, hidden, letter, value] = m as unknown as [string, string, SuitLetter, string];
  const rank = RANK_ALIAS[value] ?? (Number(value) as Rank);
  const suit = LETTER_SUIT[letter];
  return { id: cardId(suit, rank), suit, rank, faceUp: hidden !== '#' };
}

/** 'H7 #S6' → cartas do fundo para o topo ('' = pilha vazia). */
export const cards = (notation: string): Card[] =>
  notation.trim() === '' ? [] : notation.trim().split(/\s+/).map(card);

const faced = (notation: string, faceUp: boolean): Card[] =>
  cards(notation).map((c) => ({ ...c, faceUp }));

/** Pilha → notação curta ('#' nas ocultas, valores numéricos): útil em expect(). */
export const show = (pile: Pile): string =>
  pile.map((c) => (c.faceUp ? c.id : `#${c.id}`)).join(' ');

export const ids = (pile: Pile): CardId[] => pile.map((c) => c.id);

export interface StateSpec {
  /** Sempre virado para baixo (o '#' é opcional). */
  stock?: string;
  /** Sempre virado para cima. */
  waste?: string;
  /** Até 4; as que faltarem ficam vazias. Sempre viradas para cima. */
  foundations?: string[];
  /** Até 7; as que faltarem ficam vazias. Use '#' para as ocultas. */
  tableau?: string[];
  /** Mesclado em DEFAULT_CONFIG; `maxRecycles` sai da tabela da seção 6 se não for dado. */
  config?: Partial<GameConfig>;
  wasteFanCount?: number;
  score?: number;
  moveCount?: number;
  recycles?: number;
  elapsedMs?: number;
  status?: GameStatus;
  seed?: number;
  /** Põe as cartas que faltam (até 52) no FUNDO do estoque, na ordem do baralho. */
  fillStock?: boolean;
}

const padded = (list: string[] | undefined, n: number): string[] =>
  Array.from({ length: n }, (_, i) => list?.[i] ?? '');

/** Monta um GameState à mão. Não valida nada: combine com validateState quando importar. */
export function makeState(spec: StateSpec = {}): GameState {
  const base = { ...DEFAULT_CONFIG, ...spec.config };
  const config: GameConfig = {
    ...base,
    maxRecycles:
      spec.config && 'maxRecycles' in spec.config
        ? base.maxRecycles
        : maxRecyclesFor(base.scoring, base.drawCount),
  };
  const waste = faced(spec.waste ?? '', true);
  const foundations = padded(spec.foundations, 4).map((f) => faced(f, true));
  const tableau = padded(spec.tableau, 7).map(cards);
  let stock = faced(spec.stock ?? '', false);
  if (spec.fillStock) {
    const used = new Set([stock, waste, ...foundations, ...tableau].flat().map((c) => c.id));
    stock = [...createDeck().filter((c) => !used.has(c.id)), ...stock];
  }
  return {
    stock,
    waste,
    wasteFanCount:
      spec.wasteFanCount ?? (waste.length === 0 ? 0 : Math.min(config.drawCount, waste.length)),
    foundations,
    tableau,
    config,
    score: spec.score ?? 0,
    moveCount: spec.moveCount ?? 0,
    recycles: spec.recycles ?? 0,
    elapsedMs: spec.elapsedMs ?? 0,
    status: spec.status ?? 'playing',
    seed: spec.seed ?? 0,
  };
}

/** 'S' | 'W' | 'F0'..'F3' | 'T0'..'T6' → PileRef. */
export function ref(key: string): PileRef {
  if (key === 'S') return { type: 'stock', index: 0 };
  if (key === 'W') return { type: 'waste', index: 0 };
  const m = /^([FT])(\d+)$/.exec(key);
  if (!m) throw new Error(`Pilha inválida na fixture: "${key}"`);
  return { type: m[1] === 'F' ? 'foundation' : 'tableau', index: Number(m[2]) };
}

export const mv = (from: string, to: string, cardIndex: number): Move => ({
  from: ref(from),
  to: ref(to),
  cardIndex,
});

/** Move da carta do topo de `from` (cardIndex = length − 1). */
export function topMove(s: GameState, from: string, to: string): Move {
  const pile = getPile(s, ref(from));
  if (!pile) throw new Error(`Pilha inválida na fixture: "${from}"`);
  return mv(from, to, pile.length - 1);
}

/** Pilha do estado pela chave curta ('W', 'T3'…). */
export function pileAt(s: GameState, key: string): Pile {
  const pile = getPile(s, ref(key));
  if (!pile) throw new Error(`Pilha inválida na fixture: "${key}"`);
  return pile;
}
