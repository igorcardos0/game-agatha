// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it, test } from 'vitest';
import { arbConfig, arbPicks, legalActions, numRuns, PROP_TIMEOUT } from '../test/arbitraries';
import { makeState, mv } from '../test/fixtures';
import { tick } from './clock';
import { resolveConfig } from './config';
import { newGame } from './deck';
import { validateState } from './invariants';
import { playBatch, playTurn } from './turn';
import type { ActionResult, GameState, GameStatus, ScoringMode, UndoPolicy } from './types';
import { canUndo, restoreSnapshot } from './undo';

const ok = (r: ActionResult): Extract<ActionResult, { ok: true }> => {
  if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
  return r;
};

/** Congela o estado inteiro: qualquer mutação lança TypeError. */
function deepFreeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}

const upTo = (letter: string, n: number): string =>
  Array.from({ length: n }, (_, i) => `${letter}${i + 1}`).join(' ');

const SAFE = { autoPlaySafe: true } as const;

describe('canUndo', () => {
  test.each<[UndoPolicy, ScoringMode, GameStatus, boolean]>([
    ['always', 'standard', 'playing', true],
    ['always', 'vegas', 'playing', true],
    ['always', 'none', 'blocked', true], // bloqueio é consultivo (A10)
    ['never', 'standard', 'playing', false],
    ['notVegas', 'standard', 'playing', true],
    ['notVegas', 'none', 'playing', true],
    ['notVegas', 'vegas', 'playing', false],
    ['notVegas', 'standard', 'blocked', true],
    ['always', 'standard', 'won', false],
    ['notVegas', 'standard', 'won', false],
    ['always', 'vegas', 'won', false],
  ])('política %s, %s, %s → %s', (policy, scoring, status, expected) => {
    expect(canUndo(makeState({ config: { scoring }, status }), policy)).toBe(expected);
  });

  it('falso logo depois da jogada que vence, qualquer que seja a política', () => {
    const s = makeState({
      foundations: [upTo('H', 13), upTo('D', 13), upTo('C', 13), upTo('S', 12)],
      tableau: ['S13'],
    });
    expect(canUndo(s, 'always')).toBe(true);
    const r = ok(playTurn(s, { kind: 'move', move: mv('T0', 'F3', 0) }, SAFE));
    expect(r.state.status).toBe('won');
    for (const policy of ['always', 'never', 'notVegas'] as const)
      expect(canUndo(r.state, policy)).toBe(false);
  });
});

describe('restoreSnapshot', () => {
  const timed = (score: number, elapsedMs: number) =>
    deepFreeze(makeState({ config: { timed: true }, score, elapsedMs, fillStock: true }));

  it('o cronômetro não volta e os ticks vividos desde o snapshot são cobrados de novo (A7)', () => {
    const snap = timed(50, 5_000);
    const current = timed(999, 37_000);
    // timeTicks(37.000) − timeTicks(5.000) = 3 → −6
    expect(restoreSnapshot(current, snap)).toEqual({ ...snap, elapsedMs: 37_000, score: 44 });
  });

  it('o tempo restaurado é exatamente o atual, mesmo com frações (sem erro de arredondamento)', () => {
    // a + (b − a) ≠ b para estes dois tempos acumulados
    const snap = timed(50, 34_023.037000000004);
    const current = timed(999, 109_421.583);
    expect(restoreSnapshot(current, snap).elapsedMs).toBe(109_421.583);
  });

  test.each([
    [9_999, 10_000, 50 - 2],
    [10_000, 19_999, 50],
    [0, 100_000, 50 - 20],
    [12_345, 12_345, 50],
  ])('intervalos completos de 10 s: %d → %d ms dá score %d', (from, to, score) => {
    const r = restoreSnapshot(timed(0, to), timed(50, from));
    expect(r.score).toBe(score);
    expect(r.elapsedMs).toBe(to);
  });

  it('piso 0 no Padrão', () => {
    expect(restoreSnapshot(timed(0, 60_000), timed(4, 0)).score).toBe(0);
  });

  test.each([
    ['Padrão sem tempo', { scoring: 'standard', timed: false }],
    ['Vegas', { scoring: 'vegas', timed: true }],
    ['sem pontuação', { scoring: 'none', timed: true }],
  ] as const)('%s: só o tempo anda, o score salvo volta inteiro', (_, config) => {
    const snap = makeState({ config, score: 50, elapsedMs: 1_000 });
    const r = restoreSnapshot({ ...snap, elapsedMs: 95_000, score: 7 }, snap);
    expect(r).toEqual({ ...snap, elapsedMs: 95_000 });
  });

  it('mesmo instante: devolve o próprio snapshot (compartilhamento estrutural)', () => {
    const snap = timed(10, 4_000);
    expect(restoreSnapshot(timed(30, 4_000), snap)).toBe(snap);
  });

  it("'blocked' volta como 'playing' (a store reavalia o bloqueio)", () => {
    const snap = deepFreeze({ ...timed(10, 4_000), status: 'blocked' as const });
    expect(restoreSnapshot(timed(30, 4_000), snap)).toEqual({ ...snap, status: 'playing' });
  });

  it('snapshot vencido volta como está (o relógio parou na vitória)', () => {
    const won = deepFreeze({ ...timed(10, 40_000), status: 'won' as const });
    expect(restoreSnapshot(timed(30, 90_000), won)).toBe(won);
  });

  it('snapshot "do futuro" (não acontece no histórico): o relógio não volta', () => {
    const snap = timed(10, 50_000);
    expect(restoreSnapshot(timed(30, 20_000), snap)).toBe(snap);
  });

  it('cascata = 1 entrada: desfazer volta a jogada E as automáticas juntas', () => {
    const s = deepFreeze(makeState({ stock: 'H1', fillStock: true }));
    const r = ok(playTurn(s, { kind: 'draw' }, SAFE));
    expect(r.applied).toHaveLength(2);
    expect(restoreSnapshot(r.state, s)).toEqual(s);
  });

  it('lote = 1 entrada: desfazer volta o auto-jogar inteiro', () => {
    const s = deepFreeze(
      makeState({ waste: 'C2', tableau: ['H1', 'C1'], foundations: [], fillStock: true }),
    );
    const r = ok(playBatch(s, 'autoplay'));
    expect(r.applied).toHaveLength(3);
    expect(restoreSnapshot(r.state, s)).toEqual(s);
  });
});

