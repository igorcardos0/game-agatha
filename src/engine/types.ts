// Tipos do domínio do motor (§8.c do plano). Só tipos: nenhum código roda aqui.

export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type Color = 'red' | 'black';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export type SuitLetter = 'H' | 'D' | 'C' | 'S';
/** "H13" = Rei de Copas. */
export type CardId = `${SuitLetter}${Rank}`;
export interface Card {
  readonly id: CardId;
  readonly suit: Suit;
  readonly rank: Rank;
  readonly faceUp: boolean;
}
/** Índice 0 = fundo; último = topo. */
export type Pile = readonly Card[];
export type PileType = 'stock' | 'waste' | 'foundation' | 'tableau';
/** index: 0 para estoque/descarte; 0–3 fundações; 0–6 colunas. */
export interface PileRef {
  readonly type: PileType;
  readonly index: number;
}
/** Chave curta e estável de uma pilha (o layout reexporta este tipo). */
export type PileKey = 'S' | 'W' | `F${0 | 1 | 2 | 3}` | `T${0 | 1 | 2 | 3 | 4 | 5 | 6}`;

export type ScoringMode = 'standard' | 'vegas' | 'none';
/** Regras congeladas por partida (A20). */
export interface GameConfig {
  readonly drawCount: 1 | 3;
  readonly scoring: ScoringMode;
  readonly vegasCumulative: boolean;
  /** Só vale no Padrão. */
  readonly timed: boolean;
  /** null = ilimitado. */
  readonly maxRecycles: number | null;
  readonly allowFoundationToTableau: boolean;
  readonly autoFlip: boolean;
}
/** Regras escolhidas pelo jogador; `maxRecycles` sai sempre de `resolveConfig`. */
export type GameRules = Omit<GameConfig, 'maxRecycles'>;

/** 'paused' NÃO existe aqui: a pausa é estado da sessão (A9). */
export type GameStatus = 'playing' | 'won' | 'blocked';
export interface GameState {
  readonly stock: Pile;
  readonly waste: Pile;
  readonly wasteFanCount: number;
  /** Sempre 4. */
  readonly foundations: readonly Pile[];
  /** Sempre 7. */
  readonly tableau: readonly Pile[];
  readonly config: GameConfig;
  readonly score: number;
  readonly moveCount: number;
  readonly recycles: number;
  readonly elapsedMs: number;
  readonly status: GameStatus;
  readonly seed: number;
}
/** cardIndex = índice, na origem, da primeira carta movida. */
export interface Move {
  readonly from: PileRef;
  readonly to: PileRef;
  readonly cardIndex: number;
}
export type Action =
  | { readonly kind: 'move'; readonly move: Move }
  | { readonly kind: 'draw' }
  | { readonly kind: 'recycle' }
  | { readonly kind: 'flip'; readonly column: number };

export type MoveOrigin = 'player' | 'safe-auto' | 'batch-auto' | 'auto-complete';
export type ScoreReason = 'move' | 'flip' | 'recycle' | 'bonus';
export type GameEvent =
  // "carta na fundação" = move.to.type === 'foundation'
  | { type: 'cardsMoved'; move: Move; cardIds: CardId[]; origin: MoveOrigin }
  | { type: 'cardFlipped'; cardId: CardId; column: number; auto: boolean }
  | { type: 'cardsDrawn'; cardIds: CardId[] }
  | { type: 'wasteRecycled'; count: number }
  // delta efetivo (após o piso 0)
  | { type: 'scoreChanged'; delta: number; reason: ScoreReason }
  | { type: 'foundationCompleted'; foundation: number; suit: Suit }
  | { type: 'gameWon'; bonus: number };
export type IllegalReason =
  | 'game-over'
  | 'locked'
  | 'cannot-pick'
  | 'cannot-place'
  | 'same-pile'
  | 'invalid-target'
  | 'stock-empty'
  | 'stock-not-empty'
  | 'waste-empty'
  | 'recycle-limit'
  | 'not-flippable'
  | 'nothing-to-do';
export type ActionResult =
  // applied = jogador + automáticas
  | { ok: true; state: GameState; events: GameEvent[]; applied: Action[] }
  | { ok: false; reason: IllegalReason };
/** O que um clique no estoque faz (`stockClickAction`). */
export type StockClick =
  | { readonly ok: true; readonly action: Action }
  | { readonly ok: false; readonly reason: IllegalReason };
export interface TurnOptions {
  autoPlaySafe: boolean;
}
export type UndoPolicy = 'always' | 'never' | 'notVegas';
export type BlockKind = 'dead' | 'stuck';
/** §8.a (10.4). path: jogadas neutras até um progresso (vira dica P10). */
export type BlockAnalysis =
  | { verdict: 'not-blocked'; nodes: number; path?: Move[] }
  | { verdict: 'blocked'; kind: BlockKind; nodes: number }
  // orçamento estourou → tratar como jogável
  | { verdict: 'unknown'; nodes: number };

export type HintKind =
  | 'flip'
  | 'foundation-safe'
  | 'foundation'
  | 'reveal'
  | 'waste-to-tableau'
  | 'free-for-foundation'
  | 'room-for-reserve'
  | 'empty-column'
  | 'foundation-to-tableau'
  | 'stock'
  | 'setup';
export interface Hint {
  kind: HintKind;
  priority: number;
  action: Action;
  from: PileRef | null;
  to: PileRef | null;
  cardIds: CardId[];
}
export interface HintCursor {
  boardVersion: number;
  index: number;
}

/** at = elapsedMs; actions = ActionResult.applied (1 LogEntry = 1 HistoryEntry). */
export interface LogEntry {
  at: number;
  actions: Action[];
}
/** Causa de uma transição de estado (a store reexporta este tipo). */
export type TransitionCause =
  'deal' | 'drop' | 'tap' | 'key' | 'autoplay' | 'autocomplete' | 'undo' | 'redo' | 'restore';
/** Uma entrada da pilha de desfazer (o replay também produz estas entradas). */
export interface HistoryEntry {
  before: GameState;
  after: GameState;
  log: LogEntry;
  cause: TransitionCause;
}
/** O refazer (future) não é salvo: não sobrevive à retomada. */
export interface SavedGame {
  v: 1;
  deal: 1;
  seed: number;
  config: GameConfig;
  undoPolicy: UndoPolicy;
  vegasBankAtStart: number;
  log: LogEntry[];
  elapsedMs: number;
  dailyKey: string | null;
  savedAt: number;
}
export type ProfileKey =
  'std-d1' | 'std-d3' | 'vegas-d1' | 'vegas-d3' | 'none-d1' | 'none-d3' | 'custom';
