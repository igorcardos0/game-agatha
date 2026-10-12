// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { makeState } from '../test/fixtures';
import { tick, tickTo } from './clock';

const timed = { timed: true } as const;

describe('tick', () => {
  it('soma o tempo e cobra −2 a cada 10 s completos no Padrão cronometrado', () => {
    const s = makeState({ config: timed, score: 100 });
    const a = tick(s, 9_999);
    expect(a).toMatchObject({ elapsedMs: 9_999, score: 100 });
    const b = tick(a, 1);
    expect(b).toMatchObject({ elapsedMs: 10_000, score: 98 });
    const c = tick(b, 25_000);
    expect(c).toMatchObject({ elapsedMs: 35_000, score: 94 });
  });

  it('o resultado não depende de como o tempo é fatiado', () => {
    const s = makeState({ config: timed, score: 1000 });
    let sliced = s;
    for (let i = 0; i < 123; i++) sliced = tick(sliced, 977);
    const once = tick(s, 123 * 977);
    expect(sliced).toEqual(once);
    expect(once.score).toBe(1000 - 2 * 12);
  });

  it('respeita o piso 0', () => {
    const s = makeState({ config: timed, score: 3 });
    expect(tick(s, 60_000).score).toBe(0);
  });

  it('sem timed: só o tempo anda', () => {
    const s = makeState({ score: 100 });
    expect(tick(s, 60_000)).toMatchObject({ elapsedMs: 60_000, score: 100 });
  });

  it('delta ≤ 0 ou inválido não muda nada', () => {
    const s = makeState({ config: timed, score: 100, elapsedMs: 5_000 });
    expect(tick(s, 0)).toBe(s);
    expect(tick(s, -100)).toBe(s);
    expect(tick(s, Number.NaN)).toBe(s);
  });

  it('delta infinito (ou soma que estoura) não muda nada: o relógio não trava nem zera os pontos', () => {
    const s = makeState({ config: timed, score: 500, elapsedMs: 5_000 });
    expect(tick(s, Number.POSITIVE_INFINITY)).toBe(s);
    expect(tick(s, Number.NEGATIVE_INFINITY)).toBe(s);
    expect(tick(tick(s, Number.MAX_VALUE), Number.MAX_VALUE).elapsedMs).toBe(Number.MAX_VALUE);
  });

  it('com a partida vencida o relógio está parado', () => {
    const s = makeState({ config: timed, score: 100, status: 'won' });
    expect(tick(s, 60_000)).toBe(s);
  });

  it('não muda o estado de entrada (imutável)', () => {
    const s = makeState({ config: timed, score: 100 });
    tick(s, 20_000);
    expect(s).toMatchObject({ elapsedMs: 0, score: 100 });
  });
});

describe('tickTo', () => {
  // Tempos fracionários acumulados (deltas de performance.now): a + (b − a) ≠ b aqui
  const A = 34_023.037000000004;
  const B = 109_421.583;

  it('cai exatamente no alvo, mesmo quando somar o delta erraria por um arredondamento', () => {
    const s = makeState({ config: timed, score: 100, elapsedMs: A });
    expect(A + (B - A)).not.toBe(B);
    const t = tickTo(s, B);
    expect(t.elapsedMs).toBe(B);
    // timeTicks(B) − timeTicks(A) = 10 − 3 = 7 intervalos
    expect(t.score).toBe(100 - 14);
  });

  it('é o mesmo cálculo de tick com o alvo absoluto', () => {
    const s = makeState({ config: timed, score: 100, elapsedMs: 4_000 });
    expect(tickTo(s, 26_000)).toEqual(tick(s, 22_000));
  });

  it('alvo que não está à frente, inválido ou com a partida vencida: nada muda', () => {
    const s = makeState({ config: timed, score: 100, elapsedMs: 5_000 });
    expect(tickTo(s, 5_000)).toBe(s);
    expect(tickTo(s, 1_000)).toBe(s);
    expect(tickTo(s, Number.NaN)).toBe(s);
    expect(tickTo(s, Number.POSITIVE_INFINITY)).toBe(s);
    const won = makeState({ config: timed, score: 100, status: 'won' });
    expect(tickTo(won, 60_000)).toBe(won);
  });
});
