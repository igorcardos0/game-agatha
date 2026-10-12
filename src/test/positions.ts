// Três posições fixas e válidas (52 cartas), usadas nos testes de legalMoves e nos benchmarks.
// As contagens de jogadas legais de cada uma estão conferidas à mão em legalMoves.test.ts.

import { DEFAULT_CONFIG } from '@/engine/config';
import { newGame } from '@/engine/deck';
import type { GameState } from '@/engine/types';
import { makeState } from './fixtures';

/** 'H', 10 → 'HA H2 … H10' (fundação do Ás até `top`). */
const upTo = (suit: string, top: number): string =>
  Array.from({ length: top }, (_, i) => `${suit}${i + 1}`).join(' ');

/** Início de partida: `newGame(1)` com as regras padrão (3 jogadas legais). */
export const START: GameState = newGame(1, DEFAULT_CONFIG);

/**
 * Meio de jogo (virar 1, Padrão): 6 jogadas legais. Tem descarte → coluna, F→T, Rei do fundo para
 * coluna vazia, bloco coluna → coluna, carta do meio de bloco e Ás para a única fundação vazia.
 * O estoque recebe as 14 cartas que faltam.
 */
export const MID_GAME: GameState = makeState({
  waste: 'C2 S6 S7',
  foundations: ['HA H2 H3', 'SA S2', '', 'DA'],
  tableau: [
    'SK HQ CJ D10',
    '#C3 #H10 S9 H8',
    '#D9 #S5 #C4 D8 C7 H6',
    '#H7 #DK #S10 #C9 CA',
    '#DQ #S8 C10 H9',
    '#HJ #C8 #SJ #D6 H5 S4',
    '',
  ],
  fillStock: true,
  moveCount: 41,
  score: 135,
  elapsedMs: 185_000,
});

/**
 * Quase vitória (virar 1, Padrão): 38 cartas nas fundações, estoque vazio, nenhuma oculta e duas
 * colunas vazias. 17 jogadas legais (muitas são Reis indo para coluna vazia) + reciclar.
 */
export const NEAR_WIN: GameState = makeState({
  waste: 'CJ C10 C9',
  foundations: [upTo('H', 10), upTo('S', 9), upTo('D', 11), upTo('C', 8)],
  tableau: ['SK DQ', 'HK CQ HJ S10', 'CK HQ SJ', 'DK', 'SQ', '', ''],
  moveCount: 160,
  score: 590,
  recycles: 2,
  elapsedMs: 412_000,
});
