import { cardId, RANKS, SUITS } from './cards';
import { mulberry32, normalizeSeed, shuffle } from './rng';
import { SCORING } from './scoring';
import type { Card, GameConfig, GameState, Pile } from './types';

/**
 * Versão da distribuição. Mudar SUITS, createDeck, shuffle ou deal muda o jogo de cada seed e
 * invalida as listas de partidas vencíveis e o diário: nesse caso, suba este número.
 */
export const DEAL_VERSION = 1;

/** 52 cartas viradas para baixo: naipes na ordem de SUITS, valores de 1 a 13. */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS)
    for (const r of RANKS) deck.push({ id: cardId(s, r), suit: s, rank: r, faceUp: false });
  return deck;
}

/**
 * Distribui como na mesa real: na rodada `row` (0 a 6), uma carta para cada coluna de `row` até 6;
 * a que cai na coluna `row` fica virada para cima. O resto vai para o estoque, na mesma ordem.
 */
export function deal(cards: readonly Card[]): { tableau: Pile[]; stock: Pile } {
  const tableau: Card[][] = [[], [], [], [], [], [], []];
  let k = 0;
  for (let row = 0; row < 7; row++)
    for (let col = row; col < 7; col++) tableau[col]!.push({ ...cards[k++]!, faceUp: col === row });
  return { tableau, stock: cards.slice(k) };
}

/**
 * Score inicial: 0 no Padrão e sem pontuação; (cumulativo ? saldo : 0) − 52 no Vegas. Um saldo não
 * finito (estatística corrompida) conta como 0: NaN se espalharia por todas as jogadas.
 */
export function initialScore(config: GameConfig, vegasBank: number): number {
  if (config.scoring !== 'vegas') return 0;
  const bank = config.vegasCumulative && Number.isFinite(vegasBank) ? vegasBank : 0;
  return bank - SCORING.vegas.buyIn;
}

/** Partida nova a partir da seed (mesma ordem de baralho e de distribuição da spec). */
export function newGame(seed: number, config: GameConfig, vegasBank = 0): GameState {
  const s = normalizeSeed(seed);
  const { tableau, stock } = deal(shuffle(createDeck(), mulberry32(s)));
  return {
    stock,
    waste: [],
    wasteFanCount: 0,
    foundations: [[], [], [], []],
    tableau,
    config,
    score: initialScore(config, vegasBank),
    moveCount: 0,
    recycles: 0,
    elapsedMs: 0,
    status: 'playing',
    seed: s,
  };
}

/**
 * Recomeça a mesma distribuição (A25). No Vegas é uma nova aposta: no cumulativo, o saldo de
 * partida é o score atual (a partida que termina vira o saldo), salvo se `vegasBank` vier dado.
 */
export const restartGame = (s: GameState, vegasBank: number = s.score): GameState =>
  newGame(s.seed, s.config, vegasBank);
