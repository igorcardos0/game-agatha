// @vitest-environment node
import { describe, expect, it, test } from 'vitest';
import { card, cards, makeState, mv, ref, type StateSpec } from '../test/fixtures';
import { SUITS, RANKS, makeCard } from './cards';
import {
  canFlip,
  canPick,
  canPlace,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  explainAction,
  explainMove,
  findFoundationFor,
  isLegalAction,
  isLegalMove,
  stockClickAction,
} from './rules';
import type { Action, GameConfig, IllegalReason, Move } from './types';

// Mesa da tabela da seção 5: cada caminho tem uma jogada que passa na regra das cartas, para que só
// a permissão do caminho decida.
const BOARD: StateSpec = {
  stock: 'CK CA', // topo: Ás de paus (caberia numa fundação vazia)
  waste: 'S3 D6', // topo: 6♦
  foundations: ['HA H2 H3 H4 H5', 'SA', 'DA D2 D3 D4 D5', ''],
  tableau: [
    '#C9 S7', //          T0: 7♠ aceita 6♦ do descarte
    '#S10 H9 C8 H7', //   T1: bloco C8 H7 vai para o 9♦ de T3
    '#S9 H6 C5', //       T2: bloco H6 C5 (o 6♥ caberia na fundação de copas)
    '#C11 D9', //         T3
    '#H10 S2', //         T4: 2♠ vai para a fundação de espadas
    '#D13 C6', //         T5: 6♣ aceita o 5♥ da fundação
    '', //                T6: vazia
  ],
};

type Row = [desc: string, move: Move, expected: IllegalReason | null, config?: Partial<GameConfig>];

describe('tabela da seção 5 (origem → destino)', () => {
  test.each<Row>([
    ['Descarte → Coluna: sim, 1 carta, regra da coluna', mv('W', 'T0', 1), null],
    ['Descarte → Fundação: sim, 1 carta, regra da fundação', mv('W', 'F2', 1), null],
    ['Coluna → Coluna: sim, bloco a partir de carta visível', mv('T1', 'T3', 2), null],
    ['Coluna → Coluna: regra testada só na 1ª carta do bloco', mv('T1', 'T3', 1), 'cannot-place'],
    ['Coluna → Coluna: topo que não encaixa', mv('T1', 'T3', 3), 'cannot-place'],
    ['Coluna → Fundação: sim, exatamente 1 (o topo)', mv('T4', 'F1', 1), null],
    ['Coluna → Fundação: bloco de 2 é recusado', mv('T2', 'F0', 1), 'cannot-place'],
    ['Fundação → Coluna: configurável, padrão sim', mv('F0', 'T5', 4), null],
    [
      'Fundação → Coluna: desligado',
      mv('F0', 'T5', 4),
      'invalid-target',
      { allowFoundationToTableau: false },
    ],
    ['Fundação → Fundação: não', mv('F1', 'F3', 0), 'invalid-target'],
    ['Estoque → Fundação: não (só clique)', mv('S', 'F3', 1), 'cannot-pick'],
    ['Estoque → Coluna: não (só clique)', mv('S', 'T6', 0), 'cannot-pick'],
    ['Estoque → Descarte: nunca', mv('S', 'W', 1), 'invalid-target'],
    ['Coluna → Descarte: nunca', mv('T0', 'W', 1), 'invalid-target'],
    ['Fundação → Descarte: nunca', mv('F0', 'W', 4), 'invalid-target'],
    ['Descarte → Estoque: nunca', mv('W', 'S', 1), 'invalid-target'],
    ['Coluna → Estoque: nunca', mv('T0', 'S', 1), 'invalid-target'],
    ['Fundação → Estoque: nunca', mv('F0', 'S', 4), 'invalid-target'],
    ['Coluna → ela mesma: não é jogada', mv('T1', 'T1', 2), 'same-pile'],
    ['Descarte → ele mesmo: não é jogada', mv('W', 'W', 1), 'same-pile'],
    ['Fundação → ela mesma: não é jogada', mv('F0', 'F0', 4), 'same-pile'],
  ])('%s', (_desc, move, expected, config) => {
    const s = makeState({ ...BOARD, ...(config ? { config } : {}) });
    expect(explainMove(s, move)).toBe(expected);
    expect(isLegalMove(s, move)).toBe(expected === null);
    expect(isLegalAction(s, { kind: 'move', move })).toBe(expected === null);
  });
});

