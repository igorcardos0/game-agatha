// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it, test } from 'vitest';
import { arbConfig, arbPicks, numRuns, PROP_TIMEOUT } from '../test/arbitraries';
import { makeState, mv, ref, type StateSpec } from '../test/fixtures';
import { MID_GAME, NEAR_WIN, START } from '../test/positions';
import { applyAction } from './actions';
import { createDeck, newGame } from './deck';
import { validateState } from './invariants';
import { getLegalActions, getLegalMoves, getValidTargets } from './legalMoves';
import { ALL_PILES, getPile, pileKey } from './piles';
import { isLegalAction, isLegalMove } from './rules';
import type { Action, Card, GameState, Move, Pile, PileRef } from './types';

/** Move → 'T1:2→T0' (origem:cardIndex→destino), para comparar listas de forma legível. */
const fmt = (m: Move): string => `${pileKey(m.from)}:${m.cardIndex}→${pileKey(m.to)}`;
const movesOf = (s: GameState): string[] => getLegalMoves(s).map(fmt);
const targetsOf = (s: GameState, from: string, cardIndex: number): string[] =>
  getValidTargets(s, ref(from), cardIndex).map(pileKey);
const withConfig = (s: GameState, config: Partial<GameState['config']>): GameState => ({
  ...s,
  config: { ...s.config, ...config },
});

// ---------------------------------------------------------------------------------------------
// Força bruta: toda origem × todo cardIndex × todo destino, filtrados por isLegalMove. Percorrer
// ALL_PILES (estoque, descarte, F0–F3, T0–T6) dá exatamente a ordem documentada de getLegalMoves.

function bruteMoves(s: GameState): Move[] {
  const out: Move[] = [];
  for (const from of ALL_PILES) {
    const pile = getPile(s, from)!;
    for (let cardIndex = 0; cardIndex < pile.length; cardIndex++)
      for (const to of ALL_PILES) {
        const m: Move = { from, to, cardIndex };
        if (isLegalMove(s, m)) out.push(m);
      }
  }
  return out;
}

function bruteActions(s: GameState): Action[] {
  const rest: Action[] = [
    { kind: 'draw' },
    { kind: 'recycle' },
    ...[0, 1, 2, 3, 4, 5, 6].map((column): Action => ({ kind: 'flip', column })),
  ];
  return [
    ...bruteMoves(s).map((move): Action => ({ kind: 'move', move })),
    ...rest.filter((a) => isLegalAction(s, a)),
  ];
}

describe('posições fixas (as mesmas do benchmark)', () => {
  it('são estados válidos', () => {
    for (const s of [START, MID_GAME, NEAR_WIN]) expect(validateState(s)).toEqual([]);
  });

  it('início (newGame(1)): 3 jogadas, mais a compra', () => {
    // Topos: Q♦ 3♠ 9♣ 9♥ 7♠ 8♥ 4♦ → 3♠ no 4♦, 7♠ no 8♥, 8♥ no 9♣
    expect(movesOf(START)).toEqual(['T1:1→T6', 'T4:4→T5', 'T5:5→T2']);
    expect(getLegalActions(START)).toHaveLength(4);
    expect(getLegalActions(START).at(-1)).toEqual({ kind: 'draw' });
  });

  it('meio de jogo: 6 jogadas, mais a compra', () => {
    expect(movesOf(MID_GAME)).toEqual([
      'W:2→T1', //  7♠ do descarte no 8♥
      'F0:2→T5', // 3♥ da fundação no 4♠ (F→T)
      'T0:0→T6', // Rei do fundo para a coluna vazia: legal, só inútil
      'T1:2→T0', // bloco 9♠ 8♥ no 10♦
      'T2:4→T1', // bloco do meio 7♣ 6♥ no 8♥
      'T3:4→F2', // Ás de paus para a única fundação vazia
    ]);
    expect(getLegalActions(MID_GAME).map((a) => a.kind)).toEqual([
      ...Array<string>(6).fill('move'),
      'draw',
    ]);
  });

  it('quase vitória: 17 jogadas, mais a reciclagem', () => {
    expect(movesOf(NEAR_WIN)).toEqual([
      'W:2→F3',
      'F0:9→T2',
      'F2:10→T4',
      'T0:0→T5',
      'T0:0→T6',
      'T0:1→F2',
      'T1:0→T5',
      'T1:0→T6',
      'T1:1→T3',
      'T1:2→T4',
      'T1:3→F1',
      'T2:0→T5',
      'T2:0→T6',
      'T2:2→T0',
      'T3:0→T5',
      'T3:0→T6',
      'T4:0→T3',
    ]);
    expect(getLegalActions(NEAR_WIN)).toHaveLength(18);
    expect(getLegalActions(NEAR_WIN).at(-1)).toEqual({ kind: 'recycle' });
  });

  test.each([
    ['início', START, 3],
    ['meio de jogo', MID_GAME, 5],
    ['quase vitória', NEAR_WIN, 15],
  ])('%s com F→T desligado: %d jogadas', (_name, s, n) => {
    const moves = getLegalMoves(withConfig(s, { allowFoundationToTableau: false }));
    expect(moves).toHaveLength(n);
    expect(moves.some((m) => m.from.type === 'foundation')).toBe(false);
  });

  it('coincidem com a força bruta', () => {
    for (const s of [START, MID_GAME, NEAR_WIN]) expect(getLegalMoves(s)).toEqual(bruteMoves(s));
  });
});

