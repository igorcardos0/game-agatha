// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it, test } from 'vitest';
import {
  arbAutoCompleteState,
  arbConfig,
  arbPicks,
  legalActions,
  numRuns,
  PROP_TIMEOUT,
} from '../test/arbitraries';
import { card, makeState, mv, pileAt, show } from '../test/fixtures';
import { applyAction, applyMove } from './actions';
import {
  autoComplete,
  autoPlayToFoundations,
  canAutoComplete,
  canAutoPlayAny,
  isSafeToAutoPlay,
  nextAutoCompleteMove,
  nextAutoPlayMove,
} from './autoplay';
import { newGame } from './deck';
import { validateState } from './invariants';
import { foundationCount } from './piles';
import { findFoundationFor } from './rules';
import type { Action, GameState } from './types';

/** 'H', 4 → 'H1 H2 H3 H4' (fundação do Ás até n). */
const upTo = (letter: string, n: number): string =>
  Array.from({ length: n }, (_, i) => `${letter}${i + 1}`).join(' ');

const moves = (applied: Action[]) =>
  applied.map((a) => {
    if (a.kind !== 'move') throw new Error(`esperava move, veio ${a.kind}`);
    return a.move;
  });

describe('isSafeToAutoPlay (= spec)', () => {
  test.each([
    ['HA', [], true],
    ['S2', [], true],
    ['H2', ['C1'], true],
    ['H3', ['C1 C2', 'S1 S2'], true],
    ['H3', ['C1 C2', 'S1'], false],
    ['H3', ['C1 C2'], false],
    ['H3', ['H1 H2', 'D1 D2'], false],
    ['D3', ['H1 H2', 'C1 C2', 'S1 S2'], true],
    ['S5', [upTo('H', 4), upTo('D', 4)], true],
    ['S5', [upTo('H', 4), upTo('D', 3)], false],
    ['S5', [upTo('H', 9), upTo('D', 9)], true],
    ['C13', [upTo('H', 12), upTo('D', 12)], true],
    ['C13', [upTo('H', 13), upTo('D', 11)], false],
  ])('%s com fundações %j → %s', (c, foundations, expected) => {
    expect(isSafeToAutoPlay(makeState({ foundations }), card(c))).toBe(expected);
  });

  it('não testa se a carta cabe (A31): quem chama combina com findFoundationFor', () => {
    const s = makeState({ foundations: [upTo('H', 4), upTo('D', 4)] });
    expect(isSafeToAutoPlay(s, card('S5'))).toBe(true);
    expect(findFoundationFor(s, card('S5'))).toBeNull();
  });
});

