import { applyScore, isTimedScoring, SCORING, timeTicks } from './scoring';
import type { GameState } from './types';

/**
 * Leva o tempo de jogo até `elapsedMs` (absoluto). No Padrão cronometrado cobra −2 a cada
 * intervalo de 10 s completado no caminho (com o piso 0). Não entra no histórico nem gera eventos
 * (A7). Depois da vitória o relógio está parado, e um alvo que não está à frente (ou não é finito)
 * não muda nada.
 * O replay e o desfazer usam esta forma: com tempos fracionários (performance.now),
 * `s.elapsedMs + (alvo − s.elapsedMs)` pode errar o alvo por um arredondamento.
 */
export function tickTo(s: GameState, elapsedMs: number): GameState {
  // alvo infinito (ou soma que estourou) travaria o relógio e zeraria os pontos do cronometrado
  if (!Number.isFinite(elapsedMs) || !(elapsedMs > s.elapsedMs) || s.status === 'won') return s;
  const ticks = timeTicks(elapsedMs) - timeTicks(s.elapsedMs);
  const score =
    ticks > 0 && isTimedScoring(s.config)
      ? applyScore(s, SCORING.standard.timePenalty * ticks)
      : s.score;
  return { ...s, elapsedMs, score };
}

/** Avança o tempo de jogo em `deltaMs` (a store chama a cada leitura do relógio). Ver `tickTo`. */
export const tick = (s: GameState, deltaMs: number): GameState => tickTo(s, s.elapsedMs + deltaMs);