describe('getLegalMoves', () => {
  it('fundação → coluna respeita allowFoundationToTableau', () => {
    const spec: StateSpec = { foundations: ['HA H2 H3'], tableau: ['S4', 'C4'] };
    expect(movesOf(makeState(spec))).toEqual(['F0:2→T0', 'F0:2→T1']);
    const off = makeState({ ...spec, config: { allowFoundationToTableau: false } });
    expect(movesOf(off)).toEqual([]);
  });

  it('nunca fundação → fundação, nem com uma fundação vazia ao lado', () => {
    const s = makeState({ foundations: ['SA', ''], tableau: ['D9'] });
    expect(movesOf(s)).toEqual([]);
  });

  it('Ás: um move para cada fundação vazia (fundações sem naipe fixo, A11)', () => {
    const s = makeState({ waste: 'HA', foundations: ['', 'SA', '', ''] });
    expect(movesOf(s)).toEqual(['W:0→F0', 'W:0→F2', 'W:0→F3']);
  });

  it('Rei: um move para cada coluna vazia, inclusive o Rei que já está no fundo', () => {
    const s = makeState({ tableau: ['C5', 'HK', '', 'D9', '', 'S7', ''] });
    expect(movesOf(s)).toEqual(['T1:0→T2', 'T1:0→T4', 'T1:0→T6']);
  });

  it('bloco: só a primeira carta é testada e bloco não vai para a fundação', () => {
    // H2 SA (bloco de T0) iria para a fundação de copas se fosse uma carta só
    const s = makeState({ foundations: ['HA'], tableau: ['#C9 H2 SA', 'C3', 'S3'] });
    expect(movesOf(s)).toEqual(['T0:1→T1', 'T0:1→T2', 'T0:2→F1', 'T0:2→F2', 'T0:2→F3']);
  });

  it('cartas ocultas e o estoque nunca são origem', () => {
    const s = makeState({ stock: 'HA', tableau: ['#DK', '#SA #H3', ''] });
    expect(movesOf(s)).toEqual([]);
  });

  it('não inclui uma pilha para ela mesma (nem numa coluna montada fora de ordem)', () => {
    // Estado inválido de propósito: o 8♠ do fundo "caberia" no 9♦ do topo da própria coluna
    const s = makeState({ tableau: ['S8 D9'] });
    expect(movesOf(s)).toEqual([]);
    expect(getLegalMoves(MID_GAME).every((m) => pileKey(m.from) !== pileKey(m.to))).toBe(true);
  });

  it('autoFlip=false: coluna com topo oculto não recebe carta nem conta como vazia', () => {
    const s = makeState({
      waste: 'H6',
      tableau: ['#S7', '#C3 #D5', '#C9 HK', 'D2', 'D4', 'H4', 'D8'],
      config: { autoFlip: false },
    });
    expect(movesOf(s)).toEqual([]);
  });

  it('partida vencida não tem jogadas', () => {
    const won = { ...MID_GAME, status: 'won' as const };
    expect(getLegalMoves(won)).toEqual([]);
    expect(getLegalActions(won)).toEqual([]);
  });
});

