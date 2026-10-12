import type { GameConfig, GameState, Move } from './types';

/** Valores clássicos do Windows (seção 8), em constantes configuráveis. */
export const SCORING = {
  standard: {
    wasteToTableau: 5,
    wasteToFoundation: 10,
    tableauToFoundation: 10,
    flip: 5,
    foundationToTableau: -15,
    recycleDraw1: -100,
    recycleDraw3: -20,
    /** Passagens grátis no virar 3: cobra a partir da 4ª passagem (A6). */
    draw3FreePasses: 3,
    timePenalty: -2,
    timeIntervalMs: 10_000,
    bonusNumerator: 700_000,
    /** O bônus exige que a partida tenha durado MAIS que isto. */
    bonusMinMs: 30_000,
  },
  vegas: {
    buyIn: 52,
    toFoundation: 5,
    fromFoundation: -5,
  },
} as const;

type ScoreCtx = Pick<GameState, 'config' | 'score'>;

/** Delta da seção 8 para um move (com o auto-flip que ele causou), antes do piso. */
export function moveScoreDelta(s: Pick<GameState, 'config'>, m: Move, flipped: boolean): number {
  const f = m.from.type;
  const t = m.to.type;
  if (s.config.scoring === 'vegas') {
    if (t === 'foundation' && f !== 'foundation') return SCORING.vegas.toFoundation;
    if (f === 'foundation' && t !== 'foundation') return SCORING.vegas.fromFoundation;
    return 0;
  }
  if (s.config.scoring !== 'standard') return 0;
  const p = SCORING.standard;
  let d = 0;
  if (f === 'waste' && t === 'tableau') d += p.wasteToTableau;
  if (f === 'waste' && t === 'foundation') d += p.wasteToFoundation;
  if (f === 'tableau' && t === 'foundation') d += p.tableauToFoundation;
  if (f === 'foundation' && t === 'tableau') d += p.foundationToTableau;
  if (flipped) d += p.flip;
  return d;
}

/** Flip manual (A2): +5 no Padrão; 0 no Vegas e sem pontuação. */
export const flipScoreDelta = (s: Pick<GameState, 'config'>): number =>
  s.config.scoring === 'standard' ? SCORING.standard.flip : 0;

/** Novo score; o Padrão nunca fica abaixo de 0. */
export const applyScore = (s: ScoreCtx, delta: number): number =>
  s.config.scoring === 'standard' ? Math.max(0, s.score + delta) : s.score + delta;

/**
 * Score depois de reciclar (s.recycles = antes desta). Virar 1: −100. Virar 3: −20 só a partir da
 * 4ª passagem, ou seja, com recycles(antes) ≥ 2 (decisão A6: segue o texto da spec, não o código).
 */
export function applyRecyclePenalty(s: ScoreCtx & Pick<GameState, 'recycles'>): number {
  if (s.config.scoring !== 'standard') return s.score;
  const p = SCORING.standard;
  if (s.config.drawCount === 1) return applyScore(s, p.recycleDraw1);
  return s.recycles >= p.draw3FreePasses - 1 ? applyScore(s, p.recycleDraw3) : s.score;
}

/** Penalidade e bônus de tempo só existem no Padrão cronometrado. */
export const isTimedScoring = (config: GameConfig): boolean =>
  config.scoring === 'standard' && config.timed;

/** Quantos intervalos de 10 s cabem em `elapsedMs` (cada um custa −2 no Padrão cronometrado). */
export const timeTicks = (elapsedMs: number): number =>
  Math.floor(Math.max(0, elapsedMs) / SCORING.standard.timeIntervalMs);

/** Bônus de vitória: floor(700000 / segundos), se cronometrado e a partida durou mais de 30 s. */
export function victoryBonus(s: Pick<GameState, 'config' | 'elapsedMs'>): number {
  const p = SCORING.standard;
  if (!isTimedScoring(s.config) || s.elapsedMs <= p.bonusMinMs) return 0;
  return Math.floor(p.bonusNumerator / Math.floor(s.elapsedMs / 1000));
}