describe('nextAutoPlayMove / autoPlayToFoundations', () => {
  // Candidatos: W:H2, T0:S2, T1:C2 (ainda sem fundação de paus), T6:CA.
  const s = makeState({
    waste: 'C3 H2',
    foundations: ['H1', 'S1'],
    tableau: ['S2', 'H3 C2', '', '', '', '', 'C1'],
    fillStock: true,
  });

  it('menor valor primeiro, em qualquer coluna', () => {
    expect(nextAutoPlayMove(s)).toEqual(mv('T6', 'F2', 0));
  });

  it('ordem do lote: menor valor; empate: descarte, depois colunas da esquerda para a direita', () => {
    const run = autoPlayToFoundations(s);
    expect(moves(run.applied)).toEqual([
      mv('T6', 'F2', 0), // CA
      mv('W', 'F0', 1), // H2 (empate no 2: descarte primeiro)
      mv('T0', 'F1', 0), // S2
      mv('T1', 'F2', 1), // C2
      mv('W', 'F2', 0), // C3 (empate no 3: descarte primeiro)
      mv('T1', 'F0', 0), // H3
    ]);
    expect(show(pileAt(run.state, 'F0'))).toBe('H1 H2 H3');
    expect(show(pileAt(run.state, 'F2'))).toBe('C1 C2 C3');
    expect(run.state.waste).toEqual([]);
    expect(run.state.wasteFanCount).toBe(0);
    expect(run.state.score).toBe(60); // cada carta pontua como manual (A17)
    expect(run.state.moveCount).toBe(6); // +1 jogada por carta (A1)
    expect(validateState(run.state)).toEqual([]);
    expect(run.events.filter((e) => e.type === 'cardsMoved')).toHaveLength(6);
    expect(run.events.every((e) => e.type !== 'cardsMoved' || e.origin === 'batch-auto')).toBe(
      true,
    );
    expect(canAutoPlayAny(run.state)).toBe(false);
  });

  it('safeOnly (cascata): para no 3♣, que ainda pode servir de base (só há uma fundação vermelha)', () => {
    const run = autoPlayToFoundations(s, { safeOnly: true });
    expect(moves(run.applied)).toEqual([
      mv('T6', 'F2', 0),
      mv('W', 'F0', 1),
      mv('T0', 'F1', 0),
      mv('T1', 'F2', 1),
      mv('T1', 'F0', 0), // 3♥ é segura: as duas pretas já estão no 2
    ]);
    expect(show(pileAt(run.state, 'W'))).toBe('C3');
    expect(run.events.every((e) => e.type !== 'cardsMoved' || e.origin === 'safe-auto')).toBe(true);
    expect(canAutoPlayAny(run.state, { safeOnly: true })).toBe(false);
    expect(canAutoPlayAny(run.state)).toBe(true);
  });

  it('origin explícita e exclude', () => {
    expect(nextAutoPlayMove(s, { exclude: ['C1'] })).toEqual(mv('W', 'F0', 1));
    const run = autoPlayToFoundations(s, { origin: 'auto-complete', exclude: ['C1'] });
    expect(show(pileAt(run.state, 'T6'))).toBe('C1');
    expect(run.events[0]).toMatchObject({ type: 'cardsMoved', origin: 'auto-complete' });
  });

  it('carta oculta no topo (autoFlip=false) não é candidata', () => {
    const t = makeState({ tableau: ['#H1'], config: { autoFlip: false }, fillStock: true });
    expect(nextAutoPlayMove(t)).toBeNull();
    expect(canAutoPlayAny(t)).toBe(false);
    expect(autoPlayToFoundations(t)).toEqual({ state: t, events: [], applied: [] });
  });

  it('virar 3: tirar o topo do descarte encolhe o leque', () => {
    const t = makeState({ waste: 'D5 C9 H1', config: { drawCount: 3 }, fillStock: true });
    const run = autoPlayToFoundations(t);
    expect(moves(run.applied)).toEqual([mv('W', 'F0', 2)]);
    expect(run.state.wasteFanCount).toBe(2);
  });

  it('partida já vencida: nada se move', () => {
    const t = makeState({ waste: 'H1', status: 'won' });
    expect(nextAutoPlayMove(t)).not.toBeNull();
    expect(autoPlayToFoundations(t).applied).toEqual([]);
  });

  fcIt.prop([fc.nat(), arbConfig, arbPicks(120)], {
    numRuns: numRuns(60, 300),
  })(
    'o lote só leva cartas às fundações, mantém as invariantes e esgota as opções',
    (seed, config, picks) => {
      let st: GameState = newGame(seed, config);
      for (const p of picks) {
        const acts = legalActions(st);
        if (acts.length === 0) break;
        const r = applyAction(st, acts[p % acts.length]!);
        if (!r.ok) throw new Error(r.reason);
        st = r.state;
      }
      const run = autoPlayToFoundations(st);
      expect(validateState(run.state)).toEqual([]);
      expect(moves(run.applied).every((m) => m.to.type === 'foundation')).toBe(true);
      expect(foundationCount(run.state)).toBe(foundationCount(st) + run.applied.length);
      expect(canAutoPlayAny(run.state)).toBe(false);
    },
    PROP_TIMEOUT,
  );
});

