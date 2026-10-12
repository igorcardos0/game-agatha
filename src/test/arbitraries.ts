// Geradores do fast-check e um enumerador simples de ações para as propriedades do motor.

import { fc } from '@fast-check/vitest';
import { makeCard, RANKS, SUITS } from '@/engine/cards';
import { resolveConfig } from '@/engine/config';
import { COLUMNS, DROP_TARGETS, FOUNDATIONS, getPile, WASTE } from '@/engine/piles';
import { canPlaceOnTableau, isLegalAction } from '@/engine/rules';
import type { Action, Card, GameConfig, GameState, PileRef } from '@/engine/types';
import { makeState } from './fixtures';

/** `SLOW=1` roda as propriedades com 1.000 execuções (npm run test:slow). */
export const SLOW = import.meta.env.SLOW === '1';
export const numRuns = (normal: number, slow = 1000): number => (SLOW ? slow : normal);
/** Folga no tempo-limite dos testes de propriedade. */
export const PROP_TIMEOUT = SLOW ? 180_000 : 30_000;

/**
 * Escolhas de uma partida aleatória. `size: 'max'`: sem ele o fast-check 4 limita o array a ~10
 * itens (tamanho padrão 'small'), mesmo com `maxLength` maior.
 */
export const arbPicks = (maxLength: number, minLength = 0): fc.Arbitrary<number[]> =>
  fc.array(fc.nat(), { minLength, maxLength, size: 'max' });

/** Regras aleatórias; `resolveConfig` calcula o limite de reciclagens. */
export const arbConfig: fc.Arbitrary<GameConfig> = fc
  .record({
    drawCount: fc.constantFrom(1 as const, 3 as const),
    scoring: fc.constantFrom('standard' as const, 'vegas' as const, 'none' as const),
    vegasCumulative: fc.boolean(),
    autoFlip: fc.boolean(),
    allowFoundationToTableau: fc.boolean(),
    timed: fc.boolean(),
  })
  .map(resolveConfig);

/** Candidatas: compra, reciclagem, flips e moves de cada carta pegável para cada destino. */
export function candidateActions(s: GameState): Action[] {
  const out: Action[] = [{ kind: 'draw' }, { kind: 'recycle' }];
  for (let c = 0; c < 7; c++) out.push({ kind: 'flip', column: c });
  const sources: PileRef[] = [WASTE, ...FOUNDATIONS, ...COLUMNS];
  for (const from of sources) {
    const pile = getPile(s, from)!;
    const first = from.type === 'tableau' ? 0 : Math.max(0, pile.length - 1);
    for (let i = first; i < pile.length; i++)
      for (const to of DROP_TARGETS) out.push({ kind: 'move', move: { from, to, cardIndex: i } });
  }
  return out;
}

export const legalActions = (s: GameState): Action[] =>
  candidateActions(s).filter((a) => isLegalAction(s, a));

/**
 * Estado com `canAutoComplete`: parte da mesa vencida e "desjoga" cartas do topo das fundações para
 * as colunas (coluna vazia aceita qualquer carta, como uma distribuída; senão a regra da coluna).
 * Sempre desjoga ao menos uma carta, então sobra trabalho para o auto-completar.
 */
export const arbAutoCompleteState: fc.Arbitrary<GameState> = fc
  .record({
    config: arbConfig,
    order: fc.shuffledSubarray([0, 1, 2, 3], { minLength: 4, maxLength: 4 }),
    picks: arbPicks(120, 1),
    elapsedMs: fc.nat({ max: 900_000 }),
  })
  .map(({ config, order, picks, elapsedMs }) => {
    const foundations: Card[][] = order.map((k) => RANKS.map((r) => makeCard(SUITS[k]!, r, true)));
    const tableau: Card[][] = [[], [], [], [], [], [], []];
    for (const p of picks) {
      const full = foundations.filter((f) => f.length > 0);
      if (full.length === 0) break;
      const f = full[p % full.length]!;
      const card = f[f.length - 1]!;
      const targets = tableau.filter((col) => col.length === 0 || canPlaceOnTableau(col, card));
      if (targets.length === 0) continue;
      f.pop();
      targets[Math.floor(p / full.length) % targets.length]!.push(card);
    }
    const score = config.scoring === 'vegas' ? -52 : 0;
    return { ...makeState({ config, score, elapsedMs }), foundations, tableau };
  });
