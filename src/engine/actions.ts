import { withFace } from './cards';
import { COLUMNS, getPile, STOCK, topOf, WASTE, withPiles } from './piles';
import { explainAction, explainMove } from './rules';
import { applyRecyclePenalty, applyScore, flipScoreDelta, moveScoreDelta } from './scoring';
import type {
  Action,
  ActionResult,
  Card,
  GameEvent,
  GameState,
  IllegalReason,
  Move,
  MoveOrigin,
  Pile,
} from './types';

const fail = (reason: IllegalReason): ActionResult => ({ ok: false, reason });

/**
 * Leque do descarte (virar 3) depois que uma carta sai dele: max(1, leque − 1), ou 0 se o
 * descarte esvaziou. Na compra o leque recebe o nº de cartas compradas; na reciclagem, 0.
 */
export const nextFanCount = (fan: number, wasteLengthAfter: number): number =>
  wasteLengthAfter === 0 ? 0 : Math.max(1, fan - 1);

/** Evento de score com o delta EFETIVO (depois do piso); nada se não mudou. */
const scoreEvents = (before: number, after: number, reason: 'move' | 'flip' | 'recycle') =>
  after === before ? [] : [{ type: 'scoreChanged', delta: after - before, reason } as const];

interface RawMove {
  state: GameState;
  moved: Card[];
  /** Carta virada pelo auto-flip na coluna de origem, se houve. */
  flipped: Card | null;
}

function moveCards(s: GameState, m: Move): RawMove {
  const from = getPile(s, m.from)!;
  const to = getPile(s, m.to)!;
  const moved = from.slice(m.cardIndex);
  let rest: Pile = from.slice(0, m.cardIndex);
  let flipped: Card | null = null;
  const newTop = topOf(rest);
  if (m.from.type === 'tableau' && s.config.autoFlip && newTop && !newTop.faceUp) {
    flipped = withFace(newTop, true);
    rest = [...rest.slice(0, -1), flipped];
  }
  const next = withPiles(s, [
    [m.from, rest],
    [m.to, [...to, ...moved]],
  ]);
  const wasteFanCount =
    m.from.type === 'waste' ? nextFanCount(s.wasteFanCount, rest.length) : s.wasteFanCount;
  return { state: { ...next, wasteFanCount }, moved, flipped };
}

/**
 * Move as cartas (com o auto-flip e o leque do descarte) SEM validar, sem pontuação, sem contar a
 * jogada e sem eventos. Para buscas internas (ex.: análise de bloqueio); o move precisa ser legal.
 */
export const applyMoveRaw = (s: GameState, m: Move): GameState => moveCards(s, m).state;

/**
 * Aplica um move legal: tira as cartas da origem, põe no fim do destino, faz o auto-flip na mesma
 * jogada, aplica UM único delta de pontuação (A3) e soma 1 jogada. Não verifica vitória.
 */
export function applyMove(s: GameState, m: Move, origin: MoveOrigin = 'player'): ActionResult {
  const reason = explainMove(s, m);
  if (reason) return fail(reason);
  const { state, moved, flipped } = moveCards(s, m);
  const score = applyScore(s, moveScoreDelta(s, m, flipped !== null));
  const events: GameEvent[] = [
    { type: 'cardsMoved', move: m, cardIds: moved.map((c) => c.id), origin },
  ];
  if (flipped)
    events.push({ type: 'cardFlipped', cardId: flipped.id, column: m.from.index, auto: true });
  events.push(...scoreEvents(s.score, score, 'move'));
  const dest = getPile(state, m.to)!;
  if (m.to.type === 'foundation' && dest.length === 13)
    events.push({ type: 'foundationCompleted', foundation: m.to.index, suit: dest[0]!.suit });
  return {
    ok: true,
    state: { ...state, score, moveCount: s.moveCount + 1 },
    events,
    applied: [{ kind: 'move', move: m }],
  };
}

/**
 * Compra min(drawCount, estoque) cartas, uma por vez, do topo do estoque para o topo do descarte,
 * virando cada uma (no virar 3, a terceira comprada fica no topo). Estoque vazio: 'stock-empty'.
 */
export function draw(s: GameState): ActionResult {
  const reason = explainAction(s, { kind: 'draw' });
  if (reason) return fail(reason);
  const n = Math.min(s.config.drawCount, s.stock.length);
  const drawn = s.stock.slice(-n).reverse();
  const next = withPiles(s, [
    [STOCK, s.stock.slice(0, -n)],
    [WASTE, [...s.waste, ...drawn.map((c) => withFace(c, true))]],
  ]);
  return {
    ok: true,
    state: { ...next, wasteFanCount: n, moveCount: s.moveCount + 1 },
    events: [{ type: 'cardsDrawn', cardIds: drawn.map((c) => c.id) }],
    applied: [{ kind: 'draw' }],
  };
}

/**
 * Devolve o descarte ao estoque, invertido e virado para baixo (a próxima passagem compra na mesma
 * ordem). Soma 1 reciclagem e 1 jogada e aplica a penalidade (A6). Motivos: 'stock-not-empty',
 * 'waste-empty', 'recycle-limit'.
 */
export function recycle(s: GameState): ActionResult {
  const reason = explainAction(s, { kind: 'recycle' });
  if (reason) return fail(reason);
  const next = withPiles(s, [
    [STOCK, [...s.waste].reverse().map((c) => withFace(c, false))],
    [WASTE, []],
  ]);
  const score = applyRecyclePenalty(s);
  return {
    ok: true,
    state: {
      ...next,
      wasteFanCount: 0,
      recycles: s.recycles + 1,
      score,
      moveCount: s.moveCount + 1,
    },
    events: [
      { type: 'wasteRecycled', count: s.waste.length },
      ...scoreEvents(s.score, score, 'recycle'),
    ],
    applied: [{ kind: 'recycle' }],
  };
}

/** Vira a carta oculta do topo da coluna (flip manual, A2): +5 no Padrão e +1 jogada. */
export function flip(s: GameState, column: number): ActionResult {
  const reason = explainAction(s, { kind: 'flip', column });
  if (reason) return fail(reason);
  const ref = COLUMNS[column]!;
  const col = getPile(s, ref)!;
  const card = withFace(col[col.length - 1]!, true);
  const next = withPiles(s, [[ref, [...col.slice(0, -1), card]]]);
  const score = applyScore(s, flipScoreDelta(s));
  return {
    ok: true,
    state: { ...next, score, moveCount: s.moveCount + 1 },
    events: [
      { type: 'cardFlipped', cardId: card.id, column, auto: false },
      ...scoreEvents(s.score, score, 'flip'),
    ],
    applied: [{ kind: 'flip', column }],
  };
}

/** Aplica uma ação do jogador (ou automática, via `origin`). Não roda cascata nem verifica vitória. */
export function applyAction(s: GameState, a: Action, origin: MoveOrigin = 'player'): ActionResult {
  switch (a.kind) {
    case 'move':
      return applyMove(s, a.move, origin);
    case 'draw':
      return draw(s);
    case 'recycle':
      return recycle(s);
    case 'flip':
      return flip(s, a.column);
  }
}
