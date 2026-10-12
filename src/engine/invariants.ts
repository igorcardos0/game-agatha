import { colorOf, parseCardId } from './cards';
import { firstFaceUpIndex } from './piles';
import type { Card, GameState, Pile } from './types';

const isRun = (lower: Card, upper: Card): boolean =>
  colorOf(lower.suit) !== colorOf(upper.suit) && lower.rank === upper.rank + 1;

function checkCards(s: GameState, out: string[]): void {
  const all: Pile = [s.stock, s.waste, ...s.foundations, ...s.tableau].flat();
  if (all.length !== 52) out.push(`cartas: ${all.length} na mesa (esperado 52)`);
  const seen = new Set<string>();
  for (const c of all) {
    const parsed = parseCardId(c.id);
    if (!parsed || parsed.suit !== c.suit || parsed.rank !== c.rank)
      out.push(`cartas: id ${c.id} não corresponde a ${c.suit}/${c.rank}`);
    if (seen.has(c.id)) out.push(`cartas: id repetido ${c.id}`);
    seen.add(c.id);
  }
}

function checkFaces(s: GameState, out: string[]): void {
  for (const c of s.stock) if (c.faceUp) out.push(`estoque: ${c.id} está virada para cima`);
  for (const c of s.waste) if (!c.faceUp) out.push(`descarte: ${c.id} está virada para baixo`);
  s.foundations.forEach((f, i) => {
    for (const c of f) if (!c.faceUp) out.push(`fundação ${i}: ${c.id} está virada para baixo`);
  });
}

function checkTableau(s: GameState, out: string[]): void {
  s.tableau.forEach((col, i) => {
    const first = firstFaceUpIndex(col);
    // 3. nenhuma oculta acima de uma visível
    const hiddenAbove = col.slice(first).find((c) => !c.faceUp);
    if (hiddenAbove) out.push(`coluna ${i}: ${hiddenAbove.id} oculta acima de carta visível`);
    // 4. a parte visível é uma sequência válida
    for (let k = first + 1; k < col.length; k++) {
      const lower = col[k - 1]!;
      const upper = col[k]!;
      if (lower.faceUp && upper.faceUp && !isRun(lower, upper))
        out.push(`coluna ${i}: ${upper.id} sobre ${lower.id} quebra a sequência`);
    }
  });
}

function checkFoundations(s: GameState, out: string[]): void {
  s.foundations.forEach((f, i) => {
    f.forEach((c, k) => {
      const base = f[0]!;
      if (c.suit !== base.suit || c.rank !== k + 1)
        out.push(`fundação ${i}: ${c.id} fora de ordem (esperado ${base.suit}/${k + 1})`);
    });
  });
}

/** NaN escapa de toda comparação (`NaN < 0` é false): a forma dos números vem antes dos limites. */
function checkNumbers(s: GameState, out: string[]): void {
  const integers = { leque: s.wasteFanCount, reciclagens: s.recycles, jogadas: s.moveCount };
  for (const [name, v] of Object.entries(integers))
    if (!Number.isInteger(v)) out.push(`${name}: ${v} não é um inteiro`);
  // o tempo pode ser fracionário (performance.now)
  for (const [name, v] of Object.entries({ pontos: s.score, tempo: s.elapsedMs }))
    if (!Number.isFinite(v)) out.push(`${name}: ${v} não é um número finito`);
}

function checkCounters(s: GameState, out: string[]): void {
  checkNumbers(s, out);
  const { waste, wasteFanCount: fan, config } = s;
  if (waste.length === 0 && fan !== 0) out.push(`leque: ${fan} com o descarte vazio`);
  if (waste.length > 0 && (fan < 1 || fan > Math.min(config.drawCount, waste.length)))
    out.push(`leque: ${fan} fora de 1..${Math.min(config.drawCount, waste.length)}`);
  if (s.recycles < 0) out.push(`reciclagens: ${s.recycles} negativo`);
  if (config.maxRecycles !== null && s.recycles > config.maxRecycles)
    out.push(`reciclagens: ${s.recycles} acima do limite ${config.maxRecycles}`);
  if (config.scoring === 'standard' && s.score < 0)
    out.push(`pontos: ${s.score} negativo no Padrão`);
  if (s.moveCount < 0) out.push(`jogadas: ${s.moveCount} negativo`);
  if (s.elapsedMs < 0) out.push(`tempo: ${s.elapsedMs} negativo`);
}

/**
 * Lista as invariantes quebradas (vazia = estado válido): as 5 da spec (52 cartas sem repetição;
 * faces no estoque, descarte e fundações; ocultas só no fundo das colunas; parte visível em
 * sequência; fundações do Ás para cima no mesmo naipe), mais 4 fundações / 7 colunas, os limites do
 * leque, reciclagens ≤ limite, pontos ≥ 0 no Padrão e contadores finitos (inteiros, exceto o tempo).
 */
export function validateState(s: GameState): string[] {
  const out: string[] = [];
  if (s.foundations.length !== 4) out.push(`fundações: ${s.foundations.length} (esperado 4)`);
  if (s.tableau.length !== 7) out.push(`colunas: ${s.tableau.length} (esperado 7)`);
  checkCards(s, out);
  checkFaces(s, out);
  checkTableau(s, out);
  checkFoundations(s, out);
  checkCounters(s, out);
  return out;
}

/** Lança um erro com todas as invariantes quebradas (use em DEV e nos testes). */
export function assertInvariants(s: GameState): void {
  const errors = validateState(s);
  if (errors.length > 0) throw new Error(`Estado inválido:\n- ${errors.join('\n- ')}`);
}
