// @vitest-environment node
import { describe, expect, it, test } from 'vitest';
import { card, makeState, type StateSpec } from '../test/fixtures';
import { PRESETS } from './config';
import { newGame } from './deck';
import { assertInvariants, validateState } from './invariants';
import type { GameState } from './types';

/** Estado válido de partida em andamento: 52 cartas, o resto no estoque. */
const valid = (spec: StateSpec = {}): GameState =>
  makeState({
    waste: 'D2 D5',
    foundations: ['HA H2 H3', '', 'SA'],
    tableau: ['#C9 #D8 S7 H6', 'SK', '', '#C13 #CQ'],
    ...spec,
    fillStock: true,
  });

describe('validateState', () => {
  it('estados válidos não têm erros', () => {
    expect(validateState(valid())).toEqual([]);
    expect(validateState(newGame(482913, PRESETS['vegas-d3']))).toEqual([]);
    expect(validateState(valid({ config: { autoFlip: false } }))).toEqual([]);
  });

  test.each<[string, GameState, string]>([
    ['1. soma de cartas ≠ 52', makeState({ tableau: ['SK'] }), 'cartas: 1 na mesa (esperado 52)'],
    [
      '1. id repetido',
      { ...valid(), waste: [card('D2'), card('D5'), card('D5')] },
      'cartas: id repetido D5',
    ],
    [
      '1. id que não corresponde ao naipe/valor',
      { ...valid(), waste: [card('D2'), { ...card('D5'), rank: 6 }] },
      'cartas: id D5 não corresponde a diamonds/6',
    ],
    [
      '2. carta virada para cima no estoque',
      (() => {
        const s = valid();
        return { ...s, stock: [{ ...s.stock[0]!, faceUp: true }, ...s.stock.slice(1)] };
      })(),
      'estoque: H4 está virada para cima',
    ],
    [
      '2. carta virada para baixo no descarte',
      { ...valid(), waste: [card('D2'), card('#D5')] },
      'descarte: D5 está virada para baixo',
    ],
    [
      '2. carta virada para baixo na fundação',
      { ...valid(), foundations: [[card('HA'), card('H2'), card('#H3')], [], [card('SA')], []] },
      'fundação 0: H3 está virada para baixo',
    ],
    [
      '3. oculta acima de uma visível',
      valid({ tableau: ['#C9 D8 #S7 H6', 'SK', '', '#C13 #CQ'] }),
      'coluna 0: S7 oculta acima de carta visível',
    ],
    [
      '4. parte visível fora de sequência (mesma cor)',
      valid({ tableau: ['#C9 #D8 S7 C6', 'SK', '', '#C13 #CQ'] }),
      'coluna 0: C6 sobre S7 quebra a sequência',
    ],
    [
      '4. parte visível fora de sequência (valor)',
      valid({ tableau: ['#C9 #D8 S7 H5', 'SK', '', '#C13 #CQ'] }),
      'coluna 0: H5 sobre S7 quebra a sequência',
    ],
    [
      '5. fundação que não começa no Ás',
      valid({ foundations: ['H2 H3', '', 'SA'] }),
      'fundação 0: H2 fora de ordem (esperado hearts/1)',
    ],
    [
      '5. fundação com naipe misturado',
      valid({ foundations: ['HA H2 D3', '', 'SA'] }),
      'fundação 0: D3 fora de ordem (esperado hearts/3)',
    ],
    [
      '5. fundação com valor pulado',
      valid({ foundations: ['HA H3', '', 'SA'] }),
      'fundação 0: H3 fora de ordem (esperado hearts/2)',
    ],
    [
      '4 fundações',
      { ...valid(), foundations: valid().foundations.slice(0, 3) },
      'fundações: 3 (esperado 4)',
    ],
    ['7 colunas', { ...valid(), tableau: [...valid().tableau, []] }, 'colunas: 8 (esperado 7)'],
    [
      'leque com o descarte vazio',
      valid({ waste: '', wasteFanCount: 1 }),
      'leque: 1 com o descarte vazio',
    ],
    ['leque zerado com descarte', valid({ wasteFanCount: 0 }), 'leque: 0 fora de 1..1'],
    [
      'leque maior que o descarte',
      valid({ config: { drawCount: 3 }, wasteFanCount: 3 }),
      'leque: 3 fora de 1..2',
    ],
    [
      'reciclagens acima do limite',
      valid({ config: { scoring: 'vegas', drawCount: 3 }, recycles: 3 }),
      'reciclagens: 3 acima do limite 2',
    ],
    ['reciclagens negativas', valid({ recycles: -1 }), 'reciclagens: -1 negativo'],
    ['pontos negativos no Padrão', valid({ score: -5 }), 'pontos: -5 negativo no Padrão'],
    ['jogadas negativas', valid({ moveCount: -1 }), 'jogadas: -1 negativo'],
    ['tempo negativo', valid({ elapsedMs: -1 }), 'tempo: -1 negativo'],
    // NaN escapa de toda comparação (NaN < 0 é false): a forma do número é checada à parte
    ['pontos NaN', valid({ score: Number.NaN }), 'pontos: NaN não é um número finito'],
    [
      'pontos infinitos (Vegas)',
      valid({ config: { scoring: 'vegas' }, score: Number.NEGATIVE_INFINITY }),
      'pontos: -Infinity não é um número finito',
    ],
    ['tempo NaN', valid({ elapsedMs: Number.NaN }), 'tempo: NaN não é um número finito'],
    [
      'tempo infinito',
      valid({ elapsedMs: Number.POSITIVE_INFINITY }),
      'tempo: Infinity não é um número finito',
    ],
    ['jogadas NaN', valid({ moveCount: Number.NaN }), 'jogadas: NaN não é um inteiro'],
    ['jogadas fracionárias', valid({ moveCount: 1.5 }), 'jogadas: 1.5 não é um inteiro'],
    ['reciclagens NaN', valid({ recycles: Number.NaN }), 'reciclagens: NaN não é um inteiro'],
    ['leque NaN com descarte', valid({ wasteFanCount: Number.NaN }), 'leque: NaN não é um inteiro'],
  ])('%s', (_d, s, message) => {
    expect(validateState(s)).toContain(message);
  });

  it('tempo fracionário (performance.now) é válido', () => {
    expect(validateState(valid({ elapsedMs: 34_023.037000000004 }))).toEqual([]);
  });

  it('Vegas pode ter pontos negativos', () => {
    expect(validateState(valid({ config: { scoring: 'vegas' }, score: -52 }))).toEqual([]);
  });

  it('uma carta oculta no topo (autoFlip=false) é válida', () => {
    expect(validateState(valid({ tableau: ['#C9 #D8', 'SK', '', '#C13 #CQ S7 H6'] }))).toEqual([]);
  });
});

describe('assertInvariants', () => {
  it('não lança com estado válido', () => {
    expect(() => assertInvariants(valid())).not.toThrow();
  });

  it('lança listando todas as quebras', () => {
    expect(() => assertInvariants(valid({ score: -5, recycles: -1 }))).toThrow(
      /Estado inválido:\n- reciclagens: -1 negativo\n- pontos: -5 negativo no Padrão/,
    );
  });
});