describe('canAutoComplete (= spec)', () => {
  test.each([
    ['tudo virado, estoque e descarte vazios', {}, true],
    ['estoque com carta', { stock: 'C5' }, false],
    ['descarte com carta', { waste: 'C5' }, false],
    ['carta oculta numa coluna', { tableau: ['#D9 S8'] }, false],
  ])('%s → %s', (_, spec, expected) => {
    const base = { tableau: ['C13 H12', 'D3'], foundations: ['D1 D2'] };
    expect(canAutoComplete(makeState({ ...base, ...spec }))).toBe(expected);
  });

  it('mesa vencida também conta (não sobra nada para virar)', () => {
    const s = makeState({ foundations: ['H', 'D', 'C', 'S'].map((l) => upTo(l, 13)) });
    expect(canAutoComplete(s)).toBe(true);
    expect(nextAutoCompleteMove(s)).toBeNull();
    expect(autoComplete(s).applied).toEqual([]);
  });
});

describe('nextAutoCompleteMove / autoComplete', () => {
  it('menor valor entre os topos das colunas; empate: a coluna mais à esquerda', () => {
    const s = makeState({
      tableau: ['C13 H12 S11', 'D3', 'S3'],
      foundations: ['H1 H2', 'S1 S2', 'D1 D2', 'C1 C2'],
    });
    expect(nextAutoCompleteMove(s)).toEqual(mv('T1', 'F2', 0));
  });

  it('null quando canAutoComplete é falso', () => {
    expect(nextAutoCompleteMove(makeState({ stock: 'H1', tableau: ['S2'] }))).toBeNull();
    expect(autoComplete(makeState({ stock: 'H1', tableau: ['S1'] })).applied).toEqual([]);
  });

  it('estado incompleto (fora das invariantes): a menor carta não cabe → null', () => {
    expect(nextAutoCompleteMove(makeState({ tableau: ['H3'], foundations: ['H1'] }))).toBeNull();
  });

  it('auto-completar pontua cada carta e usa a origem auto-complete', () => {
    const s = makeState({
      tableau: ['S13', '', 'H13'],
      foundations: [upTo('H', 12), upTo('D', 13), upTo('C', 13), upTo('S', 12)],
    });
    const run = autoComplete(s);
    expect(moves(run.applied)).toEqual([mv('T0', 'F3', 0), mv('T2', 'F0', 0)]);
    expect(run.state.score).toBe(20);
    expect(run.events.filter((e) => e.type === 'foundationCompleted')).toHaveLength(2);
    expect(run.events[0]).toMatchObject({ type: 'cardsMoved', origin: 'auto-complete' });
    expect(run.state.status).toBe('playing'); // a vitória é do finalize (playBatch)
  });

  fcIt.prop([arbAutoCompleteState], { numRuns: numRuns(200) })(
    'lema: de qualquer estado com canAutoComplete, a menor carta sempre cabe e tudo sobe em ≤ 52 passos',
    (s) => {
      expect(validateState(s)).toEqual([]);
      expect(canAutoComplete(s)).toBe(true);
      const left = 52 - foundationCount(s);
      expect(left).toBeGreaterThan(0);
      let t = s;
      for (let step = 0; step < left; step++) {
        const m = nextAutoCompleteMove(t);
        expect(m).not.toBeNull();
        const r = applyMove(t, m!, 'auto-complete');
        if (!r.ok) throw new Error(r.reason);
        t = r.state;
      }
      expect(foundationCount(t)).toBe(52);
      expect(nextAutoCompleteMove(t)).toBeNull();
      const run = autoComplete(s);
      expect(run.applied.length).toBe(left);
      expect(run.applied.length).toBeLessThanOrEqual(52);
      expect(run.state).toEqual(t);
      expect(validateState(run.state)).toEqual([]);
    },
    PROP_TIMEOUT,
  );
});
