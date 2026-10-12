// @vitest-environment node
import { describe, expect, it, test } from 'vitest';
import { makeState, mv, topMove } from '../test/fixtures';
import { applyMove, draw, flip, recycle } from './actions';
import { tick } from './clock';
import { DEFAULT_CONFIG, PRESETS } from './config';
import { newGame } from './deck';
import {
  applyRecyclePenalty,
  applyScore,
  flipScoreDelta,
  isTimedScoring,
  moveScoreDelta,
  SCORING,
  timeTicks,
  victoryBonus,
} from './scoring';
import type { ActionResult, GameConfig, GameState, PileType, ScoringMode } from './types';

const cfg = (scoring: ScoringMode, extra: Partial<GameConfig> = {}): GameConfig => ({
  ...DEFAULT_CONFIG,
  scoring,
  ...extra,
});
const ctx = (scoring: ScoringMode) => ({ config: cfg(scoring) });
const path = (from: PileType, to: PileType) => ({
  from: { type: from, index: 0 },
  to: { type: to, index: 1 },
  cardIndex: 0,
});
const ok = (r: ActionResult): GameState => {
  if (!r.ok) throw new Error(`ação recusada: ${r.reason}`);
  return r.state;
};

describe('moveScoreDelta — Padrão', () => {
  test.each<[string, PileType, PileType, boolean, number]>([
    ['Descarte → Coluna', 'waste', 'tableau', false, 5],
    ['Descarte → Fundação', 'waste', 'foundation', false, 10],
    ['Coluna → Fundação', 'tableau', 'foundation', false, 10],
    ['Coluna → Fundação revelando oculta', 'tableau', 'foundation', true, 15],
    ['Fundação → Coluna', 'foundation', 'tableau', false, -15],
    ['Coluna → Coluna', 'tableau', 'tableau', false, 0],
    ['Coluna → Coluna revelando oculta (virar automático)', 'tableau', 'tableau', true, 5],
  ])('%s = %d', (_d, from, to, flipped, expected) => {
    expect(moveScoreDelta(ctx('standard'), path(from, to), flipped)).toBe(expected);
  });

  it('virar carta oculta por clique = +5 (A2)', () => {
    expect(flipScoreDelta(ctx('standard'))).toBe(5);
  });
});

describe('moveScoreDelta — Vegas', () => {
  test.each<[string, PileType, PileType, boolean, number]>([
    ['Descarte → Fundação', 'waste', 'foundation', false, 5],
    ['Coluna → Fundação', 'tableau', 'foundation', false, 5],
    ['Coluna → Fundação revelando oculta (virar não vale)', 'tableau', 'foundation', true, 5],
    ['Fundação → Coluna', 'foundation', 'tableau', false, -5],
    ['Descarte → Coluna', 'waste', 'tableau', false, 0],
    ['Coluna → Coluna', 'tableau', 'tableau', true, 0],
    ['Fundação → Fundação (não existe, mas não vale nada)', 'foundation', 'foundation', false, 0],
  ])('%s = %d', (_d, from, to, flipped, expected) => {
    expect(moveScoreDelta(ctx('vegas'), path(from, to), flipped)).toBe(expected);
  });

  it('virar carta por clique = 0 (A2)', () => {
    expect(flipScoreDelta(ctx('vegas'))).toBe(0);
  });
});

describe('sem pontuação', () => {
  it('nenhum evento vale pontos', () => {
    const c = ctx('none');
    const paths: [PileType, PileType][] = [
      ['waste', 'tableau'],
      ['waste', 'foundation'],
      ['tableau', 'foundation'],
      ['foundation', 'tableau'],
    ];
    for (const [f, t] of paths) expect(moveScoreDelta(c, path(f, t), true)).toBe(0);
    expect(flipScoreDelta(c)).toBe(0);
    expect(applyRecyclePenalty({ ...c, score: 0, recycles: 5 })).toBe(0);
    expect(victoryBonus({ config: cfg('none', { timed: true }), elapsedMs: 60_000 })).toBe(0);
  });
});

describe('applyScore', () => {
  it('Padrão: nunca abaixo de 0 (piso)', () => {
    expect(applyScore({ config: cfg('standard'), score: 10 }, -15)).toBe(0);
    expect(applyScore({ config: cfg('standard'), score: 20 }, -15)).toBe(5);
    expect(applyScore({ config: cfg('standard'), score: 0 }, 10)).toBe(10);
  });

  it('Vegas: pode ficar negativo', () => {
    expect(applyScore({ config: cfg('vegas'), score: -52 }, -5)).toBe(-57);
  });
});

describe('reciclagem', () => {
  it('Padrão virar 1: −100 a cada reciclagem (com o piso)', () => {
    const c = cfg('standard');
    expect(applyRecyclePenalty({ config: c, score: 250, recycles: 0 })).toBe(150);
    expect(applyRecyclePenalty({ config: c, score: 250, recycles: 7 })).toBe(150);
    expect(applyRecyclePenalty({ config: c, score: 30, recycles: 1 })).toBe(0);
  });

  // A6: o texto diz "−20 a partir da 4ª passagem" → cobra quando recycles(antes) ≥ 2.
  test.each([
    [0, 100], // 1ª reciclagem → 2ª passagem: grátis
    [1, 100], // 2ª reciclagem → 3ª passagem: grátis
    [2, 80], //  3ª reciclagem → 4ª passagem: −20
    [3, 80],
    [10, 80],
  ])('Padrão virar 3 (A6): recycles antes = %d → score 100 vira %d', (recycles, expected) => {
    expect(
      applyRecyclePenalty({ config: cfg('standard', { drawCount: 3 }), score: 100, recycles }),
    ).toBe(expected);
  });

  it('A6 é parametrizado: 3 passagens grátis', () => {
    expect(SCORING.standard.draw3FreePasses).toBe(3);
  });

  it('Vegas: sem penalidade de reciclagem', () => {
    const c = cfg('vegas', { drawCount: 3, maxRecycles: 2 });
    expect(applyRecyclePenalty({ config: c, score: -40, recycles: 1 })).toBe(-40);
  });
});