describe('exemplos do PDF', () => {
  const sevenOfSpades = cards('S7');
  test.each([
    ['H6', true],
    ['D6', true],
    ['C6', false],
    ['S6', false],
    ['H5', false],
    ['H8', false],
  ])('7♠ no topo da coluna recebe %s? %s', (id, ok) => {
    expect(canPlaceOnTableau(sevenOfSpades, card(id))).toBe(ok);
  });

  it('4♦ no topo da fundação aceita só o 5♦', () => {
    const f = cards('DA D2 D3 D4');
    const accepted = SUITS.flatMap((s) => RANKS.map((r) => makeCard(s, r, true))).filter((c) =>
      canPlaceOnFoundation(f, c),
    );
    expect(accepted.map((c) => c.id)).toEqual(['D5']);
  });

  it('fundação vazia aceita só Ás (de qualquer naipe)', () => {
    const accepted = SUITS.flatMap((s) => RANKS.map((r) => makeCard(s, r, true))).filter((c) =>
      canPlaceOnFoundation([], c),
    );
    expect(accepted.map((c) => c.id)).toEqual(['H1', 'D1', 'C1', 'S1']);
  });
});

describe('coluna vazia só aceita Rei', () => {
  test.each(['HK', 'DK', 'CK', 'SK'])('%s entra na coluna vazia', (id) => {
    expect(canPlaceOnTableau([], card(id))).toBe(true);
  });

  test.each(['HQ', 'SA', 'D2'])('%s não entra na coluna vazia', (id) => {
    expect(canPlaceOnTableau([], card(id))).toBe(false);
  });

  it('bloco que começa por Rei pode ir para a coluna vazia; bloco sem Rei, não', () => {
    const s = makeState({ tableau: ['#C2 SK HQ', '', '#D3 HQ C11'] });
    expect(explainMove(s, mv('T0', 'T1', 1))).toBeNull();
    expect(explainMove(s, mv('T2', 'T1', 1))).toBe('cannot-place');
  });
});

describe('canPick', () => {
  const s = makeState(BOARD);
  test.each<[string, string, number, boolean]>([
    ['estoque nunca', 'S', 1, false],
    ['carta oculta da coluna', 'T1', 0, false],
    ['carta visível no meio da coluna', 'T1', 1, true],
    ['topo da coluna', 'T1', 3, true],
    ['topo do descarte', 'W', 1, true],
    ['carta abaixo do topo do descarte', 'W', 0, false],
    ['topo da fundação', 'F0', 4, true],
    ['carta abaixo do topo da fundação', 'F0', 3, false],
    ['índice negativo', 'T1', -1, false],
    ['índice além do topo', 'T1', 4, false],
    ['índice fracionário', 'T1', 1.5, false],
    ['pilha vazia', 'T6', 0, false],
  ])('%s → %s', (_d, key, index, ok) => {
    expect(canPick(s, ref(key), index)).toBe(ok);
  });

  it('referência inexistente', () => {
    expect(canPick(s, { type: 'tableau', index: 9 }, 0)).toBe(false);
    expect(canPick(s, ref('T1'), Number.NaN)).toBe(false);
  });
});

describe('explainMove: casos de borda', () => {
  const s = makeState(BOARD);

  it('carta oculta não pode ser pega', () => {
    expect(explainMove(s, mv('T1', 'T3', 0))).toBe('cannot-pick');
  });

  test.each([-1, 2, 0])('descarte com cardIndex %d fora do topo é recusado (A34)', (i) => {
    expect(explainMove(s, mv('W', 'T0', i))).toBe('cannot-pick');
  });

  it('fundação com cardIndex fora do topo é recusada (A34)', () => {
    expect(explainMove(s, mv('F0', 'T5', 3))).toBe('cannot-pick');
  });

  it('destino ou origem inexistentes', () => {
    expect(explainMove(s, mv('T0', 'T7', 1))).toBe('invalid-target');
    expect(explainMove(s, mv('T0', 'F4', 1))).toBe('invalid-target');
    expect(explainMove(s, mv('T9', 'T0', 0))).toBe('cannot-pick');
  });

  it('partida vencida: nenhuma jogada', () => {
    const won = makeState({ ...BOARD, status: 'won' });
    expect(explainMove(won, mv('W', 'T0', 1))).toBe('game-over');
  });
});

describe('autoFlip desligado: topo oculto', () => {
  const config = { autoFlip: false };

  it('6♥ sobre um 7♠ OCULTO no topo é recusado', () => {
    const s = makeState({ config, waste: 'H6', tableau: ['#C9 #S7'] });
    expect(canPlaceOnTableau(s.tableau[0]!, card('H6'))).toBe(false);
    expect(explainMove(s, mv('W', 'T0', 0))).toBe('cannot-place');
  });

  it('Rei numa coluna só com ocultas é recusado (ela não está vazia)', () => {
    const s = makeState({ config, waste: 'HK', tableau: ['#C9'] });
    expect(canPlaceOnTableau(s.tableau[0]!, card('HK'))).toBe(false);
    expect(explainMove(s, mv('W', 'T0', 0))).toBe('cannot-place');
  });
});

