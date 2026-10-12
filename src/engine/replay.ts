import { tickTo } from './clock';
import { newGame } from './deck';
import { playTurn, type CheckOptions } from './turn';
import type {
  Action,
  GameConfig,
  GameState,
  HistoryEntry,
  IllegalReason,
  LogEntry,
  TransitionCause,
} from './types';

/**
 * Entrada do histórico de uma jogada aceita, com o `LogEntry` que a reproduz (`at` = tempo do
 * `before`, já com o tick; `actions` = `ActionResult.applied`). A store e o replay montam as
 * entradas por aqui, então as duas pilhas têm a mesma forma.
 */
export function historyEntry(
  before: GameState,
  after: GameState,
  applied: readonly Action[],
  cause: TransitionCause,
): HistoryEntry {
  return { before, after, log: { at: before.elapsedMs, actions: [...applied] }, cause };
}

/** O que o replay precisa de um save (um `SavedGame` serve direto). */
export interface ReplaySource {
  readonly seed: number;
  readonly config: GameConfig;
  readonly vegasBankAtStart: number;
  readonly log: readonly LogEntry[];
  /** Tempo total no save: o tempo vivido depois da última entrada também cobra os seus ticks. */
  readonly elapsedMs?: number;
}

export type ReplayFailReason = IllegalReason | 'empty-entry' | 'time-goes-back';

export type ReplayResult =
  | { ok: true; state: GameState; past: HistoryEntry[] }
  /** `entry`/`action`: índices, no log, da entrada e da ação que falharam. */
  | { ok: false; reason: ReplayFailReason; entry: number; action: number };

/**
 * Reconstrói a partida e a pilha de desfazer a partir da seed e do log. Cada `LogEntry` vira
 * exatamente UMA `HistoryEntry` (um lote também). Para cada entrada: o relógio vai até `at` (o
 * `tick(s, at − s.elapsedMs)` do plano, feito com `tickTo` para cair exatamente em `at` com tempos
 * fracionários), `before = s`, e cada ação passa por `playTurn(s, a, { autoPlaySafe: false })`.
 * Nunca roda a cascata, porque as jogadas automáticas já estão no log: o resultado não depende da
 * preferência `autoPlaySafe` atual. As entradas voltam com a causa 'restore' (a original não é
 * salva).
 */
export function replay(src: ReplaySource, opts: CheckOptions = {}): ReplayResult {
  let s = newGame(src.seed, src.config, src.vegasBankAtStart);
  const past: HistoryEntry[] = [];
  for (const [i, entry] of src.log.entries()) {
    if (entry.actions.length === 0)
      return { ok: false, reason: 'empty-entry', entry: i, action: 0 };
    // O relógio só anda para a frente: um log assim não saiu de uma partida real
    if (!(entry.at >= s.elapsedMs))
      return { ok: false, reason: 'time-goes-back', entry: i, action: 0 };
    const before = tickTo(s, entry.at);
    s = before;
    for (const [k, a] of entry.actions.entries()) {
      const r = playTurn(s, a, { ...opts, autoPlaySafe: false });
      if (!r.ok) return { ok: false, reason: r.reason, entry: i, action: k };
      s = r.state;
    }
    past.push(historyEntry(before, s, entry.actions, 'restore'));
  }
  if (src.elapsedMs !== undefined) s = tickTo(s, src.elapsedMs);
  return { ok: true, state: s, past };
}
