// Partida salva = seed + regras + log (a pilha `past`). O estado é reconstruído pelo replay; o
// refazer (`future`) não é salvo e não sobrevive à retomada.

import { DEAL_VERSION } from './deck';
import { validateState } from './invariants';
import { isValidRef } from './piles';
import { replay } from './replay';
import type {
  Action,
  GameConfig,
  GameState,
  HistoryEntry,
  LogEntry,
  PileRef,
  PileType,
  SavedGame,
  UndoPolicy,
} from './types';

export const SAVE_VERSION = 1;

/** O que a store tem em mãos na hora de salvar. */
export interface SaveSource {
  readonly game: GameState;
  readonly past: readonly HistoryEntry[];
  readonly undoPolicy: UndoPolicy;
  readonly vegasBankAtStart: number;
  readonly dailyKey: string | null;
  /** Momento do save (ms desde 1970). Vem de fora: o motor não lê o relógio do sistema. */
  readonly savedAt: number;
}

/** Monta o `SavedGame` da partida em andamento: log = `past.map(e => e.log)`. */
export function makeSave(src: SaveSource): SavedGame {
  return {
    v: SAVE_VERSION,
    deal: DEAL_VERSION,
    seed: src.game.seed,
    config: src.game.config,
    undoPolicy: src.undoPolicy,
    // saldo não finito: o newGame jogou com 0 (initialScore), e NaN viraria null no JSON
    vegasBankAtStart: Number.isFinite(src.vegasBankAtStart) ? src.vegasBankAtStart : 0,
    log: src.past.map((e) => e.log),
    elapsedMs: src.game.elapsedMs,
    dailyKey: src.dailyKey,
    savedAt: src.savedAt,
  };
}

// ---------------------------------------------------------------------------------------------
// Forma canônica: só os campos conhecidos, sempre na mesma ordem (o JSON fica estável).

const refOf = (r: PileRef): PileRef => ({ type: r.type, index: r.index });

function actionOf(a: Action): Action {
  switch (a.kind) {
    case 'move':
      return {
        kind: 'move',
        move: { from: refOf(a.move.from), to: refOf(a.move.to), cardIndex: a.move.cardIndex },
      };
    case 'flip':
      return { kind: 'flip', column: a.column };
    default:
      return { kind: a.kind };
  }
}

const configOf = (c: GameConfig): GameConfig => ({
  drawCount: c.drawCount,
  scoring: c.scoring,
  vegasCumulative: c.vegasCumulative,
  timed: c.timed,
  maxRecycles: c.maxRecycles,
  allowFoundationToTableau: c.allowFoundationToTableau,
  autoFlip: c.autoFlip,
});

/** JSON do save, só com os campos conhecidos. */
export function encodeSave(save: SavedGame): string {
  const canonical: SavedGame = {
    v: save.v,
    deal: save.deal,
    seed: save.seed,
    config: configOf(save.config),
    undoPolicy: save.undoPolicy,
    vegasBankAtStart: save.vegasBankAtStart,
    log: save.log.map((e) => ({ at: e.at, actions: e.actions.map(actionOf) })),
    elapsedMs: save.elapsedMs,
    dailyKey: save.dailyKey,
    savedAt: save.savedAt,
  };
  return JSON.stringify(canonical);
}

// ---------------------------------------------------------------------------------------------
// Leitura com validação. Cada leitor devolve um objeto novo e canônico ou lança ShapeError.

class ShapeError extends Error {}

const fail = (path: string, what: string): never => {
  throw new ShapeError(`${path}: ${what}`);
};

type Json = Record<string, unknown>;

function obj(x: unknown, path: string): Json {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) fail(path, 'esperado um objeto');
  return x as Json;
}

function arr(x: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(x)) fail(path, 'esperada uma lista');
  return x as readonly unknown[];
}

function int(x: unknown, path: string, min: number, max: number): number {
  if (typeof x !== 'number' || !Number.isInteger(x) || x < min || x > max)
    fail(path, `esperado um inteiro entre ${min} e ${max}`);
  return x as number;
}

function finite(x: unknown, path: string): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) fail(path, 'esperado um número finito');
  return x as number;
}

function time(x: unknown, path: string): number {
  const t = finite(x, path);
  return t >= 0 ? t : fail(path, 'o tempo não pode ser negativo');
}

function str(x: unknown, path: string): string {
  if (typeof x !== 'string') fail(path, 'esperado um texto');
  return x as string;
}

function bool(x: unknown, path: string): boolean {
  if (typeof x !== 'boolean') fail(path, 'esperado true ou false');
  return x as boolean;
}

function oneOf<T>(x: unknown, path: string, values: readonly T[]): T {
  if (!values.includes(x as T)) fail(path, `esperado um de ${JSON.stringify(values)}`);
  return x as T;
}

const PILE_TYPES: readonly PileType[] = ['stock', 'waste', 'foundation', 'tableau'];

function readConfig(x: unknown, path: string): GameConfig {
  const o = obj(x, path);
  return {
    drawCount: oneOf(o.drawCount, `${path}.drawCount`, [1, 3] as const),
    scoring: oneOf(o.scoring, `${path}.scoring`, ['standard', 'vegas', 'none'] as const),
    vegasCumulative: bool(o.vegasCumulative, `${path}.vegasCumulative`),
    timed: bool(o.timed, `${path}.timed`),
    maxRecycles:
      o.maxRecycles === null ? null : int(o.maxRecycles, `${path}.maxRecycles`, 0, 1_000_000),
    allowFoundationToTableau: bool(o.allowFoundationToTableau, `${path}.allowFoundationToTableau`),
    autoFlip: bool(o.autoFlip, `${path}.autoFlip`),
  };
}

