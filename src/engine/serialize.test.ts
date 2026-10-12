// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it, test, vi } from 'vitest';
import { arbConfig, numRuns, PROP_TIMEOUT } from '../test/arbitraries';
import { arbOps, runSession, withoutCause, type Session } from '../test/session';
import { DEFAULT_CONFIG, resolveConfig } from './config';
import { DEAL_VERSION, newGame } from './deck';
import { decodeSave, encodeSave, makeSave, SAVE_VERSION, type DecodeResult } from './serialize';
import type { GameState, SavedGame, UndoPolicy } from './types';

// Liga uma invariante quebrada à força: o motor não chega a um estado inválido jogando.
const broken = vi.hoisted(() => ({ on: false }));
vi.mock('./invariants', async (importOriginal) => {
  const mod = await importOriginal<typeof import('./invariants')>();
  return {
    ...mod,
    validateState: (s: GameState) => (broken.on ? ['pontos: forçado'] : mod.validateState(s)),
  };
});

const decoded = (r: DecodeResult) => {
  if (!r.ok) throw new Error(`decodeSave falhou: ${r.error} (${r.detail})`);
  return r;
};

/** Uma partida curta e real: 30 operações da seed 42 (com desfazer e refazer no meio). */
function sampleSession(undoPolicy: UndoPolicy = 'always') {
  const start = newGame(42, resolveConfig({ ...DEFAULT_CONFIG, timed: true }));
  const ops = Array.from({ length: 30 }, (_, i) =>
    i % 7 === 6
      ? { op: 'undo' as const }
      : i % 5 === 4
        ? { op: 'tick' as const, ms: 1234.567 * i }
        : { op: 'play' as const, pick: i * 7919 },
  );
  return runSession(start, ops, { autoPlaySafe: true, undoPolicy });
}

const saveOf = (ss: Session, extra: Partial<SavedGame> = {}): SavedGame => ({
  ...makeSave({
    game: ss.game,
    past: ss.past,
    undoPolicy: 'always',
    vegasBankAtStart: 0,
    dailyKey: null,
    savedAt: 1_790_000_000_000,
  }),
  ...extra,
});

/** JSON do save como objeto solto, para estragar campos à vontade. */
const raw = (save: SavedGame = saveOf(sampleSession())): Record<string, unknown> =>
  JSON.parse(encodeSave(save)) as Record<string, unknown>;

describe('makeSave', () => {
  it('seed, regras e tempo do estado; log = past.map(e => e.log); o futuro não entra', () => {
    const ss = sampleSession();
    expect(ss.past.length).toBeGreaterThan(5);
    const save = makeSave({
      game: ss.game,
      past: ss.past,
      undoPolicy: 'notVegas',
      vegasBankAtStart: 37,
      dailyKey: '2026-10-02',
      savedAt: 123,
    });
    expect(save).toEqual({
      v: SAVE_VERSION,
      deal: DEAL_VERSION,
      seed: 42,
      config: ss.game.config,
      undoPolicy: 'notVegas',
      vegasBankAtStart: 37,
      log: ss.past.map((e) => e.log),
      elapsedMs: ss.game.elapsedMs,
      dailyKey: '2026-10-02',
      savedAt: 123,
    });
  });

  it('saldo Vegas não finito vira 0, como no newGame: o save continua legível', () => {
    const config = resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', vegasCumulative: true });
    for (const bank of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const ss = runSession(newGame(9, config, bank), [{ op: 'play', pick: 3 }], {
        autoPlaySafe: false,
      });
      const made = makeSave({
        game: ss.game,
        past: ss.past,
        undoPolicy: 'always',
        vegasBankAtStart: bank,
        dailyKey: null,
        savedAt: 1,
      });
      expect(made.vegasBankAtStart).toBe(0);
      expect(decoded(decodeSave(encodeSave(made))).state).toEqual(ss.game);
    }
  });
});