describe('tempo', () => {
  it('timeTicks conta intervalos completos de 10 s', () => {
    expect([0, 9_999, 10_000, 19_999, 20_000, 65_000, -5].map(timeTicks)).toEqual([
      0, 0, 1, 1, 2, 6, 0,
    ]);
  });

  it('isTimedScoring: só Padrão com timed', () => {
    expect(isTimedScoring(cfg('standard', { timed: true }))).toBe(true);
    expect(isTimedScoring(cfg('standard'))).toBe(false);
    expect(isTimedScoring(cfg('vegas', { timed: true }))).toBe(false);
  });

  it('Padrão cronometrado: −2 a cada 10 s de jogo', () => {
    const s = { ...newGame(1, cfg('standard', { timed: true })), score: 50 };
    expect(tick(s, 10_000).score).toBe(48);
    expect(tick(s, 35_000).score).toBe(44);
  });

  it('Vegas: sem tempo', () => {
    const s = newGame(1, cfg('vegas', { timed: true }));
    expect(tick(s, 60_000).score).toBe(-52);
  });
});

describe('bônus de vitória (Padrão cronometrado, partida com mais de 30 s)', () => {
  const timed = cfg('standard', { timed: true });
  test.each([
    [30_000, 0], //       exatamente 30 s: não "durou mais de 30 s"
    [30_500, 23_333], //  floor(700000 / 30)
    [31_000, 22_580], //  floor(700000 / 31)
    [29_000, 0],
    [700_000, 1_000],
  ])('%d ms → %d', (elapsedMs, bonus) => {
    expect(victoryBonus({ config: timed, elapsedMs })).toBe(bonus);
  });

  it('sem cronômetro ou fora do Padrão: sem bônus', () => {
    expect(victoryBonus({ config: cfg('standard'), elapsedMs: 60_000 })).toBe(0);
    expect(victoryBonus({ config: cfg('vegas', { timed: true }), elapsedMs: 60_000 })).toBe(0);
  });
});

describe('jogadas reais (applyMove/draw/recycle/flip)', () => {
  it('peculiaridade 15 × 10: descarte → coluna → fundação vale 15; direto vale 10', () => {
    const base = makeState({ waste: 'H2', foundations: ['HA'], tableau: ['#D9 S3'] });
    const twoSteps = ok(applyMove(ok(applyMove(base, mv('W', 'T0', 0))), mv('T0', 'F0', 2)));
    expect(twoSteps.score).toBe(15);
    const direct = ok(applyMove(base, mv('W', 'F0', 0)));
    expect(direct.score).toBe(10);
  });

  it('Padrão: coluna → fundação revelando oculta = +15 num único delta', () => {
    const s = makeState({ foundations: ['HA'], tableau: ['#C9 H2'] });
    const r = applyMove(s, mv('T0', 'F0', 1));
    expect(ok(r).score).toBe(15);
    expect(r.ok && r.events.filter((e) => e.type === 'scoreChanged')).toEqual([
      { type: 'scoreChanged', delta: 15, reason: 'move' },
    ]);
  });

  it('Padrão: fundação → coluna −15 com piso 0', () => {
    const s = makeState({ score: 10, foundations: ['HA H2'], tableau: ['S3'] });
    const r = applyMove(s, topMove(s, 'F0', 'T0'));
    expect(ok(r).score).toBe(0);
    expect(r.ok && r.events.find((e) => e.type === 'scoreChanged')).toEqual({
      type: 'scoreChanged',
      delta: -10, // delta efetivo, depois do piso
      reason: 'move',
    });
  });

  it('Padrão: comprar e coluna → coluna valem 0', () => {
    const s = makeState({ score: 7, stock: 'C1 C2', tableau: ['S7', 'D6'] });
    expect(ok(draw(s)).score).toBe(7);
    expect(ok(applyMove(s, mv('T1', 'T0', 0))).score).toBe(7);
  });

  it('Padrão: flip manual +5; reciclagem virar 1 −100', () => {
    const s = makeState({ score: 120, config: { autoFlip: false }, waste: 'C2', tableau: ['#C9'] });
    expect(ok(flip(s, 0)).score).toBe(125);
    expect(ok(recycle(s)).score).toBe(20);
  });

  it('Vegas: −52 no início, +5 por carta na fundação, −5 ao sair dela', () => {
    const s = makeState({
      score: -52,
      config: { scoring: 'vegas' },
      waste: 'HA',
      tableau: ['#C9 H2', 'S3'],
    });
    const a = ok(applyMove(s, mv('W', 'F0', 0)));
    expect(a.score).toBe(-47);
    const b = ok(applyMove(a, mv('T0', 'F0', 1)));
    expect(b.score).toBe(-42); // virar a oculta não vale no Vegas
    const c = ok(applyMove(b, mv('F0', 'T1', 1)));
    expect(c.score).toBe(-47);
  });

  it('Vegas: máximo por partida = 52 × 5 − 52 = +208', () => {
    expect(52 * SCORING.vegas.toFoundation - SCORING.vegas.buyIn).toBe(208);
    expect(newGame(1, PRESETS['vegas-d1']).score + 52 * SCORING.vegas.toFoundation).toBe(208);
  });
});
