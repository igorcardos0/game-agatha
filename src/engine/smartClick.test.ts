// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it, test } from 'vitest';
import { arbConfig, arbPicks, numRuns, PROP_TIMEOUT } from '../test/arbitraries';
import { makeState, ref, type StateSpec } from '../test/fixtures';
import { MID_GAME, NEAR_WIN } from '../test/positions';
import { applyAction } from './actions';
import { newGame } from './deck';
import { getLegalActions, getValidTargets } from './legalMoves';
import { ALL_PILES, getPile, pileKey } from './piles';
import { isLegalMove } from './rules';
import { findSmartDestination } from './smartClick';
import type { GameState, PileRef } from './types';

/** Destino do clique inteligente como chave curta ('F0', 'T3'…), ou null. */
function smart(s: GameState, from: string, cardIndex: number): string | null {
  const to = findSmartDestination(s, ref(from), cardIndex);
  return to && pileKey(to);
}
const at = (spec: StateSpec, from: string, cardIndex: number) =>
  smart(makeState(spec), from, cardIndex);

/** 'S', 12 → 'SA S2 … S12'. */
const upTo = (suit: string, top: number): string =>
  Array.from({ length: top }, (_, i) => `${suit}${i + 1}`).join(' ');

describe('(1) fundação', () => {
  it('vem antes de qualquer coluna', () => {
    expect(at({ waste: 'H5', foundations: ['HA H2 H3 H4'], tableau: ['S6'] }, 'W', 0)).toBe('F0');
  });

  it('Ás vai para a primeira fundação vazia', () => {
    expect(at({ waste: 'HA', foundations: ['SA'] }, 'W', 0)).toBe('F1');
  });

  it('a fundação do mesmo naipe, em qualquer posição', () => {
    expect(at({ waste: 'H3', foundations: ['SA', 'CA', 'HA H2'] }, 'W', 0)).toBe('F2');
  });

  it('o Rei do fundo da coluna também vai para a fundação', () => {
    expect(at({ foundations: [upTo('S', 12)], tableau: ['SK', ''] }, 'T0', 0)).toBe('F0');
  });

  it('bloco (carta do meio) nunca vai para a fundação', () => {
    // H2 caberia sobre o Ás de copas, mas leva o Ás de espadas junto
    const spec: StateSpec = { foundations: ['HA'], tableau: ['#C9 H2 SA', 'D5', 'C3'] };
    expect(at(spec, 'T0', 1)).toBe('T2');
    expect(at({ ...spec, tableau: ['#C9 H2 SA', 'D5'] }, 'T0', 1)).toBeNull();
    // o topo (uma carta só) vai
    expect(at(spec, 'T0', 2)).toBe('F1');
  });
});

describe('(2) coluna não vazia', () => {
  it('empate entre colunas → a de menor índice (a mão do layout não muda a ordem)', () => {
    const spec: StateSpec = { waste: 'H7', tableau: ['', 'D8', 'C8', 'H2', 'S8'] };
    expect(at(spec, 'W', 0)).toBe('T2');
  });

  it('bloco a partir de carta visível vai inteiro', () => {
    expect(at({ tableau: ['#D2 H8 S7', 'D9', 'C9'] }, 'T0', 1)).toBe('T2');
  });

  it('carta que não é Rei nunca vai para coluna vazia: sem destino, treme (null)', () => {
    expect(at({ waste: 'D7', tableau: ['', 'H8', '', 'D2'] }, 'W', 0)).toBeNull();
  });
});

describe('(3) coluna vazia, só para Rei', () => {
  it('a coluna vazia mais à esquerda', () => {
    expect(at({ waste: 'HK', tableau: ['C5', '', 'D9', ''] }, 'W', 0)).toBe('T1');
  });

  it('Rei já no fundo da coluna de origem não muda de coluna', () => {
    expect(at({ tableau: ['SK HQ', 'D4', '', 'C7'] }, 'T0', 0)).toBeNull();
    expect(at({ tableau: ['C7', 'SK', ''] }, 'T1', 0)).toBeNull();
  });

  it('Rei sobre cartas ocultas vai (revela a de baixo)', () => {
    expect(at({ tableau: ['#C2 #D7 HK CQ', 'D4', '', ''] }, 'T0', 2)).toBe('T2');
  });
});

describe('origem na fundação', () => {
  const spec: StateSpec = { foundations: ['HA H2 H3'], tableau: ['D4', 'S4', 'C4'] };

  it('vai para a coluna (F→T ligado)', () => {
    expect(at(spec, 'F0', 2)).toBe('T1');
  });

  it('nada com F→T desligado', () => {
    expect(at({ ...spec, config: { allowFoundationToTableau: false } }, 'F0', 2)).toBeNull();
  });

  it('nunca para outra fundação', () => {
    expect(at({ foundations: ['SA', ''], tableau: ['D9'] }, 'F0', 0)).toBeNull();
  });

  it('o Rei da fundação vai para a coluna vazia', () => {
    expect(at({ foundations: [upTo('C', 13)], tableau: ['D4', '', 'H9'] }, 'F0', 12)).toBe('T1');
  });
});