describe('encodeSave', () => {
  it('só os campos conhecidos, sempre na mesma ordem', () => {
    const save = saveOf(sampleSession());
    const dirty = {
      ...save,
      extra: 1,
      config: { ...save.config, theme: 'dark' },
      log: [{ ...save.log[0]!, cause: 'tap', actions: [{ kind: 'draw', why: '?' }] }],
    } as unknown as SavedGame;
    const o = JSON.parse(encodeSave(dirty)) as Record<string, unknown>;
    expect(Object.keys(o)).toEqual([
      'v',
      'deal',
      'seed',
      'config',
      'undoPolicy',
      'vegasBankAtStart',
      'log',
      'elapsedMs',
      'dailyKey',
      'savedAt',
    ]);
    expect(Object.keys(o.config as object)).toEqual(Object.keys(DEFAULT_CONFIG));
    expect(o.log).toEqual([{ at: save.log[0]!.at, actions: [{ kind: 'draw' }] }]);
  });

  it('move e flip guardam só os campos da ação', () => {
    const save: SavedGame = {
      ...saveOf(sampleSession()),
      log: [
        {
          at: 0,
          actions: [
            {
              kind: 'move',
              move: {
                from: { type: 'tableau', index: 1, x: 3 } as never,
                to: { type: 'foundation', index: 0 },
                cardIndex: 1,
              },
            },
            { kind: 'flip', column: 2, y: 0 } as never,
            { kind: 'recycle' },
          ],
        },
      ],
    };
    expect((JSON.parse(encodeSave(save)) as SavedGame).log[0]!.actions).toEqual([
      {
        kind: 'move',
        move: {
          from: { type: 'tableau', index: 1 },
          to: { type: 'foundation', index: 0 },
          cardIndex: 1,
        },
      },
      { kind: 'flip', column: 2 },
      { kind: 'recycle' },
    ]);
  });
});

