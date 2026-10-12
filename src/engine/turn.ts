import { applyAction } from './actions';
import { autoComplete, autoPlayToFoundations, type AutoRun } from './autoplay';
import { assertInvariants } from './invariants';
import { getPile } from './piles';
import { applyScore, victoryBonus } from './scoring';
import type {
  Action,
  ActionResult,
  CardId,
  GameEvent,
  GameState,
  GameStatus,
  TurnOptions,
} from './types';

export interface CheckOptions {
  /**
   * Roda `assertInvariants` no estado final. Padrão: ligado sob o Vite em DEV e no Vitest
   * (`import.meta.env.DEV`); desligado no build de produção e em Node puro (scripts, solver).
   */
  readonly checkInvariants?: boolean;
}
export interface PlayTurnOptions extends TurnOptions, CheckOptions {}
export type BatchKind = 'autoplay' | 'autocomplete';

// Sem o Vite, `import.meta.env` não existe: o motor não depende dele.
const CHECK_BY_DEFAULT = import.meta.env?.DEV === true;

/** As 52 cartas estão nas fundações (§8.a 10.1). */
export const isWon = (s: Pick<GameState, 'foundations'>): boolean =>
  s.foundations.every((f) => f.length === 13);

/**
 * Fecha uma entrada (§8.a 10.1), depois da cascata: com as 52 cartas nas fundações → 'won', com o
 * bônus de tempo e os eventos `scoreChanged{bonus}` (se houver) e `gameWon`. Senão mantém 'blocked'
 * se o estado anterior era 'blocked' (absorvente para ações à frente, 10.2) e 'playing' no resto.
 */
export function finalize(
  prev: GameState,
  next: GameState,
): { state: GameState; events: GameEvent[] } {
  if (next.status === 'won') return { state: next, events: [] };
  if (isWon(next)) {
    const score = applyScore(next, victoryBonus(next));
    const bonus = score - next.score;
    const events: GameEvent[] = [];
    if (bonus !== 0) events.push({ type: 'scoreChanged', delta: bonus, reason: 'bonus' });
    events.push({ type: 'gameWon', bonus });
    return { state: { ...next, score, status: 'won' }, events };
  }
  const status: GameStatus = prev.status === 'blocked' ? 'blocked' : 'playing';
  return { state: next.status === status ? next : { ...next, status }, events: [] };
}

function close(prev: GameState, run: AutoRun, opts: CheckOptions): ActionResult {
  const { state, events } = finalize(prev, run.state);
  if (opts.checkInvariants ?? CHECK_BY_DEFAULT) assertInvariants(state);
  return { ok: true, state, events: [...run.events, ...events], applied: run.applied };
}

/** Cartas que a ação tira de uma fundação (F→T): a cascata não pode devolvê-las na mesma jogada. */
function takenFromFoundation(s: GameState, a: Action): CardId[] {
  if (a.kind !== 'move' || a.move.from.type !== 'foundation') return [];
  return getPile(s, a.move.from)!
    .slice(a.move.cardIndex)
    .map((c) => c.id);
}

/**
 * A única porta de entrada das ações do jogador: `applyAction`, depois (com `autoPlaySafe`) a
 * cascata de auto-jogada segura na MESMA entrada (A16), depois `finalize`. `applied` traz a ação do
 * jogador seguida das automáticas, na ordem em que aconteceram.
 */
export function playTurn(
  s: GameState,
  a: Action,
  opts: PlayTurnOptions = { autoPlaySafe: false },
): ActionResult {
  const r = applyAction(s, a, 'player');
  if (!r.ok) return r;
  const run: AutoRun = { state: r.state, events: [...r.events], applied: [...r.applied] };
  if (opts.autoPlaySafe) {
    const cascade = autoPlayToFoundations(r.state, {
      safeOnly: true,
      exclude: takenFromFoundation(s, a),
    });
    run.state = cascade.state;
    run.events.push(...cascade.events);
    run.applied.push(...cascade.applied);
  }
  return close(s, run, opts);
}

/**
 * Auto-jogar em lote ('autoplay': tudo o que couber nas fundações, A18) ou auto-completar
 * ('autocomplete': só com `canAutoComplete`). Um lote = um resultado = uma entrada no histórico.
 * Nada para mover: 'nothing-to-do'.
 */
export function playBatch(s: GameState, kind: BatchKind, opts: CheckOptions = {}): ActionResult {
  if (s.status === 'won') return { ok: false, reason: 'game-over' };
  const run = kind === 'autoplay' ? autoPlayToFoundations(s) : autoComplete(s);
  if (run.applied.length === 0) return { ok: false, reason: 'nothing-to-do' };
  return close(s, run, opts);
}
