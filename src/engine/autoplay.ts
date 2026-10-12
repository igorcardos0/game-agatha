import { applyMove } from './actions';
import { colorOf } from './cards';
import { COLUMNS, FOUNDATIONS, getPile, topOf, WASTE } from './piles';
import { findFoundationFor } from './rules';
import type {
  Action,
  Card,
  CardId,
  GameEvent,
  GameState,
  Move,
  MoveOrigin,
  PileRef,
} from './types';

/**
 * Carta que nunca mais será útil nas colunas (spec, seção 9): valor ≤ 2, ou as duas fundações de cor
 * oposta já chegaram pelo menos a r − 1. Não testa se a carta cabe: quem chama combina com
 * `findFoundationFor` (A31).
 */
export function isSafeToAutoPlay(s: GameState, c: Card): boolean {
  if (c.rank <= 2) return true;
  const opposite = s.foundations.filter(
    (f) => f.length > 0 && colorOf(f[0]!.suit) !== colorOf(c.suit),
  );
  return opposite.length === 2 && opposite.every((f) => f.length >= c.rank - 1);
}

export interface AutoPlayOptions {
  /** Só cartas seguras (`isSafeToAutoPlay`): é a cascata que roda depois de cada ação. */
  readonly safeOnly?: boolean;
  /** Cartas que não podem subir (as que o jogador acabou de tirar de uma fundação). */
  readonly exclude?: readonly CardId[];
  /** Origem nos eventos `cardsMoved`; padrão: 'safe-auto' com `safeOnly`, senão 'batch-auto'. */
  readonly origin?: MoveOrigin;
}

/** Uma sequência de jogadas automáticas (pode ser vazia). Não verifica vitória. */
export interface AutoRun {
  state: GameState;
  events: GameEvent[];
  applied: Action[];
}

interface Candidate {
  from: PileRef;
  cardIndex: number;
  card: Card;
}

/** Topo do descarte e topos visíveis das colunas, na ordem de desempate do A18 (W, T0…T6). */
function candidates(s: GameState): Candidate[] {
  const out: Candidate[] = [];
  for (const from of [WASTE, ...COLUMNS]) {
    const pile = getPile(s, from)!;
    const card = topOf(pile);
    if (card?.faceUp) out.push({ from, cardIndex: pile.length - 1, card });
  }
  return out;
}

const toFoundation = (c: Candidate, f: number): Move => ({
  from: c.from,
  to: FOUNDATIONS[f]!,
  cardIndex: c.cardIndex,
});

/**
 * Próxima carta para a fundação (A18): a de menor valor entre o topo do descarte e os topos das
 * colunas que cabe numa fundação; empate: descarte, depois colunas da esquerda para a direita.
 */
export function nextAutoPlayMove(s: GameState, opts: AutoPlayOptions = {}): Move | null {
  const list = candidates(s)
    .filter((c) => !opts.exclude?.includes(c.card.id))
    .filter((c) => !opts.safeOnly || isSafeToAutoPlay(s, c.card))
    .sort((a, b) => a.card.rank - b.card.rank); // sort estável: mantém o desempate
  for (const c of list) {
    const f = findFoundationFor(s, c.card);
    if (f !== null) return toFoundation(c, f);
  }
  return null;
}

/** Aplica `next` repetidamente (no máximo 52 cartas), cada carta pontuada como manual (A17). */
function runMoves(s: GameState, next: (t: GameState) => Move | null, origin: MoveOrigin): AutoRun {
  const out: AutoRun = { state: s, events: [], applied: [] };
  for (let step = 0; step < 52; step++) {
    const m = next(out.state);
    if (!m) break;
    const r = applyMove(out.state, m, origin);
    if (!r.ok) break; // só com a partida já vencida
    out.state = r.state;
    out.events.push(...r.events);
    out.applied.push(...r.applied);
  }
  return out;
}

/**
 * Manda para as fundações tudo o que der, uma carta por vez, sempre pela de menor valor. Com
 * `safeOnly` é a cascata segura; sem, o auto-jogar em lote (clique direito, A18).
 */
export function autoPlayToFoundations(s: GameState, opts: AutoPlayOptions = {}): AutoRun {
  const origin = opts.origin ?? (opts.safeOnly ? 'safe-auto' : 'batch-auto');
  return runMoves(s, (t) => nextAutoPlayMove(t, opts), origin);
}

/** Alguma carta pode ir para a fundação agora? */
export const canAutoPlayAny = (s: GameState, opts: AutoPlayOptions = {}): boolean =>
  nextAutoPlayMove(s, opts) !== null;

/** Estoque e descarte vazios e todas as cartas das colunas viradas: vitória garantida (spec). */
export function canAutoComplete(s: GameState): boolean {
  return (
    s.stock.length === 0 &&
    s.waste.length === 0 &&
    s.tableau.every((col) => col.every((c) => c.faceUp))
  );
}

/**
 * Próximo passo do auto-completar: a carta de menor valor entre os topos das colunas (empate: a
 * coluna mais à esquerda). Pelo lema (§8.g) ela sempre cabe, então só devolve null quando
 * `canAutoComplete` é falso ou não sobrou carta fora das fundações.
 */
export function nextAutoCompleteMove(s: GameState): Move | null {
  if (!canAutoComplete(s)) return null;
  let best: Candidate | null = null;
  for (const c of candidates(s)) if (!best || c.card.rank < best.card.rank) best = c;
  if (!best) return null;
  const f = findFoundationFor(s, best.card);
  return f === null ? null : toFoundation(best, f);
}

/** Leva todas as cartas para as fundações (≤ 52 passos). O lote vira UMA entrada (`playBatch`). */
export const autoComplete = (s: GameState): AutoRun =>
  runMoves(s, nextAutoCompleteMove, 'auto-complete');