describe('decodeSave', () => {
  it('ida e volta: mesmo save, mesmo estado e mesma pilha (o refazer não volta)', () => {
    const ss = sampleSession();
    const save = saveOf(ss);
    const text = encodeSave(save);
    const r = decoded(decodeSave(text));
    expect(r.save).toEqual(save);
    expect(r.state).toEqual(ss.game);
    expect(withoutCause(r.past)).toEqual(withoutCause(ss.past));
    expect(encodeSave(r.save)).toBe(text);
    // Também aceita o valor já desserializado (storage JSON)
    expect(decoded(decodeSave(JSON.parse(text))).state).toEqual(ss.game);
  });

  test.each<[UndoPolicy, string | null]>([
    ['always', null],
    ['never', '2026-10-02'],
    ['notVegas', null],
  ])('undoPolicy %s e dailyKey %s são preservados', (undoPolicy, dailyKey) => {
    const save = saveOf(sampleSession(undoPolicy), { undoPolicy, dailyKey });
    expect(decoded(decodeSave(encodeSave(save))).save).toMatchObject({ undoPolicy, dailyKey });
  });

  it('Vegas cumulativo: o saldo inicial entra no replay', () => {
    const config = resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', vegasCumulative: true });
    const ss = runSession(newGame(9, config, 200), [{ op: 'play', pick: 3 }], {
      autoPlaySafe: false,
    });
    const r = decoded(decodeSave(encodeSave(saveOf(ss, { vegasBankAtStart: 200 }))));
    expect(r.state).toEqual(ss.game);
    expect(r.state.score).toBeGreaterThanOrEqual(148);
  });

  it('aceita um limite de reciclagens fora da tabela (perfil personalizado)', () => {
    const o = raw();
    o.config = { ...(o.config as object), maxRecycles: 5 };
    expect(decoded(decodeSave(o)).save.config.maxRecycles).toBe(5);
  });

  test.each(['', '{', 'nope', '{"v":1,}'])('JSON malformado (%j) → malformed-json', (text) => {
    expect(decodeSave(text)).toMatchObject({ ok: false, error: 'malformed-json' });
  });

  test.each([
    ['v = 2', { v: 2 }],
    ['v em texto', { v: '1' }],
    ['sem v', { v: undefined }],
  ])('versão errada (%s) → unsupported-version', (_, patch) => {
    expect(decodeSave({ ...raw(), ...patch })).toMatchObject({
      ok: false,
      error: 'unsupported-version',
    });
  });

  it('outro DEAL_VERSION → deal-changed (a seed daria outra distribuição)', () => {
    expect(decodeSave({ ...raw(), deal: DEAL_VERSION + 1 })).toMatchObject({
      ok: false,
      error: 'deal-changed',
    });
  });

  type Patch = (o: Record<string, unknown>) => void;
  const entry = (o: Record<string, unknown>, i = 0) => (o.log as Record<string, unknown>[])[i]!;
  const action = (o: Record<string, unknown>, a: unknown) => {
    entry(o).actions = [a];
  };
  const move = (from: unknown, to: unknown, cardIndex: unknown = 0) => ({
    kind: 'move',
    move: { from, to, cardIndex },
  });
  const T0 = { type: 'tableau', index: 0 };

  const cfg = (o: Record<string, unknown>) => o.config as Record<string, unknown>;

  test.each<[string, Patch, string]>([
    ['seed negativa', (o) => (o.seed = -1), 'seed'],
    ['seed fracionária', (o) => (o.seed = 1.5), 'seed'],
    ['seed acima de uint32', (o) => (o.seed = 2 ** 32), 'seed'],
    ['seed em texto', (o) => (o.seed = '42'), 'seed'],
    ['sem config', (o) => delete o.config, 'config'],
    ['config em lista', (o) => (o.config = []), 'config'],
    ['drawCount 2', (o) => (cfg(o).drawCount = 2), 'config.drawCount'],
    ['scoring desconhecido', (o) => (cfg(o).scoring = 'golf'), 'config.scoring'],
    ['vegasCumulative em texto', (o) => (cfg(o).vegasCumulative = 'yes'), 'config.vegasCumulative'],
    ['timed ausente', (o) => delete cfg(o).timed, 'config.timed'],
    ['maxRecycles negativo', (o) => (cfg(o).maxRecycles = -1), 'config.maxRecycles'],
    ['maxRecycles fracionário', (o) => (cfg(o).maxRecycles = 0.5), 'config.maxRecycles'],
    ['autoFlip numérico', (o) => (cfg(o).autoFlip = 1), 'config.autoFlip'],
    ['undoPolicy desconhecida', (o) => (o.undoPolicy = 'sometimes'), 'undoPolicy'],
    ['saldo fracionário', (o) => (o.vegasBankAtStart = 1.5), 'vegasBankAtStart'],
    ['saldo NaN', (o) => (o.vegasBankAtStart = Number.NaN), 'vegasBankAtStart'],
    ['log não é lista', (o) => (o.log = {}), 'log'],
    ['entrada não é objeto', (o) => (o.log = [7]), 'log[0]'],
    ['at negativo', (o) => (entry(o).at = -1), 'log[0].at'],
    ['at infinito', (o) => (entry(o).at = Number.POSITIVE_INFINITY), 'log[0].at'],
    ['at em texto', (o) => (entry(o).at = '0'), 'log[0].at'],
    ['at voltando', (o) => (entry(o).at = 1e12), 'log[1].at'],
    ['entrada sem ações', (o) => (entry(o).actions = []), 'log[0].actions'],
    ['ações não são lista', (o) => (entry(o).actions = 'draw'), 'log[0].actions'],
    ['ação desconhecida', (o) => action(o, { kind: 'jump' }), 'log[0].actions[0].kind'],
    ['move sem move', (o) => action(o, { kind: 'move' }), 'log[0].actions[0].move'],
    [
      'pilha de tipo desconhecido',
      (o) => action(o, move({ type: 'deck', index: 0 }, T0)),
      'log[0].actions[0].move.from.type',
    ],
    [
      'índice de pilha fora da faixa',
      (o) => action(o, move(T0, { type: 'tableau', index: 7 })),
      'log[0].actions[0].move.to.index',
    ],
    [
      'fundação inexistente',
      (o) => action(o, move(T0, { type: 'foundation', index: 4 })),
      'log[0].actions[0].move.to',
    ],
    [
      'estoque com índice 1',
      (o) => action(o, move({ type: 'stock', index: 1 }, T0)),
      'log[0].actions[0].move.from',
    ],
    [
      'cardIndex 52',
      (o) => action(o, move(T0, { type: 'tableau', index: 1 }, 52)),
      'log[0].actions[0].move.cardIndex',
    ],
    [
      'cardIndex negativo',
      (o) => action(o, move(T0, { type: 'tableau', index: 1 }, -1)),
      'log[0].actions[0].move.cardIndex',
    ],
    ['flip na coluna 7', (o) => action(o, { kind: 'flip', column: 7 }), 'log[0].actions[0].column'],
    ['flip sem coluna', (o) => action(o, { kind: 'flip' }), 'log[0].actions[0].column'],
    [
      'elapsedMs antes da última entrada',
      (o) => (o.elapsedMs = (o.log as { at: number }[]).at(-1)!.at - 1),
      'elapsedMs',
    ],
    ['elapsedMs ausente', (o) => delete o.elapsedMs, 'elapsedMs'],
    ['dailyKey numérico', (o) => (o.dailyKey = 20261002), 'dailyKey'],
    ['dailyKey ausente', (o) => delete o.dailyKey, 'dailyKey'],
    ['savedAt em texto', (o) => (o.savedAt = 'ontem'), 'savedAt'],
  ])('forma inválida: %s → invalid-shape em %s', (_, patch, path) => {
    const o = raw();
    patch(o);
    const r = decodeSave(o);
    expect(r).toMatchObject({ ok: false, error: 'invalid-shape' });
    // detail = "<caminho>: <o que se esperava>"
    expect(r.ok ? null : r.detail.split(': ')[0]).toBe(path);
  });

  test.each(['42', 'null', '"save"', '[]'])(
    'JSON que não é objeto (%s) → invalid-shape',
    (text) => {
      expect(decodeSave(text)).toEqual({
        ok: false,
        error: 'invalid-shape',
        detail: 'save: esperado um objeto',
      });
    },
  );

  it('entradas com o mesmo tempo e elapsedMs igual ao da última entrada são válidas', () => {
    const o = raw();
    const log = o.log as { at: number }[];
    for (const e of log) e.at = 5_000;
    o.elapsedMs = 5_000;
    expect(decodeSave(o).ok).toBe(true);
  });

  it('log que não se reproduz → illegal-log, com a posição', () => {
    const o = raw();
    (o.log as unknown[]).splice(1, 0, { at: entry(o).at, actions: [{ kind: 'recycle' }] });
    expect(decodeSave(o)).toEqual({
      ok: false,
      error: 'illegal-log',
      detail: 'log[1].actions[0]: stock-not-empty',
    });
  });

  it('estado final que não passa em validateState → invalid-state', () => {
    broken.on = true;
    try {
      expect(decodeSave(encodeSave(saveOf(sampleSession())))).toEqual({
        ok: false,
        error: 'invalid-state',
        detail: 'pontos: forçado',
      });
    } finally {
      broken.on = false;
    }
  });
});

