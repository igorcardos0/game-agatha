// Benchmarks do motor (npm run bench). Meta da Etapa 1: getLegalMoves < 20 µs no desktop.
// Vitest 5: o `bench` vem do contexto do teste e roda com `bench.compare(...)`.
import { describe, test } from 'vitest';
import { MID_GAME, NEAR_WIN, START } from '../test/positions';
import { runSession, type Op } from '../test/session';
import { DEFAULT_CONFIG } from './config';
import { newGame } from './deck';
import { getLegalActions, getLegalMoves } from './legalMoves';
import { mulberry32 } from './rng';
import { decodeSave, encodeSave, makeSave } from './serialize';
import type { GameState } from './types';

/** Acumula os resultados para o JIT não descartar a chamada medida. */
let sink = 0;

const POSITIONS: ReadonlyArray<readonly [string, GameState]> = [
  ['início de partida (seed 1, 3 jogadas)', START],
  ['meio de jogo (6 jogadas)', MID_GAME],
  ['quase vitória (17 jogadas)', NEAR_WIN],
];

/** Partida longa e fixa para a retomada: 300 jogadas (seed 7), um segundo entre elas. */
function longSave(): string {
  const rand = mulberry32(7);
  const ops: Op[] = [];
  for (let i = 0; i < 300; i++)
    ops.push({ op: 'tick', ms: 1_000 }, { op: 'play', pick: Math.floor(rand() * 1e6) });
  const ss = runSession(newGame(7, { ...DEFAULT_CONFIG, timed: true }), ops, {
    autoPlaySafe: true,
  });
  return encodeSave(
    makeSave({
      game: ss.game,
      past: ss.past,
      undoPolicy: 'always',
      vegasBankAtStart: 0,
      dailyKey: null,
      savedAt: 0,
    }),
  );
}

describe('motor', () => {
  test('getLegalMoves nas 3 posições fixas', async ({ bench }) => {
    // Cópia local: evita o getter do import a cada chamada (custo do module runner, não do motor)
    const legalMoves = getLegalMoves;
    const [first, second, ...rest] = POSITIONS.map(([name, s]) =>
      bench(name, () => {
        sink += legalMoves(s).length;
      }),
    );
    await bench.compare(first!, second!, ...rest);
  });

  test('getLegalActions nas 3 posições fixas', async ({ bench }) => {
    const legalActions = getLegalActions;
    const [first, second, ...rest] = POSITIONS.map(([name, s]) =>
      bench(name, () => {
        sink += legalActions(s).length;
      }),
    );
    await bench.compare(first!, second!, ...rest);
  });

  test('retomada: decodeSave (validação + replay) de uma partida de 300 jogadas', async ({
    bench,
  }) => {
    const text = longSave();
    const decode = decodeSave;
    await bench('decodeSave', () => {
      const r = decode(text);
      sink += r.ok ? r.past.length : 0;
    }).run();
    if (sink < 0) throw new Error('inalcançável');
  });
});
