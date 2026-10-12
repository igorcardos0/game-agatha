// @vitest-environment node
import { describe, expect, it, test } from 'vitest';
import { card, cards, makeState, ref } from '../test/fixtures';
import {
  ALL_PILES,
  COLUMNS,
  DROP_TARGETS,
  findCard,
  firstFaceUpIndex,
  FOUNDATIONS,
  foundationCount,
  getPile,
  hiddenCount,
  isValidRef,
  pileKey,
  samePile,
  STOCK,
  topOf,
  WASTE,
  withPiles,
} from './piles';
import type { PileRef } from './types';

const s = makeState({
  stock: 'C3 C4',
  waste: 'D1 D2',
  foundations: ['HA H2', '', 'SA'],
  tableau: ['#C9 #D8 S7 H6', 'SK', '', '#C13'],
});

describe('constantes', () => {
  it('STOCK, WASTE, 4 fundações, 7 colunas; DROP_TARGETS = F0–F3 e depois T0–T6', () => {
    expect(STOCK).toEqual({ type: 'stock', index: 0 });
    expect(WASTE).toEqual({ type: 'waste', index: 0 });
    expect(FOUNDATIONS.map(pileKey)).toEqual(['F0', 'F1', 'F2', 'F3']);
    expect(COLUMNS.map(pileKey)).toEqual(['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6']);
    expect(DROP_TARGETS.map(pileKey).join(' ')).toBe('F0 F1 F2 F3 T0 T1 T2 T3 T4 T5 T6');
    expect(ALL_PILES).toHaveLength(13);
  });
});

describe('isValidRef / getPile', () => {
  test.each<[PileRef, boolean]>([
    [{ type: 'stock', index: 0 }, true],
    [{ type: 'stock', index: 1 }, false],
    [{ type: 'waste', index: 0 }, true],
    [{ type: 'foundation', index: 3 }, true],
    [{ type: 'foundation', index: 4 }, false],
    [{ type: 'tableau', index: 6 }, true],
    [{ type: 'tableau', index: 7 }, false],
    [{ type: 'tableau', index: -1 }, false],
    [{ type: 'tableau', index: 1.5 }, false],
    [{ type: 'toString' as PileRef['type'], index: 0 }, false],
  ])('%j válido? %s', (r, ok) => {
    expect(isValidRef(r)).toBe(ok);
    expect(getPile(s, r) !== undefined).toBe(ok);
  });

  it('devolve a pilha certa', () => {
    expect(getPile(s, STOCK)).toBe(s.stock);
    expect(getPile(s, WASTE)).toBe(s.waste);
    expect(getPile(s, ref('F2'))).toBe(s.foundations[2]);
    expect(getPile(s, ref('T3'))).toBe(s.tableau[3]);
  });
});

describe('consultas', () => {
  it('topOf', () => {
    expect(topOf(s.waste)?.id).toBe('D2');
    expect(topOf([])).toBeUndefined();
  });

  it('samePile compara tipo e índice', () => {
    expect(samePile(ref('T1'), { type: 'tableau', index: 1 })).toBe(true);
    expect(samePile(ref('T1'), ref('T2'))).toBe(false);
    expect(samePile(ref('F1'), ref('T1'))).toBe(false);
  });

  it('pileKey', () => {
    expect([STOCK, WASTE, ref('F3'), ref('T0')].map(pileKey)).toEqual(['S', 'W', 'F3', 'T0']);
  });

  it('firstFaceUpIndex: ocultas no fundo; length se não houver visível', () => {
    expect(firstFaceUpIndex(cards('#C9 #D8 S7 H6'))).toBe(2);
    expect(firstFaceUpIndex(cards('SK'))).toBe(0);
    expect(firstFaceUpIndex([])).toBe(0);
    expect(firstFaceUpIndex(cards('#C9 #D8'))).toBe(2);
  });

  it('hiddenCount e foundationCount', () => {
    expect(hiddenCount(s)).toBe(3);
    expect(foundationCount(s)).toBe(3);
  });

  it('findCard procura em todas as pilhas', () => {
    expect(findCard(s, 'C4')).toEqual({
      pile: STOCK,
      index: 1,
      card: { ...card('C4'), faceUp: false },
    });
    expect(findCard(s, 'D1')?.pile).toEqual(WASTE);
    expect(findCard(s, 'H2')).toMatchObject({ pile: ref('F0'), index: 1 });
    expect(findCard(s, 'H6')).toMatchObject({ pile: ref('T0'), index: 3 });
    expect(findCard(s, 'C13')).toMatchObject({ pile: ref('T3'), index: 0 });
    expect(findCard(s, 'D13')).toBeNull();
  });
});

describe('withPiles', () => {
  it('troca só as pilhas pedidas e compartilha as outras', () => {
    const next = withPiles(s, [
      [ref('T1'), []],
      [ref('F1'), cards('SK')],
      [STOCK, []],
      [WASTE, cards('C3')],
    ]);
    expect(next.tableau[1]).toEqual([]);
    expect(next.foundations[1]!.map((c) => c.id)).toEqual(['S13']);
    expect(next.stock).toEqual([]);
    expect(next.waste.map((c) => c.id)).toEqual(['C3']);
    expect(next.tableau[0]).toBe(s.tableau[0]);
    expect(next.foundations[0]).toBe(s.foundations[0]);
    // o original não muda
    expect(s.tableau[1]!.map((c) => c.id)).toEqual(['S13']);
    expect(s.foundations[1]).toEqual([]);
  });

  it('sem trocas de fundação/coluna reaproveita os arrays', () => {
    const next = withPiles(s, [[WASTE, []]]);
    expect(next.tableau).toBe(s.tableau);
    expect(next.foundations).toBe(s.foundations);
  });

  it('referência inválida lança RangeError', () => {
    expect(() => withPiles(s, [[{ type: 'tableau', index: 7 }, []]])).toThrow(RangeError);
  });
});