describe('getLegalActions', () => {
  it('compra só com estoque; recicla só com o estoque vazio e o descarte com cartas', () => {
    expect(getLegalActions(makeState({ stock: 'H5', tableau: ['D9'] }))).toEqual([
      { kind: 'draw' },
    ]);
    expect(getLegalActions(makeState({ waste: 'H5', tableau: ['D9'] }))).toEqual([
      { kind: 'recycle' },
    ]);
    expect(getLegalActions(makeState({ tableau: ['D9'] }))).toEqual([]);
  });

  it('sem reciclagem quando o limite acabou (Vegas, virar 1: nenhuma)', () => {
    const s = makeState({ waste: 'H5', tableau: ['D9'], config: { scoring: 'vegas' } });
    expect(s.config.maxRecycles).toBe(0);
    expect(getLegalActions(s)).toEqual([]);
  });

  it('flip de cada coluna com topo oculto (autoFlip=false), no fim e por índice', () => {
    const s = makeState({
      stock: 'C2',
      tableau: ['D9', '#S7', 'C8', '#H3 #DK'],
      config: { autoFlip: false },
    });
    expect(getLegalActions(s)).toEqual([
      { kind: 'move', move: mv('T2', 'T0', 0) },
      { kind: 'draw' },
      { kind: 'flip', column: 1 },
      { kind: 'flip', column: 3 },
    ]);
  });

  it('com autoFlip ligado, uma partida nova não tem flip', () => {
    expect(getLegalActions(START).some((a) => a.kind === 'flip')).toBe(false);
  });

  it('toda ação devolvida é aceita por applyAction', () => {
    for (const s of [START, MID_GAME, NEAR_WIN])
      for (const a of getLegalActions(s)) expect(applyAction(s, a).ok).toBe(true);
  });
});

