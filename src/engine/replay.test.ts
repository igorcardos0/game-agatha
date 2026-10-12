// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it } from 'vitest';
import { arbConfig, numRuns, PROP_TIMEOUT } from '../test/arbitraries';
import { arbOps, runSession, withoutCause, type Session } from '../test/session';
import { tick } from './clock';
import { DEFAULT_CONFIG, resolveConfig } from './config';
import { newGame } from './deck';
import { COLUMNS, FOUNDATIONS } from './piles';
import { historyEntry, replay, type ReplaySource } from './replay';
import { playBatch, playTurn } from './turn';
import type { Action, ActionResult, GameConfig, GameState, LogEntry } from './types';

const ok = (r: ActionResult): Extract<ActionResult, { ok: true }> => {
  if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
  return r;
};

const DRAW: Action = { kind: 'draw' };
const SAFE = { autoPlaySafe: true } as const;
const TIMED: GameConfig = resolveConfig({ ...DEFAULT_CONFIG, timed: true });

/** Primeira seed (a partir de 0) cuja distribuição satisfaz `pred`. */
function seedWhere(config: GameConfig, pred: (s: GameState) => boolean): number {
  for (let seed = 0; ; seed++) if (pred(newGame(seed, config))) return seed;
}

/** Seed em que a 1ª compra (virar 1) tira um Ás: a cascata segura o levaria à fundação. */
const ACE_SEED = seedWhere(DEFAULT_CONFIG, (s) => s.stock.at(-1)!.rank === 1);

const src = (seed: number, log: LogEntry[], extra: Partial<ReplaySource> = {}): ReplaySource => ({
  seed,
  config: DEFAULT_CONFIG,
  vegasBankAtStart: 0,
  log,
  ...extra,
});

const replayed = (s: ReplaySource) => {
  const r = replay(s);
  if (!r.ok) throw new Error(`replay falhou: ${r.reason} em ${r.entry}/${r.action}`);
  return r;
};

/** Sessão → o que o save guarda (seed, regras, saldo, log e tempo). */
const sourceOf = (start: GameState, ss: Session, bank: number): ReplaySource => ({
  seed: start.seed,
  config: start.config,
  vegasBankAtStart: bank,
  log: ss.past.map((e) => e.log),
  elapsedMs: ss.game.elapsedMs,
});

/** Comparação rápida das pilhas (estado por estado, em JSON). */
const fingerprint = (ss: Pick<Session, 'past'>) =>
  withoutCause(ss.past).map((e) => JSON.stringify(e));

describe('historyEntry', () => {
  it('log.at = tempo do before; actions = cópia de applied', () => {
    const before = tick(newGame(5, DEFAULT_CONFIG), 1234.5);
    const r = ok(playTurn(before, DRAW));
    const e = historyEntry(before, r.state, r.applied, 'tap');
    expect(e).toEqual({
      before,
      after: r.state,
      log: { at: 1234.5, actions: [DRAW] },
      cause: 'tap',
    });
    expect(e.log.actions).not.toBe(r.applied);
  });
});

