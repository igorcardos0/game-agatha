// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it, test } from 'vitest';
import {
  arbAutoCompleteState,
  arbConfig,
  arbPicks,
  candidateActions,
  legalActions,
  numRuns,
  PROP_TIMEOUT,
} from '../test/arbitraries';
import { makeState, mv, pileAt, show, topMove } from '../test/fixtures';
import { applyAction } from './actions';
import { isSafeToAutoPlay, nextAutoPlayMove } from './autoplay';
import { newGame } from './deck';
import { validateState } from './invariants';
import { foundationCount, getPile } from './piles';
import { explainAction, isLegalAction } from './rules';
import { victoryBonus } from './scoring';
import { finalize, isWon, playBatch, playTurn } from './turn';
import type { Action, ActionResult, CardId, GameConfig, GameState } from './types';

const ok = (r: ActionResult): Extract<ActionResult, { ok: true }> => {
  if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
  return r;
};

/** 'H', 4 → 'H1 H2 H3 H4' (fundação do Ás até n). */
const upTo = (letter: string, n: number): string =>
  Array.from({ length: n }, (_, i) => `${letter}${i + 1}`).join(' ');

const SAFE = { autoPlaySafe: true } as const;
const DRAW: Action = { kind: 'draw' };

/** Falta só o Rei de espadas, no topo da coluna 0. */
const nearWin = (extra: Parameters<typeof makeState>[0] = {}) =>
  makeState({
    foundations: [upTo('H', 13), upTo('D', 13), upTo('C', 13), upTo('S', 12)],
    tableau: ['S13'],
    ...extra,
  });