function readRef(x: unknown, path: string): PileRef {
  const o = obj(x, path);
  const ref: PileRef = {
    type: oneOf(o.type, `${path}.type`, PILE_TYPES),
    index: int(o.index, `${path}.index`, 0, 6),
  };
  return isValidRef(ref) ? ref : fail(path, 'pilha inexistente');
}

function readAction(x: unknown, path: string): Action {
  const o = obj(x, path);
  const kind = oneOf(o.kind, `${path}.kind`, ['move', 'draw', 'recycle', 'flip'] as const);
  switch (kind) {
    case 'move': {
      const m = obj(o.move, `${path}.move`);
      return {
        kind,
        move: {
          from: readRef(m.from, `${path}.move.from`),
          to: readRef(m.to, `${path}.move.to`),
          cardIndex: int(m.cardIndex, `${path}.move.cardIndex`, 0, 51),
        },
      };
    }
    case 'flip':
      return { kind, column: int(o.column, `${path}.column`, 0, 6) };
    default:
      return { kind };
  }
}

function readLog(x: unknown, path: string): LogEntry[] {
  let last = 0;
  return arr(x, path).map((raw, i) => {
    const p = `${path}[${i}]`;
    const o = obj(raw, p);
    const at = time(o.at, `${p}.at`);
    if (at < last) fail(`${p}.at`, 'o tempo não pode voltar');
    last = at;
    const actions = arr(o.actions, `${p}.actions`).map((a, k) =>
      readAction(a, `${p}.actions[${k}]`),
    );
    if (actions.length === 0) fail(`${p}.actions`, 'entrada sem ações');
    return { at, actions };
  });
}

function readSave(o: Json): SavedGame {
  const log = readLog(o.log, 'log');
  const elapsedMs = time(o.elapsedMs, 'elapsedMs');
  if (elapsedMs < (log.at(-1)?.at ?? 0)) fail('elapsedMs', 'menor que o tempo da última entrada');
  return {
    v: SAVE_VERSION,
    deal: DEAL_VERSION,
    seed: int(o.seed, 'seed', 0, 0xffff_ffff),
    config: readConfig(o.config, 'config'),
    undoPolicy: oneOf(o.undoPolicy, 'undoPolicy', ['always', 'never', 'notVegas'] as const),
    vegasBankAtStart: int(
      o.vegasBankAtStart,
      'vegasBankAtStart',
      Number.MIN_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
    ),
    log,
    elapsedMs,
    dailyKey: o.dailyKey === null ? null : str(o.dailyKey, 'dailyKey'),
    savedAt: finite(o.savedAt, 'savedAt'),
  };
}

export type DecodeError =
  /** O texto não é JSON. */
  | 'malformed-json'
  /** `v` diferente de SAVE_VERSION (ou ausente). */
  | 'unsupported-version'
  /** Salvo com outro DEAL_VERSION: a mesma seed daria outra distribuição. */
  | 'deal-changed'
  /** Campo ausente, de tipo errado ou fora da faixa. */
  | 'invalid-shape'
  /** O log não se reproduz (ação ilegal, tempo voltando…). */
  | 'illegal-log'
  /** O estado reconstruído não passa em validateState. */
  | 'invalid-state';

export type DecodeResult =
  | { ok: true; save: SavedGame; state: GameState; past: HistoryEntry[] }
  | { ok: false; error: DecodeError; detail: string };

/**
 * Lê um save (o texto de `encodeSave`, ou o valor já desserializado por um storage JSON), valida
 * a forma, reproduz o log e confere o estado final com `validateState`. No sucesso devolve o save
 * canônico, o estado e a pilha de desfazer; em qualquer falha a store descarta o save.
 */
export function decodeSave(input: unknown): DecodeResult {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      return { ok: false, error: 'malformed-json', detail: 'o texto não é JSON válido' };
    }
  }
  let save: SavedGame;
  try {
    const o = obj(raw, 'save');
    if (o.v !== SAVE_VERSION)
      return { ok: false, error: 'unsupported-version', detail: `v = ${String(o.v)}` };
    if (o.deal !== DEAL_VERSION)
      return { ok: false, error: 'deal-changed', detail: `deal = ${String(o.deal)}` };
    save = readSave(o);
  } catch (e) {
    // Os leitores só lançam ShapeError
    return { ok: false, error: 'invalid-shape', detail: (e as Error).message };
  }
  // As invariantes são conferidas uma vez, no fim (e não a cada ação, como no DEV)
  const r = replay(save, { checkInvariants: false });
  if (!r.ok) {
    const where = `log[${r.entry}].actions[${r.action}]`;
    return { ok: false, error: 'illegal-log', detail: `${where}: ${r.reason}` };
  }
  const errors = validateState(r.state);
  if (errors.length > 0) return { ok: false, error: 'invalid-state', detail: errors.join('; ') };
  return { ok: true, save, state: r.state, past: r.past };
}
