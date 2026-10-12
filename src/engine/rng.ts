// Gerador com seed e embaralhamento. A sequência de chamadas a rand() é a MESMA da spec:
// mudar qualquer coisa aqui altera todas as distribuições (ver DEAL_VERSION e os goldens).

/** Leva qualquer número para a faixa uint32 usada como seed (A29). */
export const normalizeSeed = (n: number): number => n >>> 0;

/** mulberry32, idêntico à spec (seção 4). Devolve valores em [0, 1). */
export function mulberry32(seed: number): () => number {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates da spec; não muda o array de entrada. */
export function shuffle<T>(arr: readonly T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!]; // mesma troca, mesma ordem de rand()
  }
  return a;
}

/** Finalizador do MurmurHash3: espalha os bits de um inteiro de 32 bits. */
export function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

const utf8 = new TextEncoder();

/** FNV-1a de 32 bits sobre os bytes UTF-8 do texto. */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (const byte of utf8.encode(text)) {
    h ^= byte;
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
