import { colorOf } from './cards';
import { getPile, isValidRef, samePile, topOf } from './piles';
import type {
  Action,
  Card,
  GameState,
  IllegalReason,
  Move,
  Pile,
  PileRef,
  StockClick,
} from './types';

/**
 * A carta em `cardIndex` pode ser pega? Coluna: qualquer carta visível (leva junto as de cima).
 * Descarte e fundação: só o topo. Estoque: nunca.
 */
export function canPick(s: GameState, from: PileRef, cardIndex: number): boolean {
  if (from.type === 'stock') return false;
  const pile = getPile(s, from);
  if (!pile || !Number.isInteger(cardIndex)) return false;
  const card = pile[cardIndex];
  if (!card?.faceUp) return false;
  return from.type === 'tableau' || cardIndex === pile.length - 1;
}

/**
 * Regra da coluna: vazia só aceita Rei; senão o topo precisa estar virado, ter cor diferente e
 * valor exatamente 1 acima. Com autoFlip=false, coluna com topo oculto não recebe nada (e também
 * não conta como vazia para um Rei).
 */
export function canPlaceOnTableau(col: Pile, card: Card): boolean {
  const top = topOf(col);
  if (!top) return card.rank === 13;
  return top.faceUp && colorOf(top.suit) !== colorOf(card.suit) && top.rank === card.rank + 1;
}

/** Regra da fundação: vazia só aceita Ás; senão mesmo naipe e valor exatamente 1 acima do topo. */
export function canPlaceOnFoundation(f: Pile, card: Card): boolean {
  const top = topOf(f);
  if (!top) return card.rank === 1;
  return top.suit === card.suit && card.rank === top.rank + 1;
}

/** `card` (a primeira do bloco) pode entrar na pilha `to`? Só coluna e fundação recebem cartas. */
export function canPlace(s: GameState, to: PileRef, card: Card): boolean {
  const pile = getPile(s, to);
  if (!pile) return false;
  if (to.type === 'tableau') return canPlaceOnTableau(pile, card);
  if (to.type === 'foundation') return canPlaceOnFoundation(pile, card);
  return false;
}

/**
 * Por que o move é ilegal (null = legal). Segue a tabela da seção 5, nesta ordem: partida vencida →
 * mesma pilha → destino estoque/descarte (ou inexistente) → F→F → F→T desligado → canPick →
 * mais de uma carta para a fundação → regra de colocação.
 */
export function explainMove(s: GameState, m: Move): IllegalReason | null {
  if (s.status === 'won') return 'game-over';
  if (samePile(m.from, m.to)) return 'same-pile';
  if (m.to.type === 'stock' || m.to.type === 'waste' || !isValidRef(m.to)) return 'invalid-target';
  if (m.from.type === 'foundation') {
    if (m.to.type === 'foundation') return 'invalid-target';
    if (!s.config.allowFoundationToTableau) return 'invalid-target';
  }
  if (!canPick(s, m.from, m.cardIndex)) return 'cannot-pick';
  // canPick garante que a pilha e a carta existem
  const from = getPile(s, m.from)!;
  const card = from[m.cardIndex]!;
  if (m.to.type === 'foundation' && m.cardIndex !== from.length - 1) return 'cannot-place';
  return canPlace(s, m.to, card) ? null : 'cannot-place';
}

export const isLegalMove = (s: GameState, m: Move): boolean => explainMove(s, m) === null;

/**
 * Fundação para onde `card` iria na jogada automática: a do mesmo naipe; senão, para um Ás, a
 * primeira vazia. null se a carta não couber.
 */
export function findFoundationFor(s: GameState, card: Card): number | null {
  const same = s.foundations.findIndex((f) => f[0]?.suit === card.suit);
  if (same !== -1) return canPlaceOnFoundation(s.foundations[same]!, card) ? same : null;
  if (card.rank !== 1) return null;
  const empty = s.foundations.findIndex((f) => f.length === 0);
  return empty === -1 ? null : empty;
}

/** A coluna tem uma carta oculta no topo para virar (ação flip, usada com autoFlip=false)? */
export function canFlip(s: GameState, column: number): boolean {
  if (s.status === 'won') return false;
  const col = getPile(s, { type: 'tableau', index: column });
  const top = col && topOf(col);
  return top !== undefined && !top.faceUp;
}

/** Por que comprar é ilegal (null = legal). Com o estoque vazio NÃO recicla (A4). */
function explainDraw(s: GameState): IllegalReason | null {
  if (s.status === 'won') return 'game-over';
  return s.stock.length === 0 ? 'stock-empty' : null;
}

/** Por que reciclar é ilegal (null = legal). Motivos na ordem da spec. */
function explainRecycle(s: GameState): IllegalReason | null {
  if (s.status === 'won') return 'game-over';
  if (s.stock.length > 0) return 'stock-not-empty';
  if (s.waste.length === 0) return 'waste-empty';
  const max = s.config.maxRecycles;
  return max !== null && s.recycles >= max ? 'recycle-limit' : null;
}

/** Por que a ação é ilegal (null = legal). */
export function explainAction(s: GameState, a: Action): IllegalReason | null {
  switch (a.kind) {
    case 'move':
      return explainMove(s, a.move);
    case 'draw':
      return explainDraw(s);
    case 'recycle':
      return explainRecycle(s);
    case 'flip':
      if (s.status === 'won') return 'game-over';
      return canFlip(s, a.column) ? null : 'not-flippable';
  }
}

export const isLegalAction = (s: GameState, a: Action): boolean => explainAction(s, a) === null;

/**
 * O que o clique no estoque faz: comprar se há cartas; senão reciclar. Sem ação, devolve o motivo
 * ('waste-empty': não faz nada, sem som; 'recycle-limit': ⊘ treme e avisa).
 */
export function stockClickAction(s: GameState): StockClick {
  const action: Action = s.stock.length > 0 ? { kind: 'draw' } : { kind: 'recycle' };
  const reason = explainAction(s, action);
  return reason === null ? { ok: true, action } : { ok: false, reason };
}
