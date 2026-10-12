import { COLUMNS, FOUNDATIONS, getPile } from './piles';
import { canPick, canPlaceOnTableau, findFoundationFor } from './rules';
import type { GameState, PileRef } from './types';

/**
 * Melhor destino do clique inteligente para a carta `cardIndex` de `from` (e as de cima), ou null
 * (a carta treme). Prioridade da spec:
 * 1. fundação: só carta única e nunca vinda de outra fundação (mesma escolha de `findFoundationFor`);
 * 2. coluna não vazia que aceite o bloco, da esquerda para a direita;
 * 3. coluna vazia, só para Rei e só se ele não estiver já no fundo (índice 0) da coluna de origem.
 * "Esquerda para a direita" é o índice da coluna: a mão do layout (espelhado ou não) não muda nada.
 */
export function findSmartDestination(
  s: GameState,
  from: PileRef,
  cardIndex: number,
): PileRef | null {
  if (s.status === 'won' || !canPick(s, from, cardIndex)) return null;
  if (from.type === 'foundation' && !s.config.allowFoundationToTableau) return null;
  // canPick garante que a pilha e a carta existem
  const pile = getPile(s, from)!;
  const card = pile[cardIndex]!;

  if (from.type !== 'foundation' && cardIndex === pile.length - 1) {
    const f = findFoundationFor(s, card);
    if (f !== null) return FOUNDATIONS[f]!;
  }

  const kingAtBottom = from.type === 'tableau' && cardIndex === 0;
  let empty: PileRef | null = null;
  for (let c = 0; c < 7; c++) {
    if (from.type === 'tableau' && from.index === c) continue;
    const col = s.tableau[c]!;
    if (!canPlaceOnTableau(col, card)) continue;
    if (col.length > 0) return COLUMNS[c]!;
    // Só um Rei passa em canPlaceOnTableau numa coluna vazia
    if (!kingAtBottom) empty ??= COLUMNS[c]!;
  }
  return empty;
}