describe('getValidTargets', () => {
  const s = makeState({
    waste: 'C9 D6',
    foundations: ['', 'DA D2 D3 D4 D5', 'HA'],
    tableau: ['#H9 C10 D9 S8 H7', 'C7', '', 'S7', 'DJ', 'SK', '#C2 #C3'],
    config: { autoFlip: false },
  });

  it('segue a ordem de DROP_TARGETS: fundações e depois colunas por índice', () => {
    expect(targetsOf(s, 'W', 1)).toEqual(['F1', 'T1', 'T3']);
  });

  it('bloco não acende fundação; a primeira carta do bloco decide', () => {
    expect(targetsOf(s, 'T0', 1)).toEqual(['T4']); //  C10 D9 S8 H7 no valete de ouros
    expect(targetsOf(s, 'T0', 2)).toEqual([]); //    D9… precisa de um 10 preto no topo
    expect(targetsOf(s, 'T0', 4)).toEqual([]); //    7♥: nem fundação (só tem o Ás), nem 8 preto
  });

  it('Rei: as colunas vazias (o topo oculto com autoFlip=false não conta como vazia)', () => {
    expect(targetsOf(s, 'T5', 0)).toEqual(['T2']);
  });

  it('fundação de origem: só colunas, e nada com F→T desligado', () => {
    const f = makeState({ foundations: ['HA H2 H3', ''], tableau: ['S4', 'C4'] });
    expect(targetsOf(f, 'F0', 2)).toEqual(['T0', 'T1']);
    expect(targetsOf(withConfig(f, { allowFoundationToTableau: false }), 'F0', 2)).toEqual([]);
  });

  test.each<[string, string, number]>([
    ['carta oculta', 'T0', 0],
    ['descarte fora do topo', 'W', 0],
    ['cardIndex negativo', 'W', -1],
    ['cardIndex além do topo', 'T1', 1],
    ['cardIndex fracionário', 'T0', 1.5],
    ['estoque', 'S', 0],
    ['coluna inexistente', 'T7', 0],
    ['pilha vazia', 'T2', 0],
  ])('%s → nenhum destino', (_desc, from, cardIndex) => {
    expect(getValidTargets(s, ref(from), cardIndex)).toEqual([]);
  });

  it('partida vencida → nenhum destino', () => {
    expect(getValidTargets({ ...s, status: 'won' }, ref('W'), 1)).toEqual([]);
  });

  it('cada destino devolvido é um move legal', () => {
    for (const to of getValidTargets(s, ref('W'), 1))
      expect(isLegalMove(s, { from: ref('W'), to, cardIndex: 1 })).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// Propriedades: concordância exata (inclusive a ordem) com a força bruta.

/** Partida jogada com ações escolhidas na força bruta (independente do código testado). */
function playRandom(seed: number, config: GameState['config'], picks: number[]): GameState[] {
  let s = newGame(seed, config);
  const states = [s];
  for (const p of picks) {
    const legal = bruteActions(s);
    if (legal.length === 0) break;
    const r = applyAction(s, legal[p % legal.length]!);
    if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
    s = r.state;
    states.push(s);
  }
  return states;
}

/** Mesa arbitrária (quase sempre inválida): cada carta numa pilha qualquer, face qualquer. */
const arbTable = fc
  .record({
    order: fc.shuffledSubarray(createDeck(), { minLength: 52, maxLength: 52 }),
    where: fc.array(fc.integer({ min: 0, max: 12 }), { minLength: 52, maxLength: 52 }),
    faces: fc.array(fc.boolean(), { minLength: 52, maxLength: 52 }),
    config: arbConfig,
    status: fc.constantFrom('playing' as const, 'blocked' as const, 'won' as const),
    recycles: fc.nat({ max: 3 }),
  })
  .map(({ order, where, faces, config, status, recycles }): GameState => {
    // 0 = estoque, 1 = descarte, 2–5 = fundações, 6–12 = colunas
    const piles: Card[][] = Array.from({ length: 13 }, () => []);
    order.forEach((c, k) => piles[where[k]!]!.push({ ...c, faceUp: faces[k]! }));
    const pile = (i: number): Pile => piles[i]!;
    return {
      ...makeState({ config }),
      stock: pile(0),
      waste: pile(1),
      wasteFanCount: Math.min(config.drawCount, pile(1).length),
      foundations: [2, 3, 4, 5].map(pile),
      tableau: [6, 7, 8, 9, 10, 11, 12].map(pile),
      recycles,
      status,
    };
  });

/** As três funções contra a força bruta num estado qualquer. */
function checkAgainstBruteForce(s: GameState): void {
  const moves = getLegalMoves(s);
  expect(moves).toEqual(bruteMoves(s));
  expect(getLegalActions(s)).toEqual(bruteActions(s));
  for (const from of ALL_PILES) {
    const pile = getPile(s, from)!;
    for (let i = 0; i < pile.length; i++) {
      const expected: PileRef[] = moves
        .filter((m) => pileKey(m.from) === pileKey(from) && m.cardIndex === i)
        .map((m) => m.to);
      expect(getValidTargets(s, from, i)).toEqual(expected);
    }
  }
}

describe('propriedades', () => {
  fcIt.prop([fc.nat(), arbConfig, arbPicks(150)], {
    numRuns: numRuns(60),
  })(
    'em partidas jogadas: igual à força bruta, e toda ação é aceita',
    (seed, config, picks) => {
      for (const s of playRandom(seed, config, picks)) {
        checkAgainstBruteForce(s);
        for (const a of getLegalActions(s)) expect(applyAction(s, a).ok).toBe(true);
      }
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([arbTable], { numRuns: numRuns(300, 3000) })(
    'em mesas arbitrárias (até inválidas): igual à força bruta',
    (s) => checkAgainstBruteForce(s),
    PROP_TIMEOUT,
  );
});