describe('canPlace', () => {
  const s = makeState(BOARD);
  it('só coluna e fundação recebem cartas', () => {
    expect(canPlace(s, ref('T0'), card('D6'))).toBe(true);
    expect(canPlace(s, ref('F2'), card('D6'))).toBe(true);
    expect(canPlace(s, ref('W'), card('D6'))).toBe(false);
    expect(canPlace(s, ref('S'), card('D6'))).toBe(false);
    expect(canPlace(s, { type: 'tableau', index: 8 }, card('SK'))).toBe(false);
  });
});

describe('findFoundationFor', () => {
  const s = makeState({ foundations: ['', 'HA H2', '', 'SA'] });
  test.each<[string, number | null]>([
    ['H3', 1], //   mesmo naipe e cabe
    ['H4', null], // mesmo naipe, não cabe
    ['S2', 3],
    ['DA', 0], //   Ás sem fundação do naipe: a primeira vazia
    ['D2', null], // nada do naipe e não é Ás
  ])('%s → %s', (id, expected) => {
    expect(findFoundationFor(s, card(id))).toBe(expected);
  });

  it('Ás sem fundação vazia → null', () => {
    const full = makeState({ foundations: ['HA', 'DA', 'CA', 'HA'] });
    expect(findFoundationFor(full, card('SA'))).toBeNull();
  });
});

describe('canFlip', () => {
  const s = makeState({ config: { autoFlip: false }, tableau: ['#C9 #S7', 'H5', ''] });
  it('só a coluna com carta oculta no topo', () => {
    expect([0, 1, 2, 7, -1].map((c) => canFlip(s, c))).toEqual([true, false, false, false, false]);
  });
  it('partida vencida: não', () => {
    expect(canFlip({ ...s, status: 'won' }, 0)).toBe(false);
  });
});

describe('stockClickAction', () => {
  test.each<[string, StateSpec, ReturnType<typeof stockClickAction>]>([
    [
      'estoque com cartas → comprar',
      { stock: 'C1', waste: 'H2' },
      { ok: true, action: { kind: 'draw' } },
    ],
    ['estoque vazio → reciclar', { waste: 'H2' }, { ok: true, action: { kind: 'recycle' } }],
    ['estoque e descarte vazios → nada', {}, { ok: false, reason: 'waste-empty' }],
    [
      'Vegas virar 1 sem reciclagens → limite',
      { waste: 'H2', config: { scoring: 'vegas' } },
      { ok: false, reason: 'recycle-limit' },
    ],
    [
      'Vegas virar 3 com 2 reciclagens feitas → limite',
      { waste: 'H2', recycles: 2, config: { scoring: 'vegas', drawCount: 3 } },
      { ok: false, reason: 'recycle-limit' },
    ],
    [
      'Vegas virar 3 com 1 reciclagem feita → reciclar',
      { waste: 'H2', recycles: 1, config: { scoring: 'vegas', drawCount: 3 } },
      { ok: true, action: { kind: 'recycle' } },
    ],
    ['partida vencida', { stock: 'C1', status: 'won' }, { ok: false, reason: 'game-over' }],
  ])('%s', (_d, spec, expected) => {
    expect(stockClickAction(makeState(spec))).toEqual(expected);
  });
});

describe('explainAction / isLegalAction', () => {
  test.each<[string, StateSpec, Action, IllegalReason | null]>([
    ['comprar com estoque', { stock: 'C1' }, { kind: 'draw' }, null],
    [
      'comprar com estoque vazio NÃO recicla (A4)',
      { waste: 'H2' },
      { kind: 'draw' },
      'stock-empty',
    ],
    ['reciclar com estoque', { stock: 'C1', waste: 'H2' }, { kind: 'recycle' }, 'stock-not-empty'],
    ['reciclar sem descarte', {}, { kind: 'recycle' }, 'waste-empty'],
    [
      'reciclar no limite',
      { waste: 'H2', recycles: 2, config: { maxRecycles: 2 } },
      { kind: 'recycle' },
      'recycle-limit',
    ],
    ['reciclar ilimitado', { waste: 'H2', recycles: 50 }, { kind: 'recycle' }, null],
    ['virar carta oculta', { tableau: ['#C9'] }, { kind: 'flip', column: 0 }, null],
    ['virar carta visível', { tableau: ['C9'] }, { kind: 'flip', column: 0 }, 'not-flippable'],
    [
      'comprar com a partida vencida',
      { stock: 'C1', status: 'won' },
      { kind: 'draw' },
      'game-over',
    ],
    [
      'reciclar com a partida vencida',
      { waste: 'H2', status: 'won' },
      { kind: 'recycle' },
      'game-over',
    ],
    [
      'virar com a partida vencida',
      { tableau: ['#C9'], status: 'won' },
      { kind: 'flip', column: 0 },
      'game-over',
    ],
  ])('%s', (_d, spec, action, expected) => {
    const s = makeState(spec);
    expect(explainAction(s, action)).toBe(expected);
    expect(isLegalAction(s, action)).toBe(expected === null);
  });
});
