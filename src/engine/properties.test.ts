// @vitest-environment node
// Propriedades do motor inteiro (§9.3), com as ações escolhidas por índice em getLegalActions.
// As principais rodam 1.000 vezes (SLOW=1: 5.000).
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import {
  arbAutoCompleteState,
  arbConfig,
  arbPicks,
  numRuns,
  PROP_TIMEOUT,
} from '../test/arbitraries';
import { arbOps, runSession, withoutCause } from '../test/session';
import { canAutoComplete } from './autoplay';
import { tickTo } from './clock';
import { newGame } from './deck';
import { validateState } from './invariants';
import { getLegalActions } from './legalMoves';
import { foundationCount } from './piles';
import { SCORING, timeTicks, victoryBonus } from './scoring';
import { playBatch, playTurn } from './turn';
import type { ActionResult, GameState } from './types';
import { restoreSnapshot } from './undo';

const ok = (r: ActionResult): Extract<ActionResult, { ok: true }> => {
  if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
  return r;
};

/** Congela o que ainda não está congelado: qualquer mutação dentro do motor lança TypeError. */
function deepFreeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}

const MAIN_RUNS = numRuns(1000, 5000);
const arbBank = fc.integer({ min: -2000, max: 2000 });

/** Tudo de `a` igual a `b`, menos o relógio e o score (que o tempo pode ter mudado). */
const sansClock = (s: GameState) => ({ ...s, elapsedMs: 0, score: 0 });

describe('propriedades do motor', () => {
  fcIt.prop([fc.nat(), arbConfig, arbBank, arbPicks(300), fc.boolean()], { numRuns: MAIN_RUNS })(
    'ações legais mantêm as invariantes, a pontuação nos limites e o estado de entrada intacto',
    (seed, config, bank, picks, autoPlaySafe) => {
      let s = deepFreeze(newGame(seed, config, bank));
      const initial = s.score;
      for (const p of picks) {
        const acts = getLegalActions(s);
        if (acts.length === 0) break;
        const a = acts[p % acts.length]!;
        const r = ok(playTurn(s, a, { autoPlaySafe, checkInvariants: false }));
        expect(validateState(r.state)).toEqual([]);
        expect(r.applied[0]).toEqual(a);
        // +1 jogada por ação aplicada (a do jogador e cada carta da cascata); o auto-flip não conta
        expect(r.state.moveCount).toBe(s.moveCount + r.applied.length);
        const f = foundationCount(r.state);
        if (config.scoring === 'standard') expect(r.state.score).toBeGreaterThanOrEqual(0);
        if (config.scoring === 'vegas') {
          // +5 por carta na fundação, −5 por carta que sai: score = inicial + 5 × cartas lá
          expect(r.state.score).toBe(initial + SCORING.vegas.toFoundation * f);
          expect(r.state.score).toBeLessThanOrEqual(initial + 260);
        }
        if (config.scoring === 'none') expect(r.state.score).toBe(0);
        expect(r.state.status).toBe(f === 52 ? 'won' : 'playing');
        // De onde o auto-completar vale, ele sempre vence
        if (r.state.status === 'playing' && canAutoComplete(r.state))
          expect(
            ok(playBatch(r.state, 'autocomplete', { checkInvariants: false })).state.status,
          ).toBe('won');
        s = deepFreeze(r.state);
      }
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([fc.nat(), arbConfig, arbBank, arbOps(250), fc.boolean()], { numRuns: MAIN_RUNS })(
    'o desfazer é exato: volta tudo menos o relógio, cobra os ticks vividos e o refazer recompõe o estado',
    (seed, config, bank, ops, autoPlaySafe) => {
      const s0 = newGame(seed, config, bank);
      runSession(s0, ops, {
        autoPlaySafe,
        onStep: (op, prev, ss, e) => {
          const g = ss.game;
          expect(validateState(g)).toEqual([]); // inclui score ≥ 0 no Padrão
          // O relógio só anda no tick; desfazer e refazer mantêm o tempo de agora
          expect(g.elapsedMs).toBe(op.op === 'tick' ? prev.elapsedMs + op.ms : prev.elapsedMs);
          if (op.op === 'undo' && e) {
            // Tudo do `before`, menos o relógio, que é o de agora
            expect(sansClock(g)).toEqual(sansClock({ ...e.before, status: 'playing' }));
            // Score: o salvo menos os intervalos de 10 s vividos desde então (oráculo direto)
            const lost = timeTicks(g.elapsedMs) - timeTicks(e.before.elapsedMs);
            const timed = config.scoring === 'standard' && config.timed;
            expect(g.score).toBe(timed ? Math.max(0, e.before.score - 2 * lost) : e.before.score);
            // Refazer logo em seguida volta ao estado exato de antes do desfazer
            expect(restoreSnapshot(g, e.after)).toEqual(prev);
          }
          // O estado é sempre o topo da pilha (ou a distribuição) mais o tempo vivido desde então
          const top = ss.past.at(-1)?.after ?? s0;
          if (g.status !== 'won') expect(g).toEqual(tickTo(top, g.elapsedMs));
        },
      });
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([fc.nat(), arbConfig, arbBank, arbOps(250), fc.boolean()], { numRuns: MAIN_RUNS })(
    'determinismo: mesma seed + mesmas escolhas = mesmo estado e mesma pilha',
    (seed, config, bank, ops, autoPlaySafe) => {
      const a = runSession(newGame(seed, config, bank), ops, { autoPlaySafe });
      const b = runSession(newGame(seed, config, bank), ops, { autoPlaySafe });
      expect(b.game).toEqual(a.game);
      expect(JSON.stringify(withoutCause(b.past))).toBe(JSON.stringify(withoutCause(a.past)));
      expect(b.future.length).toBe(a.future.length);
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([arbAutoCompleteState], { numRuns: MAIN_RUNS })(
    'lema do auto-completar: de qualquer estado com canAutoComplete, termina em won em ≤ 52 passos',
    (s) => {
      expect(canAutoComplete(s)).toBe(true);
      const left = 52 - foundationCount(s);
      const r = ok(playBatch(deepFreeze(s), 'autocomplete'));
      expect(r.state.status).toBe('won');
      expect(r.applied.length).toBe(left);
      expect(r.applied.length).toBeLessThanOrEqual(52);
      expect(r.applied.every((a) => a.kind === 'move' && a.move.to.type === 'foundation')).toBe(
        true,
      );
      expect(r.state.moveCount).toBe(s.moveCount + left);
      expect(validateState(r.state)).toEqual([]);
      expect(r.events.at(-1)).toEqual({ type: 'gameWon', bonus: victoryBonus(s) });
    },
    PROP_TIMEOUT,
  );
});