const arbUndoPolicy = fc.constantFrom<UndoPolicy>('always', 'never', 'notVegas');

describe('propriedades', () => {
  fcIt.prop(
    [
      fc.nat(),
      arbConfig,
      fc.integer({ min: -2000, max: 2000 }),
      arbOps(200),
      fc.boolean(),
      arbUndoPolicy,
      fc.option(fc.constantFrom('2026-10-02', '2027-01-31'), { nil: null }),
    ],
    { numRuns: numRuns(1000, 5000) },
  )(
    'encode/decode ida e volta: mesmo save, mesmo estado, mesma pilha; o JSON é estável',
    (seed, config, bank, ops, autoPlaySafe, undoPolicy, dailyKey) => {
      const start = newGame(seed, config, bank);
      const ss = runSession(start, ops, { autoPlaySafe, undoPolicy });
      const save = makeSave({
        game: ss.game,
        past: ss.past,
        undoPolicy,
        vegasBankAtStart: bank,
        dailyKey,
        savedAt: 1_790_000_000_000 + seed,
      });
      const text = encodeSave(save);
      const r = decoded(decodeSave(text));
      expect(r.save).toEqual(save);
      expect(r.state).toEqual(ss.game);
      expect(withoutCause(r.past).map((e) => JSON.stringify(e))).toEqual(
        withoutCause(ss.past).map((e) => JSON.stringify(e)),
      );
      expect(encodeSave(r.save)).toBe(text);
    },
    PROP_TIMEOUT,
  );
});