describe('playTurn', () => {
  it('ação ilegal: { ok: false, reason } e nada muda', () => {
    const s = makeState({ tableau: ['S7', 'H5'], fillStock: true });
    expect(playTurn(s, { kind: 'move', move: mv('T1', 'T0', 0) }, SAFE)).toEqual({
      ok: false,
      reason: 'cannot-place',
    });
    expect(playTurn(makeState(), DRAW)).toEqual({ ok: false, reason: 'stock-empty' });
  });

  it('sem autoPlaySafe (e por padrão) = applyAction + finalize: nenhuma cascata', () => {
    const s = makeState({ stock: 'H1', fillStock: true });
    const r = ok(playTurn(s, DRAW, { autoPlaySafe: false }));
    expect(r).toEqual(applyAction(s, DRAW));
    expect(show(pileAt(r.state, 'W'))).toBe('H1');
    expect(playTurn(s, DRAW)).toEqual(r);
  });

  it('com autoPlaySafe a cascata entra no MESMO resultado (uma entrada, A16)', () => {
    const s = makeState({ stock: 'H1', fillStock: true });
    const r = ok(playTurn(s, DRAW, SAFE));
    expect(r.applied).toEqual([DRAW, { kind: 'move', move: mv('W', 'F0', 0) }]);
    expect(r.events).toEqual([
      { type: 'cardsDrawn', cardIds: ['H1'] },
      { type: 'cardsMoved', move: mv('W', 'F0', 0), cardIds: ['H1'], origin: 'safe-auto' },
      { type: 'scoreChanged', delta: 10, reason: 'move' },
    ]);
    expect(r.state.waste).toEqual([]);
    expect(show(pileAt(r.state, 'F0'))).toBe('H1');
    expect(r.state.moveCount).toBe(2);
    expect(r.state.score).toBe(10);
  });

  it('cascata em cadeia depois de um move que revela uma carta', () => {
    const s = makeState({ waste: 'H2', tableau: ['#H1 S5', 'H6'], fillStock: true });
    const r = ok(playTurn(s, { kind: 'move', move: mv('T0', 'T1', 1) }, SAFE));
    expect(r.applied).toEqual([
      { kind: 'move', move: mv('T0', 'T1', 1) },
      { kind: 'move', move: mv('T0', 'F0', 0) },
      { kind: 'move', move: mv('W', 'F0', 0) },
    ]);
    expect(r.events.map((e) => e.type)).toEqual([
      'cardsMoved',
      'cardFlipped',
      'scoreChanged',
      'cardsMoved',
      'scoreChanged',
      'cardsMoved',
      'scoreChanged',
    ]);
    expect(r.state.score).toBe(25);
    expect(r.state.moveCount).toBe(3);
    expect(show(pileAt(r.state, 'F0'))).toBe('H1 H2');
  });

  it('a cascata só leva cartas seguras', () => {
    const s = makeState({
      stock: 'C5',
      foundations: ['H1 H2', 'D1 D2'],
      tableau: ['H3'],
      fillStock: true,
    });
    const r = ok(playTurn(s, DRAW, SAFE));
    expect(r.applied).toEqual([DRAW]);
    expect(show(pileAt(r.state, 'T0'))).toBe('H3');
  });

  describe('F→T e a cascata', () => {
    it('F→T de um 2 com autoPlaySafe ligado deixa o 2 na coluna', () => {
      const s = makeState({ foundations: ['H1 H2'], tableau: ['S3'], score: 50, fillStock: true });
      const r = ok(playTurn(s, { kind: 'move', move: topMove(s, 'F0', 'T0') }, SAFE));
      expect(show(pileAt(r.state, 'T0'))).toBe('S3 H2');
      expect(show(pileAt(r.state, 'F0'))).toBe('H1');
      expect(r.applied).toHaveLength(1);
      expect(r.state.score).toBe(35); // −15, sem o +10 de volta
      expect(r.state.moveCount).toBe(1);
    });

    it('só a carta tirada fica de fora: outra segura ainda sobe', () => {
      const s = makeState({
        waste: 'D2',
        foundations: ['H1 H2', 'D1'],
        tableau: ['S3'],
        fillStock: true,
      });
      const r = ok(playTurn(s, { kind: 'move', move: topMove(s, 'F0', 'T0') }, SAFE));
      expect(r.applied).toEqual([
        { kind: 'move', move: mv('F0', 'T0', 1) },
        { kind: 'move', move: mv('W', 'F1', 0) },
      ]);
      expect(show(pileAt(r.state, 'T0'))).toBe('S3 H2');
      expect(show(pileAt(r.state, 'F1'))).toBe('D1 D2');
    });

    it('a exclusão vale só para a jogada: na ação seguinte o 2 volta a ser candidato', () => {
      const s = makeState({ foundations: ['H1 H2'], tableau: ['S3'], fillStock: true });
      const r1 = ok(playTurn(s, { kind: 'move', move: topMove(s, 'F0', 'T0') }, SAFE));
      const r2 = ok(playTurn(r1.state, DRAW, SAFE));
      expect(r2.applied).toEqual([DRAW, { kind: 'move', move: mv('T0', 'F0', 1) }]);
    });
  });

  describe('vitória (finalize)', () => {
    it('última carta: status won, bônus e eventos na ordem', () => {
      const s = nearWin({ config: { timed: true }, elapsedMs: 30_500 });
      const r = ok(playTurn(s, { kind: 'move', move: mv('T0', 'F3', 0) }, SAFE));
      expect(r.state.status).toBe('won');
      expect(r.state.score).toBe(10 + 23_333);
      expect(r.events).toEqual([
        { type: 'cardsMoved', move: mv('T0', 'F3', 0), cardIds: ['S13'], origin: 'player' },
        { type: 'scoreChanged', delta: 10, reason: 'move' },
        { type: 'foundationCompleted', foundation: 3, suit: 'spades' },
        { type: 'scoreChanged', delta: 23_333, reason: 'bonus' },
        { type: 'gameWon', bonus: 23_333 },
      ]);
      expect(playTurn(r.state, { kind: 'move', move: mv('F3', 'T0', 12) }, SAFE)).toEqual({
        ok: false,
        reason: 'game-over',
      });
    });

    test.each<[string, Partial<GameConfig>, number, number, number]>([
      ['Padrão cronometrado, 30.000 ms', { timed: true }, 30_000, 0, 10],
      ['Padrão cronometrado, 30.500 ms', { timed: true }, 30_500, 23_333, 10 + 23_333],
      ['Padrão cronometrado, 31 s', { timed: true }, 31_000, 22_580, 10 + 22_580],
      ['Padrão sem tempo', { timed: false }, 60_000, 0, 10],
      ['Vegas (timed ignorado)', { scoring: 'vegas', timed: true }, 60_000, 0, 5],
      ['sem pontuação (timed ignorado)', { scoring: 'none', timed: true }, 60_000, 0, 0],
    ])('bônus: %s → %d', (_, config, elapsedMs, bonus, score) => {
      const s = nearWin({ config, elapsedMs });
      const r = ok(playTurn(s, { kind: 'move', move: mv('T0', 'F3', 0) }, SAFE));
      expect(r.state.status).toBe('won');
      expect(r.state.score).toBe(score);
      expect(r.events.at(-1)).toEqual({ type: 'gameWon', bonus });
      expect(r.events.some((e) => e.type === 'scoreChanged' && e.reason === 'bonus')).toBe(
        bonus > 0,
      );
    });

    it('vitória pela cascata também finaliza; sem autoPlaySafe não', () => {
      const s = makeState({
        foundations: [upTo('H', 13), upTo('D', 13), upTo('C', 13), upTo('S', 11)],
        tableau: ['S12', 'S13'],
      });
      const a: Action = { kind: 'move', move: mv('T0', 'F3', 0) };
      const r = ok(playTurn(s, a, SAFE));
      expect(r.applied).toEqual([a, { kind: 'move', move: mv('T1', 'F3', 0) }]);
      expect(r.state.status).toBe('won');
      expect(r.events.at(-1)).toEqual({ type: 'gameWon', bonus: 0 });
      expect(ok(playTurn(s, a, { autoPlaySafe: false })).state.status).toBe('playing');
    });
  });

  it("mantém 'blocked' nas ações à frente (consultivo, A10)", () => {
    const s = makeState({ stock: 'C5', status: 'blocked', fillStock: true });
    expect(ok(playTurn(s, DRAW, SAFE)).state.status).toBe('blocked');
  });

  describe('checkInvariants', () => {
    // Só 1 carta na mesa: qualquer estado resultante quebra as invariantes.
    const bad = makeState({ stock: 'C5' });

    it('ligado: lança com a lista de invariantes quebradas', () => {
      expect(() => playTurn(bad, DRAW, { autoPlaySafe: false, checkInvariants: true })).toThrow(
        /Estado inválido/,
      );
    });

    it('desligado: devolve o resultado sem conferir', () => {
      expect(playTurn(bad, DRAW, { autoPlaySafe: false, checkInvariants: false }).ok).toBe(true);
    });

    it('omitido: ligado sob o Vitest (import.meta.env.DEV)', () => {
      expect(import.meta.env.DEV).toBe(true);
      expect(() => playTurn(bad, DRAW)).toThrow(/Estado inválido/);
      expect(() => playBatch(makeState({ waste: 'H1' }), 'autoplay')).toThrow(/Estado inválido/);
      expect(playBatch(makeState({ waste: 'H1' }), 'autoplay', { checkInvariants: false }).ok).toBe(
        true,
      );
    });
  });
});

