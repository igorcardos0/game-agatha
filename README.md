# Paciência nas Nuvens

Paciência (Klondike) para celular e navegador, com tema de céu e nuvens. É um web app em
Vite + React + TypeScript que mais adiante vira APK Android com Capacitor.

- **Plano completo** (etapas, decisões, critérios de aceite):
  [PLANO_DE_DESENVOLVIMENTO.md](PLANO_DE_DESENVOLVIMENTO.md)
- **Regras do jogo:** `Paciência (Klondike) — Especificação de Regras e Funcionamento.pdf` (na
  raiz). Onde a especificação é ambígua, vale a decisão registrada no §8.b do plano (A1–A50).

## Situação

- **Etapa 0 (setup e pipeline de assets):** o setup está pronto (Vite, React, TS, ESLint,
  Prettier, Vitest, Tailwind). **Falta** o pipeline de imagens (`scripts/build-assets.mjs`, que
  gera os WebP e o manifesto em `src/assets/gen/`).
- **Etapa 1 (motor de regras + testes):** concluída, em `src/engine`.
- **Etapas 2 em diante:** a fazer.
- A arte já recortada fica em **`assets/`** (`cartas/`, `versos/`, `botoes/`, `hud/`,
  `cenario/`). A pasta continua com esse nome.
- **Pendente (correção manual, feita depois):** nas cartas de espadas 9, 10, Q e K o naipe
  saiu com o desenho de paus (F1 da Etapa 0 do plano). Isso não bloqueia as próximas etapas:
  o pipeline usa os recortes atuais até as correções aparecerem em `assets/correcoes/`.

## Como rodar

Requisito: Node 22.12 ou mais novo.

```bash
npm i
npm run dev      # http://localhost:5173 (com --host: também abre pelo celular na mesma rede)
```

## Scripts

| Script                  | O que faz                                                                                 |
| ----------------------- | ----------------------------------------------------------------------------------------- |
| `npm run dev`           | Servidor de desenvolvimento (Vite).                                                       |
| `npm run build`         | Confere os tipos e gera o build de produção em `dist/`.                                   |
| `npm run preview`       | Serve o build de produção.                                                                |
| `npm run typecheck`     | `tsc --noEmit` no app e na configuração do Node.                                          |
| `npm run lint`          | ESLint em todo o projeto (inclui as fronteiras entre camadas).                            |
| `npm run format`        | Prettier em todo o projeto.                                                               |
| `npm test`              | Vitest em modo observação.                                                                |
| `npm run test:run`      | Todos os testes, uma vez.                                                                 |
| `npm run test:coverage` | Testes com cobertura (falha se o motor ficar abaixo do mínimo).                           |
| `npm run test:slow`     | Testes com `SLOW=1`: propriedades com 5.000 execuções e o qui-quadrado do embaralhamento. |
| `npm run bench`         | Benchmarks do motor (`*.bench.ts`).                                                       |

## Motor de regras (`src/engine`)

TypeScript puro e imutável: cada ação devolve um estado novo. O motor não importa React nem
stores e não lê relógio, data ou aleatoriedade; tudo isso entra por parâmetro (o ESLint
impede o contrário). As outras camadas importam de `@/engine` (`index.ts`).

| Arquivo           | O que tem                                                                      |
| ----------------- | ------------------------------------------------------------------------------ |
| `types.ts`        | Tipos do domínio (§8.c): carta, pilha, estado, ação, evento, log, save.        |
| `cards.ts`        | Naipes (ordem congelada), cores, ids de carta (`H13` = Rei de Copas).          |
| `rng.ts`          | `mulberry32` e `shuffle` idênticos à spec, mais `fmix32`/`fnv1a32` para seeds. |
| `config.ts`       | Regras padrão, os 6 perfis e `resolveConfig` (limite de reciclagens do Vegas). |
| `deck.ts`         | Baralho, distribuição e `newGame(seed)` / `restartGame`; `DEAL_VERSION`.       |
| `piles.ts`        | Referências às 13 pilhas e consultas (topo, ocultas, onde está cada carta).    |
| `rules.ts`        | O que pode ser pego e onde pode ser posto; motivo de cada jogada ilegal.       |
| `scoring.ts`      | Pontuação Padrão e Vegas, penalidade de tempo e bônus de vitória.              |
| `clock.ts`        | `tick` / `tickTo`: tempo de jogo e −2 a cada 10 s no Padrão cronometrado.      |
| `actions.ts`      | Aplicação das ações (mover, comprar, reciclar, virar) e seus eventos.          |
| `autoplay.ts`     | Auto-jogada segura, auto-jogar em lote e auto-completar.                       |
| `turn.ts`         | `playTurn` / `playBatch`: a porta de entrada das jogadas (cascata e vitória).  |
| `undo.ts`         | Política de desfazer e `restoreSnapshot` (o cronômetro não volta).             |
| `legalMoves.ts`   | Todas as jogadas e ações legais; destinos válidos de uma carta.                |
| `smartClick.ts`   | Destino do clique inteligente.                                                 |
| `invariants.ts`   | `validateState` / `assertInvariants`: as invariantes da mesa.                  |
| `replay.ts`       | Reconstrói a partida e a pilha de desfazer a partir da seed e do log.          |
| `serialize.ts`    | `makeSave`, `encodeSave` e `decodeSave` (valida, reproduz e confere o save).   |
| `index.ts`        | API pública do motor.                                                          |
| `__goldens__/`    | Distribuições de referência (seeds 1 e 482913) geradas com o JS da spec.       |
| `engine.bench.ts` | Benchmarks.                                                                    |

Os testes ficam ao lado de cada arquivo (`*.test.ts`). `properties.test.ts` reúne as propriedades
do motor inteiro. Os auxiliares de teste estão em `src/test/`: `fixtures.ts` (mesas montadas à
mão), `positions.ts` (3 posições fixas), `arbitraries.ts` (geradores do fast-check) e
`session.ts` (uma sessão com relógio, desfazer e refazer, como a store vai usar).

## Testes

```bash
npm run test:run        # 557 testes (1 deles só roda com SLOW=1), cerca de 13 s
npm run test:coverage   # mínimo no motor: 95% de linhas e funções, 90% de ramos
npm run test:slow       # SLOW=1: as propriedades principais com 5.000 execuções
npm run bench
```

- **Cobertura atual de `src/engine`:** 100% das linhas, das funções e das instruções e 99,8% dos
  ramos.
- **Propriedades (fast-check, 1.000 execuções cada):** sequências aleatórias de ações legais
  mantêm as invariantes e a pontuação nos limites; o desfazer é exato (volta tudo menos o
  cronômetro e cobra os intervalos de tempo já vividos); mesma seed com as mesmas escolhas dá o
  mesmo estado; o replay do log reproduz o estado e a pilha de desfazer da partida ao vivo; o
  save faz ida e volta; o auto-completar sempre termina em vitória em até 52 passos.

## Desempenho

Mediana (p50) de `npm run bench`, num Intel Core i5-13420H com Node 22:

| Medida                          | Início de partida | Meio de jogo | Quase vitória |
| ------------------------------- | ----------------- | ------------ | ------------- |
| `getLegalMoves` (meta: < 20 µs) | 2,9 µs            | 4,6 µs       | 6,8 µs        |
| `getLegalActions`               | 3,7 µs            | 5,6 µs       | 8,0 µs        |

Retomar uma partida salva de 300 jogadas (`decodeSave`: validar, reproduzir e conferir) leva
cerca de 0,75 ms.
