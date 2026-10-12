import { COLUMNS, FOUNDATIONS, getPile, WASTE } from './piles';
import { canFlip, canPick, canPlaceOnFoundation, canPlaceOnTableau, isLegalAction } from './rules';
import type { Action, Card, GameState, Move, PileRef } from './types';

const DRAW: Action = { kind: 'draw' };
const RECYCLE: Action = { kind: 'recycle' };

/**
 * Põe em `out` todos os moves do bloco que começa em `card` (= origem[cardIndex]), com os destinos
 * na ordem de DROP_TARGETS: F0–F3 (só carta única e nunca F→F) e depois T0–T6, sem a própria
 * coluna. Quem chama garante que a carta pode ser pega e que o caminho é permitido (F→T ligado).
 *
 * Desempenho: antes da regra, um pré-filtro só pelo valor, que é condição necessária dela (fundação:
 * topo + 1 ou Ás na vazia; coluna: topo − 1 ou Rei na vazia). Quem decide continua sendo
 * canPlaceOnFoundation / canPlaceOnTableau; o filtro só evita chamá-las para destinos impossíveis.
 */
function pushMoves(
  s: GameState,
  from: PileRef,
  cardIndex: number,
  card: Card,
  single: boolean,
  out: Move[],
): void {
  const { rank } = card;
  if (single && from.type !== 'foundation') {
    for (let f = 0; f < 4; f++) {
      const pile = s.foundations[f]!;
      const top = pile[pile.length - 1];
      if ((top ? top.rank + 1 : 1) === rank && canPlaceOnFoundation(pile, card))
        out.push({ from, to: FOUNDATIONS[f]!, cardIndex });
    }
  }
  const own = from.type === 'tableau' ? from.index : -1;
  for (let c = 0; c < 7; c++) {
    const col = s.tableau[c]!;
    const top = col[col.length - 1];
    if (c !== own && (top ? top.rank - 1 : 13) === rank && canPlaceOnTableau(col, card))
      out.push({ from, to: COLUMNS[c]!, cardIndex });
  }
}

/**
 * Todas as jogadas (moves) legais: cada carta que pode ser pega × cada destino que a aceita. Ordem
 * estável: origens descarte, F0–F3, T0–T6 (cardIndex crescente); destinos F0–F3, T0–T6. Inclui as
 * legais mas inúteis (ex.: Rei do fundo para coluna vazia); quem filtra é a dica. Vazia se vencida.
 */
export function getLegalMoves(s: GameState): Move[] {
  const out: Move[] = [];
  if (s.status === 'won') return out;
  const w = s.waste.length - 1;
  const wasteTop = s.waste[w];
  if (wasteTop?.faceUp) pushMoves(s, WASTE, w, wasteTop, true, out);
  if (s.config.allowFoundationToTableau) {
    for (let f = 0; f < 4; f++) {
      const pile = s.foundations[f]!;
      const top = pile[pile.length - 1];
      if (top?.faceUp) pushMoves(s, FOUNDATIONS[f]!, pile.length - 1, top, true, out);
    }
  }
  for (let c = 0; c < 7; c++) {
    const col = s.tableau[c]!;
    // Coluna: qualquer carta visível pode ser pega (leva junto as de cima)
    for (let i = 0; i < col.length; i++) {
      const card = col[i]!;
      if (card.faceUp) pushMoves(s, COLUMNS[c]!, i, card, i === col.length - 1, out);
    }
  }
  return out;
}

/**
 * Todas as ações legais: os moves de `getLegalMoves`, depois comprar ou reciclar (no máximo uma
 * das duas vale) e por fim `flip` de cada coluna com carta oculta no topo (só acontece com
 * autoFlip=false). Vazia se a partida está vencida.
 */
export function getLegalActions(s: GameState): Action[] {
  if (s.status === 'won') return [];
  const out: Action[] = getLegalMoves(s).map((move): Action => ({ kind: 'move', move }));
  if (isLegalAction(s, DRAW)) out.push({ kind: 'draw' });
  if (isLegalAction(s, RECYCLE)) out.push({ kind: 'recycle' });
  for (let c = 0; c < 7; c++) if (canFlip(s, c)) out.push({ kind: 'flip', column: c });
  return out;
}

/**
 * Destinos legais para a carta `cardIndex` de `from` (e as de cima), na ordem de DROP_TARGETS.
 * Usado para acender as pilhas durante o arraste. Vazio se a carta não pode ser pega.
 */
export function getValidTargets(s: GameState, from: PileRef, cardIndex: number): PileRef[] {
  if (s.status === 'won' || !canPick(s, from, cardIndex)) return [];
  if (from.type === 'foundation' && !s.config.allowFoundationToTableau) return [];
  // canPick garante que a pilha e a carta existem
  const pile = getPile(s, from)!;
  const moves: Move[] = [];
  pushMoves(s, from, cardIndex, pile[cardIndex]!, cardIndex === pile.length - 1, moves);
  return moves.map((m) => m.to);
}