describe('finalize', () => {
  const playing = makeState({ fillStock: true });
  const blocked = { ...playing, status: 'blocked' } as const;

  it("'blocked' antes → continua 'blocked'", () => {
    expect(finalize(blocked, playing)).toEqual({ state: blocked, events: [] });
    expect(finalize(blocked, blocked).state).toBe(blocked);
  });

  it("'playing' antes → 'playing' (devolve o mesmo objeto se nada muda)", () => {
    expect(finalize(playing, playing).state).toBe(playing);
    expect(finalize(playing, blocked)).toEqual({ state: playing, events: [] });
  });

  it("vitória vence 'blocked'", () => {
    const won = makeState({ foundations: ['H', 'D', 'C', 'S'].map((l) => upTo(l, 13)) });
    expect(finalize(blocked, won).state.status).toBe('won');
  });

  it('estado já vencido: não soma o bônus de novo', () => {
    const won = makeState({
      foundations: ['H', 'D', 'C', 'S'].map((l) => upTo(l, 13)),
      config: { timed: true },
      elapsedMs: 60_000,
      status: 'won',
    });
    expect(finalize(won, won)).toEqual({ state: won, events: [] });
  });

  it('isWon = as 52 cartas nas fundações', () => {
    expect(isWon(nearWin())).toBe(false);
    expect(isWon(makeState({ foundations: ['H', 'D', 'C', 'S'].map((l) => upTo(l, 13)) }))).toBe(
      true,
    );
  });
});

