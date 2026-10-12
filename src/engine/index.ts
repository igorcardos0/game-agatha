// API pública do motor (camada 1). As camadas de cima importam daqui ('@/engine').
//
// Fica de fora o que só o próprio motor usa: as transições cruas (applyAction, applyMove, draw,
// recycle, flip, applyMoveRaw, withPiles, finalize, autoPlayToFoundations, autoComplete) e as
// peças da pontuação. O estado só muda por playTurn / playBatch / tick / restoreSnapshot /
// newGame / restartGame / replay — é isso que mantém o histórico, a cascata e a vitória certos.
// A dica (hints.ts) e a análise de bloqueio (status.ts) entram aqui na Etapa 7.

export type * from './types';

// Cartas, sorteio e regras da partida
export {
  cardId,
  colorOf,
  isRank,
  LETTER_SUIT,
  makeCard,
  parseCardId,
  RANKS,
  SUIT_LETTER,
  SUITS,
  withFace,
} from './cards';
export { fmix32, fnv1a32, mulberry32, normalizeSeed, shuffle } from './rng';
export {
  DEFAULT_CONFIG,
  maxRecyclesFor,
  PRESETS,
  profileKey,
  resolveConfig,
  type PresetKey,
} from './config';
export { createDeck, deal, DEAL_VERSION, initialScore, newGame, restartGame } from './deck';

// Consultas sobre a mesa
export {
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
  type CardLocation,
} from './piles';
export {
  canFlip,
  canPick,
  canPlace,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  explainAction,
  explainMove,
  findFoundationFor,
  isLegalAction,
  isLegalMove,
  stockClickAction,
} from './rules';
export { getLegalActions, getLegalMoves, getValidTargets } from './legalMoves';
export { findSmartDestination } from './smartClick';
export {
  canAutoComplete,
  canAutoPlayAny,
  isSafeToAutoPlay,
  nextAutoCompleteMove,
  nextAutoPlayMove,
  type AutoPlayOptions,
} from './autoplay';

// Pontuação e tempo
export { isTimedScoring, SCORING, timeTicks, victoryBonus } from './scoring';
export { tick, tickTo } from './clock';

// Jogar, desfazer, conferir
export {
  isWon,
  playBatch,
  playTurn,
  type BatchKind,
  type CheckOptions,
  type PlayTurnOptions,
} from './turn';
export { canUndo, restoreSnapshot } from './undo';
export { assertInvariants, validateState } from './invariants';

// Persistência
export {
  historyEntry,
  replay,
  type ReplayFailReason,
  type ReplayResult,
  type ReplaySource,
} from './replay';
export {
  decodeSave,
  encodeSave,
  makeSave,
  SAVE_VERSION,
  type DecodeError,
  type DecodeResult,
  type SaveSource,
} from './serialize';
