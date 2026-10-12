// Uma sessão de jogo como a store da Etapa 2 vai conduzir o motor: relógio, jogadas (com a
// cascata opcional), lotes, desfazer e refazer, com as pilhas past/future. Serve para gerar logs
// realistas para as propriedades de desfazer, replay e save.

import { fc } from '@fast-check/vitest';
import { tick } from '@/engine/clock';
import { getLegalActions } from '@/engine/legalMoves';
import { historyEntry } from '@/engine/replay';
import { playBatch, playTurn, type BatchKind } from '@/engine/turn';
import type { GameState, HistoryEntry, UndoPolicy } from '@/engine/types';
import { canUndo, restoreSnapshot } from '@/engine/undo';

export type Op =
  | { op: 'play'; pick: number }
  | { op: 'batch'; kind: BatchKind }
  | { op: 'tick'; ms: number }
  | { op: 'undo' }
  | { op: 'redo' };

export interface Session {
  game: GameState;
  past: HistoryEntry[];
  future: HistoryEntry[];
}

export interface SessionOptions {
  readonly autoPlaySafe: boolean;
  /** Padrão: 'always'. */
  readonly undoPolicy?: UndoPolicy;
  /** Chamado a cada operação que mudou a sessão, com o estado de antes e o de depois. */
  readonly onStep?: (op: Op, prev: GameState, next: Session, entry: HistoryEntry | null) => void;
}

/**
 * Aplica uma operação (muta `ss`, que é só do teste; os estados do motor continuam imutáveis).
 * Devolve a entrada movida entre as pilhas, ou null se nada mudou no histórico. 'play' escolhe
 * a ação por índice em getLegalActions; operações sem efeito (desfazer sem histórico, lote sem
 * cartas, partida vencida) são ignoradas, como a store faria.
 */
export function step(ss: Session, o: Op, opts: SessionOptions): HistoryEntry | null {
  const g = ss.game;
  switch (o.op) {
    case 'tick':
      ss.game = tick(g, o.ms);
      return null;
    case 'play': {
      const acts = getLegalActions(g);
      if (acts.length === 0) return null;
      const r = playTurn(g, acts[o.pick % acts.length]!, {
        autoPlaySafe: opts.autoPlaySafe,
        checkInvariants: false,
      });
      if (!r.ok) throw new Error(`ação legal recusada: ${r.reason}`);
      return record(ss, historyEntry(g, r.state, r.applied, 'tap'));
    }
    case 'batch': {
      const r = playBatch(g, o.kind, { checkInvariants: false });
      if (!r.ok) return null;
      return record(ss, historyEntry(g, r.state, r.applied, o.kind));
    }
    case 'undo': {
      const e = ss.past.at(-1);
      if (!e || !canUndo(g, opts.undoPolicy ?? 'always')) return null;
      ss.past.pop();
      ss.future.push(e);
      ss.game = restoreSnapshot(g, e.before);
      return e;
    }
    case 'redo': {
      const e = ss.future.pop();
      if (!e) return null;
      ss.past.push(e);
      ss.game = restoreSnapshot(g, e.after);
      return e;
    }
  }
}

function record(ss: Session, e: HistoryEntry): HistoryEntry {
  ss.past.push(e);
  ss.future = [];
  ss.game = e.after;
  return e;
}

/** Roda as operações a partir de `start` e devolve a sessão final. */
export function runSession(start: GameState, ops: readonly Op[], opts: SessionOptions): Session {
  const ss: Session = { game: start, past: [], future: [] };
  for (const o of ops) {
    const prev = ss.game;
    const entry = step(ss, o, opts);
    if (opts.onStep && (entry || ss.game !== prev)) opts.onStep(o, prev, ss, entry);
  }
  return ss;
}

/** Tempo em ms com frações (como os deltas de performance.now), de 0 a 30 s. */
export const arbMs: fc.Arbitrary<number> = fc
  .integer({ min: 0, max: 30_000_000 })
  .map((us) => us / 1000);

/** Operações de uma sessão: na maioria jogadas, com tempo, lotes, desfazer e refazer no meio. */
export const arbOps = (maxLength: number): fc.Arbitrary<Op[]> =>
  fc.array(
    fc.oneof(
      { weight: 8, arbitrary: fc.record({ op: fc.constant('play' as const), pick: fc.nat() }) },
      { weight: 3, arbitrary: fc.record({ op: fc.constant('tick' as const), ms: arbMs }) },
      {
        weight: 1,
        arbitrary: fc.record({
          op: fc.constant('batch' as const),
          kind: fc.constantFrom('autoplay' as const, 'autocomplete' as const),
        }),
      },
      { weight: 2, arbitrary: fc.constant({ op: 'undo' as const }) },
      { weight: 1, arbitrary: fc.constant({ op: 'redo' as const }) },
    ),
    { maxLength, size: 'max' },
  );

/** As entradas sem a causa (o replay devolve 'restore'; a original não é salva). */
export const withoutCause = (past: readonly HistoryEntry[]) =>
  past.map(({ before, after, log }) => ({ before, after, log }));