describe('playBatch', () => {
  it("'autoplay' leva tudo o que couber (não só as seguras) em UM resultado", () => {
    const s = makeState({
      foundations: ['H1 H2', 'D1 D2'],
      tableau: ['H3', 'D3'],
      fillStock: true,
    });
    expect(ok(playTurn(s, DRAW, SAFE)).applied).toEqual([DRAW]); // nenhuma é segura
    const r = ok(playBatch(s, 'autoplay'));
    expect(r.applied).toEqual([
      { kind: 'move', move: mv('T0', 'F0', 0) },
      { kind: 'move', move: mv('T1', 'F1', 0) },
    ]);
    expect(r.events.filter((e) => e.type === 'cardsMoved').map((e) => e.origin)).toEqual([
      'batch-auto',
      'batch-auto',
    ]);
    expect(r.state.status).toBe('playing');
    expect(r.state.score).toBe(20);
  });

  it("nada para mover → 'nothing-to-do'", () => {
    const s = makeState({ tableau: ['S5'], fillStock: true });
    expect(playBatch(s, 'autoplay')).toEqual({ ok: false, reason: 'nothing-to-do' });
    expect(playBatch(s, 'autocomplete')).toEqual({ ok: false, reason: 'nothing-to-do' });
  });

  it("'autocomplete' só com canAutoComplete (estoque com cartas → 'nothing-to-do')", () => {
    const s = makeState({ waste: 'H1', fillStock: true });
    expect(playBatch(s, 'autocomplete')).toEqual({ ok: false, reason: 'nothing-to-do' });
    expect(playBatch(s, 'autoplay').ok).toBe(true);
  });

  it("partida vencida → 'game-over'", () => {
    const won = makeState({
      foundations: ['H', 'D', 'C', 'S'].map((l) => upTo(l, 13)),
      status: 'won',
    });
    expect(playBatch(won, 'autoplay')).toEqual({ ok: false, reason: 'game-over' });
    expect(playBatch(won, 'autocomplete')).toEqual({ ok: false, reason: 'game-over' });
  });

  it("'autoplay' que termina a partida também finaliza (com bônus)", () => {
    const r = ok(playBatch(nearWin({ config: { timed: true }, elapsedMs: 31_000 }), 'autoplay'));
    expect(r.state.status).toBe('won');
    expect(r.events.at(-1)).toEqual({ type: 'gameWon', bonus: 22_580 });
  });

  fcIt.prop([arbAutoCompleteState], { numRuns: numRuns(150) })(
    "lema: 'autocomplete' termina em 'won' em ≤ 52 passos, com o bônus certo, num resultado só",
    (s) => {
      const r = ok(playBatch(s, 'autocomplete'));
      expect(r.state.status).toBe('won');
      expect(r.applied.length).toBe(52 - foundationCount(s));
      expect(r.applied.length).toBeLessThanOrEqual(52);
      const bonus = victoryBonus(s);
      expect(r.events.at(-1)).toEqual({ type: 'gameWon', bonus });
      expect(validateState(r.state)).toEqual([]);
    },
    PROP_TIMEOUT,
  );
});

/** Cartas que a ação tira de uma fundação (as que a cascata deixa em paz). */
const taken = (s: GameState, a: Action): CardId[] =>
  a.kind === 'move' && a.move.from.type === 'foundation'
    ? getPile(s, a.move.from)!
        .slice(a.move.cardIndex)
        .map((c) => c.id)
    : [];

describe('propriedades', () => {
  fcIt.prop([fc.nat(), arbConfig, arbPicks(150), fc.boolean()], {
    numRuns: numRuns(80, 300),
  })(
    'playTurn aceita exatamente as ações legais; a cascata só leva seguras e esgota as seguras',
    (seed, config, picks, autoPlaySafe) => {
      let s = newGame(seed, config);
      for (const p of picks) {
        if (s.status === 'won') break;
        // 1 em 3: qualquer candidata (quase sempre ilegal); senão uma legal, para a partida andar
        const pool = p % 3 === 0 ? candidateActions(s) : legalActions(s);
        if (pool.length === 0) break;
        const a = pool[Math.floor(p / 3) % pool.length]!;
        const r = playTurn(s, a, { autoPlaySafe });
        expect(r.ok).toBe(isLegalAction(s, a));
        if (!r.ok) {
          expect(r.reason).toBe(explainAction(s, a));
          continue;
        }
        expect(r.applied[0]).toEqual(a);
        let t = ok(applyAction(s, a)).state;
        for (const auto of r.applied.slice(1)) {
          expect(autoPlaySafe).toBe(true);
          if (auto.kind !== 'move') throw new Error('a cascata só faz moves');
          expect(auto.move.to.type).toBe('foundation');
          const c = getPile(t, auto.move.from)![auto.move.cardIndex]!;
          expect(isSafeToAutoPlay(t, c)).toBe(true);
          t = ok(applyAction(t, auto, 'safe-auto')).state;
        }
        expect(finalize(s, t).state).toEqual(r.state);
        if (autoPlaySafe && r.state.status !== 'won')
          expect(nextAutoPlayMove(r.state, { safeOnly: true, exclude: taken(s, a) })).toBeNull();
        s = r.state;
      }
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([fc.nat(), arbConfig, arbPicks(150), fc.boolean()], {
    numRuns: numRuns(50),
  })(
    'mesma seed + mesmas escolhas = mesmo estado (com e sem a cascata)',
    (seed, config, picks, autoPlaySafe) => {
      const play = () => {
        let s = newGame(seed, config);
        for (const p of picks) {
          const acts = legalActions(s);
          if (acts.length === 0 || s.status === 'won') break;
          s = ok(playTurn(s, acts[p % acts.length]!, { autoPlaySafe })).state;
        }
        return s;
      };
      expect(play()).toEqual(play());
    },
    PROP_TIMEOUT,
  );
});