describe('autoFlip=false: coluna com topo oculto', () => {
  const config = { autoFlip: false };

  it('não recebe carta (vale a próxima coluna que aceita)', () => {
    expect(at({ waste: 'H6', tableau: ['#S7', 'C7'], config }, 'W', 0)).toBe('T1');
  });

  it('não conta como vazia para um Rei', () => {
    expect(at({ waste: 'HK', tableau: ['#C3 #D5', 'D4'], config }, 'W', 0)).toBe('T2');
    const full = ['#C3 #D5', 'D4', 'H4', 'D8', 'C2', 'C6', 'S10'];
    expect(at({ waste: 'HK', tableau: full, config }, 'W', 0)).toBeNull();
  });
});

describe('carta que não pode ser pega → null', () => {
  const spec: StateSpec = { stock: 'D6', waste: 'C9 HA', tableau: ['#C2 #D7 HK CQ', '', ''] };

  test.each<[string, string, number]>([
    ['carta oculta', 'T0', 1],
    ['estoque', 'S', 0],
    ['descarte fora do topo', 'W', 0],
    ['pilha vazia', 'T1', 0],
    ['coluna inexistente', 'T9', 0],
  ])('%s', (_desc, from, cardIndex) => {
    expect(at(spec, from, cardIndex)).toBeNull();
  });

  it('partida vencida', () => {
    expect(at(spec, 'W', 1)).toBe('F0');
    expect(at({ ...spec, status: 'won' }, 'W', 1)).toBeNull();
  });
});

describe('posição de meio de jogo', () => {
  test.each<[string, string, number, string | null]>([
    ['7♠ do descarte → 8♥', 'W', 2, 'T1'],
    ['3♥ da fundação → 4♠', 'F0', 2, 'T5'],
    ['Rei do fundo, só com coluna vazia → treme', 'T0', 0, null],
    ['bloco 9♠ 8♥ → 10♦', 'T1', 2, 'T0'],
    ['bloco 7♣ 6♥ → 8♥', 'T2', 4, 'T1'],
    ['6♥ sem destino → treme', 'T2', 5, null],
    ['Ás de paus → a única fundação vazia', 'T3', 4, 'F2'],
  ])('%s', (_desc, from, cardIndex, expected) => {
    expect(smart(MID_GAME, from, cardIndex)).toBe(expected);
  });

  it('na quase vitória, o 10♠ vai para a fundação, não fica na coluna', () => {
    expect(smart(NEAR_WIN, 'T1', 3)).toBe('F1');
    expect(smart(NEAR_WIN, 'T1', 0)).toBeNull(); // Rei do fundo
  });
});

// ---------------------------------------------------------------------------------------------
// Propriedade: o resultado é o que a regra da spec escolhe entre os destinos legais.

/** Regra da spec aplicada à lista de destinos legais (getValidTargets, já testada à parte). */
function expectedByRule(s: GameState, from: PileRef, cardIndex: number): PileRef | null {
  const targets = getValidTargets(s, from, cardIndex);
  const kingAtBottom = from.type === 'tableau' && cardIndex === 0;
  const isEmpty = (t: PileRef) => getPile(s, t)!.length === 0;
  return (
    targets.find((t) => t.type === 'foundation') ??
    targets.find((t) => t.type === 'tableau' && !isEmpty(t)) ??
    (kingAtBottom ? undefined : targets.find((t) => t.type === 'tableau')) ??
    null
  );
}

describe('propriedades', () => {
  // arbPicks (size: 'max'): partidas de até 150 jogadas, até o meio e o fim do jogo
  fcIt.prop([fc.nat(), arbConfig, arbPicks(150)], { numRuns: numRuns(60) })(
    'em partidas jogadas: segue a prioridade da spec e devolve só moves legais',
    (seed, config, picks) => {
      let s = newGame(seed, config);
      for (const p of [0, ...picks]) {
        for (const from of ALL_PILES) {
          const pile = getPile(s, from)!;
          for (let i = 0; i < pile.length; i++) {
            const to = findSmartDestination(s, from, i);
            expect(to).toEqual(expectedByRule(s, from, i));
            if (to) expect(isLegalMove(s, { from, to, cardIndex: i })).toBe(true);
          }
        }
        const acts = getLegalActions(s);
        if (acts.length === 0) break;
        const r = applyAction(s, acts[p % acts.length]!);
        if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
        s = r.state;
      }
    },
    PROP_TIMEOUT,
  );
});
