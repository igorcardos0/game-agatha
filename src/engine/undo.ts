import { tickTo } from './clock';
import type { GameState, UndoPolicy } from './types';

export type { UndoPolicy } from './types';

/**
 * A política permite desfazer neste estado? Nunca depois da vitória; 'never' nunca; 'notVegas'
 * só fora do Vegas (A13). A política é a congelada no início da partida; a store ainda exige que
 * haja entrada no histórico (`past.length > 0`).
 */
export function canUndo(s: GameState, policy: UndoPolicy): boolean {
  if (s.status === 'won') return false;
  switch (policy) {
    case 'always':
      return true;
    case 'never':
      return false;
    case 'notVegas':
      return s.config.scoring !== 'vegas';
  }
}

/**
 * Volta para `snapshot` (o `before` no desfazer, o `after` no refazer) sem voltar o relógio (A7):
 * o tempo continua o de `current` e os intervalos de 10 s vividos desde o snapshot são cobrados de
 * novo sobre o score salvo (Padrão cronometrado, com o piso 0) — como `tick`, que é composável.
 * O tempo restaurado é exatamente `current.elapsedMs` (`tickTo`: sem erro de arredondamento).
 * 'blocked' vira 'playing' (A10: a store reavalia o bloqueio). Um snapshot já vencido volta como
 * está, porque o relógio parou na vitória.
 */
export function restoreSnapshot(current: GameState, snapshot: GameState): GameState {
  if (snapshot.status === 'won') return snapshot;
  const base: GameState =
    snapshot.status === 'playing' ? snapshot : { ...snapshot, status: 'playing' };
  // snapshot "do futuro" não acontece no histórico; aí o relógio só não volta
  return tickTo(base, current.elapsedMs);
}
