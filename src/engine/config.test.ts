// @vitest-environment node
import { describe, expect, it, test } from 'vitest';
import { DEFAULT_CONFIG, maxRecyclesFor, PRESETS, profileKey, resolveConfig } from './config';
import type { GameConfig } from './types';

describe('DEFAULT_CONFIG', () => {
  it('virar 1, Padrão, sem tempo, reciclagens ilimitadas, F→T e autoFlip ligados', () => {
    expect(DEFAULT_CONFIG).toEqual({
      drawCount: 1,
      scoring: 'standard',
      vegasCumulative: false,
      timed: false,
      maxRecycles: null,
      allowFoundationToTableau: true,
      autoFlip: true,
    });
  });
});

describe('resolveConfig', () => {
  it('Vegas virar 3 → 2 reciclagens; virar 1 → 0 (mesmo partindo de DEFAULT_CONFIG)', () => {
    const d3 = resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', drawCount: 3 });
    const d1 = resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', drawCount: 1 });
    expect(d3.maxRecycles).toBe(2);
    expect(d1.maxRecycles).toBe(0);
  });

  test.each([
    ['standard', 1, null],
    ['standard', 3, null],
    ['none', 1, null],
    ['none', 3, null],
    ['vegas', 1, 0],
    ['vegas', 3, 2],
  ] as const)('%s, virar %d → maxRecycles %s (tabela da seção 6)', (scoring, drawCount, max) => {
    expect(maxRecyclesFor(scoring, drawCount)).toBe(max);
    expect(resolveConfig({ ...DEFAULT_CONFIG, scoring, drawCount }).maxRecycles).toBe(max);
  });

  it('ignora um maxRecycles vindo junto (sempre recalcula)', () => {
    const forged = { ...DEFAULT_CONFIG, scoring: 'vegas', maxRecycles: 99 } as const;
    expect(resolveConfig(forged).maxRecycles).toBe(0);
  });

  it('timed só vale no Padrão', () => {
    expect(resolveConfig({ ...DEFAULT_CONFIG, timed: true }).timed).toBe(true);
    expect(resolveConfig({ ...DEFAULT_CONFIG, scoring: 'vegas', timed: true }).timed).toBe(false);
    expect(resolveConfig({ ...DEFAULT_CONFIG, scoring: 'none', timed: true }).timed).toBe(false);
  });

  it('copia as demais regras e não leva campos extras', () => {
    const rules = {
      drawCount: 3,
      scoring: 'vegas',
      vegasCumulative: true,
      timed: false,
      allowFoundationToTableau: false,
      autoFlip: false,
      extra: 1,
    } as const;
    expect(resolveConfig(rules)).toEqual({
      drawCount: 3,
      scoring: 'vegas',
      vegasCumulative: true,
      timed: false,
      maxRecycles: 2,
      allowFoundationToTableau: false,
      autoFlip: false,
    });
  });
});

describe('PRESETS e profileKey', () => {
  it('cada preset tem o limite da tabela e o profileKey da própria chave', () => {
    for (const [key, config] of Object.entries(PRESETS)) {
      expect(config.maxRecycles).toBe(maxRecyclesFor(config.scoring, config.drawCount));
      expect(profileKey(config)).toBe(key);
    }
    expect(Object.keys(PRESETS).sort()).toEqual(
      ['none-d1', 'none-d3', 'std-d1', 'std-d3', 'vegas-d1', 'vegas-d3'].sort(),
    );
  });

  it('as regras que não definem o perfil não mudam o profileKey', () => {
    const c: GameConfig = { ...PRESETS['std-d3'], timed: true, autoFlip: false };
    expect(profileKey(c)).toBe('std-d3');
    expect(profileKey({ ...PRESETS['vegas-d1'], vegasCumulative: true })).toBe('vegas-d1');
  });

  it('limite de reciclagens fora da tabela → custom', () => {
    expect(profileKey({ ...PRESETS['vegas-d3'], maxRecycles: null })).toBe('custom');
    expect(profileKey({ ...PRESETS['std-d1'], maxRecycles: 3 })).toBe('custom');
  });
});
