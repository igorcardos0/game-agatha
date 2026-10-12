// @vitest-environment node
import { fc, it as fcIt } from '@fast-check/vitest';
import { describe, expect, it, test } from 'vitest';
import { arbConfig, arbPicks, candidateActions, numRuns, PROP_TIMEOUT } from '../test/arbitraries';
import { ids, makeState, mv, pileAt, show, topMove } from '../test/fixtures';
import { applyAction, applyMove, applyMoveRaw, draw, flip, nextFanCount, recycle } from './actions';
import { newGame } from './deck';
import { validateState } from './invariants';
import { COLUMNS, WASTE } from './piles';
import { explainAction, isLegalAction, isLegalMove } from './rules';
import type { Action, ActionResult, GameState } from './types';

const ok = (r: ActionResult): Extract<ActionResult, { ok: true }> => {
  if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
  return r;
};

/** Congela o estado inteiro: qualquer mutação dentro do motor lança TypeError. */
function deepFreeze<T>(x: T): T {
  if (x && typeof x === 'object' && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}

describe('nextFanCount', () => {
  test.each([
    [3, 5, 2],
    [2, 4, 1],
    [1, 3, 1],
    [1, 0, 0],
    [3, 0, 0],
    [0, 2, 1],
  ])('leque %d com %d cartas restantes → %d', (fan, left, expected) => {
    expect(nextFanCount(fan, left)).toBe(expected);
  });
});

describe('applyMove', () => {
  it('move o bloco mantendo a ordem, +1 jogada, evento cardsMoved', () => {
    const s = deepFreeze(makeState({ tableau: ['#S10 H9 C8 H7', '', '', '#C11 D9'] }));
    const r = ok(applyMove(s, mv('T0', 'T3', 2)));
    expect(show(pileAt(r.state, 'T0'))).toBe('#S10 H9');
    expect(show(pileAt(r.state, 'T3'))).toBe('#C11 D9 C8 H7');
    expect(r.state.moveCount).toBe(1);
    expect(r.state.score).toBe(0);
    expect(r.events).toEqual([
      { type: 'cardsMoved', move: mv('T0', 'T3', 2), cardIds: ['C8', 'H7'], origin: 'player' },
    ]);
    expect(r.applied).toEqual([{ kind: 'move', move: mv('T0', 'T3', 2) }]);
  });

  it('auto-flip: a oculta que ficou no topo vira na MESMA jogada (um resultado, um delta)', () => {
    const s = deepFreeze(makeState({ tableau: ['#D4 #C9 H6', 'S7'] }));
    const r = ok(applyMove(s, mv('T0', 'T1', 2)));
    expect(show(pileAt(r.state, 'T0'))).toBe('#D4 C9');
    expect(r.state.score).toBe(5);
    expect(r.state.moveCount).toBe(1); // o auto-flip não conta jogada (A1)
    expect(r.events.map((e) => e.type)).toEqual(['cardsMoved', 'cardFlipped', 'scoreChanged']);
    expect(r.events[1]).toEqual({ type: 'cardFlipped', cardId: 'C9', column: 0, auto: true });
    expect(r.events[2]).toEqual({ type: 'scoreChanged', delta: 5, reason: 'move' });
  });

  it('autoFlip=false: a oculta fica no topo até o flip manual (+5, +1 jogada)', () => {
    const s = makeState({ config: { autoFlip: false }, tableau: ['#D4 #C9 H6', 'S7'] });
    const moved = ok(applyMove(s, mv('T0', 'T1', 2)));
    expect(show(pileAt(moved.state, 'T0'))).toBe('#D4 #C9');
    expect(moved.events.map((e) => e.type)).toEqual(['cardsMoved']);
    expect(isLegalAction(moved.state, { kind: 'flip', column: 0 })).toBe(true);
    const flipped = ok(flip(moved.state, 0));
    expect(show(pileAt(flipped.state, 'T0'))).toBe('#D4 C9');
    expect(flipped.state.score).toBe(5);
    expect(flipped.state.moveCount).toBe(2);
    expect(flipped.events).toEqual([
      { type: 'cardFlipped', cardId: 'C9', column: 0, auto: false },
      { type: 'scoreChanged', delta: 5, reason: 'flip' },
    ]);
    expect(flipped.applied).toEqual([{ kind: 'flip', column: 0 }]);
  });

  it('flip manual no Vegas não muda o score nem emite scoreChanged', () => {
    const s = makeState({
      score: -52,
      config: { scoring: 'vegas', autoFlip: false },
      tableau: ['#C9'],
    });
    const r = ok(flip(s, 0));
    expect(r.state.score).toBe(-52);
    expect(r.events.map((e) => e.type)).toEqual(['cardFlipped']);
  });

  it('do descarte: o leque encolhe; para a fundação: score +10', () => {
    const s = makeState({ config: { drawCount: 3 }, waste: 'C5 H4 HA', wasteFanCount: 3 });
    const r = ok(applyMove(s, topMove(s, 'W', 'F2')));
    expect(r.state.wasteFanCount).toBe(2);
    expect(ids(pileAt(r.state, 'F2'))).toEqual(['H1']);
    expect(r.state.score).toBe(10);
  });

  it('foundationCompleted quando entra a 13ª carta', () => {
    const s = makeState({
      foundations: ['', 'SA S2 S3 S4 S5 S6 S7 S8 S9 S10 SJ SQ'],
      tableau: ['#H3 SK'],
    });
    const r = ok(applyMove(s, mv('T0', 'F1', 1), 'auto-complete'));
    expect(r.events).toEqual([
      { type: 'cardsMoved', move: mv('T0', 'F1', 1), cardIds: ['S13'], origin: 'auto-complete' },
      { type: 'cardFlipped', cardId: 'H3', column: 0, auto: true },
      { type: 'scoreChanged', delta: 15, reason: 'move' },
      { type: 'foundationCompleted', foundation: 1, suit: 'spades' },
    ]);
  });

  it('jogada ilegal devolve o motivo e não muda nada', () => {
    const s = deepFreeze(makeState({ waste: 'H5', tableau: ['S7'] }));
    expect(applyMove(s, mv('W', 'T0', 0))).toEqual({ ok: false, reason: 'cannot-place' });
    expect(applyMove(s, mv('T0', 'T0', 0))).toEqual({ ok: false, reason: 'same-pile' });
  });

  it('não mexe no status (vitória e bloqueio ficam com finalize)', () => {
    const s = makeState({ status: 'blocked', tableau: ['S7', 'D6'] });
    expect(ok(applyMove(s, mv('T1', 'T0', 0))).state.status).toBe('blocked');
  });
});

describe('applyMoveRaw', () => {
  it('move e faz o auto-flip sem pontuar, sem contar jogada', () => {
    const s = makeState({
      score: 3,
      waste: 'C2 D6',
      wasteFanCount: 1,
      tableau: ['#H9 S7', '#C4 D8', 'C9'],
    });
    const next = applyMoveRaw(s, { from: WASTE, to: COLUMNS[0]!, cardIndex: 1 });
    expect(show(pileAt(next, 'W'))).toBe('C2');
    expect(show(pileAt(next, 'T0'))).toBe('#H9 S7 D6');
    const flipped = applyMoveRaw(next, mv('T1', 'T2', 1));
    expect(show(pileAt(flipped, 'T1'))).toBe('C4');
    expect(next).toMatchObject({ score: 3, moveCount: 0, wasteFanCount: 1 });
  });
});

describe('draw', () => {
  it('virar 1: tira o topo do estoque e põe virado no topo do descarte', () => {
    const s = deepFreeze(makeState({ stock: 'C1 C2 C3' }));
    const r = ok(draw(s));
    expect(show(r.state.stock)).toBe('#C1 #C2');
    expect(show(r.state.waste)).toBe('C3');
    expect(r.state).toMatchObject({ wasteFanCount: 1, moveCount: 1, score: 0 });
    expect(r.events).toEqual([{ type: 'cardsDrawn', cardIds: ['C3'] }]);
    expect(r.applied).toEqual([{ kind: 'draw' }]);
  });

  it('virar 3: uma por vez; a terceira comprada fica no topo', () => {
    const s = makeState({ config: { drawCount: 3 }, stock: 'C1 C2 C3 C4 C5', waste: 'H9' });
    const r = ok(draw(s));
    expect(show(r.state.stock)).toBe('#C1 #C2');
    expect(show(r.state.waste)).toBe('H9 C5 C4 C3');
    expect(r.state.wasteFanCount).toBe(3);
    expect(r.events).toEqual([{ type: 'cardsDrawn', cardIds: ['C5', 'C4', 'C3'] }]);
  });

  it('virar 3 com menos de 3 no estoque: compra só as que restam', () => {
    const s = makeState({ config: { drawCount: 3 }, stock: 'C1 C2' });
    const r = ok(draw(s));
    expect(r.state.stock).toEqual([]);
    expect(show(r.state.waste)).toBe('C2 C1');
    expect(r.state.wasteFanCount).toBe(2);
  });

  it('estoque vazio: stock-empty, sem reciclar (A4)', () => {
    const s = makeState({ waste: 'H2' });
    expect(draw(s)).toEqual({ ok: false, reason: 'stock-empty' });
  });
});

describe('wasteFanCount no virar 3', () => {
  it('3 → 2 → 1 → 1 → 0 ao usar o topo; compra → 3; reciclagem → 0', () => {
    let s = makeState({
      config: { drawCount: 3 },
      stock: 'HA H2 H3',
      waste: 'H4',
      wasteFanCount: 1,
    });
    s = ok(draw(s)).state;
    expect(show(s.waste)).toBe('H4 H3 H2 H1');
    const fans = [s.wasteFanCount];
    for (let i = 0; i < 4; i++) {
      s = ok(applyMove(s, topMove(s, 'W', 'F0'))).state;
      fans.push(s.wasteFanCount);
    }
    expect(fans).toEqual([3, 2, 1, 1, 0]);

    let t = makeState({
      config: { drawCount: 3 },
      stock: 'C1 C2 C3 C4',
      waste: 'D9',
      wasteFanCount: 1,
    });
    t = ok(draw(t)).state;
    expect(t.wasteFanCount).toBe(3);
    t = ok(draw(t)).state;
    expect(t.wasteFanCount).toBe(1);
    t = ok(recycle(t)).state;
    expect(t.wasteFanCount).toBe(0);
  });
});

describe('recycle', () => {
  it('devolve o descarte invertido e virado para baixo: a próxima passagem compra na mesma ordem', () => {
    const start = makeState({ stock: 'C1 C2 C3' });
    let s = start;
    for (let i = 0; i < 3; i++) s = ok(draw(s)).state;
    expect(show(s.waste)).toBe('C3 C2 C1');
    const r = ok(recycle(deepFreeze(s)));
    expect(r.state.stock).toEqual(start.stock);
    expect(r.state.stock.every((c) => !c.faceUp)).toBe(true);
    expect(r.state).toMatchObject({ waste: [], wasteFanCount: 0, recycles: 1, moveCount: 4 });
    expect(r.events).toEqual([
      { type: 'wasteRecycled', count: 3 },
      // Padrão virar 1: −100, mas o score estava em 0 (piso): delta efetivo 0, sem evento
    ]);
    expect(r.applied).toEqual([{ kind: 'recycle' }]);
  });

  it('emite scoreChanged com o delta efetivo', () => {
    const s = makeState({ score: 130, waste: 'C1' });
    expect(ok(recycle(s)).events).toEqual([
      { type: 'wasteRecycled', count: 1 },
      { type: 'scoreChanged', delta: -100, reason: 'recycle' },
    ]);
  });

  it('os 3 motivos de recusa', () => {
    expect(recycle(makeState({ stock: 'C1', waste: 'C2' }))).toEqual({
      ok: false,
      reason: 'stock-not-empty',
    });
    expect(recycle(makeState({}))).toEqual({ ok: false, reason: 'waste-empty' });
    expect(recycle(makeState({ waste: 'C2', config: { scoring: 'vegas' } }))).toEqual({
      ok: false,
      reason: 'recycle-limit',
    });
  });

  it('Vegas virar 1: 0 reciclagens (1 passagem)', () => {
    const s = makeState({ config: { scoring: 'vegas' }, score: -52, waste: 'C2' });
    expect(s.config.maxRecycles).toBe(0);
    expect(recycle(s)).toEqual({ ok: false, reason: 'recycle-limit' });
  });

  it('Vegas virar 3: 2 reciclagens (3 passagens), depois recycle-limit', () => {
    let s = makeState({ config: { scoring: 'vegas', drawCount: 3 }, score: -52, stock: 'C1 C2' });
    expect(s.config.maxRecycles).toBe(2);
    for (let pass = 1; pass <= 2; pass++) {
      s = ok(draw(s)).state;
      s = ok(recycle(s)).state;
      expect(s.recycles).toBe(pass);
      expect(s.score).toBe(-52); // sem penalidade no Vegas
    }
    s = ok(draw(s)).state;
    expect(recycle(s)).toEqual({ ok: false, reason: 'recycle-limit' });
  });

  it('Padrão virar 3 (A6): grátis nas 2 primeiras reciclagens, −20 a partir da 3ª', () => {
    let s = makeState({ config: { drawCount: 3 }, score: 100, stock: 'C1' });
    const scores: number[] = [];
    for (let i = 0; i < 4; i++) {
      s = ok(recycle(ok(draw(s)).state)).state;
      scores.push(s.score);
    }
    expect(scores).toEqual([100, 100, 80, 60]);
  });
});

describe('flip', () => {
  it('recusa carta visível, coluna vazia ou inexistente', () => {
    const s = makeState({ tableau: ['C9', ''] });
    expect(flip(s, 0)).toEqual({ ok: false, reason: 'not-flippable' });
    expect(flip(s, 1)).toEqual({ ok: false, reason: 'not-flippable' });
    expect(flip(s, 7)).toEqual({ ok: false, reason: 'not-flippable' });
  });
});

describe('applyAction', () => {
  it('despacha cada tipo de ação e repassa a origem do move', () => {
    const s = makeState({
      config: { autoFlip: false },
      stock: 'C1',
      tableau: ['#C9', 'S7', 'D6'],
    });
    const moved = ok(applyAction(s, { kind: 'move', move: mv('T2', 'T1', 0) }, 'safe-auto'));
    expect(moved.events[0]).toMatchObject({ type: 'cardsMoved', origin: 'safe-auto' });
    expect(ok(applyAction(s, { kind: 'draw' })).state.waste).toHaveLength(1);
    expect(ok(applyAction(s, { kind: 'flip', column: 0 })).state.tableau[0]![0]!.faceUp).toBe(true);
    expect(applyAction(s, { kind: 'recycle' })).toEqual({ ok: false, reason: 'stock-not-empty' });
    const drawn = ok(applyAction(s, { kind: 'draw' })).state;
    expect(ok(applyAction(drawn, { kind: 'recycle' })).state.recycles).toBe(1);
  });

  it('partida vencida: game-over para qualquer ação', () => {
    const s = makeState({ status: 'won', stock: 'C1', foundations: ['HA'], tableau: ['', 'S2'] });
    const actions: Action[] = [
      { kind: 'draw' },
      { kind: 'recycle' },
      { kind: 'flip', column: 0 },
      { kind: 'move', move: mv('F0', 'T1', 0) },
    ];
    for (const a of actions) expect(applyAction(s, a)).toEqual({ ok: false, reason: 'game-over' });
  });

  it('moveCount: +1 por ação aceita; recusas não contam', () => {
    let s = makeState({ stock: 'C1 C2', tableau: ['S7', 'D6'] });
    s = ok(applyAction(s, { kind: 'draw' })).state;
    s = ok(applyAction(s, { kind: 'move', move: mv('T1', 'T0', 0) })).state;
    expect(applyAction(s, { kind: 'move', move: mv('T1', 'T0', 0) }).ok).toBe(false);
    s = ok(applyAction(s, { kind: 'draw' })).state;
    s = ok(applyAction(s, { kind: 'recycle' })).state;
    expect(s.moveCount).toBe(4);
  });
});

// ---------------------------------------------------------------------------------------------
// Propriedades: partidas aleatórias jogadas só com ações legais.

/** Partida jogada com ações escolhidas entre as candidatas legais (enumerador independente). */
function play(seed: number, config: GameState['config'], picks: number[], bank: number) {
  let s = newGame(seed, config, bank);
  const initial = s.score;
  const states = [s];
  for (const p of picks) {
    const legal = candidateActions(s).filter((a) => isLegalAction(s, a));
    if (legal.length === 0) break;
    s = ok(applyAction(s, legal[p % legal.length]!)).state;
    states.push(s);
  }
  return { initial, states };
}

describe('propriedades', () => {
  fcIt.prop([fc.nat(), arbConfig, arbPicks(250), fc.integer({ min: -500, max: 500 })], {
    numRuns: numRuns(150),
  })(
    'ações legais mantêm as invariantes e os limites de pontuação',
    (seed, config, picks, bank) => {
      const { initial, states } = play(seed, config, picks, bank);
      for (const s of states) {
        expect(validateState(s)).toEqual([]);
        if (config.scoring === 'standard') expect(s.score).toBeGreaterThanOrEqual(0);
        if (config.scoring === 'vegas') {
          expect(s.score).toBeGreaterThanOrEqual(initial);
          expect(s.score).toBeLessThanOrEqual(initial + 260);
        }
        if (config.scoring === 'none') expect(s.score).toBe(0);
      }
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([fc.nat(), arbConfig, arbPicks(120)], {
    numRuns: numRuns(40, 300),
  })(
    'isLegalAction/explainAction concordam com applyAction',
    (seed, config, picks) => {
      const { states } = play(seed, config, picks, 0);
      for (const s of states) {
        for (const a of candidateActions(s)) {
          const r = applyAction(s, a);
          expect(r.ok).toBe(isLegalAction(s, a));
          if (!r.ok) expect(r.reason).toBe(explainAction(s, a));
          if (a.kind === 'move') expect(r.ok).toBe(isLegalMove(s, a.move));
        }
      }
    },
    PROP_TIMEOUT,
  );

  fcIt.prop([fc.nat(), arbConfig, arbPicks(150)], { numRuns: 50 })(
    'mesma seed + mesmas escolhas = mesmo estado',
    (seed, config, picks) => {
      expect(play(seed, config, picks, 0).states.at(-1)).toEqual(
        play(seed, config, picks, 0).states.at(-1),
      );
    },
    PROP_TIMEOUT,
  );
});
