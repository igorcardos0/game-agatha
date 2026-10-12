// @vitest-environment node
import { describe, expect, it, test } from 'vitest';
import goldens from './__goldens__/newGame.goldens.json';
import { cardId, RANKS, SUITS } from './cards';
import { DEFAULT_CONFIG, PRESETS, resolveConfig } from './config';
import { createDeck, deal, DEAL_VERSION, initialScore, newGame, restartGame } from './deck';
import { validateState } from './invariants';
import type { GameState } from './types';

const snapshot = (s: GameState) => ({
  stock: s.stock.map((c) => c.id),
  stockFaceUp: s.stock.map((c) => c.faceUp),
  tableau: s.tableau.map((col) => col.map((c) => c.id)),
  tableauFaceUp: s.tableau.map((col) => col.map((c) => c.faceUp)),
});

describe('createDeck', () => {
  it('52 cartas únicas, viradas para baixo, na ordem SUITS × 1..13', () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck.map((c) => c.id)).size).toBe(52);
    expect(deck.every((c) => !c.faceUp)).toBe(true);
    expect(deck.map((c) => c.id)).toEqual(SUITS.flatMap((s) => RANKS.map((r) => cardId(s, r))));
  });
});

describe('deal', () => {
  it('28 cartas nas colunas (coluna n: n − 1 ocultas e o topo virado) e 24 no estoque', () => {
    const { tableau, stock } = deal(createDeck());
    expect(tableau.map((c) => c.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    tableau.forEach((col, n) => {
      expect(col.slice(0, n).every((c) => !c.faceUp)).toBe(true);
      expect(col[n]!.faceUp).toBe(true);
    });
    expect(stock).toHaveLength(24);
    expect(stock.every((c) => !c.faceUp)).toBe(true);
  });

  it('distribui em linhas: a rodada row dá uma carta para cada coluna de row até 6', () => {
    const { tableau, stock } = deal(createDeck()); // baralho sem embaralhar: H1, H2, …
    expect(tableau[0]!.map((c) => c.id)).toEqual(['H1']);
    expect(tableau[1]!.map((c) => c.id)).toEqual(['H2', 'H8']);
    expect(tableau[6]!.map((c) => c.id)).toEqual(['H7', 'H13', 'D5', 'D9', 'D12', 'C1', 'C2']);
    expect(stock[0]!.id).toBe('C3');
    expect(stock[23]!.id).toBe('S13');
  });
});

describe('newGame', () => {
  it('DEAL_VERSION = 1', () => {
    expect(DEAL_VERSION).toBe(1);
    expect(goldens.dealVersion).toBe(DEAL_VERSION);
  });

  // Goldens gerados rodando o JS PURO da spec (antes da adaptação para TS). Mudar SUITS,
  // createDeck, shuffle ou deal quebra este teste: nesse caso, suba DEAL_VERSION.
  test.each(['1', '482913'] as const)('golden da seed %s', (seed) => {
    expect(snapshot(newGame(Number(seed), DEFAULT_CONFIG))).toEqual(goldens.games[seed]);
  });

  it('a distribuição não depende da configuração', () => {
    const a = snapshot(newGame(482913, PRESETS['std-d1']));
    expect(snapshot(newGame(482913, PRESETS['vegas-d3']))).toEqual(a);
  });

  it('estado inicial: contadores zerados, playing, descarte vazio, fundações vazias', () => {
    const s = newGame(5, DEFAULT_CONFIG);
    expect(s).toMatchObject({
      waste: [],
      wasteFanCount: 0,
      foundations: [[], [], [], []],
      config: DEFAULT_CONFIG,
      score: 0,
      moveCount: 0,
      recycles: 0,
      elapsedMs: 0,
      status: 'playing',
      seed: 5,
    });
    expect(validateState(s)).toEqual([]);
  });

  it('normaliza a seed para uint32 (A29)', () => {
    expect(newGame(2 ** 32 + 1, DEFAULT_CONFIG)).toEqual(newGame(1, DEFAULT_CONFIG));
    expect(newGame(-1, DEFAULT_CONFIG).seed).toBe(4294967295);
  });

  it('seeds diferentes dão distribuições diferentes', () => {
    expect(snapshot(newGame(1, DEFAULT_CONFIG))).not.toEqual(snapshot(newGame(2, DEFAULT_CONFIG)));
  });

  test.each([
    ['standard', false, 500, 0],
    ['none', false, 500, 0],
    ['vegas', false, 500, -52],
    ['vegas', true, 500, 448],
    ['vegas', true, -30, -82],
  ] as const)(
    'score inicial: %s (cumulativo %s, saldo %d) → %d',
    (scoring, cumulative, bank, score) => {
      const config = resolveConfig({ ...DEFAULT_CONFIG, scoring, vegasCumulative: cumulative });
      expect(initialScore(config, bank)).toBe(score);
      expect(newGame(1, config, bank).score).toBe(score);
    },
  );

  it('Vegas sem saldo informado começa em −52', () => {
    expect(newGame(1, PRESETS['vegas-d1']).score).toBe(-52);
  });

  test.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'saldo Vegas não finito (%d) conta como 0: o score não vira NaN/±∞',
    (bank) => {
      const config = resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', vegasCumulative: true });
      expect(initialScore(config, bank)).toBe(-52);
      const s = newGame(9, config, bank);
      expect(s.score).toBe(-52);
      expect(validateState(s)).toEqual([]);
      expect(restartGame(s, bank).score).toBe(-52);
    },
  );
});

describe('restartGame', () => {
  it('mesma seed e config, tudo zerado', () => {
    const s = newGame(482913, PRESETS['std-d3']);
    const played: GameState = { ...s, score: 40, moveCount: 12, recycles: 1, elapsedMs: 9000 };
    expect(restartGame(played)).toEqual(s);
  });

  it('Vegas cumulativo: nova aposta sobre o score atual (ou o saldo informado)', () => {
    const config = resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', vegasCumulative: true });
    const s = { ...newGame(9, config, 100), score: 63 };
    expect(restartGame(s).score).toBe(63 - 52);
    expect(restartGame(s, 200).score).toBe(148);
  });

  it('Vegas não cumulativo: sempre −52', () => {
    const s = { ...newGame(9, PRESETS['vegas-d3']), score: 30 };
    expect(restartGame(s).score).toBe(-52);
  });
});
