import type { GameConfig, GameRules, ProfileKey, ScoringMode } from './types';

/** Limite de reciclagens da tabela da seção 6 (null = ilimitado). */
export const maxRecyclesFor = (scoring: ScoringMode, drawCount: 1 | 3): number | null =>
  scoring === 'vegas' ? (drawCount === 1 ? 0 : 2) : null;

/**
 * Monta a configuração de uma partida. SEMPRE recalcula `maxRecycles` (um `{...DEFAULT_CONFIG,
 * ...regras}` deixaria o Vegas ilimitado) e desliga `timed` fora do Padrão.
 */
export function resolveConfig(rules: GameRules): GameConfig {
  return {
    drawCount: rules.drawCount,
    scoring: rules.scoring,
    vegasCumulative: rules.vegasCumulative,
    timed: rules.scoring === 'standard' && rules.timed,
    maxRecycles: maxRecyclesFor(rules.scoring, rules.drawCount),
    allowFoundationToTableau: rules.allowFoundationToTableau,
    autoFlip: rules.autoFlip,
  };
}

/** Virar 1, Padrão, sem tempo, reciclagens ilimitadas, F→T ligado, virar sozinha ligado. */
export const DEFAULT_CONFIG: GameConfig = resolveConfig({
  drawCount: 1,
  scoring: 'standard',
  vegasCumulative: false,
  timed: false,
  allowFoundationToTableau: true,
  autoFlip: true,
});

export type PresetKey = Exclude<ProfileKey, 'custom'>;

const preset = (scoring: ScoringMode, drawCount: 1 | 3): GameConfig =>
  resolveConfig({ ...DEFAULT_CONFIG, scoring, drawCount });

/** Um perfil por modo de pontuação × modo de compra, com as demais regras no padrão. */
export const PRESETS: Readonly<Record<PresetKey, GameConfig>> = {
  'std-d1': preset('standard', 1),
  'std-d3': preset('standard', 3),
  'vegas-d1': preset('vegas', 1),
  'vegas-d3': preset('vegas', 3),
  'none-d1': preset('none', 1),
  'none-d3': preset('none', 3),
};

const SCORING_PREFIX: Readonly<Record<ScoringMode, string>> = {
  standard: 'std',
  vegas: 'vegas',
  none: 'none',
};

/**
 * Perfil de estatísticas e de listas de seeds. Só pontuação e compra definem o perfil; um limite
 * de reciclagens diferente do da tabela (configuração personalizada) dá 'custom'.
 */
export function profileKey(config: GameConfig): ProfileKey {
  if (config.maxRecycles !== maxRecyclesFor(config.scoring, config.drawCount)) return 'custom';
  return `${SCORING_PREFIX[config.scoring]}-d${config.drawCount}` as PresetKey;
}