describe('replay', () => {
  it('log vazio: a distribuição da seed, com o saldo do Vegas', () => {
    const vegas = resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', vegasCumulative: true });
    const r = replayed(src(7, [], { config: vegas, vegasBankAtStart: 100 }));
    expect(r.state).toEqual(newGame(7, vegas, 100));
    expect(r.state.score).toBe(48);
    expect(r.past).toEqual([]);
  });

  it('1 LogEntry = 1 HistoryEntry, com causa restore', () => {
    const s0 = newGame(3, DEFAULT_CONFIG);
    const a = ok(playTurn(s0, DRAW));
    const b = ok(playTurn(a.state, DRAW));
    const r = replayed(
      src(3, [
        { at: 0, actions: [DRAW] },
        { at: 0, actions: [DRAW] },
      ]),
    );
    expect(r.state).toEqual(b.state);
    expect(r.past).toEqual([
      historyEntry(s0, a.state, [DRAW], 'restore'),
      historyEntry(a.state, b.state, [DRAW], 'restore'),
    ]);
  });

  it('um lote é UMA entrada, com todas as cartas na ordem', () => {
    const s0 = newGame(ACE_SEED, DEFAULT_CONFIG);
    const drawn = ok(playTurn(s0, DRAW)).state;
    const batch = ok(playBatch(drawn, 'autoplay'));
    expect(batch.applied.length).toBeGreaterThanOrEqual(1);
    const log = [
      { at: 0, actions: [DRAW] },
      { at: 0, actions: batch.applied },
    ];
    const r = replayed(src(ACE_SEED, log));
    expect(r.past).toHaveLength(2);
    expect(r.past[1]).toEqual(historyEntry(drawn, batch.state, batch.applied, 'restore'));
    expect(r.state).toEqual(batch.state);
  });

  it('nunca roda a cascata: as jogadas automáticas vêm do log', () => {
    const s0 = newGame(ACE_SEED, DEFAULT_CONFIG);
    // Gravado com a cascata ligada: [compra, Ás → fundação, …]
    const on = ok(playTurn(s0, DRAW, SAFE));
    expect(on.applied[1]).toMatchObject({ kind: 'move', move: { from: { type: 'waste' } } });
    expect(replayed(src(ACE_SEED, [{ at: 0, actions: on.applied }])).state).toEqual(on.state);
    // Gravado com ela desligada: só a compra; o Ás fica no descarte
    const off = ok(playTurn(s0, DRAW));
    const r = replayed(src(ACE_SEED, [{ at: 0, actions: off.applied }]));
    expect(r.state).toEqual(off.state);
    expect(r.state.waste.at(-1)!.rank).toBe(1);
  });

  it('tempo: tick até cada `at` e até o elapsedMs do save, com a penalidade do Padrão', () => {
    // Uma coluna (com ocultas embaixo) tem um Ás no topo: subir vale +10 +5 (auto-flip)
    const seed = seedWhere(TIMED, (s) => s.tableau.some((c, i) => i > 0 && c.at(-1)!.rank === 1));
    const s0 = newGame(seed, TIMED);
    const col = s0.tableau.findIndex((c, i) => i > 0 && c.at(-1)!.rank === 1);
    const up: Action = {
      kind: 'move',
      move: { from: COLUMNS[col]!, to: FOUNDATIONS[0]!, cardIndex: col },
    };
    const a = ok(playTurn(tick(s0, 5_000), up)).state;
    const b = ok(playTurn(tick(a, 27_500.25), DRAW)).state; // 32.500,25 ms: 3 intervalos
    const live = tick(b, 28_499.75); // 61.000 ms: mais 3
    expect([a.score, b.score, live.score]).toEqual([15, 9, 3]);
    const log = [
      { at: 5_000, actions: [up] },
      { at: 32_500.25, actions: [DRAW] },
    ];
    const r = replayed(src(seed, log, { config: TIMED, elapsedMs: 61_000 }));
    expect(r.state).toEqual(live);
    expect(r.past.map((e) => e.before.elapsedMs)).toEqual([5_000, 32_500.25]);
    // Sem elapsedMs, para no tempo da última entrada
    expect(replayed(src(seed, log, { config: TIMED })).state).toEqual(b);
  });

  it('falhas dizem a entrada e a ação', () => {
    const illegal: Action = {
      kind: 'move',
      move: { from: { type: 'waste', index: 0 }, to: { type: 'tableau', index: 0 }, cardIndex: 9 },
    };
    expect(
      replay(
        src(1, [
          { at: 0, actions: [DRAW] },
          { at: 5, actions: [illegal] },
        ]),
      ),
    ).toEqual({
      ok: false,
      reason: 'cannot-pick',
      entry: 1,
      action: 0,
    });
    expect(replay(src(1, [{ at: 0, actions: [DRAW, { kind: 'recycle' }] }]))).toEqual({
      ok: false,
      reason: 'stock-not-empty',
      entry: 0,
      action: 1,
    });
    expect(replay(src(1, [{ at: 0, actions: [] }]))).toEqual({
      ok: false,
      reason: 'empty-entry',
      entry: 0,
      action: 0,
    });
    const back = [
      { at: 10, actions: [DRAW] },
      { at: 9, actions: [DRAW] },
    ];
    expect(replay(src(1, back))).toEqual({
      ok: false,
      reason: 'time-goes-back',
      entry: 1,
      action: 0,
    });
    expect(replay(src(1, [{ at: Number.NaN, actions: [DRAW] }]))).toMatchObject({
      ok: false,
      reason: 'time-goes-back',
    });
  });
});

describe('propriedades', () => {
  fcIt.prop(
    [fc.nat(), arbConfig, fc.integer({ min: -2000, max: 2000 }), arbOps(250), fc.boolean()],
    { numRuns: numRuns(1000, 5000) },
  )(
    'replay(log) reproduz o estado ao vivo e a pilha de desfazer (com ticks, lotes, desfazer e refazer; com ou sem cascata)',
    (seed, config, bank, ops, autoPlaySafe) => {
      const start = newGame(seed, config, bank);
      const live = runSession(start, ops, { autoPlaySafe });
      const r = replayed(sourceOf(start, live, bank));
      expect(r.state).toEqual(live.game);
      expect(fingerprint(r)).toEqual(fingerprint(live));
      expect(r.past.every((e) => e.cause === 'restore')).toBe(true);
    },
    PROP_TIMEOUT,
  );
});