/** Configuração Padrão cronometrada (onde o tempo mexe no score). */
const arbTimed = arbConfig.map((c) => resolveConfig({ ...c, scoring: 'standard', timed: true }));

type Op =
  { op: 'play'; pick: number } | { op: 'tick'; ms: number } | { op: 'undo' } | { op: 'redo' };
const arbOps: fc.Arbitrary<Op[]> = fc.array(
  fc.oneof(
    fc.record({ op: fc.constant('play' as const), pick: fc.nat() }),
    fc.record({ op: fc.constant('tick' as const), ms: fc.integer({ min: 0, max: 25_000 }) }),
    fc.constant({ op: 'undo' as const }),
    fc.constant({ op: 'redo' as const }),
  ),
  { maxLength: 200, size: 'max' },
);

describe('propriedades', () => {
  fcIt.prop([fc.nat(), arbConfig, arbPicks(400), fc.boolean()], { numRuns: numRuns(150) })(
    'ações legais mantêm invariantes e o desfazer é exato',
    (seed, config, picks, autoPlaySafe) => {
      let s = newGame(seed, config);
      for (const p of picks) {
        const acts = legalActions(s);
        if (acts.length === 0 || s.status === 'won') break;
        const r = ok(playTurn(s, acts[p % acts.length]!, { autoPlaySafe }));
        expect(validateState(r.state)).toEqual([]);
        expect(restoreSnapshot(r.state, s)).toEqual({ ...s, status: 'playing' });
        if (config.scoring === 'standard') expect(r.state.score).toBeGreaterThanOrEqual(0);
        s = r.state;
      }
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([fc.nat(), fc.oneof(arbConfig, arbTimed), arbOps, fc.boolean()], {
    numRuns: numRuns(150),
  })(
    'tick intercalado com desfazer/refazer: o cronômetro não volta, o Padrão nunca fica negativo, desfazer tudo = distribuição + tempo',
    (seed, config, ops, autoPlaySafe) => {
      const s0 = newGame(seed, config);
      let s = s0;
      let elapsed = 0;
      const past: { before: GameState; after: GameState }[] = [];
      let future: typeof past = [];
      for (const o of ops) {
        const prevElapsed = s.elapsedMs;
        if (o.op === 'tick') {
          if (s.status !== 'won') elapsed += o.ms;
          s = tick(s, o.ms);
        } else if (o.op === 'play') {
          const acts = legalActions(s);
          if (acts.length === 0 || s.status === 'won') continue;
          const r = ok(playTurn(s, acts[o.pick % acts.length]!, { autoPlaySafe }));
          past.push({ before: s, after: r.state });
          future = [];
          s = r.state;
        } else if (o.op === 'undo') {
          const e = past.at(-1);
          if (!e || !canUndo(s, 'always')) continue;
          past.pop();
          future.push(e);
          const undone = restoreSnapshot(s, e.before);
          // refazer logo em seguida recompõe o estado exato
          expect(restoreSnapshot(undone, e.after)).toEqual(s);
          s = undone;
        } else {
          const e = future.pop();
          if (!e) continue;
          past.push(e);
          s = restoreSnapshot(s, e.after);
        }
        expect(validateState(s)).toEqual([]); // inclui score ≥ 0 no Padrão
        expect(s.elapsedMs).toBeGreaterThanOrEqual(prevElapsed);
        expect(s.elapsedMs).toBe(elapsed);
      }
      if (s.status === 'won') return;
      while (past.length > 0) s = restoreSnapshot(s, past.pop()!.before);
      expect(s).toEqual(tick(s0, elapsed));
    },
    PROP_TIMEOUT,
  );
});
