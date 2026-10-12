# Plano de Desenvolvimento — Paciência (Klondike) · "Paciência nas Nuvens"

> **Documento-mestre do projeto.** É o que o desenvolvimento (humano ou sessões futuras do Claude) deve seguir, etapa por etapa.
> Versão 1.0 · 2026-10-02 · idioma: pt-BR.
>
> **Fontes usadas:** `Paciência (Klondike) — Especificação de Regras e Funcionamento.pdf` (15 páginas, seções 1–9), o mockup `exemplo-jogo.png` (841×1870), os 84 PNGs da pasta `assets/` e quatro relatórios técnicos (motor de regras, stack/versões, auditoria de assets, UI/animação). As versões dos pacotes foram conferidas com `npm view` em 2026-10-01. Um projeto de teste no scratchpad passou por instalação, `tsc`, `vite build` (com e sem PWA), `vitest` + fast-check, ESLint com checagem de tipos e `cap add android`.
>
> **Convenções deste documento:**
> - **[verificado]**: confirmado num build/protótipo de teste.
> - **[não verificado]**: precisa ser conferido no aparelho ou na documentação antes de confiar.
> - Caminhos de arquivo são relativos à raiz do projeto (`/home/cardoso/Área de trabalho/game-agatha`).
> - "Spec" = o PDF de regras. "Mockup" = `exemplo-jogo.png`.
> - Nenhum código do jogo existe ainda. Os trechos de código aqui são **esqueletos ilustrativos**.

### Registro de decisões do usuário

| Data | Decisão | Efeito neste plano |
|---|---|---|
| 2026-10-02 | Os assets do jogo **continuam em `assets/`** na raiz do projeto (já recortados). A pasta **não** será renomeada para `assets-src/`. | Todas as referências de fonte usam `assets/` (§3, §4, Etapa 0, Apêndice E). Não há conflito com o `@capacitor/assets`, porque ele é sempre chamado com `--assetPath resources` e só lê `resources/`. |
| 2026-10-02 | A correção do ♠ em `espadas_9/10/Q/K` (F1) será feita **pelo usuário, depois**. | Até lá o pipeline usa os recortes atuais, com o glifo errado. O critério "13 Espadas mostram ♠" fica **pendente do usuário** (Etapa 0 e §11.3). |

**Andamento:**
- 2026-10-02: **setup mínimo da Etapa 0 feito**: projeto Vite + React + TypeScript, ESLint, Vitest e Tailwind, **sem** o pipeline de imagens. O pipeline de assets (`scripts/build-assets.mjs`, `manifest.ts`, contact sheets) **ficou pendente**.

---

## Índice

0. [Resumo executivo](#0-resumo-executivo)
1. [Stack final](#1-stack-final)
2. [Arquitetura em 3 camadas](#2-arquitetura-em-3-camadas)
3. [Estrutura de pastas](#3-estrutura-de-pastas)
4. [Mapa de elementos](#4-mapa-de-elementos)
5. [Design system](#5-design-system)
6. [Layout da mesa](#6-layout-da-mesa)
7. [Etapas de desenvolvimento](#7-etapas-de-desenvolvimento)
8. [Especificação complementar](#8-especificação-complementar)
9. [Estratégia de testes e definição de pronto](#9-estratégia-de-testes-e-definição-de-pronto)
10. [Riscos e mitigações](#10-riscos-e-mitigações)
11. [Roadmap e próximos passos](#11-roadmap-e-próximos-passos)
- [Apêndices A–G](#apêndices)

---

## 0. Resumo executivo

**O que será construído:** um jogo de Paciência Klondike para celular Android (APK instalado à mão), também disponível como PWA.
- **Regras:** virar 1 ou virar 3; pontuação Padrão, Vegas (com opção cumulativa) ou sem pontuação.
- **Recursos:** desfazer/refazer, dica, clique inteligente, auto-jogada segura, auto-completar, detecção de vitória e de bloqueio, desafio diário e estatísticas.
- **Visual:** pastel de céu com nuvens, seguindo o mockup. Usa a arte já existente (cartas com personagens Sanrio, botões, painéis do HUD).
- **Base técnica:** a spec, em 3 camadas (motor puro / controlador de interação / renderização).

### Decisões principais

1. **O motor é TypeScript puro** (`src/engine/`) e determinístico: seed + `mulberry32` + Fisher-Yates, exatamente como na spec. A única porta de entrada é `playTurn(state, action)`, que devolve `{ ok, state, events, applied }`. O motor não tem dependência de runtime: não usa React, DOM, `Date` nem `Math.random`.
2. **Zustand 5 com histórico próprio**: pilhas `past`/`future` de snapshots imutáveis. **Sem zundo e sem Immer**: o desfazer da spec tem campos que não voltam (cronômetro), lotes que viram uma entrada só e uma política para o Vegas, e um histórico próprio de cerca de 60 linhas controla isso melhor. A partida é salva como **seed + log de ações**, e o replay reconstrói o estado e a pilha de desfazer.
3. **Troca de `framer-motion` pelo pacote `motion` 13.5.** É o mesmo código com o nome novo; o import é `motion/react`. Usamos `LazyMotion` com o `domMax` carregado **sob demanda** (`src/game/anim/motionFeatures.ts`): o `drag` das folhas e do carrossel só existe no `domMax`, e o carregamento assíncrono o mantém fora do bundle inicial. As cartas são animadas por **MotionValues + `animate()` imperativo**. **Não** usamos `drag`, `layout` nem `layoutId` na mesa: o arraste é próprio, com Pointer Events, limiar de 5 px, captura do ponteiro e hit test geométrico, como pede a spec.
4. **As cartas continuam raster** (PNG convertido em WebP por `sharp`, em 2 resoluções). O pedido original falava em cartas SVG, mas a arte é ilustração pintada: vetorizá-la geraria milhares de paths por carta, arquivos pesados e visual pior. **O SVG fica para os elementos de interface:** slots vazios, ↻, ⊘, anéis de realce e as formas das partículas.
5. **Tailwind 4.3** (tokens em `@theme`) **+ `radix-ui`** (Dialog, AlertDialog, Slider, Switch, Tabs, RadioGroup, Toast) nos menus e nas Definições. O Radix traz foco preso, Esc e ARIA prontos por cerca de 24 KB gz. Não usamos vaul. Os botões PNG viram `<button>` nativo com `<img>`.
6. **Partículas com `canvas-confetti`**: 4,4 KB gz, com corações e estrelas por `shapeFromPath`. O tsParticles (≈40 KB gz) foi descartado.
7. **Lottie fica para a v1.2.** Não existe animação do mascote, nem Lottie licenciado do Cinnamoroll. No MVP o mascote é um PNG animado com `motion`. Quando o Lottie entrar, será `lottie-react` 3 (`LottieLight`, carregado sob demanda). O dotLottie foi descartado por causa do WASM de 1,24 MB baixado de CDN.
8. **PixiJS fica fora do MVP** (173–216 KB gz). A cascata de vitória estilo Windows e o rastro são feitos em **Canvas 2D puro**, carregados sob demanda. O Pixi continua como opção futura, também sob demanda.
9. **Howler 2.2.4** toca os efeitos a partir de um *audio sprite* (Web Audio) e a música num canal separado, com volume próprio. **Capacitor Haptics** dá a vibração, com falha silenciosa no navegador.
10. **Fontes self-hosted, só o subset latin:** **Baloo 2 Variable** nos títulos, rótulos e números do HUD (com `tabular-nums`) e **Nunito Variable** no texto corrido.
11. **O layout padrão é o do mockup:** fundações à esquerda e estoque à direita ("mão direita"). A opção "mão esquerda" reproduz o layout da spec. A proporção real da carta é **340:458 (≈0,742)**, e não 5:7. Os deslocamentos são **34% (visível) / 16% (oculta) / 30% (leque)**, com vão de **0,30·ch** entre a linha de cima e as colunas (os 25%/20% da spec cortariam o índice desenhado na arte; o 16% e o vão foram medidos no mockup).
12. **PWA com `vite-plugin-pwa`** (desligado no build nativo) **+ Capacitor 8.5** (JDK 21, SDK 36, APK assinado com apksigner). O **TypeScript fica fixado em `~6.0.3`**, porque a versão 7.0 quebra o typescript-eslint.
13. **A seção 10 da spec (vitória e bloqueio) não existe no PDF e é definida aqui** (§8.a). O jogo só diz que "travou" quando o bloqueio está **provado** (análise de fecho em 2 fases), nunca por heurística.
14. **Correções de arte obrigatórias (P0):**
    - o glifo ♠ está errado em `espadas_9`, `espadas_10`, `espadas_Q` e `espadas_K` (está desenhado como ♣ ou num formato híbrido); **a correção será feita pelo usuário depois** (ver Registro de decisões);
    - há franja branca em botões, HUD e ícones de clima.

    Os recortes continuam na pasta `assets/` (não é renomeada). Não há conflito com o `@capacitor/assets`, porque ele é chamado com `--assetPath resources`.

### O que mudou em relação à stack pedida

| Pedido | Decisão | Motivo |
|---|---|---|
| Framer Motion | Pacote **`motion`** (13.5.0), import `motion/react` | É o novo nome do mesmo projeto: `motion` depende de `framer-motion` na mesma versão. `LazyMotion` reduz o bundle. |
| "Arrastar com mola" do Framer | **Arraste próprio** (Pointer Events) + molas do `motion` só ao soltar e ao voltar | A prop `drag` não tem limiar configurável, não arrasta um bloco de cartas soltas como unidade e não conhece o `resolveDropTarget` da spec. |
| Zustand "com histórico" (zundo) | Zustand 5 + **histórico próprio** | Precisa de: cronômetro que não volta, lote = 1 entrada, Vegas sem desfazer, cascata segura junto com a jogada que a causou. |
| Tailwind para menus | Tailwind 4.3 **+ Radix** (`radix-ui`) | Sliders, switches, diálogos e abas acessíveis sem reinventar foco e teclado. |
| canvas-confetti **ou** tsParticles | **canvas-confetti** | 4,4 KB contra 39–47 KB gz; formas SVG customizadas confirmadas nos tipos. |
| Lottie (`lottie-react`) | **Adiado para a v1.2**; mascote em PNG + `motion` no MVP | Não existem arquivos Lottie do mascote. Lottie vetorial também não combina com arte raster pintada. |
| PixiJS (`@pixi/react`) | **Canvas 2D** para cascata e rastro; Pixi opcional e sob demanda | O Pixi pesa mais que o app inteiro (≈125 KB gz no chunk principal medido). O efeito Windows é "não limpar o canvas". |
| Cartas em SVG | **WebP raster** (sm 192 px / lg 340 px); SVG só na UI | A arte existente é pintada. Ver decisão 4. |
| Nunito **ou** Baloo 2 | **As duas**, cada uma no seu papel | A Baloo 2 é a mais parecida com os rótulos desenhados nos PNGs. A Nunito é melhor para ler texto corrido. |
| Howler, Haptics, PWA, Capacitor | **Mantidos** | — |

---

## 1. Stack final

### 1.1 Pacotes

**Legenda da coluna "Situação":**
- **build**: passou no projeto de teste.
- **npm**: versão conferida com `npm view`.
- **[não verificado]**: conferir antes de confiar.

| Pacote | Versão | Papel no projeto | Etapa | Situação |
|---|---|---|---|---|
| `react`, `react-dom` | 19.3.0 | UI | 0 | build |
| `typescript` | **~6.0.3** | Tipos (strict) | 0 | build. A 7.0.2 compila, mas o `typescript-eslint` 8.71 exige `<6.1.0` |
| `vite` | 8.3.2 | Bundler (Rolldown, alvo Chrome 111+) | 0 | build |
| `@vitejs/plugin-react` | 6.1.1 | JSX e Fast Refresh | 0 | build |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.3 | Estilo (tokens em `@theme`) | 0 | build |
| `clsx`, `tailwind-merge` | 2.1.1 / 3.7.0 | Helper `cn()` | 0 | npm. Suporte do tailwind-merge 3 ao Tailwind v4: [não verificado] |
| `@fontsource-variable/baloo-2` | 5.3.0 | Fonte display (só o woff2 latin) | 0 | build (o Vite 8 resolve o caminho do pacote dentro de `url()`) |
| `@fontsource-variable/nunito` | 5.3.0 | Fonte de texto (só o woff2 latin) | 0 | npm |
| `zustand` | 5.0.15 | Stores (jogo, UI, definições, estatísticas, layout) | 2 | build |
| `@capacitor/core` | 8.5.2 | `isNativePlatform()` e base dos plugins | 2 | build |
| `@capacitor/preferences` | 8.0.1 | Armazenamento persistente no nativo | 2 | build (adaptador compilado) |
| `motion` | 13.5.0 | Animações (MotionValues, `animate`, `AnimatePresence`) | 3 | npm (medido: 30,3 KB gz com `domAnimation`; o `domMax`, necessário para `drag`, vai num chunk sob demanda: medir e anotar aqui) |
| `radix-ui` | 1.6.7 | Dialog, AlertDialog, Slider, Switch, Tabs, RadioGroup, Toast, VisuallyHidden | 6 | npm (medido: 24,1 KB gz) |
| `howler` (+ `@types/howler`) | 2.2.4 (2.2.13) | Efeitos sonoros e música | 8 | build (a interop CJS funcionou) |
| `@capacitor/haptics` | 8.0.2 | Vibração | 8 | npm |
| `canvas-confetti` (+ `@types/canvas-confetti`) | 1.9.4 (1.9.0) | Corações, estrelas e confete | 9 | build (chunk sob demanda de 4,2 KB gz) |
| `vite-plugin-pwa`, `workbox-window` | 1.3.0 / 7.4.1 | Service worker, manifest, precache | 11 | build (`disable` no modo nativo verificado) |
| `@vite-pwa/assets-generator` (via `npx`) | 2.0.0 | Ícones do PWA | 11 | npm. Preset `minimal-2023` conferido no pacote; o maskable e o apple saem com padding 0,3 e fundo **branco** por padrão (sobrescrever em `pwa-assets.config.ts`, Etapa 11) |
| `@capacitor/cli`, `@capacitor/android` | 8.5.2 | Projeto Android e build do APK | 12 | build (`cap add android`) |
| `@capacitor/app` | 8.1.1 | Botão voltar, pausa e retomada | 12 | npm |
| `@capacitor/splash-screen` | 8.0.2 | Splash com `launchAutoHide:false` | 12 | npm |
| `@capacitor/text-zoom` | 8.0.1 | Fixar o zoom de texto do Android em 100% (o `textZoom` do sistema multiplica o tamanho da fonte em qualquer unidade e quebra o HUD) | 12 | npm (8.0.1, peer `@capacitor/core >=8`) |
| `@capacitor/assets` (via `npx`) | 3.0.5 | Ícone adaptativo e splash do Android | 12 | carrega no Node 22. Última versão de 2024. Usar `--assetPath resources` |
| `sharp` | 0.35.5 | Pipeline de imagens (`scripts/build-assets.mjs`) | 0 | build (protótipo do pipeline) |
| `tsx` | 4.23.15 | Rodar scripts TS (`gen-seeds.ts`) | 0 | npm |
| `vitest`, `@vitest/coverage-v8` | 5.0.3 | Testes unitários e de cobertura | 0 | build |
| `fast-check` | 4.10.2 | Testes de propriedade | 0 | build |
| `@fast-check/vitest` | 0.5.0 | `test.prop` no Vitest | 0 | Peer com vitest 5: [não verificado]. Plano B: `fc.assert(fc.property(…))` |
| `jsdom` | 30.1.1 | Ambiente DOM dos testes | 0 | build |
| `@testing-library/react`, `/dom`, `/user-event`, `/jest-dom` | 16.3.3 / 10.4.2 / 14.6.7 / 7.0.1 | Testes de componente | 3 (o `jest-dom` entra na 0, porque o `src/test/setup.ts` o importa) | npm |
| `@playwright/test` | 1.63.0 | Testes e2e (viewport mobile) | 5 | npm |
| `eslint`, `@eslint/js`, `typescript-eslint` | 10.11.0 / 10.0.1 / 8.71.0 | Lint com tipos | 0 | build |
| `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `globals` | 7.1.1 / 0.5.7 / 17.13.0 | Lint | 0 | build |
| `prettier`, `prettier-plugin-tailwindcss` | 3.9.9 / 0.8.1 | Formatação | 0 | npm |
| `@types/node` | ^22.20.5 | Tipos de scripts e configs | 0 | npm |

**Opcionais (entram só quando a etapa correspondente for aprovada):**

| Pacote | Versão | Uso |
|---|---|---|
| `lottie-react` | 3.1.2 | v1.2: `MascotLottie` com `LottieLight` (53,8 KB gz), sob demanda. **API nova:** `import { LottieLight } from 'lottie-react'`, sem default export |
| `pixi.js`, `@pixi/react` | 8.22.0 / 8.0.5 | v1.2: `PixiOverlay` (brilho/bloom), sob demanda. Peer `react >=19` OK |
| `@capacitor-community/keep-awake` | 8.0.1 | Opção "manter a tela ligada" |
| `@capacitor/screen-orientation` | 8.0.1 | Liberar paisagem em tablet (o padrão é travar no manifesto) |

**Não usar:**
- `framer-motion` direto (já vem com `motion`);
- `zundo`, `immer`;
- `@tsparticles/*`, `@lottiefiles/dotlottie-react`;
- `vaul`, `react-router`;
- `@capacitor/status-bar` (o plugin `SystemBars` do core 8 cobre esse caso);
- `vite-plugin-svgr` (os SVGs são escritos como componentes TSX);
- `audiosprite` (2022, precisa de ffmpeg; usamos um script próprio com ffmpeg);
- `eslint-plugin-jsx-a11y` (o peer só aceita ESLint até a 9).

### 1.2 Ferramentas de sistema

| Ferramenta | Situação na máquina | Necessária em |
|---|---|---|
| Node 22.23.3 / npm 11.20 | instalado | todas |
| JDK 21 + Android SDK (Platform 36, Build-Tools, platform-tools) + `ANDROID_HOME` | **ausente** (instalar o Android Studio, que traz o JBR 21) | Etapa 12 |
| `adb` | **ausente** (vem com o platform-tools) | Etapa 12 |
| `ffmpeg` | **ausente** (`sudo apt install ffmpeg`) | Etapa 8 (sprite de áudio) |
| Krita ou Photopea | — | Etapa 0 (correção ♠, Diário sem badge), Etapas 11–12 (ícone) |

### 1.3 Conflitos entre os relatórios e decisão adotada

| Tema | Opções encontradas | Decisão | Por quê |
|---|---|---|---|
| Pasta do motor | `src/engine/` × `src/game/` | **`src/engine/`**. `src/game/` passa a ser a **mesa renderizada** | O nome deixa clara a fronteira da camada 1 |
| Histórico | zundo (UI) × pilha própria (motor, stack) | **Pilha própria** | Ver decisão 2 |
| Formato dos eventos | `cardsMoved/foundationCompleted/gameWon` (motor) × `foundationAdded/suitCompleted/won` (UI) | **Os do motor** (§8.c). "Carta na fundação" = `cardsMoved` com `move.to.type === 'foundation'` | Uma fonte só; o resto é derivado |
| Resoluções da carta | sm/md/lg (120/172/344) × sm/lg (192/340) | **sm = 192×258, lg = 340×458**. Regra: `cw·dpr > 200 ? lg : sm` | 2 arquivos por carta; o sm cobre até 412 dp com DPR 3,5 |
| Deslocamentos | 0,14/0,34/0,32 (mín. 0,22) × 0,12/0,34/0,30 (mín. 0,25) | **Oculta 0,16 (mín. 0,06) · visível 0,34 (mín. 0,25) · leque 0,30 (mín. 0,24) · vão entre as linhas 0,30·ch · vão HUD → linha de cima `max(8, 0,25·ch)`** | Visível: medido na arte (com 0,25·h ainda se vê a ponta do ♠ contra o lóbulo do ♣). Oculta e vãos: medidos no mockup (oculta ≈0,165·ch; vãos ≈0,33·ch) |
| Fonte dos números do HUD | Nunito (tabular nativa) × Baloo 2 + `tnum` | **Baloo 2 + `tabular-nums` + `leading-none`** | Combina com "PONTOS/TEMPO/JOGADAS" desenhados na arte |
| Música | `html5:true` (streaming) × Web Audio (loop sem emenda) | **`html5:true`**. Se a emenda for audível no aparelho: Web Audio com loop mono ≤ 45 s | 90 s estéreo decodificados ocupam ≈30 MB de RAM |
| Som da fundação | 13 notas no sprite × 1 amostra com `rate` | **1 amostra, `rate` de 1,00 (Ás) a 1,25 (Rei)** | Menos material de áudio, mesmo efeito de "escala subindo" |
| Bloqueio | heurístico `stuckSuspected` (UI) × provado (motor) | **Só provado** (`blocked`); `unknown` nunca avisa | Não dizer "travou" quando ainda dá para jogar |
| Ordem de z do chrome | HUD acima das cartas × abaixo | **HUD e barra abaixo da camada de cartas**; confete, overlays e toasts acima | A carta arrastada e a cascata de vitória passam por cima da barra, como "acima de tudo" na spec |
| Clique longo | prévia de destinos × auto-jogar | **Clique longo numa carta = prévia de destinos.** Auto-jogar via menu, clique direito do mouse e tecla A | Mantém o mockup limpo, sem botão "Auto" |
| Botão "Jogar" | confirmar direto × abrir folha | **Abre a `NewGameSheet`** (modo, pontuação, nº do jogo). Teclas N/F2 → `ConfirmDialog` | O botão é o "menu de partida"; o atalho é rápido |
| Nomes de componentes | Background/Backdrop, VictoryModal/VictoryOverlay, CustomizeScreen/CustomizeSheet, IconButton/BarButton/ImageButton, PauseMenu/SideMenu | **`Backdrop`, `VictoryOverlay`, `CustomizeSheet`, `ImageButton` (variantes `round`/`bar`), `SideMenu`** | Um nome por coisa em todo o documento |
| Saída gerada de assets | `.gitignore` + `prebuild` × commitar | **Commitar `src/assets/gen/`** (≈2 MB) e checar com `assets:check` | O build do APK não depende de sharp; a saída fica reprodutível |
| Ícones do PWA | `@capacitor/assets --pwa` × `@vite-pwa/assets-generator` | **`@vite-pwa/assets-generator` para o PWA; `@capacitor/assets` só `--android`** | Não duplicar o manifest (quem gera o manifest é o vite-plugin-pwa) |
| Barra de status | `@capacitor/status-bar` × `SystemBars` do core | **`SystemBars` (core 8)** com `insetsHandling:'css'` | Um plugin a menos |

---

## 2. Arquitetura em 3 camadas

### 2.1 Visão geral

```
┌──────────────────────────── CAMADA 3 · RENDERIZAÇÃO (React) ─────────────────────────────┐
│  src/ui/  (HUD, barras, folhas Radix, telas)      src/game/  (Table, CardLayer, Card, …)  │
│      ▲ seletores finos do Zustand                     ▲ MotionValues (sem re-render)      │
│      │                                                │                                   │
│      │                         src/game/anim/director.ts ◄──┐                             │
└──────┼───────────────────────────────────────────────────────┼────────────────────────────┘
       │                                                       │ Transition {prev,next,events,cause}
┌──────┴───────────── ESTADO (src/store/) ──────────────┐      │
│ gameStore  uiStore  settingsStore  statsStore         │──────┤ gameBus.emit()
│ layoutStore (vanilla)                                 │      │
│   dispatch(action, cause) → tick → playTurn → history │      └──► src/fx/effectsRouter.ts ──► services/audio (Howler)
└──────▲──────────────────────────────▲─────────────────┘                                  ├─► services/haptics (Capacitor)
       │ Effect: dispatch / command    │ consulta (puro)                                   ├─► fx/confetti, fx/VictoryCascade
┌──────┴──── CAMADA 2 · CONTROLADOR (src/controller/) ─┐                                    └─► ui/a11y/LiveAnnouncer
│ machine.ts (transition puro) · hitTest · dropTarget  │
│ pointer.ts · keyboard.ts · focusGraph · effects.ts   │
└──────┬───────────────────────────────────────────────┘
       │ canPick · isLegalMove · getValidTargets · findSmartDestination · stockClickAction
┌──────▼──── CAMADA 1 · MOTOR (src/engine/) ───────────┐     src/layout/  (computeMetrics, computeLayout: PURAS)
│ TS puro: rules · actions · turn · scoring · undo     │     usado pelo controlador (hit test, zonas de soltura)
│ autoplay · hints · status (seção 10) · replay        │     e pela renderização (posição de cada carta)
└──────────────────────────────────────────────────────┘
```

**Fronteiras de import** (impostas por ESLint com `no-restricted-imports`, cobrindo os aliases `@/…` **e** os caminhos relativos `../…` por `regex`, e com `no-restricted-globals`; ver Apêndice F):

| Módulo | Pode importar | Não pode |
|---|---|---|
| `src/engine/**` | só `src/engine/**` | React, Zustand, DOM, `window`, `document`, `Date`, `Math.random`, `performance` |
| `src/layout/**` | `engine` (tipos) | React (exceto `useViewport.ts`), stores |
| `src/controller/**` | `engine`, `layout` | componentes de `ui/` e `game/` |
| `src/store/**` | `engine`, `services`, `layout` | componentes |
| `src/game/**`, `src/ui/**` | tudo acima | — |
| `src/services/**` | Capacitor, Howler, `engine` (tipos) | stores, `game/`, `ui/` (recebem configuração e *callbacks* por parâmetro; a ligação com as stores fica em `main.tsx` e em `src/fx/`) |
| `src/fx/**` | tudo acima (é a "cola" que assina o `gameBus` e chama serviços, stores e o diretor) | — |

### 2.2 Fluxo de uma jogada (arrastar uma carta para a fundação)

1. **`pointerdown`** na raiz da mesa (`src/game/Table.tsx`). `controller/pointer.ts` converte o evento em `InputEvent{type:'down', pos, pointerId, pointerType}`. Como há só um ponteiro ativo, os outros são ignorados.
2. **`transition(state, event, ctx)`** (puro) devolve `effects`:
   - `finishAll` se havia animação (regra da spec: "entrada nova termina a animação atual");
   - `capture`, que chama `setPointerCapture`.

   O estado vai para `pressing`, com o alvo vindo de `hitTest(layout, x, y)` (percorre as cartas da mais à frente para a mais ao fundo, só na faixa visível).
3. **`pointermove` > 5 px** (limiar da spec; no toque, `settings.dragThresholdTouch` permite subir até 12 px) com `canPick` verdadeiro: o estado vai para `dragging`. Os efeitos são `lift` (escala 1,06, sombra, `zIndex` 3000+), `highlight(getValidTargets(...))` e o som `pick`. Cada movimento seguinte gera `dragTo`, que chama `MotionValue.set()` **sem re-render do React**.
4. **`pointerup`**: `resolveDropTarget(dragRect, from, cardIndex, game, layout.dropZones)` escolhe a maior área de interseção entre os destinos legais. `dragRect` é o retângulo da **primeira carta arrastada** (a de `cardIndex`), não o do bloco: `{ x: pos.x − grab.x, y: pos.y − grab.y, w: cw, h: ch }`. Interseção zero com todos = sem destino (spec; `settings.minDropOverlap` é um ajuste opcional, padrão 0). O efeito é `dispatch({kind:'move', move})`, mais `settle`.
5. **`gameStore.dispatch(action, 'drop')`**:
   1. `isLegalAction(game, action)`; se for ilegal, recusa **sem** tocar no relógio nem no estado (passo 9);
   2. `game = tick(game, clock.consume())` atualiza o tempo e a penalidade antes de fotografar o estado;
   3. `playTurn(game, action, { autoPlaySafe })` roda `applyAction`, depois a cascata de auto-jogada segura, depois `finalize` (vitória e bônus) e, em DEV, `assertInvariants`;
   4. o resultado é `{ ok:true, state, events, applied }`.
6. **A store**:
   - empilha `HistoryEntry{before, after, log, cause}` em `past`, zera `future` e incrementa `boardVersion`;
   - agenda o salvamento (debounce de 500 ms);
   - emite `gameBus.emit({ prev, next, events, cause })`;
   - (em paralelo, `src/fx/blockWatcher.ts`, que também assina o `gameBus`, agenda a análise de bloqueio para quando as animações terminarem: `director.onIdle` + 400 ms em `requestIdleCallback`).
7. **O diretor** (`game/anim/director.ts`):
   1. `L1 = computeLayout(next, metrics)`, que vai para `layoutStore` (o hit test já passa a usar o destino);
   2. `planAnimations(L0, L1, events, cause, quality)` gera os passos;
   3. `animate()` em cada MotionValue;
   4. `onLand(cardId)` dispara o "pulinho".
8. **`effectsRouter`**, para cada `GameEvent`:
   - `cardsMoved` para a fundação: som `foundation` (com `rate` pelo valor da carta), `haptics.light()` e popup "+10", **no pouso da carta**;
   - `foundationCompleted`: confete de corações e estrelas, `haptics.medium()` e pulinho do mascote;
   - `gameWon`: sequência de vitória;
   - todos: anúncio em `aria-live`.
9. **Jogada inválida:**
   - `playTurn` devolve `{ ok:false, reason }`;
   - nada entra no histórico;
   - o controlador troca `settle` por `return` (mola de ≈200 ms de volta à origem);
   - toca o som `invalid` e o háptico `select` (§7, Etapa 8: `selectionStart` → `selectionChanged` → `selectionEnd`);
   - o anúncio é "Jogada inválida".

### 2.3 Princípios que valem para todas as etapas

- **O estado muda na hora; a animação é só visual.** Desfazer, restaurar e redimensionar animam pelo *diff de layout*. Sons, vibração e partículas saem dos *eventos*.
- **As 52 cartas ficam sempre montadas** (`CardLayer`, ids fixos `H1…S13`), inclusive entre partidas. Mudar de pilha é só animar x/y; virar é animar `rotateY`.
- **O hit test é geométrico** e usa o mesmo `TableLayout` que posiciona as cartas. As cartas têm `pointer-events:none`.
- **Nada de `setTimeout` em animação.** Atrasos usam a opção `delay` do `motion`, para que `finishAll()` consiga encerrar tudo de forma determinística.
- **Preferências ao vivo** (clique inteligente, sons, mão) ficam no `settingsStore`. **Regras** (virar 1/3, pontuação, limite de reciclagens, auto-flip, fundação→coluna) ficam **congeladas** em `GameState.config` e só valem na próxima partida.

---

## 3. Estrutura de pastas

```
game-agatha/
├─ PLANO_DE_DESENVOLVIMENTO.md        ← este documento
├─ README.md                          (Etapa 0: como rodar, scripts, links para este plano)
├─ CHANGELOG.md                       (Etapa 13)
├─ docs/
│  ├─ Paciência (Klondike) — Especificação de Regras e Funcionamento.pdf   (movido da raiz)
│  ├─ exemplo-jogo.png                (mockup; referência de layout)
│  └─ licencas.md                     (créditos de sons/fontes; aviso sobre os personagens)
├─ art/
│  └─ fontes/                         folhas originais; NUNCA editar
│     ├─ copas1.png copas2.png ouros1.png ouros2.png espadas1.png espadas2.png paus1.png paus2.png
│     ├─ fundocartas.png icons-games.png icons-games2.png
│     └─ background.png background2.png
├─ assets/                            recortes "crus" (já existentes; a pasta NÃO é renomeada)
│  ├─ cartas/      {copas,ouros,espadas,paus}_{A,2..10,J,Q,K}.png   (52)
│  ├─ versos/      verso_cinnamoroll_{1,2,3}.png  verso_nuvens_{1..8}.png
│  ├─ botoes/      botao_{definicoes,desfazer,diario,dica,jogar,menu,personagem}.png
│  ├─ hud/         painel_{pontos,tempo,jogadas}[_vazio].png  clima_*.png (7)
│  ├─ cenario/     fundo_ceu_nuvens.png  fundo_ceu_estrelas.png (← cópia de background2.png)
│  ├─ correcoes/   (SOBRESCREVEM o recorte de mesmo nome)
│  │               espadas_9.png espadas_10.png espadas_Q.png espadas_K.png botao_diario_sem_badge.png
│  ├─ mascote/     (P1) cinnamoroll_coracao.png arco_iris_urso.png  mascote_{feliz,triste,dormindo,comemorando,pensando}.png
│  └─ audio/       (Etapa 8) *.wav originais + LICENCAS.md
├─ resources/                         entrada do @capacitor/assets (Etapa 12)
│  └─ icon-only.png icon-foreground.png icon-background.png splash.png splash-dark.png
├─ public/
│  ├─ favicon.svg
│  ├─ webview-antigo.html             (Etapa 12: página ES5 de erro para WebView < 111, via server.errorPath)
│  └─ pwa-*.png maskable-icon-512x512.png apple-touch-icon-180x180.png   (gerados na Etapa 11)
├─ scripts/
│  ├─ build-assets.mjs                PNG → WebP + manifest.ts + contact sheet (Etapa 0)
│  ├─ build-audio.mjs                 WAV → sfx.webm/mp3 + sfx.json (ffmpeg) (Etapa 8)
│  └─ gen-seeds.ts                    solver offline → src/data/seeds/*.json (Etapa 10)
├─ qa/                                contact-sheet-cartas.png, contact-sheet-ui.png (gerados, fora do build)
├─ src/
│  ├─ main.tsx                        monta <App/>, fontes, CSS, registra o SW (web) e inicia a plataforma
│  ├─ App.tsx                         <LazyMotion><MotionConfig> · BootScreen|GameScreen · OverlayHost · LiveAnnouncer
│  ├─ engine/                         CAMADA 1 (puro) — ver §7 Etapa 1
│  │  ├─ types.ts cards.ts rng.ts config.ts deck.ts piles.ts rules.ts scoring.ts clock.ts
│  │  ├─ actions.ts turn.ts undo.ts legalMoves.ts autoplay.ts smartClick.ts hints.ts status.ts
│  │  ├─ invariants.ts replay.ts serialize.ts daily.ts seeds.ts index.ts
│  │  ├─ solver/  compact.ts search.ts toActions.ts          (Etapa 10)
│  │  └─ *.test.ts *.bench.ts                                (colocados ao lado)
│  ├─ layout/                         geometria pura
│  │  ├─ types.ts constants.ts geometry.ts computeMetrics.ts computeLayout.ts useViewport.ts
│  │  └─ *.test.ts
│  ├─ controller/                     CAMADA 2
│  │  ├─ types.ts machine.ts hitTest.ts dropTarget.ts focusGraph.ts
│  │  ├─ pointer.ts keyboard.ts effects.ts useBoardController.ts
│  │  └─ *.test.ts
│  ├─ store/
│  │  ├─ gameStore.ts uiStore.ts settingsStore.ts statsStore.ts layoutStore.ts
│  │  ├─ gameBus.ts persistGame.ts selectors.ts
│  │  └─ *.test.ts
│  ├─ game/                           CAMADA 3 — a mesa
│  │  ├─ GameScreen.tsx Table.tsx Backdrop.tsx MascotLayer.tsx PileSlots.tsx StockCounter.tsx
│  │  ├─ CardLayer.tsx Card.tsx TargetGlows.tsx HintArrow.tsx ScorePopups.tsx FocusRing.tsx A11yPiles.tsx
│  │  ├─ FxLayer.tsx FpsMeter.tsx DebugOverlay.tsx      (os dois últimos só com ?debug=1)
│  │  └─ anim/ cardMotion.ts transitions.ts planAnimations.ts director.ts quality.ts motionFeatures.ts
│  ├─ ui/                             CAMADA 3 — chrome e telas
│  │  ├─ screens/  BootScreen.tsx
│  │  ├─ hud/      HudBar.tsx HudPanel.tsx hudValues.tsx RollingNumber.tsx
│  │  ├─ controls/ ImageButton.tsx Badge.tsx TopButtons.tsx BottomBar.tsx AutoCompleteChip.tsx WeatherIcon.tsx
│  │  ├─ overlays/ OverlayHost.tsx Sheet.tsx Dialog.tsx SideMenu.tsx SettingsSheet.tsx NewGameSheet.tsx
│  │  │            ConfirmDialog.tsx PauseOverlay.tsx VictoryOverlay.tsx BlockedSheet.tsx HowToPlaySheet.tsx
│  │  │            CustomizeSheet.tsx CreditsSheet.tsx Toast.tsx
│  │  │            diary/ DiarySheet.tsx TodayTab.tsx CalendarTab.tsx StatsTab.tsx
│  │  ├─ mascot/   MascotSprite.tsx MascotLottie.tsx (v1.2, lazy)
│  │  ├─ a11y/     LiveAnnouncer.tsx describe.ts
│  │  ├─ primitives/ Toggle.tsx Segmented.tsx VolumeSlider.tsx   (wrappers de Radix com Tailwind)
│  │  └─ format.ts cn.ts
│  ├─ fx/
│  │  ├─ effectsRouter.ts blockWatcher.ts confetti.ts victorySequence.ts VictoryCascade.tsx
│  │  ├─ blockAnalysis.worker.ts (opcional, Etapa 7)
│  │  ├─ DragTrail.tsx (v1.2, opcional)  PixiOverlay.tsx (v1.2, lazy)
│  ├─ services/
│  │  ├─ audio/ SoundManager.ts sprite.ts
│  │  └─ haptics.ts clock.ts storage.ts lifecycle.ts platform.ts pwa.ts preload.ts random.ts
│  ├─ assets/
│  │  ├─ gen/                         SAÍDA de build-assets.mjs (commitada)
│  │  │  ├─ cards/H1.sm.webp … S13.lg.webp      (104)
│  │  │  ├─ backs/cinnamoroll.{sm,lg}.webp nuvens.{sm,lg}.webp cinnamoroll-boca.{sm,lg}.webp
│  │  │  ├─ ui/botao-{definicoes,diario,diario-sem-badge,jogar,dica,desfazer,menu,personagem}.{1x,2x}.webp
│  │  │  ├─ ui/icone-{definicoes,diario,diario-sem-badge,jogar,dica,desfazer}.{1x,2x}.webp   (barra: só o ícone, sem a pílula)
│  │  │  ├─ hud/painel-{pontos,tempo,jogadas}.{1x,2x}.webp
│  │  │  ├─ weather/{sol,parcial,nublado,chuva,tempestade,neve,noite}.{1x,2x}.webp
│  │  │  ├─ bg/ceu-estrelas.webp ceu-pastel.webp
│  │  │  ├─ deco/ (P1) cinnamoroll-coracao.webp arco-iris-urso.webp mascote-*.webp
│  │  │  ├─ audio/ (Etapa 8) sfx.webm sfx.mp3 sfx.json musica-ceu.webm musica-ceu.mp3
│  │  │  ├─ manifest.ts               (gerado: imports estáticos → URLs com hash)
│  │  │  └─ sources.lock.json         (gerado: SHA-256 das fontes + hash do CONFIG + versão do sharp; base do assets:check)
│  │  ├─ lottie/ (v1.2) carregando.json vitoria.json travado.json
│  │  └─ svg/  SlotFundacao.tsx SlotColuna.tsx SlotDescarte.tsx IconeReciclar.tsx IconeBloqueado.tsx
│  │           Coracao.tsx Estrela.tsx SetaDica.tsx paths.ts
│  ├─ data/seeds/                     (Etapa 10) std-d1.json std-d3.json vegas-d1.json vegas-d3.json daily.json
│  ├─ styles/ index.css (Tailwind + @theme) table.css (CSS posicional da mesa)
│  └─ test/ setup.ts fixtures.ts (estados construídos à mão)
├─ tests/
│  └─ e2e/  boot.spec.ts drag.spec.ts smart-tap.spec.ts undo-hint.spec.ts win.spec.ts settings.spec.ts offline.spec.ts
├─ android/                           gerado por `npx cap add android` (Etapa 12; commitar, exceto os builds)
├─ index.html  vite.config.ts  capacitor.config.ts  playwright.config.ts  pwa-assets.config.ts
├─ tsconfig.json tsconfig.app.json tsconfig.node.json tsconfig.e2e.json eslint.config.js .prettierrc .gitignore
└─ package.json
```

**Regras desta estrutura:**
- `assets/` (raiz) e `art/` **não** são importados pelo app. Só `src/assets/gen/` é importado, e sempre via `manifest.ts`. Não confundir `assets/` (fontes cruas, na raiz) com `src/assets/` (saída gerada e SVGs).
- A pasta `assets/` na raiz **não** conflita com o `@capacitor/assets`: ele lê `resources/` porque passamos `--assetPath resources` explicitamente em todas as chamadas.
- Testes unitários ficam ao lado do código (`*.test.ts`). Os e2e ficam em `tests/e2e/`.
- `android/` é versionado (o `cap sync` não sobrescreve as edições do manifesto). `android/app/build/`, `*.jks` e `.env*` ficam no `.gitignore`.

---

## 4. Mapa de elementos

Esta seção lista **todo** asset existente e **todo** elemento visual que falta, com o caminho de cada um até o jogo.

- **Etapas** referem-se ao §7: 0 = pipeline, 3 = mesa estática, 4 = interação, 5 = animação, 6 = HUD/telas, 7 = assistentes/vitória, 8 = som, 9 = partículas/mascote, 10 = diário, 11 = PWA, 12 = APK.
- **Nomes de fonte** são relativos a `assets/` (na raiz do projeto; a pasta não é renomeada).
- **Nomes de saída** são relativos a `src/assets/gen/`.

### 4.1 Cartas: faces (52 arquivos, 344×462 RGBA)

Tratamento comum a todas as faces (`scripts/build-assets.mjs`):
- recorta 2 px de cada lado (fica 340×458) e aplica uma máscara de retângulo arredondado com `rx = 22`;
- gera WebP q82 / α90 em **sm 192×258** e **lg 340×458**;
- o id segue a spec: copas→`H`, ouros→`D`, espadas→`S`, paus→`C`; A→1, J→11, Q→12, K→13.

| Elemento | Arquivo(s) fonte | Saída gerada | Componente | Tela | Etapa | Tratamento específico |
|---|---|---|---|---|---|---|
| Copas (Cinnamoroll), índices vermelhos `#FC375E` | `cartas/copas_A.png`, `copas_2.png` … `copas_10.png`, `copas_J.png`, `copas_Q.png`, `copas_K.png` | `cards/H1…H13.{sm,lg}.webp` | `Card` (face frontal) via `manifest.CARD_FACES` | Mesa; miniaturas na `HowToPlaySheet` | 0 → 3 | P2: em `copas_A`–`copas_4` o valor do canto inferior direito está em pé (só o coração está invertido). É cosmético |
| Ouros (Pompompurin), índices **laranja** `#F59D18` | `cartas/ouros_A.png` … `ouros_K.png` (13) | `cards/D1…D13.*` | `Card` | Mesa | 0 → 3 | Conta como "vermelho" na regra (explicar em "Como jogar"). Contraste de 2,1:1: modo de alto contraste fica como P2 |
| Espadas (Keroppi), glifo correto | `cartas/espadas_A.png`, `espadas_2.png` … `espadas_8.png`, `espadas_J.png` | `cards/S1…S8, S11.*` | `Card` | Mesa | 0 → 3 | `espadas_8.png` é a **fonte do glifo ♠ limpo**: canto superior esquerdo em (28,98)–(75,149), canto inferior direito em (275,325)–(317,371) |
| **Espadas com glifo errado (P0)** | `cartas/espadas_9.png` (sup. híbrido, inf. ♣), `espadas_10.png` (idem), `espadas_Q.png` (♣ nos dois cantos), `espadas_K.png` (inf. ♣) | `correcoes/espadas_{9,10,Q,K}.png` → `cards/S9, S10, S12, S13.*` | `Card` | Mesa | **0** | Corrigir à mão (Krita/Photopea, ≈10 min por carta). Bboxes dos glifos errados: superior esquerdo x 27–80 / y 96–152; inferior direito x 273–319 / y 322–376 (o inferior **não** é o espelho exato do superior). Colar o glifo da `espadas_8`. O script usa `correcoes/` quando o arquivo existe. **A correção será feita pelo usuário depois**; até lá o pipeline usa estes recortes com defeito |
| Paus (Badtz-Maru) | `cartas/paus_A.png` … `paus_K.png` (13) | `cards/C1…C13.*` | `Card` | Mesa | 0 → 3 | P2: em `paus_2` o ♣ do canto inferior direito está **em pé** (bbox ≈ x 275–323, y 325–374), enquanto o "2" está invertido; girar 180° no próprio lugar (F15). Cosmético |

### 4.2 Versos (11 arquivos, 344×462): na prática são só 2 desenhos

| Elemento | Arquivo fonte | Saída gerada | Componente | Tela | Etapa | Tratamento / decisão |
|---|---|---|---|---|---|---|
| **Verso padrão** (Cinnamoroll de **olhos fechados**, sorrindo, boca aberta com a língua de fora, sobre a nuvem) | `versos/verso_cinnamoroll_1.png` | `backs/cinnamoroll.{sm,lg}.webp` | `Card` (face traseira), prévia na `CustomizeSheet` | Mesa, Personalizar | 0 → 3, 6 | Mesmo recorte e máscara das faces. A borda é de 8 px (nas faces é 5), diferença aceitável. O estoque do mockup (olhos abertos + ursinho) só existe no F19 |
| Frame alternativo "boquinha" (olhos fechados, boca em "w") | `versos/verso_cinnamoroll_2.png` | `backs/cinnamoroll-boca.{sm,lg}.webp` | `Card` do topo do estoque (troca de `src` a cada 4–7 s) | Mesa | 10 (P2) | Gerado em sm **e** lg (no tier lg não fica borrado). Anima só a boca, **não** é uma piscada (nenhum verso tem olhos abertos; ver F19). Fica em `CARD_BACK_FRAMES`, fora de `CARD_BACKS` (não é selecionável). Desligado em "Efeitos: Mínimo" |
| Variação redundante | `versos/verso_cinnamoroll_3.png` | — | — | — | — | **Não usar** (rosto igual ao `_1`). Fica em `assets/` |
| Verso alternativo (nuvens) | `versos/verso_nuvens_1.png` | `backs/nuvens.{sm,lg}.webp` | `Card`, `CustomizeSheet` | Mesa, Personalizar | 0 → 6 | Opção em Personalizar |
| Variações redundantes | `versos/verso_nuvens_2.png` … `verso_nuvens_8.png` (7) | — | — | — | — | **Não usar** (MAD 3–6/255 em relação ao `_1`). Ficam em `assets/` |

### 4.3 Botões (7 arquivos; os 5 da barra têm o rótulo desenhado na arte)

Tratamento comum a todos os botões:
- **botões redondos** (`menu`, `personagem`, que ficam sobre o céu): `defringe({ band: 2 })`, que zera α < 24, remove a franja quase branca encostada no exterior e os semitransparentes claros;
- **5 botões da barra**: só `noise: 24` (zera α < 24), **sem** `band`. Nas Definições e no Desfazer a nuvem embaixo do Cinnamoroll não tem contorno (a borda branca irregular é a própria arte), e o `band` a corroeria. Sobre o fundo `bar` (#F0F8FE) a franja branca é invisível;
- `trim`, com extensão de 4 px (o `diario-sem-badge` usa `trimLike: 'botoes/botao_diario'`: mesmo bbox e mesma tela 404×421 do original, para as duas versões serem intercambiáveis pixel a pixel);
- gera **1x (50%)** e **2x (100%)** em WebP q85 / α95.

**Barra com rótulo em texto (padrão do MVP, como no mockup):** no mockup a barra é uma faixa única com ícones e rótulos em texto solto; nos PNGs cada rótulo vem numa pílula própria e, no tamanho da barra, a versal fica com ≈7 px (≈5,7 px em 360×640). Por isso o pipeline também gera `ui/icone-*`: cada botão da barra **recortado logo acima da pílula** (`barIcons.cropBottom ≈ 125 px` da arte; conferir por botão no contact sheet, porque as estrelinhas que encostam na pílula são cortadas). O `ImageButton variant="bar"` mostra o ícone + o rótulo em texto real (Baloo 2 700, 13–14 px, `text-ink-strong`, `leading-none`), que acompanha o zoom de texto e passa no contraste. A versão completa (com a pílula desenhada) fica como fallback (`labelMode:'baked'`).

No componente: `<m.button aria-label=…><img alt="" draggable={false}/>{rótulo}</m.button>`, com `whileTap={{scale:.92, y:2}}`.

| Elemento | Arquivo fonte | Saída gerada | Componente | Tela | Etapa | Ação / tratamento |
|---|---|---|---|---|---|---|
| Menu (círculo azul com hambúrguer + Cinnamoroll) | `botoes/botao_menu.png` (340×350) | `ui/botao-menu.{1x,2x}.webp` | `ImageButton variant="round"` em `TopButtons` (esquerda) | Mesa (HUD) | 0 → 6 | Abre a `SideMenu`. `aria-label="Menu"`. Área de toque ≥ 48×48 |
| Personagem (círculo azul com silhueta + Cinnamoroll) | `botoes/botao_personagem.png` (335×325) | `ui/botao-personagem.*` | `ImageButton round` em `TopButtons` (direita) | Mesa (HUD) | 0 → 6 | Abre a `CustomizeSheet`. O mockup mostra uma paleta, mas o asset traz uma silhueta: **usar o asset** |
| Definições | `botoes/botao_definicoes.png` (410×421) | `ui/botao-definicoes.*` | `ImageButton variant="bar"` em `BottomBar` (1º) | Barra | 0 → 6 | Abre a `SettingsSheet` |
| Diário (com "!" desenhado) | `botoes/botao_diario.png` (404×421; badge em x 218–321, y 3–105) | `ui/botao-diario.*` | `ImageButton bar` (2º): **só como fallback** | Barra | 0 → 6 | Enquanto a versão sem badge não existir, o "!" aparece sempre |
| Diário sem badge | `correcoes/botao_diario_sem_badge.png` (**a criar**, P0) | `ui/botao-diario-sem-badge.*`, `ui/icone-diario-sem-badge.*` | `ImageButton bar` + `Badge` dinâmico | Barra | 0 → 6 (componente), 10 (lógica) | Repintar o canto do livro (rosa, contorno azul e costura tracejada) sob o badge. Recorte com `trimLike` (mesma tela do original). O `Badge` fica em % da arte (medido em 404×421: `left: 54%; top: 0.7%; width: 25.5%; aspect-ratio: 1`; no recorte do ícone o `top` vira ≈1%) e só é renderizado se `!UI_BUTTONS.diarioSemBadge.isFallback` (senão haveria dois "!"). Aparece quando o desafio do dia está pendente. `aria-label` dinâmico: "Diário" ou "Diário, desafio do dia pendente" |
| Jogar | `botoes/botao_jogar.png` (331×414) | `ui/botao-jogar.*` | `ImageButton bar` (3º) | Barra | 0 → 6 | Abre a `NewGameSheet` |
| Dica | `botoes/botao_dica.png` (360×382; o pior caso de franja, 564 px) | `ui/botao-dica.*` | `ImageButton bar` (4º) | Barra | 0 → 6, 7 | `gameStore.hint()`. Fica desabilitado fora de `playing` |
| Desfazer | `botoes/botao_desfazer.png` (400×405) | `ui/botao-desfazer.*` | `ImageButton bar` (5º) | Barra | 0 → 6, 7 | `gameStore.undo()`. Desabilitado com histórico vazio, após a vitória e no Vegas sem desfazer: `grayscale opacity-45` + `aria-disabled` |

### 4.4 HUD (6 arquivos)

| Elemento | Arquivo fonte | Saída gerada | Componente | Tela | Etapa | Tratamento |
|---|---|---|---|---|---|---|
| Nuvem PONTOS | `hud/painel_pontos_vazio.png` (428×291) | `hud/painel-pontos.{1x,2x}.webp` | `HudPanel kind="pontos"` + `ScoreValue` | HUD | 0 → 6 | Defringe. Número centrado em (52,2% · 66,8%), zona de 46% da largura, cor `ink-strong`, Baloo 2 800 `tabular-nums`. No Vegas: `−$52`. Sem pontuação: `—` |
| Nuvem TEMPO | `hud/painel_tempo_vazio.png` (418×258) | `hud/painel-tempo.*` | `HudPanel kind="tempo"` + `TimerValue` | HUD | 0 → 6 | Centro (58,7% · 62,8%), zona de 50%. Formato `mm:ss`; a partir de 100 min, `h:mm:ss` |
| Nuvem JOGADAS | `hud/painel_jogadas_vazio.png` (421×300) | `hud/painel-jogadas.*` | `HudPanel kind="jogadas"` + `MovesValue` | HUD | 0 → 6 | Centro (50,1% · 67,8%), zona de 38% |
| Painéis com o número desenhado | `hud/painel_pontos.png`, `hud/painel_tempo.png`, `hud/painel_jogadas.png` | — (fora do build) | — | — | 6 (QA) | Só **referência** para calibrar a posição e o tamanho do número sobreposto |

### 4.5 Ícones de clima (7 arquivos, ≈230×200)

**Uso proposto:** carimbo de cada dia no **Calendário do Diário** e ícone de resultado na `VictoryOverlay` e na `BlockedSheet`. *O significado precisa ser confirmado com a dona do jogo.*

Tratamento comum: só `noise: 24` (sem `band`), porque os climas aparecem sobre o fundo `ceu-50` das folhas, onde franja branca não aparece; a exceção é o `clima_tempestade`, que também vai para o selo "travou" do HUD, sobre o céu, e leva `defringe({ band: 2 })`. 1x/2x WebP. Componente comum: `src/ui/controls/WeatherIcon.tsx` (props `id: WeatherId`, `size`, `srcSet` 1x/2x de `manifest.WEATHER` e `alt` em pt-BR por id), criado na **Etapa 7** porque o MVP já o usa (`BlockedSheet` e selo do HUD).

| Arquivo fonte | Saída gerada | Significado | Onde | Etapa |
|---|---|---|---|---|
| `hud/clima_sol_com_nuvem.png` | `weather/sol.{1x,2x}.webp` | Venceu **sem** dica e **sem** desfazer | Diário (Calendário, Hoje), `VictoryOverlay` | 0 → 10 |
| `hud/clima_parcialmente_nublado.png` | `weather/parcial.*` | Venceu com ajuda (dica ou desfazer) | Diário, `VictoryOverlay` | 0 → 10 |
| `hud/clima_nublado.png` | `weather/nublado.*` | Começou e não terminou (dia passado) | Diário | 0 → 10 |
| `hud/clima_chuva.png` | `weather/chuva.*` | Desistiu (novo jogo no meio do desafio) | Diário | 0 → 10 |
| `hud/clima_tempestade.png` | `weather/tempestade.*` | Travou (bloqueio provado, §8.a) | Diário, `BlockedSheet`, selo "travou" do `HudBar` | 0 → 7, 10 |
| `hud/clima_neve.png` | `weather/neve.*` | Dia passado não jogado ("congelado"), a partir do primeiro dia válido | Diário | 0 → 10 |
| `hud/clima_noite.png` | `weather/noite.*` | Hoje, ainda não vencido | Diário (aba Hoje e célula de hoje no Calendário) | 0 → 10 |

**`weatherFor(record, dateKey, todayKey, firstDayKey)`** (função pura exportada pelo `statsStore.ts`; `firstDayKey = max(DAILY_EPOCH_DAY, dia do primeiro uso)`):

| Caso | Clima |
|---|---|
| Dia anterior a `firstDayKey` | sem ícone |
| Hoje, `won` | `sol` ou `parcial` (regra dos dias passados) |
| Hoje, qualquer outro status | `noite` |
| Dia passado, `won` sem dica e sem desfazer **na tentativa vencedora** | `sol` |
| Dia passado, `won` com ajuda | `parcial` |
| Dia passado, `blocked` (alguma tentativa terminou travada e nenhuma venceu) | `tempestade` |
| Dia passado, `abandoned` | `chuva` |
| Dia passado, `in-progress` | `nublado` |
| Dia passado, `not-started` ou sem registro | `neve` |

Precedência entre tentativas do mesmo dia: `won > blocked > abandoned > in-progress > not-started`. Enquanto o dia não foi vencido, `usedHint` e `usedUndo` do `DailyRecord` são zerados a cada `restartGame` do diário, para refletirem só a tentativa vencedora; depois de `won`, novas tentativas não mudam o clima.

### 4.6 Cenário

| Elemento | Arquivo fonte | Saída gerada | Componente | Tela | Etapa | Tratamento |
|---|---|---|---|---|---|---|
| **Fundo padrão** (céu com estrelinhas e nuvens contornadas, o mais parecido com o mockup) | `cenario/fundo_ceu_estrelas.png` (**cópia** de `art/fontes/background2.png`, 941×1672) | `bg/ceu-estrelas.webp` (q80, ≈32 KB) | `Backdrop` | Todas | 0 → 3 | `object-cover` ancorado embaixo. O céu do mockup é quase uniforme (≈`#BDE4FD`), mas o fundo tem degradê (`#70BEFD` no topo, `#93D4FD` no meio); um véu uniforme deixaria o topo saturado demais (`#A2D5FE`). Por isso o véu é um **degradê branco semitransparente** (cor sólida, sem blur): `linear-gradient(to bottom, rgb(255 255 255 / calc(.55*var(--veil-k))) 0%, rgb(255 255 255 / calc(.38*var(--veil-k))) 50%, rgb(255 255 255 / calc(.10*var(--veil-k))) 100%)`, com `--veil-k = settings.veil / 35` (`veil` de 0 a 60%, padrão 35% → `k = 1`). Gradiente `#70BFFD → #B6E2FD → #E7F4FD` por baixo, para o letterbox |
| Fundo alternativo (céu mais saturado, nuvens rosadas) | `cenario/fundo_ceu_nuvens.png` (= `background.png`, mesmo MD5) | `bg/ceu-pastel.webp` (≈29 KB) | `Backdrop` | Todas | 0 → 3, 6 | Opção na `CustomizeSheet` |

### 4.7 Arquivos da raiz (fontes e referências)

Mover para `docs/` e `art/fontes/` é **opcional**: o usuário pode manter estes arquivos na raiz. A única cópia obrigatória é a do `background2.png` para `assets/cenario/fundo_ceu_estrelas.png`.

| Arquivo | Destino na Etapa 0 (opcional) | Uso |
|---|---|---|
| `Paciência (Klondike) — Especificação de Regras e Funcionamento.pdf` | `docs/` | Regras. A seção 10 é complementada no §8.a deste plano |
| `exemplo-jogo.png` | `docs/` | Referência de layout e de QA visual. Recortar o mascote dele só como **provisório** (fica borrado em DPR 3) |
| `background.png` | `art/fontes/` | Duplicado de `fundo_ceu_nuvens.png` |
| `background2.png` | `art/fontes/` (opcional) + cópia **obrigatória** em `assets/cenario/fundo_ceu_estrelas.png` | Fundo padrão |
| `copas1.png`, `copas2.png` (com os 3 versos Cinnamoroll), `ouros1.png`, `ouros2.png`, `espadas1.png`, `espadas2.png`, `paus1.png`, `paus2.png` | `art/fontes/` | Folhas 4×2 sobre fundo preto. `ouros2`, `espadas2` e `paus2` trazem 9 molduras vazias **não usadas** (os slots serão SVG). Servem para refazer recortes |
| `fundocartas.png` | `art/fontes/` | Os 8 versos de nuvens |
| `icons-games.png` (2172×724) | `art/fontes/` | Os 5 botões da barra (fonte para repintar os ícones sem a pílula, parte P2 do F18) |
| `icons-games2.png` (2172×724) | `art/fontes/` | Menu, 3 painéis, personagem e 7 climas |

### 4.8 Elementos sem PNG (desenhados em código)

| Elemento | Implementação | Componente | Etapa | Especificação visual |
|---|---|---|---|---|
| Slot de fundação vazio | SVG (viewBox 340×458, `rx 22`) | `SlotFundacao` em `PileSlots` | 3 | Fundo `ceu-100`, tracejado `slot-line` de 5 px (`14 10`), "A" em Baloo 2 800 na cor `slot-glyph`, coração e nuvenzinha embaixo. Igual ao mockup |
| Coluna vazia | SVG | `SlotColuna` | 3 | Mesmo estilo, com "K" e coroinha (só aceita Rei) |
| Descarte vazio | SVG | `SlotDescarte` | 3 | Só o contorno, a 30% |
| Estoque vazio com reciclagem disponível | SVG | `IconeReciclar` (↻, cor `ink`) no slot do estoque | 3 (estático), 5 (gira 360° em 0,4 s ao reciclar) | — |
| Estoque esgotado | SVG | `IconeBloqueado` (⊘, cor `alert`) | 3, 5 (treme) | Aparece quando `maxRecycles` foi atingido |
| Contador do estoque ("24") | Tailwind | `StockCounter` | 3 | Círculo `ceu-700` (branco sobre ele: 4,95:1), Baloo 2 800 `tabular-nums`, `ring-2 ring-white`, no canto inferior esquerdo do estoque. Some em 0. "Pop" ao mudar (Etapa 5) |
| Espessura do estoque | CSS | `Card` (as 3 do topo deslocadas −1 px por camada) | 3 | Não renderiza 24 imagens empilhadas visíveis |
| Anel de seleção | MotionValue `ring` no `Card` | `Card` | 4 | Anel `star` de 3 px + branco de 2 px; y −4 px; escala 1,03 |
| Destinos válidos e destino sob o dedo | SVG/CSS | `TargetGlows` | 4 | Válido: tracejado branco + brilho `ceu-600` pulsando (0,35↔0,8 em 0,9 s). Sob o dedo: contorno sólido `heart`, escala 1,03 |
| Foco do teclado | CSS | `FocusRing` | 4 | Anel duplo: `ink-strong` 3 px por dentro, branco 2 px por fora |
| Dica | SVG | `HintArrow` + anel `heart` no `Card` | 7 | Seta curva com `pathLength` 0→1 em 0,35 s; origem pisca 2×; some em 1,5 s |
| Fundo da barra inferior | Tailwind | `BottomBar` | 6 | `bg-bar/85 rounded-[28px] border-2 border-ceu-200 shadow-sheet`, divisórias `divider`, `safe-pb` |
| Badge "!" | Tailwind | `Badge` | 6 (componente), 10 (lógica) | Círculo `alert`, "!" branco Baloo 2 800 |
| Pílula "Concluir" | Tailwind | `AutoCompleteChip` | 7 | Acima da barra, `bg-ceu-600 text-white rounded-full`, entra com mola |
| Popups "+10" / "−15" | Tailwind + motion | `ScorePopups` | 9 | Texto `navy` com contorno branco de 3 px, sobe 28 px e some em 0,7 s |
| Coração e estrela das partículas | Paths SVG em `src/assets/svg/paths.ts` | `fx/confetti.ts` (`shapeFromPath`) | 9 | Ver §8.d |
| Cascata de vitória | Canvas 2D | `VictoryCascade` | 9 | Reaproveita as `<img>` sm já decodificadas |
| Tela de carregamento | Tailwind + motion | `BootScreen` | 3 | Barra de progresso pastel; nuvem SVG balançando (o mascote só entra depois da Etapa 9); "Arrumando as nuvens… 63%" |
| Folhas, diálogos e menu lateral | Radix + Tailwind | `ui/overlays/*` | 6 | Fundo `ceu-50`, borda `outline`, títulos em Baloo 2 |
| Selo "travou" | `WeatherIcon` `tempestade` 1x + "Travou" (Baloo 2 700) | `HudBar` | 7 | Aparece com a `BlockedSheet` dispensada |
| Selo "Novo recorde!" | Tailwind | `VictoryOverlay` | 7 | Pílula `bg-star text-navy` |
| Adesivo de estrela (movimento reduzido) | `Estrela.tsx` estático | `VictoryOverlay` | 9 | Substitui partículas e cascata |
| Balão "Hmm…" | Tailwind + motion | `MascotSprite` | 9 | Humor `think` |
| Brilho radial na fundação | CSS `radial-gradient` | `PileSlots` | 5 | Só `opacity` `[0,1,0]` em 0,4 s |
| Véu de bloqueio / scrim das folhas | `div` `bg-navy/20` e `bg-navy/35` (cor sólida) | `GameScreen` / `OverlayHost` | 7 / 6 | Sem blur |
| "Toque para pular" | Tailwind + motion | `GameScreen` | 5 | Aparece aos 400 ms da distribuição, auto-jogar, auto-completar e cascata |
| `favicon.svg` | `HEART_PATH` de `paths.ts` | `public/` | 11 | Coração `heart` |
| Corações e estrelinhas no ambiente | SVG | `Backdrop` (prop `sparkles`) | v1.2 (opcional) | 6–10 sprites, opacidade de 40–70%, flutuando |

### 4.9 Assets faltantes

| # | Item | Prioridade | Onde entra | Origem sugerida | Etapa |
|---|---|---|---|---|---|
| F1 | Correção do ♠ em `espadas_9/10/Q/K` | **P0** (pendente do usuário; não bloqueia) | `assets/correcoes/` | Retoque manual com o glifo da `espadas_8`, **feito pelo usuário depois**. Até lá o pipeline usa a versão com defeito | 0 (quando o usuário entregar) |
| F2 | `botao_diario_sem_badge.png` | **P0** (com fallback) | `assets/correcoes/` | Repintar o canto do livro (≈30 min) ou inpainting | 0 |
| F3 | Slots e ícones SVG (`SlotFundacao`, `SlotColuna`, `SlotDescarte`, `IconeReciclar`, `IconeBloqueado`, `SetaDica`, `Coracao`, `Estrela`) | **P0** | `src/assets/svg/` | Desenhar em código, no estilo do mockup | 3 (`Slot*`, `IconeReciclar`, `IconeBloqueado`) · 7 (`SetaDica`) · 9 (`Coracao`, `Estrela`, `paths.ts`) |
| F4 | Ícone do app (1024 px): o `copas_A` inclinado sobre o `verso_cinnamoroll_1`, fundo `#BFE5FD` com nuvens no `icon-background`. **Foreground:** o `@capacitor/assets` 3.0.5 já aplica `android:inset="16.7%"` no XML adaptativo, então o desenho deve **preencher quase o quadro todo**, dentro de um círculo de ≈92% do lado (66 dp de zona segura ÷ 72 dp que sobram após o inset). Não desenhar de novo "nos 66% centrais" (encolheria duas vezes, para ≈44%) | **P0** | `resources/icon-only.png`, `icon-foreground.png`, `icon-background.png` | Compor no Krita a partir dos assets existentes | 11–12 |
| F5 | Splash (2732 px; no Android 12+ é o ícone sobre uma cor) | **P0** | `resources/splash.png`, `splash-dark.png` | Ícone sobre `#BFE5FD` | 12 |
| F6 | Efeitos sonoros mínimos: `deal`, `flip`, `draw`, `place`, `foundation`, `invalid`, `win`, `tap` | **P0** | `assets/audio/` → sprite | Kenney *Casino Audio*, *Interface Sounds*, *UI Audio*, *Music Jingles* (CC0) | 8 |
| F7 | Demais efeitos: `pick`, `recycle`, `undo`, `hint`, `suit`, `blocked`, `sheet` | P1 | idem | Kenney CC0 / Freesound CC0 | 8 |
| F8 | Música de fundo em loop (60–120 s, ≤ 1,5 MB) | P1 | `assets/audio/musica_ceu.wav` | OpenGameArt (filtro CC0), Freesound CC0. A Pixabay Music tem licença própria, **não** CC0 | 8 |
| F9 | Mascote transparente: Cinnamoroll com coração; arco-íris com ursinho (≈800 px de largura) | P1 | `assets/mascote/cinnamoroll_coracao.png`, `arco_iris_urso.png` | Gerar de novo no mesmo estilo. Recorte do mockup só como provisório | 9 (provisório recortado) / v1.1 (arte final) |
| F10 | Poses do mascote: feliz, triste, dormindo, comemorando, pensando | P1 | `assets/mascote/mascote_*.png` | Gerar no mesmo estilo. Sem elas, usar o "Cinnamoroll com coração" + transformações do motion | 9 (provisório) / v1.1 (arte final) |
| F11 | Fundo para paisagem e tablet (16:9 e 4:3) | P1 | `assets/cenario/fundo_ceu_paisagem.png` | Outpaint do `background2.png` | 13 / v1.1 |
| F12 | Lottie genérico: carregando, vitória, travado (20–80 KB cada, licença conferida) | P2 | `src/assets/lottie/*.json` | LottieFiles (licença livre) | v1.2 |
| F13 | Upscale do fundo para 1440×2560 | P2 | `assets/cenario/` | Upscaler | v1.1 |
| F14 | Versos realmente diferentes (Pompompurin, Keroppi, Badtz-Maru) | P2 | `assets/versos/` | Gerar no mesmo estilo | v1.2 |
| F15 | Correção dos índices inferiores de `copas_A`–`copas_4` (valor em pé) e `paus_2` (♣ em pé) | P2 | `assets/correcoes/` (inclui `paus_2.png`) | Retoque (girar 180° no lugar) | v1.1 |
| F16 | Ícone monocromático (Android 13+) | P2 | `resources/` | Silhueta | v1.1 |
| F17 | Modo de alto contraste para ouros (escurecer os índices laranja no pipeline) | P2 | `build-assets.mjs --hc` | Script | v1.2 |
| F18 | Ícones da barra sem a pílula, para rótulo em texto real (`labelMode:'text'`). **MVP (P1):** recorte automático acima da pílula (`barIcons.cropBottom` no `build-assets.mjs`) → `ui/icone-*`. **P2:** repintar as áreas cortadas (estrelinhas) | P1 (recorte) / P2 (repintura) | `src/assets/gen/ui/icone-*` (recorte); `assets/botoes/*_icone.png` (repintura, sobrescreve o recorte) | Pipeline; repintura a partir de `icons-games.png` | 0, 6 (recorte) / v1.2 (repintura) |
| F19 | Verso com ursinho e estrelas (aparece no estoque do mockup) + frame de **olhos abertos** no mesmo enquadramento do `verso_cinnamoroll_1` (para uma piscada de verdade) | P2 | `assets/versos/` | Gerar | v1.2 |
| F20 | Licenças e créditos (sons, fontes OFL, aviso sobre os personagens) | **P0** | `docs/licencas.md` + tela Créditos | Escrever | 8, 13 |
| F21 | Arte da `VictoryOverlay`: título "Você venceu!" sobre uma nuvem (SVG/Tailwind no estilo dos painéis) + mascote comemorando **dentro** da overlay (o `MascotLayer`, em z 10, fica escondido sob o scrim) | P1 | `src/ui/overlays/VictoryOverlay.tsx`; `assets/mascote/mascote_comemorando.png` (F10) | MVP: `deco/cinnamoroll-coracao` (provisório) com o humor `cheer` + `Estrela`/`Coracao` SVG; final: pose F10 | 7 (estrutura) / 9 (arte) |

---

## 5. Design system

### 5.1 Paleta: tokens com HEX reais

Valores extraídos por quantização de regiões dos próprios assets e do mockup. Eles viram tokens `--color-*` no `@theme` do Tailwind (Apêndice D). Classes: `bg-ceu-200`, `text-ink-strong` etc.

| Token | HEX | Onde é usado | Contraste / observação |
|---|---|---|---|
| `ceu-50` | `#F3F9FE` | Miolo das nuvens do HUD; fundo das folhas | — |
| `ceu-100` | `#E6F4FD` | Fundo dos slots vazios; pílulas | — |
| `ceu-200` | `#BFE5FD` | Céu do mockup; cor do véu; `background_color` do PWA; splash | Branco da carta sobre ele: 1,30:1, por isso as cartas levam sombra |
| `ceu-300` | `#8FD3FD` | Céu no meio do fundo; confete | — |
| `ceu-400` | `#70BFFD` | Céu no topo; `theme_color` do PWA | — |
| `ceu-500` | `#4EA5FD` | Céu no topo do fundo alternativo | — |
| `ceu-600` | `#2E87E7` | Anel dos botões redondos; brilho de destino válido; `AutoCompleteChip` | — |
| `ceu-700` | `#1E6FD0` | Contador do estoque | Branco sobre ele: 4,95:1 |
| `card-edge` | `#0684EA` | Borda das cartas (vem da arte) | 2,88:1 sobre `ceu-200` |
| `outline` | `#4393E4` | Contorno de nuvens, painéis e folhas | — |
| `slot-line` | `#97C9F5` | Tracejado dos slots | — |
| `slot-glyph` | `#8ABDEF` | "A", "K", coração e coroinha dos slots | Decorativo |
| `ink` | `#3178CC` | Rótulos (cor dos textos desenhados nos PNGs) | 4,2:1 sobre nuvem: usar só em texto ≥ 18 px bold |
| `ink-strong` | `#1753A2` | Números do HUD; texto das folhas | 7,1:1 sobre nuvem |
| `navy` | `#18293B` | Espadas e paus; texto de alto contraste | 14,5:1 |
| `suit-red` | `#FC375E` | Copas | 3,5:1 |
| `suit-orange` | `#F59D18` | Ouros | 2,1:1 (ver F17) |
| `heart` | `#FD6FA6` | Corações; dica; destino sob o dedo | **Nunca usar em texto** |
| `heart-soft` | `#FEC8E0` | Rosa do Diário e da seta do Desfazer; fundos suaves | — |
| `alert` | `#FC647D` | Badge "!"; ⊘ | — |
| `star` | `#FCC85B` | Anel de seleção; estrelas | — |
| `star-soft` | `#FEEE96` | Estrela da Dica; confete | — |
| `cloud` | `#FBFCF9` | Branco-nuvem | — |
| `bar` | `#F0F8FE` | Fundo da barra inferior | — |
| `divider` | `#D7D7E8` | Divisórias da barra | — |

**Paletas de partícula por naipe:**
- copas: `#FF8FBF`, `#FFD3E6`, `#FFFFFF`;
- ouros: `#FFC27A`, `#FFE27A`;
- espadas: `#9FD0FF`, `#6FB4F2`;
- paus: `#D9C9FF`, `#9FD0FF`;
- vitória: `#FD6FA6`, `#FC89B7`, `#FCC85B`, `#FEEE96`, `#8FD3FD`.

### 5.2 Tipografia

As duas fontes são self-hosted, **só o subset latin** (cobre ç, ã, õ, é). Cada uma tem um `@font-face` próprio apontando para `@fontsource-variable/*/files/*-latin-wght-normal.woff2` (Apêndice D). **Não** importe o `index.css` do fontsource: ele registra o devanágari e outros subsets e aumentou o precache de 446 para 592 KB no teste. O `BootScreen` espera `document.fonts.load('800 20px "Baloo 2 Variable"')` antes de mostrar a mesa.

| Uso | Família (token) | Peso | Tamanho | Detalhes |
|---|---|---|---|---|
| Números do HUD | Baloo 2 (`font-display`) | 800 | por container: `font-size: min(27cqw, …)` | `tabular-nums leading-none`, cor `ink-strong` |
| Títulos de folhas e diálogos | Baloo 2 | 800 | 24–28 px | `ink-strong` |
| Rótulos, botões de texto, abas | Baloo 2 | 700 | 16–18 px | — |
| Rótulos da barra inferior (sob os ícones) | Baloo 2 | 700 | 13–14 px | `text-ink-strong leading-none` (o `ink` dá ≈4,2:1 sobre `bar`, abaixo de 4,5:1 para texto pequeno) |
| Texto corrido (Como jogar, descrições nas Definições, toasts) | Nunito (`font-sans`) | 600–700 | 16 px (mínimo 14) | `leading-snug`, `navy` ou `ink-strong` |
| "A" e "K" dos slots | Baloo 2 | 800 | 38% da altura do slot | `slot-glyph` |
| Contador do estoque | Baloo 2 | 800 | `0,26·cw` | Branco |
| Popups "+10" | Baloo 2 | 800 | `0,36·cw` | `navy` com `-webkit-text-stroke: 3px #fff; paint-order: stroke` |

A Baloo 2 tem métricas verticais altas (a caixa de linha é 1,6× o tamanho). Use **sempre** `leading-none` ou `leading-tight`.

### 5.3 Raios

| Elemento | Raio |
|---|---|
| Carta, slots, anéis de seleção | `6.5% / 4.8%` (= `rx 22` em 340×458) → token `--radius-card` |
| Folhas (de baixo para cima) | `rounded-t-[28px]` |
| Diálogos | `rounded-[24px]` |
| Barra inferior | `rounded-[28px]` |
| Pílulas, chips, badge, contador | `rounded-full` |
| Botões PNG | nenhum (a forma vem da arte) |

### 5.4 Sombras

| Token | Valor | Regra |
|---|---|---|
| `--shadow-card` | `0 1px 2px rgb(23 83 162 / .28), 0 3px 8px rgb(23 83 162 / .14)` | Estática, num pseudo-elemento da carta |
| `--shadow-lift` | `0 10px 22px rgb(23 83 162 / .30)` | Num elemento próprio; **só a `opacity` anima** |
| `--shadow-sheet` | `0 -8px 30px rgb(23 83 162 / .18)` | Folhas e barra |

**Proibido animar** `box-shadow`, `filter`, `top/left/width`. **Proibido usar** `filter: drop-shadow` e `backdrop-filter: blur` na mesa: no WebView barato isso custa caro. Os véus são cor sólida semitransparente.

### 5.5 Tamanhos de toque e gestos

| Item | Valor |
|---|---|
| Botões redondos (menu, personagem) | Visual de ≈44 px, área de toque ≥ 48×48 (padding invisível) |
| Botões da barra | ≥ 64×64 dp |
| Carta do topo | ≥ 46×62 px em 360 dp (49×66 em 390 dp) |
| Faixa visível de carta que não é topo | 0,34·ch ≈ 22 px. Fica **abaixo** dos 44 recomendados. Mitigações: colunas contíguas sem zona morta, o clique inteligente leva a sequência inteira, teclado e TalkBack |
| Limiar de arraste | 5 px em todos os ponteiros (spec). No toque, o jogador pode subir até 12 px (`settings.dragThresholdTouch`, padrão 5) |
| Folga de toque (slop) | 6 px, só na carta do topo e no toque |
| Duplo clique | 2º clique em ≤ 300 ms e ≤ 10 px |
| Clique longo | 450 ms parado → prévia dos destinos |
| Área mínima de soltura | 0 (spec: qualquer interseção > 0 com o retângulo da primeira carta arrastada). Ajuste opcional: `settings.minDropOverlap` (ex.: 10%), padrão 0 |

### 5.6 Camadas (z-index), de baixo para cima

| z | Camada | Componente(s) | `pointer-events` |
|---|---|---|---|
| 0 | Fundo | `Backdrop` (imagem, gradiente, véu, brilhos) | none |
| 10 | Decoração | `MascotLayer` (fica com 40% de opacidade se uma coluna descer sobre ele) | none |
| 20 | Slots | `PileSlots`, `StockCounter` | none (hit test geométrico) |
| 30 | Realces sob as cartas | `TargetGlows` | none |
| 40 | Chrome | `HudBar`, `TopButtons`, `BottomBar` | auto |
| 45 | Raiz da mesa | `Table` (div transparente que recebe os Pointer Events; `touch-action:none`), posicionada por `layout.tableRect` (no modo `wide` **não** cobre os trilhos) | auto (só na área da mesa) |
| 50 | Cartas | `CardLayer`: em repouso, `zIndex` interno 0–999 (`zBase(pilha)+índice`); em voo, 2000+; **camada de arraste, 3000+** | none |
| 55 | Acessibilidade | `A11yPiles` (13 alvos invisíveis para o leitor de tela) | none |
| 60 | Sobre as cartas | `ScorePopups`, `HintArrow`, `FocusRing`; `AutoCompleteChip` | none (o chip é auto) |
| 70 | Efeitos pesados | `VictoryCascade` (Canvas 2D), `DragTrail` e `PixiOverlay` (v1.2) | none |
| 80 | Confete | `FxLayer` (canvas do canvas-confetti) | none |
| 90 | Overlays | `OverlayHost`: `SideMenu`, folhas, diálogos, `VictoryOverlay`, `BlockedSheet`, `PauseOverlay` | auto |
| 100 | Toasts | viewport do `Toast` | auto |

Por que o chrome (z 40) fica **abaixo** das cartas (z 50): a spec manda desenhar a carta arrastada "acima de tudo", e a cascata de vitória também passa por cima da barra. Em repouso as cartas nunca encostam no HUD nem na barra, porque o layout garante `tabBottom = barY − 8`.

Todas as camadas são **irmãs** dentro da raiz do `GameScreen` (a `CardLayer` não é filha da `Table`). Por isso `--cw`, `--ch`, `--bar-h` e `--hud-h` são definidas na raiz do `GameScreen`, ancestral comum de todas, por uma assinatura do `layoutStore`.

### 5.7 Tokens de movimento (`src/game/anim/transitions.ts`)

| Token | Valor | Uso |
|---|---|---|
| `SPRING_MOVE` | `{ type:'spring', stiffness:520, damping:38 }` (assenta em ≈210 ms) | Voo de carta (clique, toque, auto-jogada) |
| `SPRING_RETURN` | `{ type:'spring', visualDuration:0.2, bounce:0.3 }` | Volta à origem (≈200 ms, como na spec) |
| `SPRING_DEAL` | `{ type:'spring', stiffness:300, damping:28 }` (≈290 ms) | Distribuição |
| `SPRING_LIFT` | `{ type:'spring', stiffness:600, damping:30 }` | Pegar e selecionar |
| `TWEEN_DROP` | `{ duration:0.12, ease:[0.2,0.8,0.2,1] }` | Soltar num destino válido (120 ms, como na spec) |
| `TWEEN_UNDO` | `{ duration:0.18, ease:'easeInOut' }` | Desfazer e refazer |
| `FLIP` | `{ duration:0.22, ease:'easeInOut' }` | Virar carta (`rotateY` de 180 para 0) |
| `BOUNCE` | `scale [1, 1.12, 1]`, 0,22 s, `times [0, .4, 1]` | "Pulinho" na fundação (naipe completo: `[1, 1.2, 1]`, 0,3 s) |
| `SHAKE` | `x [0,-6,6,-4,4,-2,0]`, 0,32 s | Tremida |
| `SHEET` | `{ type:'spring', stiffness:380, damping:32 }` | Folhas e menu lateral |
| `TAP` | `whileTap scale 0.92`, mola 500/25 | Botões |
| `AUTOCOMPLETE_STEP` | 80 ms por carta (spec) | Auto-completar |
| `AUTOPLAY_STAGGER` | 90 ms | Auto-jogar em lote |
| `DEAL_STAGGER` | 45 ms (28 cartas ≈ 1,26 s) | Distribuição |

**Qualidade** (`src/game/anim/quality.ts`):

| Nível | Efeito |
|---|---|
| `high` | Tudo ligado |
| `medium` | Escalonamentos 30% menores, metade das partículas |
| `low` | Toda mola vira tween ≤ 150 ms; sem partículas. O `Card` é renderizado **sem 3D**: uma única `<img>`, sem `preserve-3d`, `backface-visibility` nem perspectiva, cujo `src` troca no meio do `scaleX` 1→0→1 (2×90 ms). Isso reduz as camadas compostas e a memória de GPU |
| `off` | Testes e "movimento reduzido": `Card` sem 3D (como no `low`); as posições trocam com um fade de 80 ms |

### 5.8 Estados visuais

| Estado | Como aparece |
|---|---|
| Selecionada (clique-seleciona) | Anel `star` + branco; y −4; escala 1,03 |
| Dica | Anel `heart` piscando 2× na origem; contorno-fantasma no destino; `HintArrow` |
| Destino válido (arrastando) | `TargetGlows` tracejado branco + brilho `ceu-600` pulsando |
| Destino sob o dedo | Contorno sólido `heart`, opacidade 1, escala 1,03 |
| Foco de teclado | `FocusRing` (`ink-strong` 3 px + branco 2 px) |
| Botão pressionado | `scale .92`, `y +2` |
| Botão desabilitado | `grayscale opacity-45` + `aria-disabled` (continua focável) |
| Jogada inválida | `SHAKE` (com movimento reduzido: o anel `alert` pisca) |

---

## 6. Layout da mesa

### 6.1 Proporção real da carta

- **Arte:** 344×462. Depois do recorte de 2 px por lado: **340×458**. `ASPECT = 340/458 = 0,7424`. **Não é 5:7** (0,714).
- **Índice desenhado no canto** (medido em `px` da arte de 344×462):

  | Medida | Valor |
  |---|---|
  | Base do valor | y ≈ 88–96 (**20,8% de h**) |
  | Base do naipe | y ≈ 145–153 (**33,1% de h**) |
  | Fim do "10" | x ≈ 99 (**28,8% de w**) |

  Por isso os deslocamentos da spec (25% e 20%) mostrariam só o valor e cortariam o "10". Ficam **34% / 30%**.
- As cartas reais ficam um pouco mais "gordinhas" que as do mockup (≈0,63). Em retrato sobra altura, e é justamente essa área livre que o mockup ocupa com o mascote.

### 6.2 Constantes (`src/layout/constants.ts`)

| Constante | Valor | Mínimo (compressão) | Observação |
|---|---|---|---|
| `ASPECT` | 340/458 | — | — |
| `OFFSET_DOWN` | 0,16·ch | 0,06·ch | Carta oculta (mockup: ≈0,165·ch) |
| `OFFSET_UP` | 0,34·ch | 0,25·ch (abaixo disso só como último recurso) | Carta visível: com 0,34 aparecem valor e naipe |
| `FAN` | 0,30·cw | 0,24·cw | Leque do virar 3, crescendo para a direita |
| `ROW_GAP` | 0,30·ch | — | Vão entre a linha de cima e as colunas (mockup: ≈0,33·ch) |
| `TOP_GAP` | `max(8, round(0,25·ch))` | 8 px | Vão entre o HUD e a linha de cima, só no retrato (mockup: ≈0,33·ch) |
| `CW_MAX` | 120 px | — | — |
| `P` (margem lateral) | `clamp(4, 0,016·w, 16)` | — | — |
| `G` (vão entre colunas) | `clamp(3, 0,012·w, 12)` | — | — |
| `HUD_H` | `clamp(52, 0,07·h, 72)` | — | — |
| `BAR_H` | `clamp(64, 0,09·h, 88)` | — | — |
| `K` | 1 + 0,30 + 1 + 6·0,16 + 4·0,34 = **4,62** | — | Altura de referência em cartas (linha de cima + vão + coluna com 6 ocultas e 4 visíveis). No retrato, o limite pela altura usa `K + 0,25` = **4,87** (inclui o `TOP_GAP`) |
| `WIDE_RATIO` | `w/h ≥ 1,15` | — | Ativa o modo `wide` (só na web) |
| `TIER` | `cw·dpr > 200 ? 'lg' : 'sm'` | — | Resolução da arte |

### 6.3 `computeMetrics(viewport, { hand, drawCount })` (pura; só muda com resize ou opções)

```text
Wsafe  = w − safe.l − safe.r
P      = round(clamp(4, 0.016·w, 16));   G = round(clamp(3, 0.012·w, 12))
hudY   = safe.t + 4;                     hudH = round(clamp(52, 0.07·h, 72))
barH   = round(clamp(64, 0.09·h, 88));   barY = h − safe.b − 6 − barH
tabBottom = barY − 8
availV = tabBottom − (hudY + hudH)                  // inclui o TOP_GAP
cwW    = floor((Wsafe − 2P − 6G) / 7)              // limite pela largura
cwH    = floor(ASPECT · availV / (K + 0.25))       // limite pela altura (relevante em tablet); K + 0,25 = 4,87
cw     = min(cwW, cwH, CW_MAX);   ch = round(cw / ASPECT)
topY   = hudY + hudH + max(8, round(0.25·ch))       // TOP_GAP
x0     = safe.l + P + floor((Wsafe − 2P − 6G − 7·cw) / 2)
colX(i)= x0 + i·(cw + G)                            // i = 0..6; as duas linhas usam a mesma grade
rowGap = round(0.30·ch);          tabTop = topY + ch + rowGap
availTab = tabBottom − tabTop
dDown  = 0.16·ch;  dUp = 0.34·ch;  fanDx = round(0.30·cw)
tier   = cw·dpr > 200 ? 'lg' : 'sm'
tableRect = { x: 0, y: topY − 6, w: w, h: tabBottom − topY + 6 }

// Modo wide (w/h ≥ 1,15): HUD e barra vão para trilhos laterais (sem TOP_GAP)
railW  = round(clamp(72, 0.07·w, 110));  Wsafe = w − safe.l − safe.r − 2·railW
topY   = safe.t + 12;                    tabBottom = h − safe.b − 12   // availV = h − safe.t − safe.b − 24
cwH    = floor(ASPECT · availV / K)                                   // K = 4,62
x0     = safe.l + railW + P + floor((Wsafe − 2P − 6G − 7·cw) / 2)     // a grade começa depois do trilho esquerdo
tableRect = { x: safe.l + railW, y: topY − 6, w: w − safe.l − safe.r − 2·railW, h: tabBottom − topY + 6 }  // não cobre os trilhos
```

### 6.4 `computeLayout(piles, metrics)` (pura; muda a cada ação, **não** com o cronômetro)

**Linha de cima:** as pilhas ocupam os slots 0–6 da mesma grade das colunas.

| `hand` | Slots 0–3 | Slot 4 | Slot 5 | Slot 6 |
|---|---|---|---|---|
| `'right'` (**padrão, mockup**) | Fundações F0–F3 | Base do descarte; o leque cresce → | (ocupado pelo leque) | **Estoque** |
| `'left'` (spec) | Estoque (0) · descarte (1, leque até o 2) · vazio | — | — | Fundações F0–F3 nos slots 3–6 |

**Posição dentro de cada pilha:**
- **Estoque:** todas as cartas no slot. As 3 do topo ficam deslocadas −1 px em x e y por camada, para dar espessura. O `StockCounter` fica no canto inferior esquerdo.
- **Descarte:** com `n = waste.length` e `fan = wasteFanCount`, `k = i − (n − fan)`; `x = base + max(0, k)·fanDx`. O leque **sempre cresce para a direita**, com o topo à direita: o índice da carta fica no canto superior esquerdo e, se o leque crescesse para a esquerda, a carta de cima cobriria o índice das de baixo.
- **Fundações:** todas as cartas no slot. O índice 0 do motor é o slot mais à esquerda nos dois modos.
- **Colunas:** `y(i) = tabTop + Σ_{j<i} (faceUp_j ? up_c : down_c)`, com `up_c` e `down_c` vindos da compressão (§6.7).
- **z:** `zBase + índice`. `zBase` vale 0 no estoque, 100 no descarte, `200 + 20·f` nas fundações e `400 + 30·c` nas colunas.
- **`hit` (faixa clicável):**
  - carta que não é o topo: `{x, y, w: cw, h: yNext − y}` (no leque do descarte, `w: fanDx`);
  - topo: o retângulo inteiro.
- **`visualOrder`** (navegação por teclado):
  - `right`: `top = [F0,F1,F2,F3,W,S]`;
  - `left`: `top = [S,W,F0,F1,F2,F3]`;
  - `bottom = [T0…T6]` nos dois modos.

**Saída (`TableLayout`, ver §8.c):** `cards`, `cardsByZDesc`, `slots`, `dropZones`, `landing`, `colOffsets`, `visualOrder`, `maxColumnBottom`, `tableRect`.

### 6.5 Exemplos numéricos

**Principal: 390×844** (Android típico; `safe.t = 24`, `safe.b = 16`, DPR 2,75)

| Grandeza | Cálculo | Valor |
|---|---|---|
| P, G | round(6,24), round(4,68) | **6 px, 5 px** |
| HUD | hudY = 28, hudH = round(59,1) | **y 28–87** |
| Barra | barH = round(76,0) = 76; barY = 844 − 16 − 6 − 76 | **y 746–822** |
| tabBottom | 746 − 8 | **738** |
| cw | cwW = floor(348/7) = 49; cwH = floor(0,7424·651/4,87) = 99 | **49 px** |
| ch | round(49/0,7424) | **66 px** |
| topY | 28 + 59 + max(8, round(16,5)) = 28 + 59 + 17 | **104** |
| x0 e colunas | 6 + floor(5/2) = 8; colX = 8 + 54·i | 8, 62, 116, 170, 224, 278, 332 (a última termina em 381) |
| Linha de cima | y 104–170 | Fundações em x 8, 62, 116, 170 · descarte com base em 224 · estoque em 332 |
| Leque (virar 3) | fanDx = round(14,7) = 15 | Cartas em x 224, 239, 254 (o topo termina em 303; folga de 29 px até o estoque) |
| Colunas | rowGap = round(19,8) = 20 → tabTop = 190 | **availTab = 548 px** |
| Deslocamentos | dDown = 10,6; dUp = 22,4 | — |
| Pior coluna (6 ocultas + Rei…Ás) | 6·10,6 + 12·22,4 + 66 | **399 px ≤ 548: nunca comprime** |
| Resolução da arte | 49·2,75 = 135 ≤ 200 | **sm** (192×258) |

**Outros tamanhos:**

| Viewport (safe t/b, DPR) | P/G | cw×ch | tabTop → tabBottom (availTab) | Pior coluna | Compressão | Tier |
|---|---|---|---|---|---|---|
| 360×640 (24/0, 3) | 6/4 | 46×62 | 177 → 562 (385) | 374 | não | sm (138) |
| 412×915 (24/16, 2,625) | 7/5 | 52×70 | 201 → 803 (602) | 423 | não | sm (137) |
| 768×1024 tablet retrato (24/16, 2) | 12/9 | 98×132 | 305 → 906 (601) | 797 | sim, passo 2: `up` = 33,0 (0,25·ch), `down` = 12,2 (≈0,09·ch) | sm (196) |
| 1366×768 desktop `wide` (0/0, 1) | 16/12 | 119×160 (cwH) | 220 → 756 (536) | 966 | coluna extrema: passo 3 (`up` ≈0,17·ch); colunas típicas cabem | sm (119) |
| 844×390 celular deitado, navegador (`wide`) (0/0, 2,75) | 14/10 | 58×78 | 113 → 378 (265) | 471 | colunas longas no passo 3 (`up` ≈0,18·ch; aceitável) | sm (160) |

*Valores conferidos com um script que implementa o §6.3 e o §6.7 (o mesmo script reproduz os valores da versão anterior do plano). São a referência dos snapshots do critério da Etapa 3.*

### 6.6 Espelhamento ("mão")

- `settings.hand: 'right' | 'left'`. O padrão é `'right'`, igual ao mockup: o polegar direito alcança o estoque e o leque.
- O espelhamento **só muda o layout**. O motor não muda, e os índices das fundações continuam da esquerda para a direita.
- O teclado navega por `visualOrder`, nunca por índice.
- Trocar de mão é ao vivo: recalcula `computeMetrics` e as cartas deslizam para as novas posições com `SPRING_MOVE`.

### 6.7 Compressão dinâmica por coluna

```ts
// src/layout/computeLayout.ts — por coluna; depende só do estado (não muda durante o arraste)
function columnOffsets(hidden: number, visible: number, avail: number, m: Metrics) {
  const a = visible > 0 ? hidden : Math.max(0, hidden - 1);      // deslocamentos após ocultas
  const b = Math.max(0, visible - 1);                             // deslocamentos após visíveis
  let down = m.dDown, up = m.dUp;
  const need = () => a * down + b * up + m.ch;
  if (need() <= avail) return { down, up };
  if (b) up = Math.max(m.dUpMin, (avail - m.ch - a * down) / b);             // 1) visíveis até 0,25·ch
  if (need() <= avail) return { down, up };
  if (a) down = Math.max(m.dDownMin, (avail - m.ch - b * up) / a);           // 2) ocultas até 0,06·ch
  if (need() <= avail) return { down, up };
  const k = (avail - m.ch) / (a * down + b * up);                             // 3) último recurso (proporcional)
  return { down: down * k, up: up * k };
}
```

Durante o arraste, as cartas que ficaram na coluna de origem **não** se mexem, como pede a spec. A compressão só é recalculada quando o estado muda.

### 6.8 Zonas de soltura e hit test

- **Zona da coluna:**
  - largura de `x = colX − G/2` até `w = cw + G` (colunas contíguas, sem zona morta);
  - altura de `tabTop − 6` até `tabBottom`, ou seja, **até a base do tabuleiro**. É mais tolerante que "até a base da última carta", e como a resolução usa a área de interseção com o retângulo da carta arrastada, nada muda nos casos normais.
- **Zona da fundação:** o slot inflado em `G/2` nas laterais e 6 px em cima e embaixo.
- **Estoque e descarte nunca são destino.**
- **`resolveDropTarget(dragRect, …)`:**
  - `dragRect` é o retângulo da **primeira carta arrastada** (a de `cardIndex`), como pede a spec: `{ x: pos.x − grab.x, y: pos.y − grab.y, w: cw, h: ch }`. **Não** é a caixa do bloco: num bloco longo ela cruzaria várias zonas e mudaria o vencedor;
  - escolhe a maior interseção entre os destinos **legais**;
  - empate: ordem `DROP_TARGETS` (F0–F3, depois T0–T6);
  - interseção zero com todos = "sem destino" (spec). `settings.minDropOverlap` (padrão 0) permite exigir uma área mínima, como 10% da carta.
- **`landing[pile]`:** o retângulo onde a próxima carta pousaria. O `TargetGlows` desenha ali o contorno-fantasma.
- **`hitTest(layout, p, slop)`:**
  1. percorre `cardsByZDesc` (da carta mais à frente para a mais ao fundo) e testa a faixa `hit`;
  2. só a carta do topo recebe o `slop` de 6 px no toque;
  3. se nenhuma carta for atingida, testa os slots;
  4. se nada for atingido, o resultado é `table`.

### 6.9 Áreas seguras (safe areas)

- `index.html`: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">`.
- **Capacitor 8:** `plugins.SystemBars.insetsHandling: 'css'` injeta `--safe-area-inset-*`. O Android 15+ força edge-to-edge com target 35+.
- **CSS:** `--sat: max(env(safe-area-inset-top), var(--safe-area-inset-top, 0px))` e o mesmo para `--sab`, `--sal` e `--sar`.
- **`useViewport()`** lê esses valores com um elemento-sonda e `getComputedStyle`, e observa mudanças com `ResizeObserver`.
- O `Backdrop` passa por baixo da barra de status, para o visual ir de ponta a ponta. **Isso só vale com WebView ≥ 140:** abaixo disso (permitido, já que `minWebViewVersion` é 111) o `SystemBars` põe padding na `decorView`, e as faixas sob as barras mostram o `windowBackground` do tema. Por isso a Etapa 12 troca o tema do Android para fundo `#BFE5FD`.
- Se `env()` chegar 0 no WebView, as variáveis do SystemBars cobrem. Confira no aparelho na Etapa 12 [não verificado].

### 6.10 Paisagem, tablet e desktop

- **APK:** travado em retrato com `android:screenOrientation="portrait"` na `<activity>` (sem plugin). O PWA declara `orientation:'portrait'`.
- **Android 16 com targetSdk 36:** em telas ≥ 600 dp a trava de orientação pode ser ignorada [não verificado]. Por isso o modo `wide` precisa funcionar também no APK.
- **Modo `wide`** (`w/h ≥ 1,15`):
  - `railW = clamp(72, 0,07·w, 110)`;
  - **trilho esquerdo:** menu e os 3 painéis empilhados;
  - **trilho direito:** os 5 botões da barra na vertical, mais o personagem; o trilho usa o mesmo fundo `bar` da barra inferior;
  - mesa centralizada, com `availV = h − safe.t − safe.b − 24`; a `Table` cobre só o `tableRect`, **entre** os trilhos (§6.3), para não roubar os toques dos botões;
  - fundo com `object-position: center 70%` mais o gradiente. Um fundo próprio para paisagem é o F11.
- **Tablet em retrato:** usa o layout normal. Só a coluna extrema comprime (§6.5).

### 6.11 Organização interna do HUD e da barra

- **`HudBar`:**
  - `grid grid-cols-[48px_1fr_1fr_1fr_48px] gap-1 items-center`, altura `hudH` (`--hud-h`);
  - cada `HudPanel` é um wrapper `relative @container justify-self-center` com `width: min(100%, calc(var(--hud-h) * A))` e `aspect-ratio: A` (`A = HUD_PANELS[k].aspect`), e dentro um `<img class="size-full">`. Assim as 3 nuvens ficam com a **mesma altura** (`hudH`) e nenhuma passa dela; com `w-full` elas ficariam com 55–63 px de altura em 390 px, duas acima dos 59 px do HUD. A largura do wrapper não depende do conteúdo, o que é exigido pelo `container-type: inline-size`;
  - o valor fica posicionado em `left/top` percentuais (§4.4) sobre essa caixa, com `translate(-50%,-50%)`, e o tamanho do número vem de `cqw` medido nela.
- **`BottomBar`:**
  - `grid grid-cols-5`, altura `barH`, com divisórias de 1 px `divider` entre os botões (como no mockup);
  - cada `ImageButton variant="bar"` mostra o ícone `ui/icone-*` (`object-contain`, altura `calc(var(--bar-h) − 12px − 1.1em)`) e, embaixo, o rótulo em texto (§5.2). No fallback `labelMode:'baked'`, a imagem completa ocupa `h-[calc(var(--bar-h)-12px)]`.
- **`Table` (raiz dos Pointer Events):** posicionada por `layout.tableRect` (§6.3): de `topY − 6` até `tabBottom`; em retrato, na largura toda; no modo `wide`, só entre os trilhos.
- **`CardLayer`:** `position: fixed; inset: 0; pointer-events: none`, para as cartas em voo poderem sair da área da mesa. É irmã da `Table` (§5.6).

---

## 7. Etapas de desenvolvimento

### 7.0 Visão geral

| Etapa | Título | Depende de | Estimativa | Marco |
|---|---|---|---|---|
| 0 | Setup do repositório e pipeline de assets | — | M | MVP |
| 1 | Motor de regras + testes | 0 | G | MVP |
| 2 | Stores Zustand, histórico, relógio e persistência | 1 | M | MVP |
| 3 | Layout e renderização estática da mesa | 0, 2 | M | MVP |
| 4 | Interações (clique, arraste, seleção, duplo clique, clique inteligente, teclado) | 3 | G | MVP |
| 5 | Animações das cartas com `motion` | 4 | G | MVP |
| 6 | HUD, barra inferior, telas e folhas | 3 (e 5 para as transições) | G | MVP |
| 7 | Dica, desfazer, auto-jogar, auto-completar, vitória e bloqueio | 1, 5, 6 | G | MVP |
| 8 | Som (Howler) e háptico | 5, 7 | M | MVP |
| 9 | Partículas, mascote e celebração (Lottie e Pixi opcionais) | 7, 8 | M (+M opcional) | MVP (sem os opcionais) |
| 10 | Diário: desafio diário, partidas vencíveis, estatísticas, clima | 7 | G | v1.1 |
| 11 | PWA | 6 (ideal: depois da 9) | P | MVP |
| 12 | Capacitor e APK Android | 11 | M | MVP |
| 13 | QA, desempenho, acessibilidade e release | todas | M | MVP (e a cada versão) |

**Estimativa relativa:** P = pequena, M = média, G = grande. Não há datas prometidas.

**Ordem recomendada:** 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 11 → 12 → 13 → (v1.1) 10.

**Validação antecipada no aparelho:** ao fim da Etapa 5, rode `npm run dev` e abra no Chrome do Android pela rede local, depurando com `chrome://inspect`. Se quiser validar o WebView real ainda mais cedo, a Etapa 12 pode ser adiantada para logo depois da 5. Ela só depende de um build funcionando.

---

### Etapa 0 — Setup do repositório e pipeline de assets

**Objetivo:** ter um projeto Vite + React + TS com lint, testes e formatação funcionando e toda a arte de `assets/` convertida em WebP otimizado com um manifesto tipado. As correções de arte entram quando existirem em `assets/correcoes/`; a do ♠ (F1) será feita pelo usuário depois, e até lá o pipeline usa os recortes com defeito.

**Andamento (2026-10-02):** o setup mínimo (Vite/React/TS, ESLint, Vitest, Tailwind) já foi feito. Falta o pipeline de imagens (`scripts/build-assets.mjs` e o que ele gera).

**Dependências:** nenhuma.

**Tarefas:**

*Repositório e pastas*
- [ ] `git init -b main`. Criar o `.gitignore` (Apêndice G).
- [ ] Preparar as pastas. A pasta `assets/` **fica onde está** (não é renomeada nem movida). Só usa `mkdir`, `mv` e `cp`; nada é apagado:
  ```bash
  cd "/home/cardoso/Área de trabalho/game-agatha"
  # obrigatório: fundo padrão e pastas novas
  cp background2.png assets/cenario/fundo_ceu_estrelas.png   # (ou art/fontes/background2.png, se já movido)
  mkdir -p assets/correcoes assets/mascote assets/audio resources scripts qa

  # opcional; o usuário pode manter os arquivos na raiz
  mkdir -p docs art/fontes
  mv "Paciência (Klondike) — Especificação de Regras e Funcionamento.pdf" exemplo-jogo.png docs/
  mv copas1.png copas2.png ouros1.png ouros2.png espadas1.png espadas2.png paus1.png paus2.png \
     fundocartas.png icons-games.png icons-games2.png background.png background2.png art/fontes/
  ```
  Se os `mv` opcionais não forem feitos, os caminhos `docs/…` e `art/fontes/…` deste plano apontam para os mesmos arquivos na raiz.

*Configuração do projeto*
- [ ] Criar `package.json` (Apêndice A, só com as dependências desta etapa) e os `tsconfig` `tsconfig.json`, `tsconfig.app.json` e `tsconfig.node.json` (Apêndice F). Nesta etapa o `tsconfig.app.json` usa só `"types": ["vite/client"]`; o `vite-plugin-pwa/client` entra na Etapa 11 (antes disso daria TS2688) e o `tsconfig.e2e.json` na Etapa 5.
- [ ] Criar `vite.config.ts` (Apêndice B, ainda **sem** o plugin de PWA), `eslint.config.js` e `.prettierrc` (`{"plugins":["prettier-plugin-tailwindcss"],"singleQuote":true,"semi":true}`).
- [ ] Criar `index.html` com `lang="pt-BR"`, `viewport-fit=cover`, `<meta name="color-scheme" content="light">` (evita o escurecimento forçado do WebView) e `<div id="root">`.
- [ ] Criar `src/main.tsx`, um `src/App.tsx` provisório (fundo + título), `src/ui/cn.ts` (`clsx` + `tailwind-merge`), `src/styles/index.css` (Apêndice D) e `src/styles/table.css`.
- [ ] Escrever no ESLint as **fronteiras de import** do §2.1, com `no-restricted-imports` por pasta, cobrindo os aliases (`@/store/*`) **e** os relativos (`../store/…`, por `regex`; Apêndice F), inclusive as linhas de `src/services/**` e `src/store/**`. Em `src/engine/**`, bloquear também `no-restricted-globals` (`window`, `document`, `performance`) e `no-restricted-properties` (`Math.random`, `Date.now`), mais `no-restricted-syntax` contra `new Date`.
- [ ] Vitest: `src/test/setup.ts` (jest-dom) e um teste fumaça.
- [ ] `README.md` com como rodar, a lista de scripts e um link para este plano.

*Correções de arte (P0)*
- [ ] **Pendente do usuário (decisão de 2026-10-02):** corrigir o ♠ (F1) criando `assets/correcoes/espadas_9.png`, `espadas_10.png`, `espadas_Q.png` e `espadas_K.png` à mão, colando o glifo da `espadas_8.png` nos bboxes do §4.1, e conferir no contact sheet. **Não bloqueia a Etapa 0 nem as seguintes:** enquanto esses arquivos não existirem, o pipeline usa os recortes atuais de `assets/cartas/` (com o glifo errado), avisa no console e termina com código 0. Quando o usuário colocar os arquivos em `assets/correcoes/`, basta rodar `npm run assets:build` de novo.
- [ ] Criar `assets/correcoes/botao_diario_sem_badge.png` (F2). Se ainda não existir, o pipeline usa a versão com o badge (`fallback`), marca `isFallback: true` no manifest, avisa no console e termina com código 0.

*Pipeline de imagens: `scripts/build-assets.mjs` (Apêndice E)*
- [ ] Cartas: recorte + máscara `rx 22` → `cards/{H,D,S,C}{1..13}.{sm,lg}.webp`. A regra `pick()` prefere o arquivo em `correcoes/` quando ele existe.
- [ ] Versos escolhidos (§4.2) → `backs/*` (o frame `cinnamoroll-boca` em sm e lg).
- [ ] Botões, HUD e clima (§4.3–4.5): `defringe({ band: 2 })` em `menu`, `personagem`, `hud/painel_*_vazio` e `clima_tempestade`; só `noise: 24` nos 5 botões da barra e nos demais climas. 1x e 2x.
- [ ] Ícones da barra (F18, recorte): `ui/icone-*` cortando cada botão da barra logo acima da pílula (`barIcons.cropBottom`), 1x e 2x.
- [ ] Fundos: WebP q80, e as cores de topo e base amostradas vão para o `manifest`.
- [ ] Gerar `src/assets/gen/manifest.ts`: imports estáticos, tipos `CardId`/`CardBackId`, `CARD_FACES`, `CARD_BACKS`, `CARD_BACK_FRAMES`, `CARD_METRICS`, `HUD_PANELS`, `UI_BUTTONS`, `UI_BAR_ICONS`, `WEATHER`, `BACKGROUNDS`, `DECO`, `MASCOT_POSES` e `preloadList(...)` (Apêndice E).
- [ ] Gerar `qa/contact-sheet-cartas.png` (13×4) e `qa/contact-sheet-ui.png`. No da UI, cada asset aparece sobre o **fundo real de uso**: `#BFE5FD` para o HUD e os botões redondos, `bar` (#F0F8FE) para os botões e ícones da barra, `ceu-50` para os climas.
- [ ] `src/assets/gen/sources.lock.json` (commitado), escrito pelo `assets:build`: SHA-256 de cada arquivo-fonte (inclusive `correcoes/`), hash do `CONFIG` e versão do sharp. A flag `--check` compara as fontes com esse lock e termina com código 1 se divergirem; funciona num clone novo, onde não há cache nem mtime. O cache local `.cache/assets.json` (mtime + tamanho) serve só de atalho para pular trabalho.
- [ ] Teste `src/assets/gen/manifest.test.ts`: as chaves de `CARD_FACES` são exatamente os 52 ids `H1…S13`.
- [ ] **Commitar** `src/assets/gen/`.

**Arquivos e componentes criados:**
- configuração: `package.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `README.md`, `index.html`;
- código: `src/main.tsx`, `src/App.tsx`, `src/ui/cn.ts`, `src/styles/index.css`, `src/styles/table.css`, `src/test/setup.ts`;
- pipeline: `scripts/build-assets.mjs`, `src/assets/gen/**`, `qa/*.png`.

**Elementos e assets usados:**
- `assets/cartas/*.png` (52);
- `assets/versos/verso_cinnamoroll_1.png`, `verso_cinnamoroll_2.png`, `verso_nuvens_1.png`;
- `assets/botoes/*.png` (7) + `correcoes/botao_diario_sem_badge.png`;
- `assets/hud/painel_*_vazio.png` (3);
- `assets/hud/clima_*.png` (7);
- `assets/cenario/fundo_ceu_estrelas.png`, `fundo_ceu_nuvens.png`;
- `assets/correcoes/espadas_{9,10,Q,K}.png` (**quando o usuário criar**; até lá valem as versões com defeito de `assets/cartas/`).

**Pacotes instalados:**
```bash
npm i react@^19.3.0 react-dom@^19.3.0 clsx@^2.1.1 tailwind-merge@^3.7.0 \
      @fontsource-variable/baloo-2@^5.3.0 @fontsource-variable/nunito@^5.3.0
npm i -D typescript@~6.0.3 vite@^8.3.2 @vitejs/plugin-react@^6.1.1 \
      @types/react@^19.3.0 @types/react-dom@^19.3.0 @types/node@^22.20.5 \
      tailwindcss@^4.3.3 @tailwindcss/vite@^4.3.3 \
      eslint@^10.11.0 @eslint/js@^10.0.1 typescript-eslint@^8.71.0 \
      eslint-plugin-react-hooks@^7.1.1 eslint-plugin-react-refresh@^0.5.7 globals@^17.13.0 \
      prettier@^3.9.9 prettier-plugin-tailwindcss@^0.8.1 \
      vitest@^5.0.3 @vitest/coverage-v8@^5.0.3 jsdom@^30.1.1 @testing-library/jest-dom@^7.0.1 \
      fast-check@^4.10.2 @fast-check/vitest@^0.5.0 \
      sharp@^0.35.5 tsx@^4.23.15
```

**Critérios de aceite:**
- [ ] `npm run dev` abre a página com o fundo e as duas fontes carregadas (conferir na aba Network: só os woff2 latin).
- [ ] `npm run typecheck`, `npm run lint` e `npm run test:run` passam.
- [ ] `npm run assets:build` gera 104 faces, 6 versos (`cinnamoroll`, `nuvens` e `cinnamoroll-boca`, em sm e lg), 16 botões, 12 ícones da barra, 6 painéis, 14 climas e 2 fundos (**160 WebP obrigatórios**) mais o `manifest.ts` e o `sources.lock.json`.
  - Termina com código 0 mesmo sem os `deco/*` (opcionais, `null` no manifest) e sem a F2 (usa o fallback, com aviso). O código 2 fica só para entradas obrigatórias.
  - O total de imagens fica ≤ 2,2 MB.
  - Uma segunda execução sem mudanças termina em < 2 s.
- [ ] **Pendente do usuário (F1):** no `qa/contact-sheet-cartas.png`, as 13 Espadas mostram ♠ nos dois cantos. Só pode ser marcado depois que o usuário criar `assets/correcoes/espadas_{9,10,Q,K}.png`; até lá `espadas_9/10/Q/K` aparecem com o glifo errado, e isso **não** reprova a Etapa 0.
- [ ] No `qa/contact-sheet-ui.png` não aparece franja visível sobre o fundo de uso de cada asset.
- [ ] `npm run assets:check` falha quando um PNG-fonte muda e o `sources.lock.json` não foi regenerado, inclusive num clone novo.
- [ ] Um `import 'react'` dentro de `src/engine/` gera erro de lint, e um `import … from '../store/gameStore'` (relativo) também.
- [ ] `npm run lint` passa sem erro "was not found by the project service" no `eslint.config.js` e nos `scripts/*.mjs`.

**Riscos e observações:**
- A correção do ♠ é manual e será feita pelo usuário depois. Um patch automático espelhado já foi testado e ficou desalinhado. Até a correção, `espadas_9/10/Q/K` saem com o glifo errado no jogo.
- O `sharp` usa binário nativo; em Linux x64 funciona.
- A pasta `assets/` continua na raiz e é a fonte do pipeline. Ela não conflita com o `@capacitor/assets` (chamado com `--assetPath resources`) e não deve ser confundida com `src/assets/` (saída gerada).

**Estimativa:** M

---

### Etapa 1 — Motor de regras + testes

**Objetivo:** a camada 1 completa para jogar uma partida: preparação, regras, ações, pontuação, tempo, desfazer, auto-jogada, auto-completar, clique inteligente, replay e serialização. Tudo puro e com cobertura alta. A dica e a análise de bloqueio ficam para a Etapa 7.

**Dependências:** Etapa 0.

**Tarefas** (nesta ordem; cada arquivo tem o seu `*.test.ts` ao lado):

*Base*
- [ ] `types.ts`: todos os tipos do domínio (§8.c).
- [ ] `cards.ts`: `SUITS = ['hearts','diamonds','clubs','spades']` (**ordem congelada**: mudar altera todas as seeds), `SUIT_LETTER`, `colorOf`, `cardId`, `parseCardId`.
- [ ] `rng.ts`: `normalizeSeed` (`n >>> 0`), `mulberry32` e `shuffle` com a **mesma sequência de chamadas a `rand()`** da spec, mais `fmix32` e `fnv1a32`. O código da spec não compila com `strict` + `noUncheckedIndexedAccess` (TS2322/TS2532), então a adaptação é mínima e fixa (conferida com `tsc` 6.0.3):
  ```ts
  [a[i], a[j]] = [a[j]!, a[i]!];                                   // shuffle: mesma troca, mesma ordem de rand()
  ```
- [ ] `config.ts`:
  - `DEFAULT_CONFIG`: virar 1, Padrão, sem tempo, reciclagens ilimitadas, F→T ligado, autoFlip ligado;
  - `PRESETS`;
  - `resolveConfig(rules: Omit<GameConfig, 'maxRecycles'>): GameConfig` **sempre** calcula `maxRecycles = scoring === 'vegas' ? (drawCount === 1 ? 0 : 2) : null` (tabela da seção 6 da spec). Não existe "quando não informado": `null` já é um valor válido (= ilimitado), e um `{...DEFAULT_CONFIG, ...regras}` deixaria o Vegas ilimitado. Um perfil `custom` futuro teria um campo explícito de sobrescrita. `timed` só vale no Padrão. Teste: `resolveConfig({...DEFAULT_CONFIG, scoring:'vegas', drawCount:3}).maxRecycles === 2`, e com `drawCount: 1` dá 0;
  - `profileKey`.
- [ ] `deck.ts`:
  - `DEAL_VERSION = 1`, `createDeck`, `deal`;
  - `newGame(seed, config, vegasBank)`, com a mesma ordem de baralho e de distribuição da spec. Adaptação para o tsconfig: `id: cardId(s, r)` (usa `SUIT_LETTER[s]` e devolve `CardId`) e `tableau[col]!.push({ ...cards[k++]!, faceUp: col === row })`. Pontuação inicial: 0 no Padrão; `(cumulativo ? bank : 0) − 52` no Vegas;
  - `restartGame`;
  - os **goldens** de `newGame(1)` e `newGame(482913)` são gerados rodando o código da spec em JS puro, **antes** da adaptação, e comparados com a versão TS.
- [ ] `piles.ts`: `STOCK`, `WASTE`, `FOUNDATIONS`, `COLUMNS`, `DROP_TARGETS`, `getPile`, `topOf`, `samePile`, `pileKey`, `firstFaceUpIndex`, `hiddenCount`, `foundationCount`, `findCard`, `withPiles`.

*Regras e ações*
- [ ] `rules.ts`:
  - `canPick`, `canPlaceOnTableau`, `canPlaceOnFoundation`, `canPlace`. `canPlaceOnTableau(col, card) = col.length === 0 ? card.rank === 13 : (top.faceUp && cor diferente && top.rank === card.rank + 1)`: com `autoFlip=false`, uma coluna com topo oculto não recebe carta e também não é "vazia" para um Rei;
  - `explainMove`, que segue a tabela da seção 5 nesta ordem: mesma pilha → destino estoque/descarte → F→F → F→T desligado → `canPick` → `cardIndex` fora do topo → `canPlace`;
  - `isLegalMove`, `findFoundationFor` (o mesmo naipe, senão a primeira vazia), `canFlip`, `stockClickAction`, `isLegalAction`.
- [ ] `scoring.ts`:
  - `SCORING` (constantes configuráveis), `moveScoreDelta` (= spec), `flipScoreDelta`, `applyScore` (piso 0 só no Padrão);
  - `applyRecyclePenalty`. **Decisão A6:** no virar 3 cobra −20 quando `recycles(antes) ≥ 2`, o que dá 3 passagens grátis;
  - `timeTicks`, `victoryBonus`.
- [ ] `clock.ts`: `tick(state, deltaMs)` (−2 a cada 10 s, com piso).
- [ ] `actions.ts`:
  - `applyMove`: auto-flip, um único delta de pontuação e os eventos `cardsMoved`, `cardFlipped`, `scoreChanged`, `foundationCompleted`;
  - `draw`: com o estoque vazio devolve `stock-empty` e **não** recicla;
  - `recycle`: motivos `stock-not-empty`, `waste-empty`, `recycle-limit`;
  - `flip`, `applyAction`, `nextFanCount`.

*Assistentes*
- [ ] `autoplay.ts`: `isSafeToAutoPlay` (= spec), `nextAutoPlayMove`, `autoPlayToFoundations`, `canAutoPlayAny`, `canAutoComplete` (= spec), `nextAutoCompleteMove`, `autoComplete`.
- [ ] `turn.ts`:
  - `playTurn`: a cascata segura entra **na mesma entrada** do histórico. A cascata **não** mexe nas cartas que a ação do jogador acabou de tirar de uma fundação (`exclude = cardIds` do `move` quando `from.type === 'foundation'`); sem isso, um F→T de carta segura voltaria na mesma jogada (−15 +10 no Padrão e +2 jogadas, sem mudança visível). Teste: F→T de um 2 com `autoPlaySafe` ligado deixa o 2 na coluna;
  - `playBatch('autoplay' | 'autocomplete')`: devolve `nothing-to-do` quando não move nenhuma carta;
  - `finalize`: vitória mais bônus → `'won'`; senão mantém `'blocked'` se o estado anterior era `'blocked'` (o bloqueio é absorvente para ações à frente, §8.a 10.2); `'playing'` nos demais casos.
- [ ] `undo.ts`: `UndoPolicy`, `canUndo` (falso depois da vitória e no Vegas com `'notVegas'`), `restoreSnapshot` (mantém o cronômetro e reaplica a penalidade de tempo já sofrida).
- [ ] `legalMoves.ts`: `getLegalMoves`, `getLegalActions`, `getValidTargets`.
- [ ] `smartClick.ts`: `findSmartDestination`. Prioridade: (1) fundação; (2) coluna não vazia, da esquerda para a direita; (3) coluna vazia, só para Rei que não esteja já no fundo da coluna.

*Integridade e persistência*
- [ ] `invariants.ts`: `validateState` (as 5 invariantes da spec, mais 4 fundações / 7 colunas, os limites de `wasteFanCount`, `recycles ≤ max` e `score ≥ 0` no Padrão) e `assertInvariants`.
- [ ] `replay.ts` e `serialize.ts`: `LogEntry`, `replay`, `SavedGame v1`, `encodeSave`, `decodeSave` (com validação).
  - **Semântica do replay:** cada `LogEntry` vira exatamente **uma** `HistoryEntry` (o lote também é uma só). Para cada entrada: `s = tick(s, at − s.elapsedMs)`; guarda `before = s`; aplica **cada** ação de `actions` com `playTurn(s, a, { autoPlaySafe: false })` (= `applyAction` + `finalize`, **nunca** a cascata, porque as jogadas automáticas já estão no log); empilha `{ before, after: s }`. Assim o replay não depende da preferência `autoPlaySafe` atual.
  - O **refazer não sobrevive** à retomada: o `SavedGame` guarda só o `log` (a pilha `past`).
- [ ] `index.ts`: barrel público.

*Testes*
- [ ] Testes por arquivo (§9.2).
- [ ] Propriedades com fast-check (§9.3).
- [ ] Goldens de `newGame(1)` e `newGame(482913)`.
- [ ] Benchmarks `*.bench.ts` em 3 estados fixos.

**Arquivos e componentes criados:** `src/engine/{types,cards,rng,config,deck,piles,rules,scoring,clock,actions,autoplay,turn,undo,legalMoves,smartClick,invariants,replay,serialize,index}.ts`, os respectivos `*.test.ts`, `src/engine/engine.bench.ts` e `src/test/fixtures.ts` (posições construídas à mão).

**Elementos e assets usados:** nenhum.

**Pacotes instalados:** nenhum. Os de teste já entraram na Etapa 0.

**Critérios de aceite:**
- [ ] Cobertura de `src/engine/**` ≥ 95% em linhas e funções e ≥ 90% em ramos (`npm run test:coverage`).
- [ ] A tabela da seção 5 inteira está em `test.each`, com os exemplos do PDF: 7♠ aceita 6♥/6♦ e recusa 6♣/5♥; 4♦ aceita só 5♦.
- [ ] Cada linha das tabelas de pontuação Padrão e Vegas tem um teste, inclusive a "peculiaridade 15 × 10" e o bônus: 30.000 ms → sem bônus; 30.500 ms → bônus de 23.333 (`floor(700000 / 30)`); 31 s → 22.580.
- [ ] A sequência do `wasteFanCount` no virar 3 (3→2→1→1→0; compra → 3; reciclagem → 0) passa.
- [ ] As propriedades "ações legais mantêm as invariantes", "o desfazer é exato" e "mesma seed + mesmas escolhas = mesmo estado" passam com 1.000 execuções.
- [ ] O lema do auto-completar, como propriedade, termina em `won` em ≤ 52 passos.
- [ ] Os goldens de `newGame` estão fixados, e mudar `SUITS`, `createDeck`, `shuffle` ou `deal` quebra o teste.
- [ ] Sem imports proibidos (lint).
- [ ] `getLegalMoves` < 20 µs no desktop (registrar o valor no README).

**Riscos e observações:**
- A6 diverge entre o texto e o código do PDF. A decisão (seguir o texto) fica fixada por teste.
- `noUncheckedIndexedAccess` obriga a tratar `tableau[i]` como possivelmente indefinido. Isso dá mais trabalho, mas pega erros.

**Estimativa:** G

---

### Etapa 2 — Stores Zustand, histórico, relógio e persistência

**Objetivo:** criar o estado da sessão em volta do motor:
- `gameStore`: `dispatch`, desfazer/refazer, lotes, relógio e barramento de eventos;
- `uiStore`, `settingsStore` e `statsStore`;
- persistência na web e no nativo por **seed + log**, com retomada por replay.

**Dependências:** Etapa 1.

**Tarefas:**

*Infraestrutura*
- [ ] `store/gameBus.ts`: emissor tipado de cerca de 20 linhas (`on`, `off`, `emit`), com os canais `'transition'` (`Transition`) e `'ui'` (`UiEvent`) (§8.c).
- [ ] `services/clock.ts` (`SessionClock`):
  - mede com `performance.now()`, não somando intervalos;
  - `start()` na 1ª ação aceita;
  - `pause(reason)` / `resume(reason)` com motivos `'background' | 'overlay' | 'blocked'`, **idempotentes** (os motivos formam um conjunto: pausar duas vezes pelo mesmo motivo não acumula, e o relógio só volta quando o conjunto fica vazio);
  - `consume()` devolve o delta desde a última leitura; `reset()` zera tudo (novo jogo e recomeçar);
  - `onSecond(cb)` dispara a cada 1 s enquanto está rodando. O `gameStore` se inscreve e chama `tick()`; o serviço não importa a store.
- [ ] `services/random.ts`: `randomSeed()` com `crypto.getRandomValues` (uint32).
- [ ] `services/lifecycle.ts`: `initLifecycle({ onHide, onShow })` escuta `visibilitychange` (e, na Etapa 12, também o `appStateChange` do Capacitor) e chama os *callbacks*; o serviço não importa stores. O `main.tsx` liga:
  - `onHide` → `gameStore.pause('background')` + `persistGame.flush()` (+ `sound.suspend()` a partir da Etapa 8);
  - `onShow` → `gameStore.resume('background')` (+ `sound.resume()` na Etapa 8) e, a partir da Etapa 6, `uiStore.open({ id: 'pause' })` se `session.started && status !== 'won'` e a `PauseOverlay` ainda não estiver aberta. Enquanto ela estiver aberta, o relógio fica parado pelo motivo `'overlay'`.

*Stores*
- [ ] `store/uiStore.ts`: `overlays`, `inputLock`, `highlight` (`{valid, hover, hint}`), `focus`, `toasts`, `quality`, mais as ações `open`, `closeTop`, `closeAll`, `setLock` e `toast` (§8.c).
- [ ] `store/gameStore.ts` (forma completa no §8.c):
  - [ ] `dispatch(action, cause)`:
    1. recusa se houver `inputLock` ou se `status === 'won'`;
    2. `isLegalAction(game, action)`; se for ilegal, vai direto ao passo 6 (o relógio **não** é consumido);
    3. `tick` com `clock.consume()`;
    4. `playTurn`;
    5. se aceito: empilha em `past`, zera `future`, incrementa `boardVersion`, emite `transition` e chama `clock.startIfIdle()`;
    6. se recusado: emite `ui:{type:'invalidMove', reason}` e não grava histórico.
  - [ ] `autoPlay()` e `autoComplete()`: `playBatch` vira **uma** entrada no histórico. O lock (`autoplay`/`autocomplete`) é ligado aqui e desligado pelo diretor em `onIdle`: o provisório da Etapa 4 libera na hora; o definitivo, da Etapa 5, ao fim da animação.
  - [ ] `undo()` e `redo()`:
    - `restoreSnapshot` com o `before`/`after` da entrada;
    - **não** disparam a cascata;
    - emitem `transition` com causa `'undo'`/`'redo'` e `events: []`, e marcam `session.usedUndo`;
    - seguem `canUndo(game, session.undoPolicy)`. A política é **congelada no início da partida** (`newGame`/`restart`: `settings.undoInVegas ? 'always' : 'notVegas'`) e é a única fonte usada pelo botão, pelo Ctrl+Z, pela `BlockedSheet` e pelo `useCanUndo`;
    - limpam `session.block` e chamam `resume('blocked')` (o `blockWatcher` reavalia; o `blockDismissed` é mantido, §8.a 10.5);
    - ficam desabilitados depois da vitória.
  - [ ] `newGame({ seed?, config?, daily? })`:
    - encerra a partida atual (o Vegas atualiza o `vegasBank`; as estatísticas entram na Etapa 7);
    - escolhe a seed (aleatória agora; listas vencíveis na Etapa 10);
    - reinicia tudo: `past = []`, `future = []`, `hintCursor = null`, `session` nova (`started`, `usedHint`, `usedUndo`, `block`, `blockDismissed`, `pausedBy`, `undoPolicy` e `vegasBankAtStart`), `clock.reset()` e `boardVersion++`;
    - liga o lock `'dealing'` e emite `transition` com causa `'deal'`; o diretor libera o lock em `onIdle` (como no `autoPlay`).
  - [ ] `restart()`: mesma seed, com o mesmo reinício do `newGame`. No Vegas cobra uma nova aposta de 52, com confirmação na UI.
  - [ ] `tick()`: atualiza o tempo e a penalidade **sem** histórico e **sem** incrementar `boardVersion`.
  - [ ] `pause(reason)` e `resume(reason)`.
- [ ] `store/settingsStore.ts`: `persist` com `version: 1`, `migrate` e `partialize`. Os campos e padrões estão no §8.f.
- [ ] `store/statsStore.ts`: `persist` com `byProfile`, `vegasBank`, `recentSeeds` e `daily` (este último preenchido na Etapa 10).
- [ ] `store/selectors.ts`: `useScore`, `useMoves`, `useElapsedSeconds` (inteiro), `useCanUndo`, `useCanRedo`, `useStockCount`, `useStatus` (seletores finos, `useShallow` em objetos).

*Persistência*
- [ ] `services/storage.ts`: `prefsStorage` (`StateStorage` assíncrono sobre `Preferences`) e `appStorage = createJSONStorage(() => Capacitor.isNativePlatform() ? prefsStorage : localStorage)`. Todas as leituras e escritas do `localStorage` ficam em `try/catch`.
- [ ] `store/persistGame.ts`:
  - assina o `gameStore` e grava `SavedGame` (seed, config, `undoPolicy`, log = `past.map(e => e.log)`, `elapsedMs`, `vegasBankAtStart`, `dailyKey`) com debounce de 500 ms; `flush()` grava de imediato e é chamado pelo `onHide` do `services/lifecycle.ts`;
  - na Etapa 12 o mesmo `onHide` passa a ser disparado também pelo `appStateChange` do Capacitor;
  - no boot: `decodeSave` → `replay` → `validateState`. Se tudo der certo, restaura com a causa `'restore'` (sem animação). Se não, descarta o save e mostra o toast "Não foi possível retomar a partida".
- [ ] `useHydrated()`: espera o `persist` das stores (`hasHydrated` / `onFinishHydration`) e a restauração da partida.

*Testes*
- [ ] Ganchos de teste: em DEV, no modo `test` e em builds com `VITE_E2E=1` (para o `offline.spec` no `vite preview`), `window.__game = { store, newGame(seed), state() }`, para o Playwright.
- [ ] Testes `store/*.test.ts`, sem React (§9.4).

**Arquivos e componentes criados:** `src/store/{gameBus,uiStore,gameStore,settingsStore,statsStore,selectors,persistGame}.ts`, `src/services/{clock,random,storage,lifecycle}.ts` e os testes.

**Elementos e assets usados:** nenhum.

**Pacotes instalados:**
```bash
npm i zustand@^5.0.15 @capacitor/core@^8.5.2 @capacitor/preferences@^8.0.1
```

**Critérios de aceite:**
- [ ] Desfazer com o tempo correndo segue A7: o cronômetro não volta e a penalidade já sofrida é mantida. Testado com relógio falso.
- [ ] Jogada + cascata segura = **1** entrada no histórico. Auto-jogar em lote também = 1 entrada.
- [ ] Jogada inválida não muda `past`, `boardVersion` nem o estado (nem `elapsedMs`/`score`: o relógio não é consumido), mesmo com o relógio falso andando.
- [ ] Uma nova ação zera `future`. O refazer recompõe o estado exato.
- [ ] Vitória → `canUndo` falso. No Vegas com `undoPolicy = 'notVegas'` → `canUndo` falso. Mudar `undoInVegas` no meio de uma partida Vegas **não** altera `canUndo`.
- [ ] Depois de `newGame` e de `restart`: `canUndo === false`, `future` vazia, `hintCursor === null`.
- [ ] Salvar, recarregar e restaurar reproduzem o mesmo `GameState` da partida ao vivo, inclusive o `score` com ticks intercalados, e a mesma pilha de desfazer. Salvar com `autoPlaySafe` ligado e restaurar com ele desligado (e o contrário) dá o mesmo estado e a mesma pilha.
- [ ] Oculto → visível → fechar a `PauseOverlay` (a partir da Etapa 6) deixa `pausedBy = []`, e o TEMPO volta a contar.
- [ ] Um save corrompido é descartado sem quebrar o boot.
- [ ] `tick()` não incrementa `boardVersion` e não emite `transition`.

**Riscos e observações:**
- No nativo a hidratação é assíncrona. O splash só some depois de `useHydrated()` (Etapa 12).
- Não guardar `Set` nos stores persistidos: use arrays.

**Estimativa:** M

---

### Etapa 3 — Layout e renderização estática da mesa

**Objetivo:** desenhar a mesa a partir do estado, de forma responsiva: fundo, slots SVG, as 52 cartas (frente e verso) e espaços reservados para o HUD e a barra. As posições ainda "pulam", sem animação. Inclui também a tela de carregamento com pré-decodificação.

**Dependências:** Etapas 0 e 2.

**Tarefas:**

*Layout (puro)*
- [ ] `layout/types.ts`: `Rect`, `Point`, `Viewport`, `Metrics`, `CardPlacement`, `TableLayout` (§8.c).
- [ ] `layout/constants.ts` (§6.2) e `layout/geometry.ts` (`contains`, `inflate`, `intersectionArea`, `center`, `union`).
- [ ] `layout/computeMetrics.ts` (§6.3), com o modo `wide` (§6.10).
- [ ] `layout/computeLayout.ts`: posições (§6.4), compressão (§6.7), `hit`, `dropZones`, `landing`, `slots`, `visualOrder`, `cardsByZDesc`, `maxColumnBottom`, `tableRect`.
- [ ] `layout/useViewport.ts`: `ResizeObserver` na raiz, sonda de safe area, `devicePixelRatio` (com `matchMedia` para detectar mudança de DPR).
- [ ] `store/layoutStore.ts` (Zustand vanilla, `{ viewport, metrics, layout }`): recalcula quando mudam o viewport, a `hand` ou o `drawCount`. Assina o `gameStore` **só** para o caso estático. Na Etapa 5 quem passa a atualizar é o diretor.

*Componentes visuais*
- [ ] `src/assets/svg/`: `SlotFundacao.tsx`, `SlotColuna.tsx`, `SlotDescarte.tsx`, `IconeReciclar.tsx`, `IconeBloqueado.tsx`, com cores por `currentColor` e variáveis CSS (§4.8).
- [ ] `game/anim/cardMotion.ts`:
  - `registry: Map<CardId, CardMotion>` com `x`, `y`, `zIndex`, `rotY`, `scale`, `tilt`, `shake`, `lift`, `shadow`, `ring`, `opacity`. **Atenção:** no `motion`, a chave de estilo `z` vira `translateZ`, não `z-index`; por isso o campo se chama `zIndex`;
  - `useCardMotion(id)`;
  - `snapAll(layout)`, que faz `.jump()` de todos os valores.
- [ ] `game/Card.tsx`, em 3 níveis:
  1. posição: `style={{ x, y, zIndex }}`;
  2. "suco": `scale`, `tilt`, `shake`, `lift`;
  3. virada: `rotY`. A perspectiva fica em CSS (`perspective: 800px` no `.card-juice`), e não em `transformPerspective`, para que cartas paradas com `rotY = 0` saiam com `transform: none`.

  Nas qualidades `high`/`medium`, as duas faces são `<img>` com `backface-visibility:hidden` dentro de `preserve-3d`. Nas qualidades `low`/`off`, o `Card` é renderizado **sem 3D** (§5.7): uma única `<img>` cujo `src` troca no meio do `scaleX`. `alt=""`, `draggable=false`. A sombra estática fica num pseudo-elemento; `shadow` e `ring` animam só a opacidade. O componente usa `memo` e só re-renderiza quando o verso ou o modo 3D/plano mudam.
- [ ] `game/CardLayer.tsx`: `ALL_CARD_IDS.map(id => <Card key={id} id={id}/>)`, **nunca desmonta**; `position:fixed; inset:0; pointer-events:none`.
- [ ] `game/PileSlots.tsx`: os 13 slots, com o estado do estoque (↻ / ⊘ / nada).
- [ ] `game/StockCounter.tsx`.
- [ ] `game/Backdrop.tsx`: `<img>` com `object-cover` e `object-position: 50% 100%`, gradiente por baixo e o **véu em degradê** do §4.6 (um `div.backdrop-veil`, Apêndice D, com `linear-gradient(...)` usando `--veil-k`; `--veil-k = settings.veil / 35`, gravada em `document.documentElement`). Não usar `bg-white/[var(--veil)]`: o Tailwind 4.3 compila isso para `color-mix(... var(--veil) ...)`, que fica inválido com um número e vira transparente.
- [ ] `game/Table.tsx`: raiz dos Pointer Events posicionada por `layout.tableRect` (no `wide`, entre os trilhos); recebe o ponteiro na Etapa 4.
- [ ] `game/GameScreen.tsx`: composição das camadas na ordem do §5.6, todas irmãs. A raiz do `GameScreen` define `--cw`, `--ch`, `--bar-h` e `--hud-h` (assinando o `layoutStore`), para que valham na `CardLayer`, que não é filha da `Table`. O HUD e a barra entram como "placeholders" na altura certa.
- [ ] `game/DebugOverlay.tsx`: com `?debug=1`, desenha `dropZones`, as faixas `hit` e a grade.

*Carregamento*
- [ ] `services/preload.ts`:
  - `preloadAll(tier, onProgress)` chama `img.decode()` em paralelo (faces do tier, verso escolhido, fundo, HUD e botões 1x/2x conforme o DPR);
  - **guarda as referências** das imagens, para o navegador não descartar a decodificação.
- [ ] `ui/screens/BootScreen.tsx`: barra de progresso, nuvem SVG balançando e texto "Arrumando as nuvens… N%". Espera fontes + `useHydrated()` + preload + as features do `motion`.
- [ ] `game/anim/motionFeatures.ts`: `export { domMax as default } from 'motion/react'`. O `domAnimation` **não** traz `drag` (só `animations` + `gestureAnimations`), e sem ele o `drag` das folhas (Etapa 6) seria ignorado sem erro.
- [ ] `App.tsx`: `<LazyMotion features={() => import('./game/anim/motionFeatures').then(m => m.default)} strict>` + `<MotionConfig reducedMotion="user">` em volta de `BootScreen` ou `GameScreen`. O carregamento assíncrono mantém o `domMax` fora do bundle inicial; medir o chunk e anotar no §1.1.
- [ ] Parâmetros de URL para desenvolvimento: `?seed=123&draw=3&hand=left&debug=1&anim=off`.

**Arquivos e componentes criados:** `src/layout/*`, `src/store/layoutStore.ts`, `src/assets/svg/{SlotFundacao,SlotColuna,SlotDescarte,IconeReciclar,IconeBloqueado}.tsx`, `src/game/{GameScreen,Table,Backdrop,PileSlots,StockCounter,CardLayer,Card,DebugOverlay}.tsx`, `src/game/anim/{cardMotion,motionFeatures}.ts`, `src/services/preload.ts`, `src/ui/screens/BootScreen.tsx`.

**Elementos e assets usados:** `cards/*.{sm,lg}.webp` (as 104), `backs/cinnamoroll.*`, `backs/nuvens.*`, `bg/ceu-estrelas.webp`, `bg/ceu-pastel.webp`, além dos SVGs `SlotFundacao`, `SlotColuna`, `SlotDescarte`, `IconeReciclar` e `IconeBloqueado`.

**Pacotes instalados:**
```bash
npm i motion@^13.5.0
npm i -D @testing-library/react@^16.3.3 @testing-library/dom@^10.4.2 \
         @testing-library/user-event@^14.6.7          # o jest-dom já entrou na Etapa 0
```

**Critérios de aceite:**
- [ ] Os snapshots de `computeMetrics` batem **exatamente** com o §6.5 para 360×640, 390×844, 412×915, 768×1024, 1366×768 e 844×390.
- [ ] Propriedade com 1.000 seeds + 200 jogadas legais aleatórias:
  - toda carta fica dentro da sua região;
  - `maxColumnBottom ≤ tabBottom`;
  - as zonas não se sobrepõem;
  - as faixas `hit` cobrem cada coluna sem buracos.
- [ ] Captura de tela em 390×844 lado a lado com o mockup: fundações à esquerda, estoque à direita, 7 colunas alinhadas à mesma grade. Com `hand=left`, fica o layout da spec.
- [ ] As 52 `Card` montam uma vez só. Mudar o estado não re-renderiza a `CardLayer` (verificar com contador de render ou React Profiler).
- [ ] Sem rolagem horizontal entre 320 e 430 px de largura.
- [ ] O tier sm/lg muda com o DPR.
- [ ] Ao entrar na mesa, nenhuma carta aparece "em branco": a decodificação terminou antes.

**Riscos e observações:**
- Em `high`/`medium`, a estrutura 3D (`preserve-3d` + 2 faces com `backface-visibility`) gera cerca de **156 camadas compostas** (52 cartas + 104 faces), não 52. Medir no `chrome://inspect` → Layers. No aparelho fraco, a qualidade `low` usa o `Card` plano (§5.7), que elimina essas camadas.
- O mascote ainda não aparece. Ele entra na Etapa 9.

**Estimativa:** M

---

### Etapa 4 — Interações (camada 2)

**Objetivo:** implementar todos os gestos da seção 7 da spec:
- clique no estoque;
- arrastar e soltar, com limiar e captura do ponteiro;
- clique-seleciona / clique-destino;
- duplo clique para a fundação;
- clique inteligente;
- flip manual;
- clique longo (prévia de destinos);
- clique direito do mouse (auto-jogar);
- teclado (setas, Enter/Espaço, Esc, Ctrl+Z, Ctrl+Y, A). A tecla H entra na Etapa 7 (a dica ainda não existe) e N/F2 na Etapa 6 (precisa do `ConfirmDialog`).

Tudo com uma máquina de estados pura e testável.

**Dependências:** Etapa 3.

**Tarefas:**

*Núcleo puro*
- [ ] `controller/types.ts`: `HitTarget`, `InputState`, `InputEvent`, `Effect`, `Ctx`, `Selection`, `LastClick` (§8.c).
- [ ] `controller/hitTest.ts` (§6.8).
- [ ] `controller/dropTarget.ts`: `dragRectOf(state, metrics)` (= `{ x: pos.x − grab.x, y: pos.y − grab.y, w: cw, h: ch }`, o retângulo da carta em `cardIndex`), `intersectionArea` e `resolveDropTarget`. Segue a spec (interseção zero = sem destino), com o desempate por `DROP_TARGETS` e a área mínima opcional `minDropOverlap` (padrão 0).
- [ ] `controller/machine.ts`:
  - `transition(state, event, ctx) → { next, effects }` com os estados `locked | idle | pressing | dragging | selected | settling | returning` (diagrama no §8.g);
  - região paralela de **foco do teclado**;
  - `resolveClick` (§8.g, item 4).
- [ ] `controller/focusGraph.ts`: setas pela `visualOrder`; ↓ e ↑ entre linhas pelo centro x mais próximo; dentro da coluna, percorre as cartas visíveis.

*Adaptadores de DOM*
- [ ] `controller/pointer.ts`, com listeners **só na raiz** da `Table`:
  - um ponteiro por vez;
  - `setPointerCapture`;
  - limiar de 5 px (spec), em todos os ponteiros; no toque, `settings.dragThresholdTouch` (5–12 px, padrão 5);
  - temporizador de clique longo (450 ms);
  - `lostpointercapture`, `pointercancel`, `blur` e `visibilitychange` viram `cancel`;
  - `contextmenu`: se o último `pointerType` for `mouse`, vira o comando `autoplay` com `preventDefault`; senão, só `preventDefault`.
- [ ] `controller/keyboard.ts`: tabela de teclas (§8.g). Fica desligado quando `uiStore.overlays.length > 0`.
- [ ] `controller/effects.ts`: executa os `Effect` chamando `gameStore.dispatch`, comandos (`undo`, `redo`, `hint`, `autoplay`, `newGame`, `pause`), o diretor e o `uiStore`. Se o `dispatch` de `settling` falhar, troca `settle` por `return`. Nesta etapa, `hint` é um no-op documentado (entra na Etapa 7) e `newGame` não é ligado ao teclado (N/F2 entram na Etapa 6, com o `ConfirmDialog`).
- [ ] `controller/useBoardController.ts`: o hook montado na `Table`, que recebe o diretor e a store **por injeção** (`useBoardController({ director, store })`), sem importar `src/game/`. Também expõe `handleBack()` para o botão voltar do Android. A cadeia é **única** (a mesma da Etapa 12):
  1. com `inputLock` → `director.skip()`;
  2. senão, cancela o arraste;
  3. senão, limpa a seleção;
  4. senão, fecha o overlay do topo;
  5. senão (mesa limpa) → `ConfirmDialog` "Sair do jogo?" → `App.exitApp()`. Nesta etapa o passo 5 é um *stub* (callback `onExitRequest` injetado), completado na Etapa 12.

*Renderização mínima para testar*
- [ ] Diretor provisório, cumprindo **todo** o contrato `AnimationDirector` (§8.c) em modo instantâneo: `lift` e `dragTo` reais (`MotionValue.set()`, `zIndex` 3000+, escala 1,06); `settle`, `returnToOrigin` e `shake` como `jump`; `isBusy() => false`; `onIdle(cb)` chama `cb` no próximo microtask; `skip()` chama `uiStore.setLock(null)`; a cada `'transition'` do `gameBus`: `snapAll(L1)` + `uiStore.setLock(null)` + evento `{ type: 'unlock' }` para a máquina. Sem isso, a máquina ficaria presa em `locked` depois da distribuição e de qualquer auto-jogar (o lock só seria desligado pelo diretor da Etapa 5).
- [ ] `game/TargetGlows.tsx` (lê `uiStore.highlight`) e `game/FocusRing.tsx` (lê `uiStore.focus`).
- [ ] CSS de toque: `.table-root { touch-action:none; user-select:none; -webkit-touch-callout:none }`, `html, body { overscroll-behavior:none }`, `body { position:fixed; inset:0 }`.

*Testes*
- [ ] `machine.test.ts` cobre todas as transições do diagrama, inclusive o duplo clique contra a seleção e o Esc.
- [ ] `hitTest.test.ts`, `dropTarget.test.ts`, `focusGraph.test.ts`.
- [ ] `Table.interaction.test.tsx` (RTL + user-event, layout sintético).

**Arquivos e componentes criados:** `src/controller/{types,hitTest,dropTarget,machine,focusGraph,pointer,keyboard,effects,useBoardController}.ts`, `src/game/{TargetGlows,FocusRing}.tsx` e os testes.

**Elementos e assets usados:** anéis e brilhos em CSS/SVG (§4.8). O `IconeBloqueado` aparece com a reciclagem esgotada (o efeito `shake` já é emitido; a tremida visível entra na Etapa 5).

**Pacotes instalados:** nenhum.

**Critérios de aceite** (todos com teste automatizado ou roteiro manual registrado):
- [ ] Um movimento de até 5 px (o limiar; no toque, o valor de `dragThresholdTouch`) é **clique**; acima disso é **arraste**. Uma carta oculta ou um bloco inválido não arrasta.
- [ ] Ao arrastar um bloco do meio da coluna, todas as cartas abaixo vão juntas. A origem é desenhada sem elas, e as que ficaram não se mexem.
- [ ] Soltar com interseção em dois destinos legais escolhe a maior área **do retângulo da primeira carta** (em `dropTarget.test.ts`, com um bloco de 5 cartas cuja caixa cruza duas zonas). Soltar fora, na própria pilha ou com Esc faz voltar.
- [ ] `pointercancel`, perda de foco e minimizar o app durante o arraste fazem voltar, sem travar o estado.
- [ ] Clique inteligente **ligado**: um toque move pela prioridade da spec ou treme. O duplo clique não é usado.
- [ ] Clique inteligente **desligado**:
  - o 1º toque seleciona;
  - um 2º toque na mesma carta em ≤ 300 ms tenta a fundação;
  - um toque em outra pilha tenta o `move` (se for inválido e a carta tocada puder ser pega, a seleção troca para ela);
  - tocar fora cancela.
- [ ] Estoque: com cartas → `draw`; vazio → `recycle`; esgotado (`recycle-limit`) → efeito `shake` do ⊘; estoque e descarte vazios → nada (sem som, sem anúncio).
- [ ] Carta oculta no topo com `autoFlip` desligado → `flip`.
- [ ] Teclado: dá para jogar uma partida inteira só com setas, Enter, Esc, Ctrl+Z e A, nos dois modos de mão.
- [ ] Depois de um novo jogo a máquina vai para `idle`; depois de auto-jogar (tecla A ou clique direito), a jogada seguinte é aceita (o diretor provisório libera o lock).
- [ ] Clique direito do mouse → auto-jogar. Toque longo no Android **não** dispara auto-jogar.
- [ ] Um segundo dedo durante o arraste é ignorado.

**Riscos e observações:**
- Sem `touch-action:none` **antes** do `pointerdown`, o Android emite `pointercancel` quando começa a rolar.
- A faixa de 22 px das cartas no meio da coluna é pequena. Por isso o clique inteligente vem ligado por padrão.

**Estimativa:** G

---

### Etapa 5 — Animações das cartas com `motion`

**Objetivo:** criar o diretor de animação:
- distribuição em linhas;
- compra no virar 1 e no virar 3, com o leque;
- voo das cartas;
- virada 3D;
- soltar (120 ms) e voltar (≈200 ms, com mola);
- "pulinho" na fundação, tremida, reciclagem;
- desfazer/refazer reverso;
- auto-jogar e auto-completar em sequência.

Precisa obedecer à regra da spec: **uma entrada nova termina a animação atual**. Inclui qualidade automática e movimento reduzido.

**Dependências:** Etapa 4.

**Tarefas:**
- [ ] `game/anim/transitions.ts`: os tokens do §5.7, com uma variante por qualidade (`low` → tween ≤ 150 ms).
- [ ] `game/anim/quality.ts`:
  - o nível inicial é `high`, ou `medium` se `hardwareConcurrency ≤ 4 || deviceMemory ≤ 3`;
  - mede o frame médio durante a 1ª distribuição e, acima de 24 ms, cai para `low` e grava a escolha;
  - a opção "Efeitos" sobrescreve o automático;
  - `prefers-reduced-motion` mais a opção do usuário levam a `off`, o fade de 80 ms.
- [ ] `game/anim/planAnimations.ts` (**puro**):
  - compara as 52 posições de `L0` e `L1` e classifica cada carta em `moved | shifted | flipped | parada`;
  - os atrasos vêm da causa: distribuição em linhas a 45 ms, compra no virar 3 a 60 ms, auto-jogar a 90 ms, auto-completar a 80 ms, desfazer com `TWEEN_UNDO`, restaurar sem animação;
  - tem testes.
- [ ] `game/anim/director.ts` (implementa `AnimationDirector`, §8.c):
  - assina `gameBus` `'transition'`:
    1. `finishAll()`;
    2. `L1 = computeLayout`;
    3. grava `L1` no `layoutStore`;
    4. executa o plano;
  - `finishAll()`: `stop()` em todos os controles, `snapAll(L1)`, `muteLandings` ligado durante o snap;
  - `skip()`, `onIdle()`, `onLand(id)`, `lift`, `dragTo`;
  - `settle`: parte da posição atual do dedo, com `TWEEN_DROP`;
  - `returnToOrigin` (`SPRING_RETURN`), `shake`, `setSelection` (MotionValue `ring` + `lift`), `highlight`;
  - `zIndex` 2000+ durante o voo; `will-change: transform` só em voo ou arraste;
  - desliga o `inputLock` em `onIdle`;
  - num resize, faz `jump`.
- [ ] Sequência de distribuição:
  - as cartas "voltam" ao estoque viradas (escalonamento de 5 ms) e são distribuídas linha a linha (`SPRING_DEAL`, 45 ms);
  - a carta do topo de cada coluna vira ao pousar;
  - `inputLock='dealing'`, e um toque pula;
  - o texto "Toque para pular" aparece aos 400 ms.
- [ ] Virada 3D com `rotY` de 180 para 0. Na qualidade `low`, flip 2D falso.
- [ ] Compra e reciclagem:
  - virar 1: desliza e vira no ar, com `scale [1, 1.08, 1]`;
  - virar 3: 3 cartas a 60 ms, e o leque anterior recolhe;
  - leque encolhendo: tween de 0,15 s;
  - reciclar: escalonamento de 6 ms a partir do topo e ↻ girando 360°.
- [ ] Pulinho na fundação (`BOUNCE`), tremida (`SHAKE`), "pop" do `StockCounter`.
- [ ] Auto-jogar e auto-completar em cadeia, com o lock. Um toque pula a animação.
- [ ] Modo de teste: `MotionGlobalConfig.skipAnimations = true` quando `?anim=off` ou no Vitest/Playwright.
- [ ] `game/FpsMeter.tsx` (`?debug=1`): média e p95 do intervalo de `requestAnimationFrame`.
- [ ] Playwright:
  - `playwright.config.ts` com o dispositivo Pixel 7 e `webServer: npm run dev` (o servidor de preview para o `offline.spec` entra na Etapa 13, §9.5);
  - `tsconfig.e2e.json` (`include: ['tests/**/*.ts']`, `lib: ['ES2023','DOM']`, `types: ['node']`), referenciado no `tsconfig.json`, e o script `typecheck` ganha `&& tsc --noEmit -p tsconfig.e2e.json` (Apêndices A e F);
  - `tests/e2e/boot.spec.ts`: boot e pular a distribuição;
  - `tests/e2e/drag.spec.ts`: seed fixa, arrastar uma carta conhecida e conferir o estado em `window.__game`.
- [ ] **Teste antecipado no celular:** `npm run dev` (com `--host`) no Chrome do Android pela rede local, mais `chrome://inspect` → Performance e Layers. Registrar o fps da distribuição e do arraste no README.

**Arquivos e componentes criados:** `src/game/anim/{transitions,quality,planAnimations,director}.ts`, `src/game/FpsMeter.tsx`, `playwright.config.ts`, `tsconfig.e2e.json`, `tests/e2e/{boot,drag}.spec.ts`.

**Elementos e assets usados:** todas as cartas e versos, `IconeReciclar`, `IconeBloqueado`, `StockCounter`.

**Pacotes instalados:**
```bash
npm i -D @playwright/test@^1.63.0 && npx playwright install chromium
```

**Critérios de aceite:**
- [ ] Teste do `finishAll`: um `dispatch` durante qualquer animação deixa **todas** as MotionValues exatamente em `L1` no mesmo frame, sem som ou confete em rajada.
- [ ] A distribuição (28 cartas) leva ≈1,3 s em `high` e um toque pula. Durante o lock, a entrada não vira jogada.
- [ ] Soltar válido assenta em ≈120 ms; inválido volta em ≈200 ms com um leve quique.
- [ ] Durante o arraste, a `CardLayer` não re-renderiza (Profiler).
- [ ] No desktop, 60 fps estáveis na distribuição e no arraste. Num Android intermediário, p95 do frame ≤ 22 ms (registrar). Abaixo disso, a qualidade cai sozinha.
- [ ] Com "movimento reduzido", não há voo nem flip 3D, só fades de 80 ms.
- [ ] Os e2e `boot.spec` e `drag.spec` passam com `npm run test:e2e` em modo headless local (não há CI remoto, §9.8).

**Riscos e observações:**
- O `<MotionConfig reducedMotion>` **não** afeta o `animate()` imperativo. É `quality()` que decide.
- Nunca use `setTimeout` para atrasos (use `delay`); senão o `finishAll` não consegue encerrar.
- O desempenho de 52 `m.div` com `rotateY` num celular de entrada não foi verificado [não verificado]. A mitigação é `will-change` pontual, `img.decode()` e a qualidade `low`.

**Estimativa:** G

---

### Etapa 6 — HUD, barra inferior, telas e folhas

**Objetivo:** construir o "chrome" do mockup:
- HUD com as 3 nuvens e números ao vivo;
- botões redondos (menu e personagem);
- barra com os 5 botões;
- todas as folhas e diálogos, com a pilha de overlays e o comportamento de pausa;
- modo `wide`.

**Dependências:** Etapa 3. As transições usam o `motion` da Etapa 5.

**Tarefas:**

*Controles e HUD*
- [ ] `ui/format.ts`:
  - `formatTime` (`mm:ss`; `h:mm:ss` a partir de 100 min);
  - `formatScore` (`Intl.NumberFormat('pt-BR')`);
  - `formatVegas` (`−$52`, `+$208`; o sinal é U+2212);
  - `formatSeed` ("Jogo nº 482913").
- [ ] `ui/controls/ImageButton.tsx`:
  - variantes `round` e `bar`;
  - `srcSet` 1x/2x vindo do `manifest.UI_BUTTONS` (redondos e fallback) e do `manifest.UI_BAR_ICONS` (barra);
  - `whileTap`;
  - `disabled` → `aria-disabled` + `grayscale opacity-45`;
  - prop `labelMode`: `'text'` (padrão na barra: ícone `ui/icone-*` + rótulo em texto, §4.3 e §5.2) ou `'baked'` (fallback: a arte completa com a pílula).
- [ ] `ui/controls/Badge.tsx`, `ui/controls/TopButtons.tsx`, `ui/controls/BottomBar.tsx` (§6.11).
- [ ] `ui/hud/HudPanel.tsx`: wrapper `@container` com `width: min(100%, calc(var(--hud-h) * aspect))` e `aspect-ratio` do painel (§6.11) + `<img class="size-full">` + valor posicionado pelos percentuais de `manifest.HUD_PANELS`.
- [ ] `ui/hud/hudValues.tsx`: `ScoreValue`, `TimerValue` (1 render por segundo, só nele) e `MovesValue`, cada um com um seletor fino.
- [ ] `ui/hud/RollingNumber.tsx`: MotionValue como filho do `m.span`, sem re-render.
- [ ] `ui/hud/HudBar.tsx`. Inclui um selo "travou" quando há bloqueio e o painel foi dispensado (Etapa 7).

*Overlays*
- [ ] `uiStore`: pilha de overlays e pausa `'overlay'` enquanto houver algum aberto. A mesa e o HUD recebem `inert`, e os atalhos ficam desligados.
- [ ] `ui/overlays/OverlayHost.tsx`: mapeia `id → componente` (com `React.lazy` nas folhas grandes) dentro de `<AnimatePresence>`.
- [ ] `ui/overlays/Sheet.tsx`: `Dialog` do Radix + `m.div` animando `y`. Fecha arrastando para baixo (`drag="y"`, offset > 120 ou velocidade > 600) e com Esc.
- [ ] `ui/overlays/Dialog.tsx`.
- [ ] `ui/primitives/Toggle.tsx` (Switch), `Segmented.tsx` (RadioGroup) e `VolumeSlider.tsx` (Slider), todos do Radix estilizados com Tailwind.
- [ ] `ui/overlays/SideMenu.tsx`: gaveta da esquerda com:
  - Continuar;
  - Nova partida…;
  - Recomeçar esta distribuição;
  - Desafio do dia (oculto até a Etapa 10);
  - Estatísticas;
  - Mandar tudo para as fundações;
  - Como jogar;
  - Personagem;
  - Definições;
  - Créditos.

  No rodapé, "Jogo nº {seed}".
- [ ] `ui/overlays/SettingsSheet.tsx`: abas **Jogo / Som / Visual / Dados** com os campos do §8.f. O bloco de "regras" mostra o aviso "Vale a partir da próxima partida".
- [ ] `ui/overlays/NewGameSheet.tsx`:
  - virar 1/3, pontuação, Vegas cumulativo;
  - "Distribuição aleatória" ou "Digitar nº do jogo";
  - botão **Começar**;
  - se houver partida em andamento, avisa que ela será perdida (no Vegas, conta como derrota).
- [ ] `ui/overlays/ConfirmDialog.tsx` (`AlertDialog`): N/F2 com partida em andamento, zerar estatísticas, zerar o saldo Vegas, recomeçar no Vegas.
- [ ] Teclas **N/F2** no `controller/keyboard.ts` → comando `newGame`: com partida em andamento (A24) abre o `ConfirmDialog`; sem partida em andamento, inicia direto.
- [ ] `ui/overlays/Toast.tsx` (Toast do Radix) + `uiStore.toast()`.
- [ ] `ui/overlays/PauseOverlay.tsx`: aberta pelo `onShow` do `services/lifecycle.ts` (Etapa 2) ao voltar do segundo plano com uma partida iniciada e não vencida; mostra "Pausado — toque para continuar" sobre um véu sólido. Ao fechar, sai o motivo `'overlay'`; o `'background'` já saiu no `onShow`.
- [ ] `ui/overlays/HowToPlaySheet.tsx`: 4–5 cartões com carrossel (`drag="x"`) e cartas em miniatura. Abre sozinha no primeiro uso (`settings.firstRunDone`). Explica que ouros (laranja) conta como vermelho.
- [ ] `ui/overlays/CustomizeSheet.tsx`:
  - verso: `cinnamoroll` ou `nuvens`, com prévia;
  - fundo: `ceuEstrelas` ou `ceuPastel` (arquivos `bg/ceu-estrelas.webp` e `bg/ceu-pastel.webp`);
  - véu de 0 a 60%;
  - mascote ligado/desligado (visível a partir da Etapa 9).
- [ ] `ui/overlays/diary/DiarySheet.tsx` + `StatsTab.tsx`: no MVP só a aba **Estatísticas** (dados preenchidos a partir da Etapa 7).

*Ligações e modo `wide`*
- [ ] Ligar os botões: menu → `SideMenu`; personagem → `CustomizeSheet`; Definições → `SettingsSheet`; Diário → `DiarySheet`; Jogar → `NewGameSheet`; Dica → (Etapa 7); Desfazer → `gameStore.undo()`.
- [ ] Modo `wide` (§6.10): trilhos laterais com o HUD empilhado e os botões em coluna, fora do `tableRect` (a `Table` não os cobre).

**Arquivos e componentes criados:** `src/ui/format.ts`, `src/ui/controls/{ImageButton,Badge,TopButtons,BottomBar}.tsx`, `src/ui/hud/{HudBar,HudPanel,hudValues,RollingNumber}.tsx`, `src/ui/primitives/{Toggle,Segmented,VolumeSlider}.tsx`, `src/ui/overlays/{OverlayHost,Sheet,Dialog,SideMenu,SettingsSheet,NewGameSheet,ConfirmDialog,Toast,PauseOverlay,HowToPlaySheet,CustomizeSheet}.tsx`, `src/ui/overlays/diary/{DiarySheet,StatsTab}.tsx`.

**Elementos e assets usados:**
- `ui/botao-menu`, `ui/botao-personagem` (redondos);
- barra: `ui/icone-definicoes`, `ui/icone-diario-sem-badge` (ou `ui/icone-diario` como fallback), `ui/icone-jogar`, `ui/icone-dica`, `ui/icone-desfazer` + rótulos em texto; `ui/botao-*` completos só no `labelMode:'baked'`;
- `hud/painel-pontos`, `hud/painel-tempo`, `hud/painel-jogadas`;
- `backs/*` e `bg/*` (prévias na `CustomizeSheet`);
- `cards/*.sm` (miniaturas na `HowToPlaySheet`).

**Pacotes instalados:**
```bash
npm i radix-ui@^1.6.7
```

**Critérios de aceite:**
- [ ] Em 390×844, o HUD e a barra coincidem com o mockup:
  - 3 nuvens entre os botões redondos, todas com a altura do HUD;
  - 5 botões na barra com divisórias, ícone + rótulo em texto (sem pílula dentro da barra);
  - números centrados nas nuvens, conferidos contra `painel_*.png` (os que têm o número desenhado).
- [ ] Em 1366×768 (`wide`), cada botão dos trilhos responde ao clique (e2e no `settings.spec`).
- [ ] O tempo atualiza 1×/s sem re-renderizar o resto (Profiler).
- [ ] Pontos e jogadas rolam ao mudar.
- [ ] O Vegas mostra `−$52`; "sem pontuação" mostra `—`.
- [ ] Toda folha:
  - abre e fecha com animação;
  - fecha com Esc e arrastando (o botão voltar é critério da Etapa 12);
  - prende o foco e o devolve ao fechar;
  - pausa o cronômetro.
- [ ] Mudar uma regra nas Definições não altera a partida atual e vale na próxima. Preferências como a mão e o clique inteligente valem na hora.
- [ ] N/F2 com partida em andamento pede confirmação; sem partida em andamento, inicia direto.
- [ ] O Desfazer fica desabilitado (visual + `aria-disabled`) com histórico vazio, após a vitória e no Vegas sem desfazer.
- [ ] Todos os botões têm `aria-label` em pt-BR e área de toque ≥ 48 dp.

**Riscos e observações:**
- Os rótulos desenhados nos PNGs ficariam com a versal de ≈7 px (≈5,7 px em 360×640), dentro de uma pílula própria, o que não bate com o mockup. Por isso a barra usa `labelMode:'text'` (ícone recortado + texto real, F18 recorte). O recorte corta as estrelinhas que encostam na pílula; a repintura fica para a v1.2.
- `inert` exige Chromium 102+, coberto pelo `minWebViewVersion` 111.

**Estimativa:** G

---

### Etapa 7 — Dica, desfazer, auto-jogar, auto-completar, vitória e bloqueio

**Objetivo:** completar os assistentes da seção 9 da spec, no motor e na interface:
- dica com ciclo;
- desfazer e refazer na interface;
- auto-jogar em lote;
- auto-completar com o botão "Concluir";
- tela de vitória básica;
- **seção 10**: análise de bloqueio provado e a folha "travou";
- registro das estatísticas.

**Dependências:** Etapas 1, 5 e 6.

**Tarefas:**

*Motor*
- [ ] `engine/hints.ts`:
  - `classifyMove`, `isUselessMove` (as jogadas inúteis listadas na spec), `isReverseOf`;
  - `getHints(state, { lastMove })` com as prioridades P0–P11 (§8.g; a P11 é o *fallback* "comprar/reciclar" da spec);
  - `nextHintCursor(prev, boardVersion, total)`.
- [ ] `engine/status.ts` (§8.a):
  - `isWon`, `reachableWasteTops`, `canonicalKey`, `isProgressMove`, `hasProgress`;
  - `relevantFoundationCards`, `closureSearch`;
  - `analyzeBlocked(state, { a: 3000, b: 20000 })`, `blockKind`, `checkStatus`.
- [ ] Testes:
  - `hints.test.ts`: uma posição construída à mão por prioridade; filtros de jogadas inúteis; anti-reversão; ciclo do cursor; um estado com veredito `unknown` e estoque não vazio dá a dica `stock` (P11);
  - `status.test.ts`: `reachableWasteTops` contra força bruta (propriedade); casos `dead`, `stuck`, "não bloqueado só via F→T"; `unknown` nunca vira `blocked`;
  - suíte `slow` de correção: para cada veredito `blocked` gerado por um agente aleatório, uma busca exaustiva limitada não encontra progresso.
- [ ] Benchmark do pior caso de `analyzeBlocked`. Se passar de 8 ms no aparelho, mover para Worker (`fx/blockAnalysis.worker.ts`). O motor é puro, então o mesmo código roda lá.

*Store e serviços*
- [ ] `fx/blockWatcher.ts` (assina o `gameBus`):
  - agenda depois de `director.onIdle()` + 400 ms, via `requestIdleCallback` (com fallback para `setTimeout`);
  - se `boardVersion` mudou nesse meio-tempo, descarta o resultado;
  - **monotonicidade:** depois de qualquer ação à frente (`draw`, `recycle` ou jogada), um veredito `blocked` continua `blocked` sem nova busca (§8.a 10.5); o `blockKind(s)`, que é barato, é **sempre** recalculado (um `stuck` vira `dead` quando acabam as reciclagens);
  - veredito `not-blocked` → `markBlocked(null, v)`; `unknown` → nada;
  - nunca roda durante o arraste nem com `won`.
- [ ] `gameStore.markBlocked(kind | null, version)` (ciclo de vida completo no §8.a 10.5):
  - `kind !== null` e `session.block === null` (**transição** para bloqueado): seta `game.status = 'blocked'` (sem histórico) e `session.block`, chama `pause('blocked')`, emite `ui:{type:'blocked', kind}` e, se `!session.blockDismissed`, abre a `BlockedSheet` (som `blocked`, háptico `warning`);
  - `kind !== null` e já bloqueado: só atualiza `kind` e `version` (nada de folha, som ou háptico);
  - `kind === null`: limpa `session.block`, `session.blockDismissed` e o status `'blocked'`, e chama `resume('blocked')`.
- [ ] `gameStore.hint()`:
  - avança o cursor;
  - grava `uiStore.highlight.hint` por 1,5 s;
  - marca `session.usedHint`;
  - emite `ui:{type:'hintShown'}`;
  - lista vazia → toast "Sem jogadas disponíveis" (texto da spec) quando o veredito é `blocked` ou `getLegalActions(s)` está vazio (e, se estiver bloqueado, abre a `BlockedSheet`); senão, "Sem jogadas úteis".
- [ ] `gameStore.undoUntilPlayable()`: se `!canUndo(game, session.undoPolicy)`, devolve 0 sem mexer em nada. Senão, desfaz em sequência até `analyzeBlocked ≠ blocked` ou até `past.length === 0`. O resultado é **uma** transição animada só (causa `'undo'`). Se a distribuição inicial já estiver bloqueada, a folha fica só com **Recomeçar**, **Novo jogo** e **Continuar olhando**.
- [ ] Auto-completar:
  - depois de cada transição, se `canAutoComplete` e `status === 'playing'`, mostra o `AutoCompleteChip` (modo `'button'`) ou chama `autoComplete()` (modo `'auto'`);
  - o estado final já sai `won`, e a animação roda a 80 ms por carta.
- [ ] `statsStore.recordResult(...)`:
  - vitória → `won`;
  - "novo jogo" ou "recomeçar" com `moveCount > 0` e sem vitória → `lost`;
  - sair de uma partida travada → `lost`;
  - atualiza sequência atual e máxima, melhor tempo e melhor pontuação **por perfil**, tempo total e `vegasBank` (cumulativo);
  - partidas com `moveCount = 0` não contam.

*Interface*
- [ ] `src/assets/svg/SetaDica.tsx` + `game/HintArrow.tsx` (seta curva com `pathLength`). O anel `heart` na origem é feito pelo diretor (`highlight`).
- [ ] Botão Dica e tecla H → `hint()`. Dica de comprar faz o estoque pulsar.
- [ ] `ui/controls/AutoCompleteChip.tsx` ("Concluir"), que entra com mola.
- [ ] `ui/controls/WeatherIcon.tsx` (§4.5): componente comum, usado já no MVP pela `BlockedSheet` e pelo selo "travou" do `HudBar`.
- [ ] `ui/overlays/VictoryOverlay.tsx` (básica):
  - "Você venceu!" sobre uma nuvem (estrutura do F21, com espaço reservado para o mascote, que entra na Etapa 9);
  - pontos (com o bônus destacado), tempo, jogadas e "Jogo nº";
  - selo "Novo recorde!";
  - botões **Jogar de novo** e **Ver mesa**.

  A celebração entra na Etapa 9.
- [ ] `ui/overlays/BlockedSheet.tsx`:
  - ícone `weather/tempestade` (via `WeatherIcon`);
  - título por tipo: `dead` → "Acabaram as jogadas"; `stuck` → "Ih, travou! Nenhuma carta nova pode ser liberada";
  - botões: **Desfazer** (se `canUndo`), **Voltar até dar para jogar** (se `canUndo`), **Recomeçar esta distribuição** (no Vegas avisa da nova aposta de 52; no diário conta uma tentativa), **Novo jogo** e **Continuar olhando** (fecha a folha, marca `session.blockDismissed` e deixa o selo "travou" no HUD).
- [ ] `StatsTab` passa a mostrar os dados reais.
- [ ] O item "Mandar tudo para as fundações" da `SideMenu` e a tecla A chamam `autoPlay()`.
- [ ] e2e:
  - `tests/e2e/undo-hint.spec.ts`;
  - `tests/e2e/win.spec.ts`: carrega uma posição quase vencida com `window.__game.load(fixture)`, toca em "Concluir" e espera a `VictoryOverlay`.

**Arquivos e componentes criados:** `src/engine/{hints,status}.ts` (+ testes e bench), `src/fx/blockWatcher.ts` (+ `src/fx/blockAnalysis.worker.ts`, opcional), `src/assets/svg/SetaDica.tsx`, `src/game/HintArrow.tsx`, `src/ui/controls/{AutoCompleteChip,WeatherIcon}.tsx`, `src/ui/overlays/{VictoryOverlay,BlockedSheet}.tsx`, e as extensões em `gameStore` e `statsStore`.

**Elementos e assets usados:** `ui/icone-dica`, `ui/icone-desfazer`, `weather/tempestade` (na `BlockedSheet` e, em 1x, no selo "travou" do `HudBar`), selo "Novo recorde!", véu de bloqueio, `SetaDica` e os anéis (§4.8).

**Pacotes instalados:** nenhum.

**Critérios de aceite:**
- [ ] Dica:
  - apertar várias vezes percorre a lista e volta ao início;
  - depois de uma jogada, a lista recomeça;
  - nunca sugere jogada inútil nem desfazer a anterior;
  - sem prioridade P0–P10 e com o estoque clicável (veredito ≠ `blocked`), sugere comprar ou reciclar (P11);
  - "Sem jogadas disponíveis" só com veredito `blocked` ou sem nenhuma ação legal; nos outros casos de lista vazia, "Sem jogadas úteis".
- [ ] Auto-jogar move todas as cartas possíveis, uma de cada vez, e **um** Desfazer reverte o lote inteiro.
- [ ] Auto-completar aparece exatamente quando o estoque e o descarte estão vazios e tudo está virado para cima. Anima a 80 ms por carta com a entrada bloqueada, e um toque pula até o fim.
- [ ] Vitória:
  - o cronômetro para;
  - Desfazer e Refazer ficam desabilitados;
  - o bônus só existe com Padrão + cronometrado + mais de 30 s;
  - as estatísticas são gravadas uma vez só.
- [ ] Bloqueio:
  - os 3 casos construídos (`dead`, `stuck`, "liberado só via F→T") dão o veredito correto;
  - a folha **nunca** aparece quando o veredito é `unknown`;
  - com a folha dispensada ("Continuar olhando"), clicar no estoque ou fazer uma jogada neutra **não** reabre a `BlockedSheet` nem toca o som de novo; o selo "travou" continua; um `stuck` que vira `dead` só troca o título/selo;
  - enquanto houver bloqueio, o cronômetro fica parado (motivo `'blocked'`), com ou sem a folha aberta;
  - desfazer depois de travar volta a `playing` (e o watcher reavalia);
  - no Vegas com `undoPolicy = 'notVegas'`, `undoUntilPlayable() === 0` e o estado não muda; "Desfazer" e "Voltar até dar para jogar" não aparecem.
- [ ] `analyzeBlocked`: p99 abaixo de 10 ms e pior caso abaixo de 150 ms no desktop (o protótipo mediu 130 ms no pior caso). Se o aparelho medir mais de 8 ms, entra o Worker.

**Riscos e observações:**
- A correção do bloqueio está demonstrada no protótipo (237 vereditos, 0 contraexemplos). Mesmo assim, manter a suíte `slow` rodando à noite.
- O "Voltar até dar para jogar" pode desfazer muitas jogadas. A folha mostra quantas antes de confirmar.
- Os `deco/*` só existem a partir da Etapa 9: até lá a `VictoryOverlay` mostra a nuvem e o texto, sem mascote.

**Estimativa:** G

---

### Etapa 8 — Som (Howler) e háptico

**Objetivo:** criar o pipeline de áudio (sprite de efeitos + música), o `SoundManager`, os volumes separados, o háptico e o **roteador de efeitos**. O roteador é a tabela única de evento → som / vibração / anúncio, sincronizada com o pouso das cartas.

**Dependências:** Etapas 5 e 7.

**Tarefas:**

*Arquivos de áudio*
- [ ] Escolher e baixar os efeitos (F6 e F7) e a música (F8). Salvar como `assets/audio/<id>.wav`, com os ids do §8.e, e registrar a fonte e a licença de cada arquivo em `assets/audio/LICENCAS.md`.
- [ ] Instalar o ffmpeg: `sudo apt install ffmpeg`.
- [ ] `scripts/build-audio.mjs` (gera tudo em `src/assets/gen/audio/`):
  - **efeitos:** apara o silêncio, converte para mono 48 kHz, normaliza o pico em −3 dBFS e concatena com 100 ms de silêncio entre os sons. Saída: `sfx.webm` (Opus, 96 kbps), `sfx.mp3` (128 kbps) e `sfx.json` (`{ id: [inícioMs, duraçãoMs] }`);
  - **música:** `musica-ceu.webm` (Opus, 96 kbps) e `musica-ceu.mp3`, com no máximo 1,5 MB cada.

*Serviços*
- [ ] `services/audio/sprite.ts`: importa `sfx.json` e as URLs (`?url`, com hash); define o tipo `SfxName`.
- [ ] `services/audio/SoundManager.ts` (singleton, fora do React):
  - `init()`: um `Howl` com sprite, em Web Audio;
  - `play(name, {rate, vol})` com intervalo mínimo por som (`MIN_GAP`, §8.e);
  - `foundation(rank)`: `rate = 1 + (rank − 1)·0,25/12`;
  - `deal()` com volume 0,4;
  - variação aleatória de `rate` entre 0,95 e 1,05 no `flip` e no `place`;
  - música: `Howl` com `html5:true` e `loop:true`, `playMusic()` com fade de 800 ms, `duck(ms)`;
  - `setVolume('sfx' | 'music', v)`, `setMuted`;
  - `suspend()`: guarda `wasPlaying`, `this.music?.pause()` e `Howler.ctx?.suspend()`. Pausar só o contexto não basta: a música toca num `<audio>` (`html5:true`), que o `ctx.suspend()` não para, e a WebView do Capacitor continua rodando em segundo plano;
  - `resume()`: `Howler.ctx?.resume()` e, se `musicOn && !muted && wasPlaying`, `this.music?.play()`.
- [ ] **Desbloqueio:** manter o `Howler.autoUnlock`. A música só começa depois do primeiro gesto do usuário (primeiro toque na mesa ou "Começar").
- [ ] Sincronizar com o `settingsStore` via `subscribe` (`sfxVolume`, `musicVolume`, `muted`, `musicOn`). A assinatura fica em `fx/effectsRouter.ts`, e o `SoundManager` não importa stores.
- [ ] Ciclo de vida: ligar `sound.suspend()` ao `onHide` e `sound.resume()` ao `onShow` do `services/lifecycle.ts` (Etapa 2). O `appStateChange` do Capacitor dispara os mesmos *callbacks* na Etapa 12.
- [ ] `services/haptics.ts`: `light`, `medium`, `select`, `success`, `warning`, atrás de `settings.haptics` e com intervalo mínimo de 40 ms. Os métodos do plugin são `async` e, na web, rejeitam (`unavailable`) sem `navigator.vibrate`; um `try/catch` sem `await` não pega isso. Por isso todos passam por um *wrapper*:
  ```ts
  const run = (p: () => Promise<void>) => { if (!Capacitor.isNativePlatform() || !enabled) return; void p().catch(() => {}); };
  export const select = () => run(async () => {        // selectionChanged sozinho não vibra (Android e web)
    await Haptics.selectionStart(); await Haptics.selectionChanged(); await Haptics.selectionEnd();
  });
  ```

*Roteador de efeitos e acessibilidade*
- [ ] `fx/effectsRouter.ts`:
  - assina `gameBus` (`'transition'` e `'ui'`) e aplica a tabela do §8.d;
  - `landing(cardId, fn)` executa `fn` via `director.onLand`;
  - com `muteLandings` ligado (houve `finishAll`), toca um único som de resumo;
  - define o humor do mascote (`uiStore.mascotMood`; o mascote entra na Etapa 9).
- [ ] `ui/a11y/describe.ts`: textos em pt-BR ("7 de copas para a coluna 3. Mais 5 pontos.", "Carta revelada: Dama de espadas.", "Comprou 3 cartas, topo 9 de ouros.", "Jogada inválida.", "Você venceu! 1.234 pontos em 4 minutos e 32 segundos."). No auto-completar, só o resumo.
- [ ] `ui/a11y/LiveAnnouncer.tsx` (`aria-live="polite"`).
- [ ] Sons de interface: `tap` no `pointerdown` do `ImageButton` e `sheet` ao abrir um overlay.
- [ ] Aba **Som** da `SettingsSheet`: volume dos efeitos, volume da música, música ligada, mudo e vibração.

**Arquivos e componentes criados:** `scripts/build-audio.mjs`, `assets/audio/LICENCAS.md`, `src/assets/gen/audio/*`, `src/services/audio/{SoundManager,sprite}.ts`, `src/services/haptics.ts`, `src/fx/effectsRouter.ts`, `src/ui/a11y/{describe.ts,LiveAnnouncer.tsx}`.

**Elementos e assets usados:** os efeitos `deal`, `flip`, `draw`, `pick`, `place`, `foundation`, `suit`, `invalid`, `recycle`, `undo`, `hint`, `win`, `blocked`, `tap` e `sheet`, mais a música `musica_ceu` (§8.e).

**Pacotes instalados:**
```bash
npm i howler@^2.2.4 @capacitor/haptics@^8.0.2
npm i -D @types/howler@^2.2.13
sudo apt install ffmpeg        # ferramenta de sistema para scripts/build-audio.mjs
```

**Critérios de aceite:**
- [ ] `sfx.webm` ≤ 250 KB e `musica-ceu.webm` ≤ 1,5 MB.
- [ ] Na web, nenhum som toca antes do 1º gesto e não aparece erro no console. Depois do gesto, efeitos e música funcionam.
- [ ] Os volumes persistem. "Mudo" silencia tudo na hora.
- [ ] Encaixar na fundação toca a nota subindo do Ás ao Rei e vibra de leve (no Android).
- [ ] Pular o auto-completar toca um único som de resumo, não 20.
- [ ] Com o app em segundo plano, a música pausa e volta ao retomar.
- [ ] O háptico não gera erro no navegador sem `navigator.vibrate`.
- [ ] O TalkBack ou o leitor do desktop anuncia jogada, jogada inválida e vitória.

**Riscos e observações:**
- O estado inicial do `AudioContext` no WebView sem gesto não foi verificado [não verificado]. O Capacitor libera `mediaPlaybackRequiresUserGesture`, mas o gesto inicial fica garantido de qualquer forma.
- O Howler está estável, mas sem manutenção ativa desde 2023.
- Se a emenda do loop em `html5:true` for audível, trocar a música para Web Audio com um loop mono de no máximo 45 s.

**Estimativa:** M

---

### Etapa 9 — Partículas, mascote e celebração

**Objetivo:**
- corações e estrelinhas ao completar um naipe;
- chuva de confete na vitória;
- popups de pontos;
- cascata de cartas estilo Windows (Canvas 2D);
- sequência de vitória;
- mascote animado com reações.

Lottie, Pixi e rastro ficam como extras opcionais (v1.2).

**Dependências:** Etapas 7 e 8.

**Tarefas (MVP):**

*Confete e popups*
- [ ] `src/assets/svg/paths.ts` (`HEART_PATH`, `STAR_PATH`), `Coracao.tsx` e `Estrela.tsx`.
- [ ] `game/FxLayer.tsx`: `<canvas>` em tela cheia, z 80, `pointer-events:none`. O dimensionamento (inclusive o DPR) fica com o `resize:true` do canvas-confetti: **nunca** mexer em `width`/`height` desse canvas, porque com `useWorker:true` ele é transferido (`transferControlToOffscreen`) e qualquer mudança manual dá `InvalidStateError`.
- [ ] `fx/confetti.ts`:
  - carrega com `import('canvas-confetti')`, sob demanda;
  - `confetti.create(canvas, { resize:true, useWorker:true })`. Se der erro com `shapeFromPath`, o fallback monta um `<canvas>` **novo** (trocando a `key` do `FxLayer`) e só então chama `confetti.create(novoCanvas, { resize:true, useWorker:false })`; o canvas transferido não aceita mais `getContext('2d')`;
  - formas via `shapeFromPath`;
  - presets `suitBurst(suit, ponto)` e `victoryRain()` (parâmetros no §8.d);
  - `disableForReducedMotion:true`;
  - orçamento por qualidade (§8.d).
- [ ] `game/ScorePopups.tsx`: "+10", "−15", "+$5" e "+bônus" perto da pilha de destino, disparados **no pouso** da carta.
- [ ] Naipe completo: pulinho maior (`[1, 1.2, 1]`), `suitBurst` no centro da fundação com as cores do naipe, som `suit`, háptico `medium` e `mascotMood='hop'`.

*Vitória*
- [ ] `fx/VictoryCascade.tsx` (carregado com `React.lazy`):
  - Canvas 2D; as cartas saem do topo das fundações, do Rei para baixo, alternando as 4 pilhas;
  - `vx = ±(2..6)`, `vy = −rand(0..8)`, gravidade de 0,5 por frame normalizada por `dt`, quique no chão com restituição de 0,75;
  - **o canvas não é limpo entre frames**, o que gera o rastro clássico;
  - reaproveita as `<img>` já decodificadas pelo `preload`;
  - a carta real recebe `opacity 0` (MotionValue `opacity`);
  - `inputLock='cascade'`, e um toque pula;
  - roda só com `settings.victoryCascade` e qualidade `high` ou `medium`.
- [ ] `fx/victorySequence.ts`: quando chega `gameWon` e a última carta pousa:
  1. pausa de 300 ms;
  2. `victoryRain()`, som `win`, `duck` da música (50% por 3 s) e háptico `success`;
  3. cascata (opcional);
  4. `VictoryOverlay`, com os números rolando.

  Um toque pula direto para a `VictoryOverlay`.

*Mascote*
- [ ] `game/MascotLayer.tsx`:
  - Cinnamoroll com coração embaixo à esquerda; arco-íris com ursinho embaixo à direita;
  - atrás das cartas, `pointer-events:none`;
  - fica com 40% de opacidade quando `layout.maxColumnBottom` passa do topo do mascote;
  - some com `settings.showMascot=false`.
- [ ] `ui/mascot/MascotSprite.tsx`, com humores vindos de `uiStore.mascotMood`:

  | Humor | Animação |
  |---|---|
  | `idle` | Respira (`scale [1, 1.03, 1]`, 3 s) e flutua (`y ±4`, 4 s) |
  | `hop` | `y` mais `scaleY [1, .9, 1.05, 1]` |
  | `cheer` | Pulinhos e `rotate` |
  | `sad` | Inclina −6° e desce 6 px |
  | `think` | Inclinação mais um balão "Hmm…" quando a dica não tem jogada |
  | `sleep` | Depois de 45 s sem entrada |

  Se a pose específica (F10) não existir, usa o PNG base só com as transformações.
- [ ] Arte provisória do mascote: recortar de `docs/exemplo-jogo.png` com máscara suave para `assets/mascote/cinnamoroll_coracao.png` e `arco_iris_urso.png` (marcados como **provisório**) até chegar a arte F9. As entradas `deco` do `build-assets.mjs` já existem como opcionais (Apêndice E); com os arquivos presentes, ele passa a gerar `deco/*.webp` e o `DECO` do manifest deixa de ser `null`.
- [ ] `VictoryOverlay` (F21): mascote comemorando **dentro** da overlay (`deco/cinnamoroll-coracao` provisório com o humor `cheer`, ou a pose F10 quando existir) + `Estrela`/`Coracao` SVG. O `MascotLayer` (z 10) fica sob o scrim e não serve para isso.
- [ ] Opção "mascote" visível na `CustomizeSheet`.

**Tarefas opcionais (v1.2):**
- [ ] `ui/mascot/MascotLottie.tsx` com `LottieLight` (sob demanda). Os segmentos por humor vêm de marcadores no JSON (`playSegments`). JSON em `src/assets/lottie/` (F12).
- [ ] `fx/PixiOverlay.tsx` (sob demanda; `pixi.js` + `@pixi/react` com `extend({ Container, Sprite })`): brilho e bloom na vitória, só com "Efeitos: Completo".
- [ ] `fx/DragTrail.tsx`: Canvas 2D com até 40 pontinhos que desbotam (`destination-out` 0,15 por frame), só na qualidade `high`.
- [ ] `Backdrop` com `sparkles`: 6–10 corações e estrelas SVG flutuando. Desligado em `low`.

**Arquivos e componentes criados:** `src/assets/svg/{paths.ts,Coracao.tsx,Estrela.tsx}`, `src/game/{FxLayer,ScorePopups,MascotLayer}.tsx`, `src/fx/{confetti.ts,victorySequence.ts,VictoryCascade.tsx}`, `src/ui/mascot/MascotSprite.tsx`. Opcionais: `src/ui/mascot/MascotLottie.tsx`, `src/fx/{PixiOverlay,DragTrail}.tsx`.

**Elementos e assets usados:**
- `assets/mascote/cinnamoroll_coracao.png` e `arco_iris_urso.png` (provisórios → F9) → `deco/*`;
- `deco/cinnamoroll-coracao` também na `VictoryOverlay` (F21);
- poses F10 (se existirem) → `deco/mascote-*` (`MASCOT_POSES`);
- adesivo de estrela estático e balão "Hmm…" (§4.8);
- `cards/*.sm` (na cascata);
- `weather/sol` / `weather/parcial` (na `VictoryOverlay`, a partir da Etapa 10).

**Pacotes instalados:**
```bash
npm i canvas-confetti@^1.9.4
npm i -D @types/canvas-confetti@^1.9.0
# opcionais (v1.2), só se aprovados:
npm i lottie-react@^3.1.2
npm i pixi.js@^8.22.0 @pixi/react@^8.0.5
```

**Critérios de aceite:**
- [ ] O `canvas-confetti` fica num chunk separado (aparece na saída do `vite build`) e não entra no bundle inicial.
- [ ] Completar um naipe gera a explosão no ponto da fundação certa, com as cores do naipe.
- [ ] Na vitória, a sequência inteira leva ≤ 4 s e um toque leva direto à `VictoryOverlay`.
- [ ] A cascata roda a 60 fps no desktop e é desligada automaticamente em `low`.
- [ ] Com movimento reduzido, não há partículas nem cascata (aparece um adesivo de estrela estático).
- [ ] O mascote nunca intercepta toques e fica translúcido quando uma coluna desce sobre ele.
- [ ] O bundle inicial cresce no máximo 6 KB gz nesta etapa, sem contar os opcionais.

**Riscos e observações:**
- `useWorker` com `shapeFromPath` não foi verificado em execução [não verificado]. O fallback é `useWorker:false` num canvas novo.
- A arte provisória do mascote fica borrada em DPR 3. A arte F9 é P1.
- Os personagens são da Sanrio (§10).

**Estimativa:** M (MVP) + M (opcionais)

---

### Etapa 10 — Diário: desafio diário, partidas vencíveis, estatísticas e clima

**Objetivo:**
- distribuições **garantidamente vencíveis** (lista de seeds gerada offline por um solver que usa o mesmo motor);
- **desafio diário** igual para todos no mesmo dia do calendário local;
- Diário com abas Hoje, Calendário (carimbos de clima) e Estatísticas;
- badge dinâmico no botão Diário;
- extras de Personagem.

**Dependências:** Etapa 7. Recomendado: depois da 9.

**Tarefas:**

*Solver e seeds*
- [ ] `engine/solver/compact.ts`: estado compacto (`Int8Array`, reserva representada como ciclo + ponteiro).
- [ ] `engine/solver/search.ts`: DFS com dominância (movimentos seguros para a fundação), tabela de transposição (chave canônica), macro-movimentos ordenados (§8.h) e limite de nós.
- [ ] `engine/solver/toActions.ts`: converte a solução em `Action[]` do motor real. Cada Ás vai para a 1ª fundação vazia, como o motor faz.
- [ ] `scripts/gen-seeds.ts` (`tsx`, `worker_threads`, um por núcleo):
  - para `std-d1`, `std-d3`, `vegas-d1` e `vegas-d3`, procura seeds a partir de 1 com `maxNodes = 500000`;
  - **valida cada solução com replay via `playTurn` até `won`**;
  - grava `src/data/seeds/<perfil>.json` no formato `{ v:1, deal:1, profile, maxNodes, seeds:[[seed, tamanhoSolução, nós]] }`, com meta de 5.000 por perfil;
  - gera `daily.json` com 3.650 seeds de `std-d1`, pré-embaralhadas com uma seed fixa.
- [ ] `engine/seeds.ts`: `seedListFor(config)` (o perfil `none` usa as listas `std`; uma configuração personalizada não tem lista) e `pickSeed(list, recentes, rand)` (evita as 50 seeds mais recentes).
- [ ] Carregar as listas sob demanda (`import()` de JSON, ≈30–70 KB cada).
- [ ] Opção `winnableOnly` (padrão ligado). Sem lista para a configuração → seed aleatória + toast "Esta partida pode não ter solução".

*Desafio diário*
- [ ] `engine/daily.ts`:
  - `DAILY_CONFIG` (virar 1, Padrão, cronometrado);
  - `DAILY_EPOCH_DAY` = data de lançamento;
  - `localDayNumber`, `localDateKey`;
  - `dailySeed(date, list)`.

  O motor recebe a `Date` por parâmetro e nunca lê o relógio.
- [ ] `statsStore.daily: Record<dateKey, DailyRecord>` (§8.c), com transições de status, tentativas e melhores marcas.
- [ ] `gameStore.newGame({ daily: dateKey })`:
  - usa `DAILY_CONFIG` e ignora as regras do usuário;
  - a partida diária guarda o `dailyKey` e continua valendo para o dia em que começou, mesmo que passe da meia-noite;
  - recomeçar conta uma tentativa.

*Interface*
- [ ] `ui/overlays/diary/TodayTab.tsx`: data, `WeatherIcon` do status, botão **Jogar** ou **Continuar**, melhor tempo, melhor pontuação e tentativas.
- [ ] `ui/overlays/diary/CalendarTab.tsx`: grade do mês com um `WeatherIcon` (da Etapa 7) por dia, via `weatherFor` (tabela do §4.5), sequência atual e máxima de desafios, navegação entre meses.
- [ ] `weatherFor(record, dateKey, todayKey, firstDayKey)` e a precedência entre tentativas (§4.5), com teste por linha da tabela.
- [ ] `StatsTab` completa: por perfil, % de vitórias, saldo Vegas e botão de zerar.
- [ ] `Badge` no botão Diário quando o desafio de hoje não foi concluído.
- [ ] Item "Desafio do dia" visível na `SideMenu`.
- [ ] A `VictoryOverlay` mostra o `WeatherIcon` e o toast "Desafio do dia concluído!".
- [ ] Extras de Personagem:
  - frame `backs/cinnamoroll-boca` (`CARD_BACK_FRAMES`) no topo do estoque (troca de frame a cada 4–7 s; anima a boca, não os olhos; desligado em "Mínimo");
  - prévia animada na `CustomizeSheet`.

*Testes*
- [ ] Teste de CI: golden de `DEAL_VERSION` + replay de 20 soluções de cada lista.
- [ ] `daily.test.ts`: a mesma data dá a mesma seed; a troca para o horário de verão não pula nem repete dia.

**Arquivos e componentes criados:** `src/engine/solver/{compact,search,toActions}.ts`, `src/engine/{seeds,daily}.ts`, `scripts/gen-seeds.ts`, `src/data/seeds/{std-d1,std-d3,vegas-d1,vegas-d3,daily}.json`, `src/ui/overlays/diary/{TodayTab,CalendarTab}.tsx`.

**Elementos e assets usados:**
- `weather/sol`, `weather/parcial`, `weather/nublado`, `weather/chuva`, `weather/tempestade`, `weather/neve`, `weather/noite` (via `WeatherIcon`);
- `ui/icone-diario-sem-badge` + `Badge` (só se a F2 não estiver em fallback);
- `backs/cinnamoroll-boca`;
- `ui/botao-personagem`.

**Pacotes instalados:** nenhum (o `tsx` já está instalado).

**Critérios de aceite:**
- [ ] 5.000 seeds por perfil, todas validadas por replay. O script grava um relatório de quantas foram resolvidas, impossíveis ou bateram no limite.
- [ ] Com `winnableOnly`, nenhuma partida nova repete uma das 50 últimas.
- [ ] O diário dá a mesma partida para qualquer aparelho na mesma data local.
- [ ] O badge aparece até o desafio de hoje ser vencido.
- [ ] O calendário mostra o clima certo para cada um dos 7 estados, segundo a tabela `weatherFor` do §4.5; dias anteriores ao primeiro uso ficam sem ícone (instalar no dia 20 não pinta 19 flocos).
- [ ] Mudar `SUITS`, `createDeck`, `shuffle` ou `deal` quebra o CI antes de quebrar o diário.

**Riscos e observações:**
- As podas do solver podem gerar falsos "impossíveis". Para gerar a lista isso é aceitável: a seed só é descartada.
- "Vencível" quer dizer vencível com informação completa, o que não garante a vitória de quem joga.

**Estimativa:** G

---

### Etapa 11 — PWA

**Objetivo:** tornar o jogo instalável e jogável offline pelo navegador (Chrome do Android e desktop), com aviso de nova versão. O plugin fica **desligado** no build nativo.

**Dependências:** Etapa 6. Ideal: depois da 9, para o precache já incluir tudo.

**Tarefas:**
- [ ] Adicionar o `VitePWA` ao `vite.config.ts` (Apêndice B):
  - `disable: mode === 'native'`, `injectRegister: null`, `registerType: 'prompt'`;
  - manifest em pt-BR, `display: 'standalone'`, `orientation: 'portrait'`, cores `#BFE5FD` / `#70BFFD`;
  - `workbox.globPatterns` **sem** `.mp3`, com `.mp3` em `runtimeCaching` CacheFirst;
  - `workbox.globIgnores: ['**/pwa-icon.png', '**/musica-ceu*.webm']`: a música (≤ 1,5 MB) sai do precache e vai para um `runtimeCaching` CacheFirst próprio (`audio-music`). Sem isso, a soma dos orçamentos (imagens ≤ 2,2 MB, música ≤ 1,5 MB, sfx ≤ 250 KB, JS cru ≈0,5–0,7 MB, fontes ≈72 KB) passa dos 4 MB. Opcional: deixar só o tier `sm` das cartas no precache e o `lg` em runtime cache;
  - `maximumFileSizeToCacheInBytes: 3 MiB`, `navigateFallback`, `cleanupOutdatedCaches`.
- [ ] `tsconfig.app.json`: `"types": [..., "vite-plugin-pwa/client"]`.
- [ ] `services/pwa.ts` (`registerPwa({ onNeedRefresh })`, ligado no `main.tsx`):
  - registra o SW só se `!Capacitor.isNativePlatform() && 'serviceWorker' in navigator`, via `import('virtual:pwa-register')`;
  - `onNeedRefresh` → toast "Nova versão disponível · Atualizar".
- [ ] Ícones:
  1. compor o `resources/icon-only.png` (F4, 1024 px; é a fonte de verdade, usada também na Etapa 12);
  2. criar `pwa-assets.config.ts` com o `minimal2023Preset`, sobrescrevendo `maskable` e `apple` com `resizeOptions: { background: '#BFE5FD' }` e um `padding` compatível com a arte (0 se a fonte já tiver margem segura). Por padrão o preset põe padding 0,3 e fundo **branco** nesses dois (conferido no pacote), o que daria uma moldura branca em volta do ícone azul-céu;
  3. `npm run icons:pwa`: copia a fonte para `public/pwa-icon.png`, roda `npx @vite-pwa/assets-generator@2.0.0 public/pwa-icon.png` (sem `--preset`: o preset vem do `pwa-assets.config.ts`; o nome `minimal-2023` foi conferido no pacote) e **apaga** o `public/pwa-icon.png` no fim, para os 1024 px não irem para o `dist/`, o precache e o APK. Gera `pwa-64x64.png`, `pwa-192x192.png`, `pwa-512x512.png`, `maskable-icon-512x512.png`, `apple-touch-icon-180x180.png` e `favicon.ico`;
  4. conferir o `maskable-icon-512x512.png` no maskable.app antes de commitar;
  5. criar `public/favicon.svg` (coração, com o `HEART_PATH` de `src/assets/svg/paths.ts`).
- [ ] `index.html`: `<meta name="theme-color" content="#70BFFD">`, `apple-touch-icon` e os ícones.
- [ ] Testar offline: modo avião depois da 1ª carga, novo jogo e sons.
- [ ] Testar a instalação pelo DevTools → Application → Manifest (seção *Installability*) e pelo menu "Instalar app" do Chrome Android. O Lighthouse 12+ não tem mais a categoria PWA.
- [ ] (Opcional) Hospedagem estática **privada ou não listada**. Ver o risco de IP no §10.

**Arquivos e componentes criados:** `src/services/pwa.ts`, `pwa-assets.config.ts`, `public/pwa-*.png`, `public/maskable-icon-512x512.png`, `public/apple-touch-icon-180x180.png`, `public/favicon.svg`, e alterações em `vite.config.ts`, `tsconfig.app.json` e `index.html`.

**Elementos e assets usados:** F4 (ícone), `ceu-200`/`ceu-400` (cores do manifest).

**Pacotes instalados:**
```bash
npm i -D vite-plugin-pwa@^1.3.0 workbox-window@^7.4.1
npm run icons:pwa        # usa o pwa-assets.config.ts; apaga o public/pwa-icon.png no fim
```

**Critérios de aceite:**
- [ ] `npm run build` gera `sw.js` e `manifest.webmanifest`. `npm run build:native` **não** gera nenhum dos dois.
- [ ] O app é instalável segundo o DevTools → Application → Manifest (*Installability*) e pelo menu "Instalar app" do Chrome Android, e funciona em modo avião: abre, joga, salva e toca os efeitos em webm (a música só depois de tocada uma vez online, pelo runtime cache).
- [ ] O `maskable-icon-512x512.png` e o `apple-touch-icon` têm fundo `#BFE5FD`, sem moldura branca. O `dist/` não contém `pwa-icon.png`.
- [ ] Depois de um novo deploy, aparece o aviso de atualização e "Atualizar" recarrega na versão nova.
- [ ] Precache ≤ 4 MB (o build lista o total).

**Riscos e observações:**
- Áudio com `html5` servido pelo cache do SW pode precisar de `workbox-range-requests` [não verificado]. No APK não há SW.
- No iOS/Safari, o háptico não faz nada (falha silenciosa).

**Estimativa:** P

---

### Etapa 12 — Capacitor e APK Android

**Objetivo:** gerar o APK instalável à mão (debug e release assinado), com:
- botão voltar;
- pausa e retomada;
- splash, ícone adaptativo e áreas seguras;
- trava em retrato;
- vibração nativa.

**Dependências:** Etapa 11. Pode ser adiantada para depois da 5 para validar o WebView.

**Tarefas:**

*Ambiente e projeto Android*
- [ ] Instalar o Android Studio (traz o JBR 21) ou o OpenJDK 21, mais o SDK Platform 36, Build-Tools e platform-tools. Exportar `ANDROID_HOME` e incluir no `PATH` o platform-tools **e** o build-tools (o `cap build --signing-type apksigner` chama o `apksigner` pelo `PATH`, e ele fica em `build-tools/<versão>/`): `export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/build-tools/36.0.0"` (a versão instalada pelo SDK Manager). Conferir com `adb devices` e `apksigner --version`.
- [ ] Instalar os pacotes (abaixo).
- [ ] Criar o `capacitor.config.ts` (Apêndice C).
- [ ] **Definir o `appId` final antes do 1º `cap add`.** Sugestão: `br.com.agatha.paciencianuvens`. **Sem nomes da Sanrio.**
- [ ] `npm run build:native && npx cap add android`. Commitar `android/`, sem os builds.
- [ ] `android/app/src/main/AndroidManifest.xml`: `android:screenOrientation="portrait"` na `<activity>`. Conferir que a permissão `VIBRATE` veio do plugin de háptico.
- [ ] `android/app/src/main/res/values/styles.xml` (o `@capacitor/assets` não mexe nele; o Capacitor usa a API de splash do Android 12 em todas as versões, então `backgroundColor`/`androidScaleType`/`showSpinner` do plugin não valem na abertura):
  - criar `<color name="ceu_200">#BFE5FD</color>` em `res/values/colors.xml`;
  - em `AppTheme.NoActionBarLaunch`: `<item name="windowSplashScreenBackground">@color/ceu_200</item>` e `<item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>`;
  - em `AppTheme.NoActionBar`: parent `Theme.AppCompat.Light.NoActionBar` (o template usa `DayNight`) e `<item name="android:windowBackground">@color/ceu_200</item>`. Com WebView < 140, as faixas sob as barras do sistema mostram esse fundo (§6.9).
- [ ] **WebView antigo:** `server.errorPath: 'webview-antigo.html'` no `capacitor.config.ts` (sem ele, o Capacitor só escreve no Logcat, carrega o app, que quebra, e o splash com `launchAutoHide:false` fica preso). Criar `public/webview-antigo.html`: HTML estático em ES5, sem módulos, com o texto "Atualize o Android System WebView na Play Store" e `window.Capacitor && Capacitor.Plugins.SplashScreen && Capacitor.Plugins.SplashScreen.hide()`. No `index.html`, um `<script>` clássico inline de segurança: `setTimeout(function(){ try{ Capacitor.Plugins.SplashScreen.hide() }catch(e){} }, 8000)`. Testar com um build temporário usando `minWebViewVersion: 999`.

*Integração com a plataforma: `services/platform.ts`*

`initPlatform({ onBack, onPause, onResume, onReady })` recebe *callbacks*, que o `main.tsx` liga às stores e ao controlador. O serviço não importa stores.
- [ ] **Botão voltar** (`App.addListener('backButton')`): chama `controller.handleBack()`, com a **mesma cadeia** da Etapa 4:
  1. com `inputLock` → `director.skip()`;
  2. senão, cancela o arraste;
  3. senão, limpa a seleção;
  4. senão, fecha o overlay do topo;
  5. senão (mesa limpa): `ConfirmDialog` "Sair do jogo?" → `App.exitApp()` (completa o *stub* da Etapa 4).
- [ ] **`appStateChange`** (`App.addListener('appStateChange', ({ isActive }) => …)`): chama os mesmos `onHide`/`onShow` do `services/lifecycle.ts` (Etapa 2), que já são idempotentes:
  - inativo (`onHide`): `gameStore.pause('background')`, `persistGame.flush()` e `sound.suspend()`;
  - ativo (`onShow`): `gameStore.resume('background')`, `sound.resume()` e a `PauseOverlay`, se a partida estiver em andamento.
- [ ] **Splash:** `SplashScreen.hide({ fadeOutDuration: 200 })` quando o `BootScreen` termina (hidratação + preload).
- [ ] **Barras do sistema:** `SystemBars` com `style: 'LIGHT'` no `capacitor.config.ts` (nos tipos do core 8.5.2, `LIGHT` = conteúdo escuro sobre fundo claro; o padrão `DEFAULT` segue o modo noturno e deixaria ícones claros, quase invisíveis, sobre o céu). Conferir também os insets em CSS (§6.9).
- [ ] **Zoom de texto (obrigatório):** `TextZoom.set({ value: 1 })` no `initPlatform` nativo. O fator de fonte do sistema multiplica o tamanho calculado em qualquer unidade (inclusive `cqw`) e quebraria o HUD. Oferecer "Tamanho do texto" nas Definições só para as folhas.

*Ícone e splash*
- [ ] Criar `resources/icon-only.png`, `icon-foreground.png`, `icon-background.png` (1024) e `splash.png`, `splash-dark.png` (2732), conforme F4 e F5.
- [ ] Gerar com `npx @capacitor/assets@3.0.5 generate --android --assetPath resources --iconBackgroundColor '#BFE5FD' --splashBackgroundColor '#BFE5FD'`.

*Builds*
- [ ] **APK de debug:** `npm run android:apk` gera `android/app/build/outputs/apk/debug/app-debug.apk`. Instalar com `adb install -r`.
- [ ] **Live reload:** `npm run dev` + `npx cap run android --live-reload --host <IP-da-LAN> --port 5173` (ou `adb reverse tcp:5173 tcp:5173`).
- [ ] **Assinatura de release:**
  1. `keytool -genkeypair -v -keystore ~/chaves/paciencia-release.jks -alias paciencia -keyalg RSA -keysize 2048 -validity 10000`, **fora do repositório**;
  2. guardar a senha num gerenciador;
  3. exportar `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` e `ANDROID_KEY_PASSWORD`;
  4. `npm run android:release` (apksigner, assinaturas v2/v3);
  5. conferir com `apksigner verify --print-certs`.
- [ ] **Regra de instalação:** no aparelho da dona só entra o APK **release**, desde a primeira instalação. O debug (chave debug) e o release (o `.jks`) têm assinaturas diferentes: instalar um por cima do outro dá `INSTALL_FAILED_UPDATE_INCOMPATIBLE` e exige desinstalar, o que apaga partida, estatísticas e saldo Vegas. O debug fica para aparelhos de teste (ou configurar `signingConfigs.debug` em `android/app/build.gradle` com o mesmo keystore).
- [ ] Alinhar `versionCode` e `versionName` (em `android/app/build.gradle`) com a versão do `package.json`.
- [ ] Rodar o checklist manual no aparelho (§9.6).

**Arquivos e componentes criados:** `capacitor.config.ts`, `android/**` (inclui `res/values/styles.xml` e `colors.xml` editados), `src/services/platform.ts`, `public/webview-antigo.html`, `resources/*`.

**Elementos e assets usados:** F4 e F5 (ícone e splash), `ceu-200` (cor de fundo).

**Pacotes instalados:**
```bash
npm i @capacitor/android@^8.5.2 @capacitor/app@^8.1.1 @capacitor/splash-screen@^8.0.2 @capacitor/text-zoom@^8.0.1
npm i -D @capacitor/cli@^8.5.2
npx @capacitor/assets@3.0.5 generate --android --assetPath resources \
    --iconBackgroundColor '#BFE5FD' --splashBackgroundColor '#BFE5FD'
# opcionais (conferir com `npm view <pacote> version` antes):
npm i @capacitor-community/keep-awake@^8.0.1 @capacitor/screen-orientation@^8.0.1
```

**Critérios de aceite:**
- [ ] O APK instala e abre offline em Android 7+ (minSdk 24) com WebView ≥ 111. Com WebView antigo (testado com `minWebViewVersion: 999`), aparece a `webview-antigo.html` e o splash some.
- [ ] Splash → carregamento → mesa, sem "flash" branco (splash e `windowBackground` em `#BFE5FD`, inclusive com o sistema em modo escuro).
- [ ] O botão voltar segue a cadeia da tarefa acima, sem fechar o app por engano.
- [ ] Mandar para o segundo plano pausa o cronômetro e a música e salva a partida.
- [ ] Encerrar o app (deslizar nos recentes) e reabrir restaura a partida **com a pilha de desfazer**.
- [ ] A vibração funciona ao encaixar na fundação e é desligável.
- [ ] Em retrato: o HUD não fica sob a barra de status e a barra inferior fica acima da navegação por gestos.
- [ ] APK ≤ 12 MB. O APK de release está assinado (v2/v3).

**Riscos e observações:**
- O ambiente Android ainda não existe na máquina.
- A trava de orientação pode ser ignorada no Android 16 em telas grandes [não verificado]. O modo `wide` cobre esse caso.
- Guarde o `.jks` e as senhas: perder a chave impede atualizar o app instalado (seria preciso desinstalar).
- Trocar entre APK debug e release no mesmo aparelho também exige desinstalar (assinaturas diferentes); ver a regra de instalação acima.

**Estimativa:** M

---

### Etapa 13 — QA, desempenho, acessibilidade e release

**Objetivo:** fechar a versão com testes e2e completos, acessibilidade (teclado + TalkBack), desempenho medido em aparelho modesto, mecanismo de relato de bugs, créditos e licenças, e o procedimento de release.

**Dependências:** todas as etapas da versão.

**Tarefas:**

*Testes e2e*
- [ ] `tests/e2e/smart-tap.spec.ts`, `undo-hint.spec.ts`, `win.spec.ts`, `settings.spec.ts` (as preferências persistem depois de recarregar; as regras só valem na próxima partida) e `offline.spec.ts` (`vite preview` + contexto offline).
- [ ] **Teste "macaco"**: 500 toques e arrastes aleatórios com seed fixa. Valida que não há erro no console e que `validateState` passa a cada passo (via `window.__game`).

*Acessibilidade*
- [ ] `game/A11yPiles.tsx`: 13 botões invisíveis e focáveis sobre as pilhas, com rótulos como "Coluna 3: 4 ocultas, de 7 de copas até 5 de paus" e "Estoque, 24 cartas". A ativação usa a mesma lógica do toque.
- [ ] As cartas visuais ficam com `aria-hidden`. A mesa recebe `role="application"` e `aria-roledescription="mesa de paciência"`.
- [ ] Testar com o TalkBack no aparelho e jogar uma partida inteira só pelo teclado no desktop.
- [ ] Revisar o contraste dos textos (tokens do §5.1) e o foco visível em todos os controles.

*Desempenho e robustez*
- [ ] Perfilar num Android de 2–3 GB de RAM (`chrome://inspect` → Performance, Layers, Memory): distribuição, arraste, auto-completar e vitória.
- [ ] Ajustar os limites da qualidade automática.
- [ ] Medir o tamanho do bundle (principal ≤ 150 KB gz; chunks sob demanda separados).
- [ ] **"Reportar problema"** (`SideMenu`): copia para a área de transferência um JSON `{ versão, seed, config, log, elapsedMs }`, **sem rede**. Cada relato vira um caso em `src/engine/regression.test.ts`.

*Créditos e release*
- [ ] `ui/overlays/CreditsSheet.tsx` + `docs/licencas.md`: sons (fonte e licença), fontes (OFL), aviso sobre os personagens e uso pessoal.
- [ ] Release:
  1. subir a versão (`package.json`, `versionCode`/`versionName`) e escrever o `CHANGELOG.md`;
  2. `npm run build`, `npm run android:release`;
  3. smoke test em 2 aparelhos;
  4. `git tag vX.Y.Z`.

**Arquivos e componentes criados:** `tests/e2e/*.spec.ts`, `src/game/A11yPiles.tsx`, `src/ui/overlays/CreditsSheet.tsx`, `src/engine/regression.test.ts`, `docs/licencas.md`, `CHANGELOG.md`.

**Elementos e assets usados:** todos (QA visual contra o mockup).

**Pacotes instalados:** nenhum obrigatório. Opcional: `@axe-core/playwright` para checagem automática de acessibilidade [versão não verificada; conferir com `npm view`].

**Critérios de aceite:** a **definição de pronto** do §9.7 está cumprida.

**Riscos e observações:**
- Teste sempre num aparelho real modesto, não só no emulador.
- O TalkBack em jogo de cartas é limitado. O caminho acessível principal é o teclado mais os `A11yPiles`.

**Estimativa:** M

---

## 8. Especificação complementar

### 8.a Seção 10 — Vitória e bloqueio (complemento da spec)

> O PDF cita a "seção 10" no passo 5 da seção 5, mas termina na seção 9. O texto abaixo deve ser lido como a seção 10 da spec. Ele foi validado em protótipo (ver 10.7).

#### 10.1 Vitória

- **Definição:** `foundations.every(f => f.length === 13)` (as 52 cartas estão nas fundações).
- **Quando se verifica:** em `finalize()`, ao fim de **todo** `playTurn` e de todo `playBatch`, depois da cascata automática.
- **Efeitos no motor:**
  - `status = 'won'`;
  - bônus somado ao `score` (só no Padrão cronometrado e se a partida durou **mais de 30 s**, ou seja, `elapsedMs > 30_000`): `seg = floor(elapsedMs / 1000)` (≥ 30), bônus `= floor(700000 / seg)`. Ex.: 30.000 ms → sem bônus; 30.500 ms → 23.333;
  - eventos `scoreChanged{reason:'bonus'}`, se houver bônus, e `gameWon{bonus}`.
- **Efeitos na store:**
  - para o cronômetro;
  - desabilita desfazer e refazer;
  - `statsStore.recordResult('won', …)` (vitórias, sequência, melhor tempo e melhor pontuação por perfil, diário);
  - no Vegas cumulativo, `vegasBank = score`;
  - **apaga o save** da partida (reabrir o app começa uma partida nova).
- **Efeitos na interface:** sequência de vitória (§8.d).
- **Vitória garantida:** quando `canAutoComplete(s)` é verdadeiro, o status **continua `'playing'`**. A interface mostra "Concluir" (modo `'button'`) ou dispara sozinha (modo `'auto'`).

#### 10.2 Bloqueio: definições

| Termo | Definição |
|---|---|
| **Reserva** | `stock ∪ waste` |
| **Jogada de progresso** | Jogada irreversível: (a) qualquer `move` com origem no descarte (a carta nunca volta à reserva); (b) `move` de coluna com `cardIndex === firstFaceUpIndex(col) > 0` (revela uma oculta); (c) `flip` |
| **Jogada neutra** | Qualquer outro `move`: coluna → coluna sem revelar, coluna → fundação sem revelar, fundação → coluna. `draw` e `recycle` formam o **ciclo da reserva** |
| **R(s)** — topos alcançáveis | Cartas que podem virar topo do descarte só com cliques no estoque, respeitando as reciclagens restantes. `draw`/`recycle` não mexem em colunas e fundações, e as jogadas neutras não mexem na reserva, então R vale para qualquer arranjo das colunas |
| **N(s)** — fecho neutro | Arranjos de colunas e fundações alcançáveis a partir de `s` só com jogadas neutras |
| **Bloqueado** | (cartas ocultas + cartas da reserva) > 0 **e** nenhum `t ∈ N(s)` admite jogada de progresso. As cartas de R contam como candidatas a sair do descarte |
| `kind: 'dead'` | Bloqueado **e** `getLegalActions(s).length === 0`: nenhuma ação legal, nem neutra (ex.: Vegas sem reciclagens, estoque vazio e nenhuma jogada entre colunas e fundações) |
| `kind: 'stuck'` | Bloqueado nos demais casos: ainda dá para ciclar o estoque ou mexer cartas, mas nada novo será liberado |
| Absorvência | Se `s` está bloqueado, todo estado alcançado por ações **à frente** (não desfazer) também está; só o `kind` pode mudar (`stuck` → `dead`). É o que permite a monotonicidade do 10.5 |

**Teorema (correção).** Se `s` está bloqueado, nenhuma sequência de ações diminui as ocultas nem o tamanho da reserva, e a partida é **invencível**.

*Esboço da prova (por indução na sequência de ações):*
- `draw` e `recycle` só mudam a reserva, e o topo resultante pertence a R.
- Toda jogada neutra mantém o arranjo dentro de N(s).
- Uma jogada de progresso exigiria, em algum `t ∈ N(s)`, revelar uma carta ou tirar do descarte um topo de R com destino em `t`. As duas coisas estão excluídas pela hipótese.

O caso `ocultas = 0 ∧ reserva = 0` fica fora da definição: aí a vitória é garantida pelo auto-completar.

#### 10.3 Cálculo de R (inclui virar 3)

```ts
export interface ReachableTop { card: Card; clicks: number; recyclesNeeded: 0 | 1 }
export function reachableWasteTops(s: GameState): ReachableTop[] {
  const d = s.config.drawCount, out = new Map<CardId, ReachableTop>();
  const add = (card: Card, clicks: number, rec: 0 | 1) => { if (!out.has(card.id)) out.set(card.id, { card, clicks, recyclesNeeded: rec }); };
  const top = s.waste.at(-1); if (top) add(top, 0, 0);
  const m = s.stock.length; let clicks = 0;
  for (let taken = 0; taken < m; ) { taken += Math.min(d, m - taken); clicks++; add(s.stock[m - taken]!, clicks, 0); }
  const total = m + s.waste.length, max = s.config.maxRecycles;
  if (total > 0 && (max === null || s.recycles < max)) {
    clicks++;                                                    // o clique que recicla
    const cycle = [...s.waste, ...[...s.stock].reverse()];
    for (let i = 0; i < cycle.length; i++)
      if (i % d === d - 1 || i === cycle.length - 1) add(cycle[i]!, clicks + Math.floor(i / d) + 1, 1);
  }
  return [...out.values()];
}
```

- **Passagem atual:** os topos são `stock[m−d]`, `stock[m−2d]`, … e, por fim, `stock[0]`.
- **Depois de reciclar:** os topos são as posições `d−1, 2d−1, …` do ciclo, mais a última carta. No virar 1, todas as cartas aparecem.
- **Por que basta:** consumir uma carta do descarte já é progresso, o que prova que o jogo não está bloqueado. Por isso não é preciso modelar o desalinhamento do virar 3 nem passagens futuras.
- **Validação no protótipo:** 200.000 casos contra força bruta, 0 divergências.

#### 10.4 Algoritmo: duas fases, com orçamento

Explorar N(s) direto explode, porque fundação → coluna recombina cartas à vontade. No protótipo de fase única, 1.241 checagens passaram de 5.000 nós. Por isso a busca tem duas fases:

| Fase | O que faz |
|---|---|
| **A** | BFS em N(s) **sem** fundação → coluna. Se o fecho se esgota sem progresso **e** nenhuma F→T era legal em nenhum estado visitado, o jogo está bloqueado |
| **B** | A mesma BFS, permitindo F→T só para **cartas relevantes**. A relevância é um ponto fixo: `f` é relevante se existe uma carta `g` de valor `f−1` e cor oposta que está em R, visível numa coluna ou é ela mesma uma carta relevante da fundação. Toda carta **acima** de uma relevante na mesma fundação também é relevante, porque precisa sair para destapá-la |

**Podas seguras:**
- Rei que já está no índice 0 não vai para coluna vazia;
- a chave canônica ordena as colunas e representa cada fundação pela altura da pilha.

```ts
export type BlockAnalysis =
  | { verdict: 'not-blocked'; nodes: number; path?: Move[] }   // path: jogadas neutras até um progresso (vira dica P10)
  | { verdict: 'blocked'; kind: BlockKind; nodes: number }
  | { verdict: 'unknown'; nodes: number };                      // orçamento estourou → tratar como jogável
export function analyzeBlocked(s: GameState, budget = { a: 3_000, b: 20_000 }): BlockAnalysis {
  if (isWon(s)) return { verdict: 'not-blocked', nodes: 0 };
  if (hiddenCount(s) === 0 && s.stock.length + s.waste.length === 0) return { verdict: 'not-blocked', nodes: 0 };
  const R = reachableWasteTops(s).map(r => r.card);
  const A = closureSearch(s, R, { foundationMoves: 'none', budget: budget.a });
  if (A.found) return { verdict: 'not-blocked', nodes: A.nodes, path: A.path };
  if (A.exhausted && !A.sawFoundationToTableau) return { verdict: 'blocked', kind: blockKind(s), nodes: A.nodes };
  const B = closureSearch(s, R, { foundationMoves: relevantFoundationCards(s, R), budget: budget.b });
  if (B.found) return { verdict: 'not-blocked', nodes: A.nodes + B.nodes, path: B.path };
  return B.exhausted ? { verdict: 'blocked', kind: blockKind(s), nodes: A.nodes + B.nodes }
                     : { verdict: 'unknown', nodes: A.nodes + B.nodes };
}
// closureSearch: BFS com Map<canonicalKey, {parent, move}>; em cada nó testa hasProgress(t, R)
// (flip possível, revelar com destino, ou alguma carta de R com destino); expande só jogadas neutras;
// usa applyMoveRaw (sem pontuação nem eventos); para ao atingir o orçamento.
```

`checkStatus(s, budget?)` é a versão síncrona e barata, usada em testes e na retomada da partida. Ela verifica `isWon`, depois o atalho "existe progresso imediato" e só então roda `analyzeBlocked`.

#### 10.5 Quando checar

- Depois de **cada** `dispatch` aceito (já com a cascata), e também depois de desfazer, refazer e retomar a partida.
- **Nunca** durante o arraste nem com `won`.
- **Atalho:** se `hasProgress(s, R)` é verdadeiro no próprio estado, não há busca. Isso cobre a grande maioria dos casos.
- **Monotonicidade:** depois de `draw` ou `recycle`, R só encolhe e as colunas não mudam; depois de uma jogada neutra, o arranjo continua em N(s). Se o veredito anterior era `blocked`, continua `blocked` sem nova busca (absorvência, 10.2). O `blockKind(s)` é barato e é **sempre** recalculado.
- **Agendamento:** `director.onIdle()` + 400 ms, via `requestIdleCallback`. Se `boardVersion` mudou nesse intervalo, o resultado é descartado. Se o aparelho medir mais de 8 ms por análise, ela vai para um Web Worker.
- **Ciclo de vida do bloqueio** (`gameStore.markBlocked`):
  - a `BlockedSheet`, o som `blocked` e o háptico `warning` só acontecem na **transição** `session.block === null → ≠ null`, e só se o jogador ainda não dispensou a folha nesse trecho travado (`session.blockDismissed`). Com o jogo já bloqueado, `markBlocked` só atualiza `kind` e `version` (o título/selo acompanha);
  - o motor mantém `status = 'blocked'` nas ações à frente (`finalize`, Etapa 1); a store o limpa, junto com `session.block`, em `undo`, `redo`, `restore`, `newGame` e `restart`, e quando o veredito é `not-blocked`. O `blockDismissed` só volta a `false` com `not-blocked`, `newGame` e `restart`;
  - **relógio:** enquanto `session.block !== null`, o cronômetro fica em `pause('blocked')`, com ou sem a folha aberta (a partida está provadamente perdida; não faz sentido continuar cobrando a penalidade de tempo). `resume('blocked')` quando o bloqueio é limpo.

#### 10.6 O que mostrar

- `status = 'blocked'` é **consultivo**: a entrada continua liberada, inclusive ciclar o estoque e desfazer.
- Na transição para bloqueado (10.5), abre a `BlockedSheet`, com o mascote triste, o ícone `weather/tempestade`, o som `blocked` e o háptico `warning`:

  | Tipo | Título |
  |---|---|
  | `dead` | "Acabaram as jogadas" |
  | `stuck` | "Ih, travou! Nenhuma carta nova pode ser liberada" |

  | Botão | Comportamento |
  |---|---|
  | **Desfazer** | Só se `canUndo(game, session.undoPolicy)` |
  | **Voltar até dar para jogar** | Só se `canUndo(game, session.undoPolicy)`. Mostra quantas jogadas serão desfeitas. Para quando `past` acaba; se a distribuição inicial já estiver bloqueada, sobram só Recomeçar, Novo jogo e Continuar olhando |
  | **Recomeçar esta distribuição** | No Vegas cobra uma nova aposta de 52; no diário conta uma tentativa |
  | **Novo jogo** | — |
  | **Continuar olhando** | Fecha a folha, marca `session.blockDismissed` e deixa o selo "travou" no HUD; a folha não reabre enquanto o jogo continuar bloqueado |

- Sair de uma partida travada conta como derrota.
- Um veredito `'unknown'` **nunca** mostra aviso.

#### 10.7 Medições do protótipo (JS ingênuo, chaves em string)

**Desempenho** (320 partidas nos 4 perfis, 32.227 checagens):

| Medida | Resultado |
|---|---|
| Checagens abaixo de 1 ms | 84% a 99,5%, conforme o perfil |
| Checagens acima de 10 ms | 0,09% |
| Pior caso | 130 ms (virar 3) |
| Vereditos `unknown` | 0 |

**Correção:** dos 237 vereditos "bloqueado", 231 foram confirmados por busca exaustiva no estado completo, 6 ficaram inconclusivos por limite e houve **0 contraexemplos**.

### 8.b Ambiguidades da spec e decisões adotadas

| # | O que a spec diz ou deixa aberto | Decisão adotada |
|---|---|---|
| A1 | `draw()` incrementa `moveCount`, mas "comprar: 0 pontos" | Pontos ≠ jogadas. `moveCount` +1 por ação aceita (`move`, `draw`, `recycle`, `flip` manual) e +1 por carta movida automaticamente. O auto-flip não conta. O painel JOGADAS mostra `moveCount` |
| A2 | Flip manual vale pontos? | +5 no Padrão, +1 jogada, entra no histórico. No Vegas vale 0 |
| A3 | Ordem auto-flip × pontuação | Um único `applyScore(moveScoreDelta(s, m, flipped))` |
| A4 | O código de `draw()` chama `recycle()`, mas `Action` separa os dois | Separação estrita: `draw` com o estoque vazio é ilegal. `stockClickAction` decide o que o clique faz |
| A5 | `recycle()` sem efeito devolve o mesmo `s` | Devolve `{ok:false, reason}`. Nada entra no histórico. Só com `recycle-limit` a UI faz o ⊘ tremer (som `invalid` + toast "Sem mais passagens pelo baralho"). Com `waste-empty` (estoque e descarte vazios) o clique não faz nada: sem som, sem anúncio (spec) |
| A6 | Virar 3: o texto diz "−20 a partir da 4ª passagem", mas o código cobra com `recycles >= 3` | **Seguir o texto:** cobrar quando `recycles(antes) ≥ 2` (`draw3FreePasses = 3`, parametrizado). Fixado por teste |
| A7 | Penalidade de tempo × desfazer | `restoreSnapshot` reaplica os ticks já sofridos. O tempo não entra no histórico. A store chama `tick` antes de fotografar o estado |
| A8 | Início, pausa e bônus de tempo | O relógio começa na 1ª ação aceita. Pausa em segundo plano, com overlays e enquanto houver bloqueio provado (`session.block`, com ou sem a folha aberta). Para na vitória. Bônus se `elapsedMs > 30_000` ("durou mais de 30 s"), com `seg = floor(ms/1000)`. No auto-completar o estado final é calculado no toque |
| A9 | `status: 'paused'` dentro do `GameState` | Sai do motor: a pausa é estado da **sessão** |
| A10 | `'blocked'` é terminal? | Não. É consultivo; desfazer volta a `playing` |
| A11 | Fundações sem naipe fixo × slots com "A" e coração | Continuam livres. O coração é decoração. O índice 0 é o slot mais à esquerda na tela |
| A12 | Vegas cumulativo: onde e quando atualizar | `vegasBank` persistido no `statsStore`, atualizado no fim da partida (vitória, novo jogo, recomeçar, desistência). Há "Zerar saldo" nas Definições |
| A13 | "No Vegas é comum desabilitar o desfazer" | `undoInVegas = false` por padrão, configurável. Vale a partir da próxima partida: no `newGame`/`restart` vira `session.undoPolicy` (`'always'` ou `'notVegas'`), gravada também no `SavedGame` |
| A14 | Penalidade de desfazer (padrão 0) | Não implementar na v1 |
| A15 | Refazer é opcional | Implementado, sem botão (o mockup não tem): Ctrl+Y / Ctrl+Shift+Z e o item "Refazer" na `SideMenu` quando disponível |
| A16 | A cascata segura entra no histórico? | Na **mesma** entrada da jogada que a causou. Desfazer e refazer não disparam cascata. Ela não roda na distribuição |
| A17 | Pontuação das jogadas automáticas | Igual à das manuais |
| A18 | Auto-jogar: "todas as possíveis" ou só as seguras? | Todas, como no Windows. Menor valor primeiro; empate: descarte, depois colunas da esquerda para a direita. **1** entrada no histórico. Lock durante a animação; um toque pula |
| A19 | O auto-completar dispara sozinho? | `autoCompleteMode: 'button' \| 'auto'`, padrão `'button'` |
| A20 | Configuração mudada no meio da partida | Regras ficam congeladas em `GameState.config` e valem no próximo jogo. Preferências valem na hora |
| A21 | Seleção × duplo clique ("clicar na mesma carta cancela") | 2º clique na mesma carta de topo em ≤ 300 ms e ≤ 10 px tenta a fundação. Fora dessa janela, cancela |
| A22 | Clique-destino inválido | Se a carta clicada pode ser pega, a seleção troca para ela. Senão, tremida e cancela |
| A23 | `resolveDropTarget`: empate e soltar longe | `dragRect` = retângulo da primeira carta arrastada (spec). Empate segue a ordem de `DROP_TARGETS`. Área mínima 0, como na spec (`minDropOverlap` é ajuste opcional, ex.: 10%). A zona da coluna vai até a base do tabuleiro |
| A24 | "Partida em andamento" (N/F2) | `status !== 'won' && moveCount > 0` |
| A25 | Recomeçar com a mesma seed | `restartGame`. No Vegas cobra uma nova aposta; no diário conta uma tentativa |
| A26 | Clique direito no celular | `contextmenu` só vale com mouse. No celular: item na `SideMenu` e tecla A. O toque longo mostra a prévia dos destinos |
| A27 | Proporção 5:7 | Usa a da arte, 340:458. O hit test usa o layout real |
| A28 | Ordem da linha de cima espelhada no mockup | O motor não muda. O teclado navega por `visualOrder` |
| A29 | Faixa e exibição da seed | `normalizeSeed(n >>> 0)`. Com as listas vencíveis, os números ficam curtos. Exibição: "Jogo nº 482913" |
| A30 | Dica "Ás e 2 primeiro" × jogada para a fundação que prejudica | Primeiro as seguras (`isSafeToAutoPlay`), depois as outras, sempre pelo menor valor |
| A31 | `isSafeToAutoPlay` não testa se a carta cabe | Quem chama sempre combina com `findFoundationFor` |
| A32 | "Comprar do estoque" sempre na dica? | Primeiro, só se alguma carta de R tem destino (P9). Senão, o 1º passo de `analyzeBlocked().path` (P10). Senão, se o veredito não é `blocked` e o clique no estoque tem ação, comprar ou reciclar (P11, item 5 da spec). "Sem jogadas disponíveis" (texto da spec) só com veredito `blocked` ou sem nenhuma ação legal; nos demais casos de lista vazia, "Sem jogadas úteis" |
| A33 | Tamanho do histórico | Ilimitado (compartilhamento estrutural). A persistência é por log |
| A34 | `cardIndex` no descarte e na fundação | Precisa ser `length − 1`; `explainMove` rejeita os outros |
| A35 | Deslocamentos sugeridos 12%/25%/20% | **16% / 34% / 30%** (oculta / visível / leque), com mínimos de 6% / 25% / 24%. Visível e leque medidos no índice da arte; oculta e vãos (0,30·ch entre as linhas) medidos no mockup |
| A36 | Linha de cima da spec (estoque à esquerda) × mockup (estoque à direita) | Padrão do mockup (`hand:'right'`); a opção `'left'` segue a spec |
| A37 | Limiar de 5 px também no toque? | Sim: 5 px em todos os ponteiros, como na spec. Se o dedo tremer demais no aparelho, o jogador pode subir o limiar do toque até 12 px (`dragThresholdTouch`, padrão 5) |
| A38 | Ouros é laranja, não vermelho | A regra usa o naipe. "Como jogar" explica que ouros conta como vermelho |
| A39 | Vegas no painel "PONTOS" | Mostra `−$52` / `+$208` (`formatVegas`) |
| A40 | Tempo com `timed = false` | O painel TEMPO mostra o tempo mesmo assim; só não há penalidade nem bônus |
| A41 | Modo sem pontuação | O painel PONTOS mostra `—` |
| A42 | Botão do canto direito: paleta (mockup) × silhueta (asset) | Usar o asset; ele abre Personalizar |
| A43 | Badge "!" desenhado no Diário | Versão sem badge + `Badge` dinâmico |
| A44 | Uso dos ícones de clima | Carimbos do Diário (§4.5). Confirmar com a dona do jogo |
| A45 | Bloqueio heurístico × provado | Só provado (§8.a) |
| A46 | Quando conta "jogo jogado" | Só partidas com `moveCount > 0` que terminam (vitória, abandono, travou e saiu) |
| A47 | Auto-jogada segura: ligada ou não? | Ligada por padrão; é preferência ao vivo |
| A48 | O que fazer com o save depois da vitória | É apagado. Reabrir o app começa uma partida nova |
| A49 | Fuso e data do diário | Dia do calendário local. A partida diária vale para o dia em que começou |
| A50 | Botão "Novo jogo" da spec × botão "Jogar" do mockup | "Jogar" abre a `NewGameSheet`. N/F2 pedem confirmação (se em andamento) e iniciam com as regras atuais |

### 8.c Tipos TypeScript principais e forma das stores

```ts
// ===================== src/engine/types.ts =====================
export type Suit = 'hearts' | 'diamonds' | 'clubs' | 'spades';
export type Color = 'red' | 'black';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export type SuitLetter = 'H' | 'D' | 'C' | 'S';
export type CardId = `${SuitLetter}${Rank}`;                // "H13" = Rei de Copas
export interface Card { readonly id: CardId; readonly suit: Suit; readonly rank: Rank; readonly faceUp: boolean }
export type Pile = readonly Card[];                          // índice 0 = fundo; último = topo
export type PileType = 'stock' | 'waste' | 'foundation' | 'tableau';
export interface PileRef { readonly type: PileType; readonly index: number }

export type ScoringMode = 'standard' | 'vegas' | 'none';
export interface GameConfig {                                // congelada por partida
  readonly drawCount: 1 | 3;
  readonly scoring: ScoringMode;
  readonly vegasCumulative: boolean;
  readonly timed: boolean;                                   // só vale no Padrão
  readonly maxRecycles: number | null;                       // null = ilimitado
  readonly allowFoundationToTableau: boolean;
  readonly autoFlip: boolean;
}
export type GameStatus = 'playing' | 'won' | 'blocked';     // 'paused' NÃO existe aqui (A9)
export interface GameState {
  readonly stock: Pile; readonly waste: Pile; readonly wasteFanCount: number;
  readonly foundations: readonly Pile[];                     // sempre 4
  readonly tableau: readonly Pile[];                         // sempre 7
  readonly config: GameConfig;
  readonly score: number; readonly moveCount: number; readonly recycles: number;
  readonly elapsedMs: number; readonly status: GameStatus; readonly seed: number;
}
export interface Move { readonly from: PileRef; readonly to: PileRef; readonly cardIndex: number }
export type Action =
  | { readonly kind: 'move'; readonly move: Move }
  | { readonly kind: 'draw' }
  | { readonly kind: 'recycle' }
  | { readonly kind: 'flip'; readonly column: number };

export type MoveOrigin = 'player' | 'safe-auto' | 'batch-auto' | 'auto-complete';
export type ScoreReason = 'move' | 'flip' | 'recycle' | 'bonus';
export type GameEvent =
  | { type: 'cardsMoved'; move: Move; cardIds: CardId[]; origin: MoveOrigin }  // "carta na fundação" = move.to.type === 'foundation'
  | { type: 'cardFlipped'; cardId: CardId; column: number; auto: boolean }
  | { type: 'cardsDrawn'; cardIds: CardId[] }
  | { type: 'wasteRecycled'; count: number }
  | { type: 'scoreChanged'; delta: number; reason: ScoreReason }               // delta efetivo (após o piso 0)
  | { type: 'foundationCompleted'; foundation: number; suit: Suit }
  | { type: 'gameWon'; bonus: number };
export type IllegalReason =
  | 'game-over' | 'locked' | 'cannot-pick' | 'cannot-place' | 'same-pile' | 'invalid-target'
  | 'stock-empty' | 'stock-not-empty' | 'waste-empty' | 'recycle-limit' | 'not-flippable' | 'nothing-to-do';
export type ActionResult =
  | { ok: true; state: GameState; events: GameEvent[]; applied: Action[] }   // applied = jogador + automáticas
  | { ok: false; reason: IllegalReason };
export interface TurnOptions { autoPlaySafe: boolean }
export type UndoPolicy = 'always' | 'never' | 'notVegas';
export type BlockKind = 'dead' | 'stuck';
// BlockAnalysis: ver §8.a (10.4)

export type HintKind = 'flip' | 'foundation-safe' | 'foundation' | 'reveal' | 'waste-to-tableau'
  | 'free-for-foundation' | 'room-for-reserve' | 'empty-column' | 'foundation-to-tableau' | 'stock' | 'setup';
export interface Hint { kind: HintKind; priority: number; action: Action; from: PileRef | null; to: PileRef | null; cardIds: CardId[] }
export interface HintCursor { boardVersion: number; index: number }

export interface LogEntry { at: number; actions: Action[] }   // at = elapsedMs; actions = ActionResult.applied (1 LogEntry = 1 HistoryEntry)
export interface SavedGame {                                  // o refazer (future) não é salvo: não sobrevive à retomada
  v: 1; deal: 1; seed: number; config: GameConfig; undoPolicy: UndoPolicy; vegasBankAtStart: number;
  log: LogEntry[]; elapsedMs: number; dailyKey: string | null; savedAt: number;
}
export type ProfileKey = 'std-d1' | 'std-d3' | 'vegas-d1' | 'vegas-d3' | 'none-d1' | 'none-d3' | 'custom';

// ===================== src/layout/types.ts =====================
export interface Rect { x: number; y: number; w: number; h: number }
export interface Point { x: number; y: number }
export type Hand = 'right' | 'left';
export interface Viewport { w: number; h: number; dpr: number; safe: { t: number; r: number; b: number; l: number } }
export interface Metrics {
  mode: 'portrait' | 'wide'; cw: number; ch: number; P: number; G: number; x0: number; colX: number[];
  hudY: number; hudH: number; barY: number; barH: number; railW: number;
  topY: number; tabTop: number; tabBottom: number;
  dDown: number; dDownMin: number; dUp: number; dUpMin: number; fanDx: number; tier: 'sm' | 'lg'; hand: Hand;
}
export type PileKey = 'S' | 'W' | `F${0 | 1 | 2 | 3}` | `T${0 | 1 | 2 | 3 | 4 | 5 | 6}`;
export interface CardPlacement { id: CardId; x: number; y: number; z: number; faceUp: boolean; pile: PileRef; index: number; isTop: boolean; hit: Rect }
export interface TableLayout {
  m: Metrics;
  cards: Record<CardId, CardPlacement>;
  cardsByZDesc: CardPlacement[];
  slots: Record<PileKey, Rect>;
  dropZones: { ref: PileRef; rect: Rect }[];                 // F0..F3, T0..T6
  landing: Partial<Record<PileKey, Rect>>;
  colOffsets: { down: number; up: number }[];
  visualOrder: { top: PileRef[]; bottom: PileRef[] };
  maxColumnBottom: number;
  tableRect: Rect;
}

// ===================== src/controller/types.ts (resumo) =====================
export type HitTarget =
  | { kind: 'card'; pile: PileRef; cardIndex: number; cardId: CardId; faceUp: boolean; isTop: boolean }
  | { kind: 'pile'; pile: PileRef }
  | { kind: 'table' };
export type InputEvent =
  | { type: 'down' | 'move' | 'up'; pointerId: number; pointerType: string; pos: Point; button: number; t: number }
  | { type: 'cancel'; pointerId?: number } | { type: 'longpress' }
  | { type: 'contextmenu'; pointerType: string; pos: Point }
  | { type: 'key'; key: string; ctrl: boolean; shift: boolean }
  | { type: 'stateChanged' } | { type: 'unlock' };
export interface Selection { from: PileRef; cardIndex: number; cardIds: CardId[]; at: number; via: 'pointer' | 'keyboard' }
export type InputState =
  | { tag: 'locked'; reason: LockReason } | { tag: 'idle' } | { tag: 'selected'; sel: Selection }
  | { tag: 'pressing'; pointerId: number; pointerType: string; hit: HitTarget; start: Point; grab: Point; t0: number; sel: Selection | null }
  | { tag: 'dragging'; pointerId: number; from: PileRef; cardIndex: number; cardIds: CardId[]; grab: Point; pos: Point; targets: PileRef[] }
  | { tag: 'settling' } | { tag: 'returning' };
export type Effect =
  | { type: 'dispatch'; action: Action; cause: TransitionCause }
  | { type: 'command'; cmd: 'undo' | 'redo' | 'hint' | 'autoplay' | 'newGame' | 'pause' }
  | { type: 'finishAll' } | { type: 'skip' } | { type: 'capture' | 'release'; pointerId: number }
  | { type: 'lift'; cardIds: CardId[]; grab: Point } | { type: 'dragTo'; pos: Point }
  | { type: 'settle' | 'return' | 'shake'; cardIds: CardId[] } | { type: 'highlight'; valid: PileRef[]; hover?: PileRef | null }
  | { type: 'select'; cardIds: CardId[] | null } | { type: 'focus'; pile: PileRef; index: number } | { type: 'announce'; text: string };

// ===================== src/game/anim/cardMotion.ts =====================
export interface CardMotion {   // MotionValues de cada carta (registry em cardMotion.ts)
  // zIndex, e NÃO z: no motion, a chave de estilo `z` vira translateZ
  x: MotionValue<number>; y: MotionValue<number>; zIndex: MotionValue<number>; rotY: MotionValue<number>;
  scale: MotionValue<number>; tilt: MotionValue<number>; shake: MotionValue<number>; lift: MotionValue<number>;
  shadow: MotionValue<number>; ring: MotionValue<number>; opacity: MotionValue<number>;
}
// ===================== src/controller/types.ts (contrato; implementado por src/game/anim/director.ts) =====================
// O controlador recebe o diretor por injeção (useBoardController({ director, store })), sem importar src/game/.
export interface AnimationDirector {
  isBusy(): boolean;
  finishAll(): void;                                  // "entrada nova termina a animação atual"
  skip(): void;                                       // pula distribuição, lote, auto-completar ou cascata e libera o lock
  onIdle(cb: () => void): () => void;
  onLand(cardId: CardId, cb: () => void): void;
  lift(cardIds: CardId[], grab: Point): void;
  dragTo(p: Point): void;                             // só MotionValue.set()
  settle(cardIds: CardId[]): Promise<void>;           // ≈120 ms
  returnToOrigin(cardIds: CardId[]): Promise<void>;   // ≈200 ms (mola)
  shake(cardIds: CardId[]): void;
  setSelection(cardIds: CardId[] | null): void;
}

// ===================== src/store/gameBus.ts =====================
export type TransitionCause = 'deal' | 'drop' | 'tap' | 'key' | 'autoplay' | 'autocomplete' | 'undo' | 'redo' | 'restore';
export interface Transition { prev: GameState; next: GameState; events: GameEvent[]; cause: TransitionCause }
export type UiEvent =
  | { type: 'invalidMove'; reason: IllegalReason } | { type: 'undone' } | { type: 'redone' }
  | { type: 'hintShown'; hint: Hint | null } | { type: 'newGame'; seed: number; daily: string | null }
  | { type: 'dealStart' } | { type: 'dealEnd' } | { type: 'blocked'; kind: BlockKind }
  | { type: 'autoCompleteAvailable' } | { type: 'overlayOpened'; id: OverlayId };

// ===================== src/store/gameStore.ts =====================
export interface HistoryEntry { before: GameState; after: GameState; log: LogEntry; cause: TransitionCause }
export type PauseReason = 'background' | 'overlay' | 'blocked';
export interface Session {
  kind: 'normal' | 'daily'; dailyKey: string | null;
  started: boolean;                                   // houve 1ª ação aceita (relógio rodando)
  pausedBy: PauseReason[];                            // conjunto (sem repetição); pause/resume idempotentes
  usedHint: boolean; usedUndo: boolean;
  undoPolicy: UndoPolicy;                             // congelada no newGame/restart: settings.undoInVegas ? 'always' : 'notVegas'
  block: { kind: BlockKind; version: number } | null; // ≠ null ⇒ pause('blocked')
  blockDismissed: boolean;                            // "Continuar olhando": a BlockedSheet não reabre neste trecho travado
  vegasBankAtStart: number;
}
export interface GameStore {
  game: GameState; past: HistoryEntry[]; future: HistoryEntry[];
  boardVersion: number; session: Session; hintCursor: HintCursor | null;
  dispatch(a: Action, cause: TransitionCause): ActionResult;  // tick → playTurn → histórico → gameBus
  autoPlay(): ActionResult; autoComplete(): ActionResult;     // lote = 1 entrada
  undo(): boolean; redo(): boolean; undoUntilPlayable(): number;
  hint(): Hint | null;
  newGame(o?: { seed?: number; config?: GameConfig; daily?: string }): void;
  restart(): void;
  tick(): void; pause(r: PauseReason): void; resume(r: PauseReason): void;
  markBlocked(kind: BlockKind | null, version: number): void;
  restore(save: SavedGame): boolean;
}

// ===================== src/store/uiStore.ts =====================
export type OverlayId = 'menu' | 'settings' | 'diary' | 'customize' | 'newGame' | 'confirm' | 'pause'
  | 'victory' | 'blocked' | 'howTo' | 'credits';
export interface Overlay { id: OverlayId; props?: Record<string, unknown> }
export type LockReason = 'dealing' | 'autoplay' | 'autocomplete' | 'cascade' | 'modal';
export type Quality = 'high' | 'medium' | 'low' | 'off';
export type MascotMood = 'idle' | 'hop' | 'cheer' | 'sad' | 'think' | 'sleep';
export interface UiStore {
  overlays: Overlay[]; inputLock: LockReason | null;
  highlight: { valid: PileRef[]; hover: PileRef | null; hint: { from: PileRef | null; to: PileRef | null } | null };
  focus: { pile: PileRef; index: number } | null;
  toasts: { id: number; text: string; action?: { label: string; run: () => void } }[];
  quality: Quality; mascotMood: MascotMood;
  open(o: Overlay): void; closeTop(): void; closeAll(): void;
  setLock(r: LockReason | null): void; toast(text: string, action?: { label: string; run: () => void }): void;
}

// ===================== src/store/settingsStore.ts =====================
export interface Settings {
  v: 1;
  // Regras (congeladas na partida; valem na próxima)
  drawCount: 1 | 3; scoring: ScoringMode; vegasCumulative: boolean; timed: boolean;
  autoFlip: boolean; allowFoundationToTableau: boolean; undoInVegas: boolean; winnableOnly: boolean;
  // Jogabilidade (ao vivo)
  smartTap: boolean; autoPlaySafe: boolean; autoCompleteMode: 'button' | 'auto'; hand: Hand;
  dragThresholdTouch: number; minDropOverlap: number;
  // Som e vibração
  sfxVolume: number; musicVolume: number; musicOn: boolean; muted: boolean; haptics: boolean;
  // Visual
  effects: 'auto' | 'full' | 'light' | 'minimal'; reducedMotion: boolean; victoryCascade: boolean;
  cardBack: CardBackId; background: BackgroundId; veil: number /* 0–60 (%); --veil-k = veil / 35 */; showMascot: boolean;
  keepAwake: boolean;
  // Meta
  firstRunDone: boolean;
}

// ===================== src/store/statsStore.ts =====================
export interface ProfileStats {
  played: number; won: number; currentStreak: number; bestStreak: number;
  bestTimeMs: number | null; bestScore: number | null; totalTimeMs: number;
}
export type DailyStatus = 'not-started' | 'in-progress' | 'won' | 'abandoned' | 'blocked';
export interface DailyRecord {
  dateKey: string;            // "2026-10-02" (local)
  seed: number; status: DailyStatus; attempts: number;
  bestTimeMs: number | null; bestScore: number | null; moves: number | null;
  usedHint: boolean; usedUndo: boolean; updatedAt: number;
}
export type WeatherId = 'sol' | 'parcial' | 'nublado' | 'chuva' | 'tempestade' | 'neve' | 'noite';
export interface Stats {
  v: 1;
  byProfile: Partial<Record<ProfileKey, ProfileStats>>;
  vegasBank: number;
  recentSeeds: number[];                                     // últimas 50 (para pickSeed)
  daily: Record<string, DailyRecord>;
  dailyStreak: { current: number; best: number };
  recordResult(r: { profile: ProfileKey; result: 'won' | 'lost'; timeMs: number; score: number; moves: number;
                    usedHint: boolean; usedUndo: boolean; dailyKey: string | null; blocked?: boolean }): void;
  resetStats(): void; resetVegasBank(): void;
}
// weatherFor(record | undefined, dateKey, todayKey, firstDayKey): WeatherId | null  — tabela do §4.5 (null = sem ícone)
```

**Invariantes de uso das stores:**
- Só o `gameStore` chama o motor para **mudar** o estado. O controlador só **consulta** o motor.
- `tick()` não incrementa `boardVersion` nem emite `transition`. O layout não depende do tempo.
- Componentes usam seletores finos (`useGameStore(s => s.game.score)`). O diretor e o roteador de efeitos assinam o `gameBus`, fora do React.

### 8.d Catálogo de animações e efeitos (evento → efeito → tecnologia → parâmetros → som → háptico)

Parâmetros na qualidade `high`. Na `medium`, os escalonamentos ficam 30% menores e as partículas pela metade. Na `low`, tudo vira tween ≤ 150 ms, sem flip 3D e sem partículas. Na `off` (movimento reduzido), as posições trocam com fade de 80 ms. Os nomes dos sons estão no §8.e.

| Evento | Efeito visual | Tecnologia | Parâmetros | Som | Háptico |
|---|---|---|---|---|---|
| Distribuição | Cartas saem do estoque viradas, linha a linha (linha 0: col 0–6; linha 1: col 1–6; …). As do topo viram ao pousar. "Toque para pular" aos 400 ms | `motion` (x/y/rotY) | Escalonamento de 45 ms; `SPRING_DEAL`; flip de 0,2 s no pouso; `inputLock='dealing'` | `deal` por carta (vol 0,4, gap 40 ms) e `flip` | — |
| Nova partida (havia cartas) | As cartas voltam ao estoque viradas, depois vem a distribuição | `motion` | Escalonamento de 5 ms, tween de 0,25 s | `recycle` | — |
| Comprar (virar 1) | Desliza do estoque para o descarte e vira no ar | `motion` | x/y em 0,22 s, ease `[0.22,1,0.36,1]`; rotY 180→0 em 0,22 s; `scale [1,1.08,1]` | `draw` | — |
| Comprar (virar 3) | 3 cartas para o leque; o leque anterior recolhe ao mesmo tempo | `motion` | Escalonamento de 60 ms; recolher x em 0,18 s | `draw` | — |
| Leque encolhe | As cartas restantes deslizam em x | `motion` | Tween de 0,15 s | — | — |
| Pegar (início do arraste) | Escala 1→1,06, sombra grande aparece, `zIndex` 3000+ | `motion` | `SPRING_LIFT`; sombra (opacity) em 0,12 s | `pick` (suave) | — |
| Arrastando | Segue o dedo 1:1; leve inclinação pela velocidade (±6°, só na `high`); destinos brilham | MotionValue `.set()` + CSS | `useSpring(300/30)` na inclinação; brilho em loop de 0,9 s | — | — |
| Soltar válido (coluna) | Assenta no lugar final; escala volta a 1 | `motion` | `TWEEN_DROP` 120 ms (spec) | `place` (rate 0,95–1,05) | — |
| Soltar inválido, cancelar ou Esc | Volta à origem com leve quique | `motion` | `SPRING_RETURN` (≈200 ms) | `invalid` | `select` |
| Encaixe na fundação | Voo, "pulinho" e brilho radial no slot; "+10" sobe | `motion` + CSS | `SPRING_MOVE`; `BOUNCE` 0,22 s; brilho com opacity `[0,1,0]` em 0,4 s | `foundation` (rate 1,00→1,25 do Ás ao Rei) | `light` |
| Carta revelada (auto-flip) | rotY 180→0 com leve levantar | `motion` | Começa 80 ms depois que a carta de cima sai; 0,25 s; `scale [1,1.06,1]` | `flip` | — |
| Toque sem destino / destino inválido | Tremida | keyframes do `motion` | `SHAKE` 0,32 s | `invalid` | `select` |
| Selecionar | y −4, escala 1,03, anel `star` | `motion` | `SPRING_LIFT` | `tap` | `select` |
| Clique longo | Prévia dos destinos válidos (`TargetGlows`) | CSS | Enquanto pressionado | — | `select` |
| Reciclar | Descarte volta ao estoque virando; ↻ gira 360° | `motion` | Escalonamento de 6 ms a partir do topo; tween de 0,25 s; ↻ em 0,4 s | `recycle` | `light` |
| Reciclagem esgotada | ⊘ treme; toast "Sem mais passagens pelo baralho" | `motion` | `SHAKE` | `invalid` | — |
| Desfazer / refazer | Reverso calculado pelo diff do layout, sem quique; pontos rolam para trás | `motion` | `TWEEN_UNDO` 0,18 s | `undo` | — |
| Dica | Anel `heart` pisca 2× na origem (0–0,75 s); contorno-fantasma no destino (0,5–1,5 s); seta SVG. Se for comprar, o estoque pulsa | `motion` + SVG | Ring `[0,1,0,1,0]`; seta `pathLength 0→1` em 0,35 s; some em 1,5 s | `hint` | — |
| Dica vazia | Toast "Sem jogadas disponíveis" (bloqueado ou sem ação legal) ou "Sem jogadas úteis"; mascote "pensando" | `motion` | — | `invalid` (suave) | — |
| Auto-jogar | Sequência para as fundações, cada carta com pulinho | `motion` | 90 ms entre cartas; `inputLock='autoplay'`; toque pula | `foundation` por carta (gap 60 ms) | `light` (gap 60 ms) |
| Auto-jogada segura (após ação) | Igual ao auto-jogar | `motion` | Começa 150 ms depois de a animação principal pousar | idem | idem |
| Auto-completar | Pílula "Concluir" entra com mola; depois uma carta a cada 80 ms com pulinho curto | `motion` | Tween de 0,16 s; pulinho de 0,15 s; `inputLock='autocomplete'`; toque pula | escala subindo | `light` a cada 2 cartas |
| Naipe completo (Rei na fundação) | Pulinho maior; explosão de corações e estrelas no centro da fundação; mascote pula | canvas-confetti + `motion` | `[1,1.2,1]` em 0,3 s; `particleCount 36` (medium 20), `spread 70`, `startVelocity 22`, `gravity .7`, `decay .92`, `scalar 1.1`, `ticks 110`, cores do naipe (§5.1) | `suit` | `medium` |
| Vitória | Pausa de 300 ms; chuva de confete por 2,5 s (2 canhões nos cantos de baixo, `angle 60/120`, `spread 55`, 3 partículas por frame, ≤ 200 vivas, 80 na medium); mascote comemora; cascata Windows (opcional); a `VictoryOverlay` sobe com os números rolando | canvas-confetti, Canvas 2D, `motion` | Folha com mola 380/32; música abaixa 50% por 3 s | `win` | `success` |
| Bloqueado (só na transição para bloqueado, §8.a 10.5) | Véu leve na mesa (opacity 0→0,2); mascote triste; sobe a `BlockedSheet` (se não foi dispensada) | `motion` | Véu em 0,3 s; `SHEET` | `blocked` | `warning` |
| Botões (`ImageButton`) | `whileTap` 0,92; hover y −2 / 1,04; desabilitado 0,45 | `motion` declarativo | Mola 500/25 | `tap` | — |
| Pontos no HUD | Número rola; o painel pulsa se subiu; "+N"/"−N" sobe perto da pilha | `motion` (MotionValue como filho) | Rolar em 0,4 s; popup y 0→−28 com opacity 1→0 em 0,7 s | — | — |
| Jogadas e contador do estoque | "Pop" | `motion` | `[1,1.12,1]` em 0,2 s | — | — |
| Folhas e menu lateral | Folha sobe de baixo; menu entra da esquerda; fundo escurece até 0,35; arrastar para baixo fecha | `AnimatePresence` + `drag="y"` (exige o `domMax`, carregado sob demanda pelo `LazyMotion`) | `SHEET`; fecha com offset > 120 ou velocidade > 600 | `sheet` | — |
| Mascote ocioso | Respira e flutua; dorme depois de 45 s | `motion` | `y ±4`, loop de 3–4 s | — | — |
| Toast | Sobe e aparece; some com fade | `motion` | y 20→0 em 0,2 s; dura 2 s | — | — |
| Carregando | Barra de progresso (`scaleX`) e nuvem SVG balançando (mascote só depois da Etapa 9) | `motion` | — | — | — |
| Rastro ao arrastar (v1.2) | Pontinhos brilhantes que desbotam | Canvas 2D (`DragTrail`) | ≤ 40 pontos; `destination-out` 0,15/frame; só na `high` | — | — |
| Brilho/bloom na vitória (v1.2) | Brilho em volta das cartas da cascata | PixiJS (lazy) | Só com "Efeitos: Completo" | — | — |

**Regra "entrada nova termina a animação atual"** (`director.finishAll()`):
1. Toda entrada (pointerdown, tecla, botão) chama `finishAll()` antes de qualquer outra coisa.
2. `finishAll()` chama `stop()` em todos os controles e `snapAll(layout)`: `jump()` para o destino, z final, escala 1, shake 0, ring 0.
3. `muteLandings = true` durante o snap, para não disparar 20 sons e confetes. O roteador toca no máximo um som de resumo.
4. O estado já é o final: não há fila para drenar.
5. Com `inputLock` (distribuição, auto-jogar, auto-completar, cascata), o toque **só pula** e não vira jogada.

### 8.e Lista de sons

**Formato dos efeitos:** sprite único. `sfx.webm` (Opus, mono, 48 kHz, 96 kbps) + `sfx.mp3` (fallback), com o mapa em `sfx.json`. Cada som tem pico em −3 dBFS e o silêncio aparado. Toca via Web Audio (`html5:false`).

**Formato da música:** `musica-ceu.webm` (Opus, 96 kbps) + `.mp3`, com `html5:true` e `loop:true`.

**Fontes sugeridas (CC0 primeiro):** pacotes da Kenney (*Casino Audio*, *Interface Sounds*, *UI Audio*, *Music Jingles*) e Freesound com filtro CC0.

| id | Gatilho | Duração | Intervalo mínimo | Prioridade | Sugestão |
|---|---|---|---|---|---|
| `deal` | Cada carta da distribuição | 60–100 ms | 40 ms | P0 | Kenney *Casino* (cardSlide) |
| `flip` | Carta oculta virando | 80–150 ms | 40 ms | P0 | Kenney *Casino* (cardPlace) |
| `draw` | Compra (no virar 3 toca uma vez, com rate 1,05) | ≈100 ms | 60 ms | P0 | Kenney *Casino* (cardSlide) |
| `pick` | Início do arraste | ≈60 ms | 80 ms | P1 | Kenney *Casino* (cardShove), volume baixo |
| `place` | Carta solta numa coluna | ≈100 ms | 40 ms | P0 | Kenney *Casino* (cardPlace) |
| `foundation` | Carta entra na fundação (rate 1,00 → 1,25 pelo valor) | 150–250 ms | 60 ms | P0 | cardPlace + "pop"/sininho (Kenney *Interface*) |
| `suit` | Naipe completo (Rei na fundação) | 1–1,5 s | — | P1 | Jingle curto (Kenney *Music Jingles*) |
| `invalid` | Tremida / volta à origem / ⊘ | ≈120 ms | 150 ms | P0 | "Bonk" suave (Kenney *Interface*, error) |
| `recycle` | Reciclar / nova partida recolhendo | 300–500 ms | — | P1 | Embaralhar / whoosh (Kenney *Casino*) |
| `undo` | Desfazer / refazer | ≈150 ms | 80 ms | P1 | Whoosh invertido |
| `hint` | Dica | ≈300 ms | 300 ms | P1 | Brilho / twinkle (Kenney *Interface*) |
| `win` | Vitória | 2–3 s | — | P0 | Jingle longo (Kenney *Music Jingles*) |
| `blocked` | Bloqueio provado | ≈600 ms | — | P1 | Duas notas descendentes ("aww") |
| `tap` | Botões da UI | ≈40 ms | 40 ms | P0 | Kenney *UI Audio* (click) |
| `sheet` | Abrir folha/menu | ≈200 ms | 200 ms | P1 | Whoosh leve |
| `musica_ceu` | Música de fundo (volume próprio; abaixa na vitória) | loop de 60–120 s, ≤ 1,5 MB | — | P1 | OpenGameArt (filtro CC0) / Freesound CC0 (a Pixabay Music **não** é CC0) |

### 8.f Definições disponíveis ao jogador

| Opção (campo em `Settings`) | Valores | Padrão | Quando vale | Aba |
|---|---|---|---|---|
| Modo de compra (`drawCount`) | Virar 1 / Virar 3 | Virar 1 | Próxima partida | Jogo (e `NewGameSheet`) |
| Pontuação (`scoring`) | Padrão / Vegas / Sem pontuação | Padrão | Próxima partida | Jogo (e `NewGameSheet`) |
| Vegas cumulativo (`vegasCumulative`) | liga/desliga | desligado | Próxima partida | Jogo (só com Vegas) |
| Cronometrado (`timed`) | liga/desliga (só no Padrão: penalidade −2/10 s e bônus) | desligado | Próxima partida | Jogo |
| Virar sozinha (`autoFlip`) | liga/desliga | ligado | Próxima partida | Jogo |
| Fundação → coluna (`allowFoundationToTableau`) | liga/desliga | ligado | Próxima partida | Jogo |
| Desfazer no Vegas (`undoInVegas`) | liga/desliga | desligado | Próxima partida (congelado em `session.undoPolicy`) | Jogo |
| Só partidas com solução (`winnableOnly`) | liga/desliga | ligado (Etapa 10) | Próxima partida | Jogo |
| Clique inteligente (`smartTap`) | liga/desliga | ligado | Na hora | Jogo |
| Auto-jogada segura (`autoPlaySafe`) | liga/desliga | ligado | Na hora | Jogo |
| Auto-completar (`autoCompleteMode`) | Botão "Concluir" / Automático | Botão | Na hora | Jogo |
| Mão (`hand`) | Destro: monte à direita (mockup) / Canhoto: monte à esquerda (spec) | Destro | Na hora (as cartas deslizam) | Jogo |
| Sensibilidade do arraste (`dragThresholdTouch`) | 5–12 px | 5 px (spec) | Na hora | Jogo (avançado) |
| Área mínima de soltura (`minDropOverlap`) | 0–20% da carta | 0 (spec) | Na hora | Jogo (avançado) |
| Volume dos efeitos (`sfxVolume`) | 0–100% | 80% | Na hora | Som |
| Música (`musicOn`) e volume (`musicVolume`) | liga/desliga; 0–100% | ligada; 35% | Na hora | Som |
| Mudo (`muted`) | liga/desliga | desligado | Na hora | Som |
| Vibração (`haptics`) | liga/desliga | ligada | Na hora | Som |
| Efeitos (`effects`) | Automático / Completo / Leve / Mínimo | Automático | Na hora | Visual |
| Reduzir movimento (`reducedMotion`) | liga/desliga (soma ao `prefers-reduced-motion`) | desligado | Na hora | Visual |
| Cascata na vitória (`victoryCascade`) | liga/desliga | ligada | Na hora | Visual |
| Verso das cartas (`cardBack`) | `cinnamoroll` / `nuvens` | `cinnamoroll` | Na hora | Personalizar (`CustomizeSheet`) |
| Fundo (`background`) | `ceuEstrelas` / `ceuPastel` | `ceuEstrelas` | Na hora | Personalizar |
| Véu do fundo (`veil`) | 0–60% | 35% | Na hora | Personalizar |
| Mascote (`showMascot`) | liga/desliga | ligado | Na hora | Personalizar |
| Manter a tela ligada (`keepAwake`) | liga/desliga (só no APK, com plugin opcional) | desligado | Na hora | Visual |
| Zerar estatísticas / Zerar saldo Vegas | ação com `ConfirmDialog` | — | Imediato | Dados |
| Ver "Como jogar" de novo | ação | — | — | Dados |

### 8.g Interação: máquina de estados, clique, teclado, dica, clique inteligente e auto-jogar

**Máquina de estados do controlador** (`src/controller/machine.ts`, pura):

```mermaid
stateDiagram-v2
  [*] --> locked: novo jogo (distribuição)
  locked --> idle: animação terminou / toque pula (director.skip)
  idle --> pressing: pointerdown em carta, estoque, slot ou mesa
  pressing --> idle: pointerup com deslocamento ≤ limiar → resolveClick
  pressing --> dragging: deslocamento > limiar e canPick
  pressing --> idle: pointercancel / lostpointercapture / Esc
  dragging --> settling: pointerup com destino válido → dispatch(move)
  dragging --> returning: sem destino, na própria pilha, cancel, Esc ou blur
  settling --> idle: fim (≈120 ms) ou nova entrada (finishAll)
  returning --> idle: fim (≈200 ms) ou nova entrada (finishAll)
  idle --> selected: clique em carta pegável (modo clássico) ou Enter
  selected --> idle: destino válido (dispatch) / mesma carta fora da janela / fora / Esc
  selected --> selected: clique em outra carta pegável (troca a seleção)
  idle --> locked: auto-jogar / auto-completar / cascata / modal
```

- `settling` e `returning` são **estados macios**. Qualquer `down` ou `key` emite `finishAll` e é tratado como `idle`.
- Uma mudança de tabuleiro vinda de fora (desfazer pelo botão, novo jogo, cascata) gera `stateChanged`. Se havia arraste, ele vira `returning`; se havia seleção, ela é cancelada.
- O foco do teclado é uma região paralela, independente do ponteiro.

**`resolveClick`, em ordem:**
1. **Estoque:** `stockClickAction(game)`. Com ação, despacha. Sem ação: se o motivo é `recycle-limit`, o ⊘ treme, toca `invalid` e aparece o toast "Sem mais passagens pelo baralho"; se é `waste-empty` (estoque e descarte vazios), não faz nada, sem som nem anúncio (spec).
2. **Carta oculta no topo com `autoFlip=false`:** `flip`.
3. **Clique inteligente ligado:** `findSmartDestination` → despacha, ou tremida.
4. **Modo clássico:**
   - **duplo clique** (mesma carta de topo, ≤ 300 ms, ≤ 10 px): se houver fundação, vai para ela; senão, só cancela;
   - **sem seleção e a carta pode ser pega:** seleciona;
   - **com seleção, clique em outra pilha:** se o `move` for legal, despacha. Se não for e a carta clicada puder ser pega, a seleção troca para ela. Senão, tremida e cancela;
   - **com seleção, clique na mesma carta fora da janela, ou na mesa:** cancela.

**Teclado** (`src/controller/keyboard.ts`; desligado com overlay aberto):

| Tecla | Efeito |
|---|---|
| ← / → | Anda na mesma linha seguindo `visualOrder` (respeita a mão) |
| ↓ / ↑ | Entre a linha de cima e as colunas, pelo centro x mais próximo; dentro da coluna, percorre as cartas visíveis |
| Enter / Espaço | `resolveClick` no foco, **sempre no modo clássico** (selecionar e soltar). No estoque, compra |
| Esc | Cancela o arraste ou a seleção |
| Ctrl+Z | Desfazer |
| Ctrl+Y / Ctrl+Shift+Z | Refazer |
| H | Dica |
| N / F2 | Novo jogo (com confirmação se estiver em andamento, A24) |
| A | Auto-jogar |

**Prioridades da dica** (`getHints`; as 6 da spec com níveis intermediários):

| P | Tipo | Desempate |
|---|---|---|
| 0 | `flip` (só com `autoFlip=false`) | mais ocultas na coluna |
| 1 | → fundação **segura** | menor valor; revela antes; descarte antes de coluna; índice |
| 2 | → fundação não segura | idem |
| 3 | coluna → coluna que **revela** | mais ocultas na origem; destino não vazio antes de vazio |
| 4 | descarte → coluna | destino não vazio primeiro; índice |
| 5 | coluna → coluna parcial que **libera carta para a fundação** | menor valor liberado |
| 6 | coluna → coluna que **abre lugar para a reserva** | menos cliques até a carta (`ReachableTop.clicks`) |
| 7 | coluna → coluna que **esvazia coluna**, havendo um Rei útil | mais cartas no bloco do Rei |
| 8 | fundação → coluna **habilitadora** | — |
| 9 | comprar ou reciclar (só se alguma carta de R tem destino) | — |
| 10 | 1º passo de `analyzeBlocked().path` (preparação) | — |
| 11 | *fallback* da spec (item 5): comprar ou reciclar, se nenhuma prioridade acima casou, o veredito **não** é `blocked` (cobre o `unknown`, que não tem `path`) e `stockClickAction(s)` tem ação | — |
| — | lista vazia → "Sem jogadas disponíveis" (texto da spec) se o veredito é `blocked` ou `getLegalActions(s)` está vazio (e, se estiver bloqueado, a `BlockedSheet`); senão, "Sem jogadas úteis" | — |

**Jogadas ignoradas:**
- Rei do fundo indo para coluna vazia;
- coluna → coluna que não revela, não libera carta para a fundação, não abre lugar para a reserva e não esvazia coluna com Rei útil;
- fundação → coluna que não habilita nada;
- a jogada que desfaz a anterior.

**Ciclo da dica:** o cursor é `{ boardVersion, index }`. Ao apertar "Dica", se `boardVersion` mudou, `index = 0`; senão, `index = (index + 1) % total`.

**Clique inteligente** (spec):
1. Fundação (só carta única, não vinda da fundação).
2. Coluna **não vazia**, da esquerda para a direita.
3. Coluna vazia, só para Rei que não esteja já no fundo da coluna de origem.
4. Sem destino: tremida.

**Auto-jogar:** candidatos são o topo do descarte e os topos das colunas, ordenados por valor (empate: descarte, depois colunas da esquerda para a direita). Envia para `findFoundationFor` até não haver mais candidato, no máximo 52 passos. O lote vira **1** entrada no histórico.

**Auto-completar** (lema): com o estoque e o descarte vazios e tudo virado para cima, a carta de menor valor fora das fundações está sempre no topo e sempre cabe. Por isso `nextAutoCompleteMove` nunca devolve `null` antes da 52ª carta.

### 8.h Desafio diário e partidas vencíveis (resumo)

- **`dailySeed(date, list)`:**
  - `day = floor(Date.UTC(ano, mês, dia locais) / 86.400.000)`;
  - `índice = ((day − DAILY_EPOCH_DAY) mod n + n) mod n` em `daily.json`, com 3.650 seeds vencíveis pré-embaralhadas;
  - sem lista: `fmix32((day ^ 0x5a6e7271) >>> 0)` (determinístico, mas sem garantia de solução);
  - `DAILY_CONFIG` = virar 1, Padrão, cronometrado.
- **Solver** (Node, offline):
  - DFS com dominância por movimentos seguros e tabela de transposição;
  - macro-movimentos nesta ordem: → fundação; revelar; reserva → coluna ("comprar k vezes e jogar X", usando R); coluna → coluna só quando libera ou abre lugar; Rei → primeira coluna vazia; F → T só como macro de 2 passos;
  - limite de 500.000 nós;
  - **toda solução é validada por replay no motor real.**
- **Proteção:** `DEAL_VERSION = 1`. Mudar `SUITS`, `createDeck`, `shuffle` ou `deal` invalida as listas e o diário, e o CI quebra antes.

---

## 9. Estratégia de testes e definição de pronto

### 9.1 Visão geral

| Camada | Ferramenta | Onde ficam | Quando rodam |
|---|---|---|---|
| Motor (unitário + propriedades + goldens + benchmarks) | Vitest 5 + fast-check 4 (`@fast-check/vitest`) | `src/engine/*.test.ts`, `*.bench.ts` | A cada commit (`npm run ci`). Os testes `slow` rodam à noite ou sob demanda (`npm run test:slow`) |
| Layout e controlador (puros) | Vitest | `src/layout/*.test.ts`, `src/controller/*.test.ts` | A cada commit |
| Stores e persistência | Vitest (relógio falso, `localStorage` do jsdom) | `src/store/*.test.ts` | A cada commit |
| Componentes | Vitest + Testing Library + jsdom (`MotionGlobalConfig.skipAnimations = true`) | `src/**/*.test.tsx` | A cada commit |
| e2e | Playwright 1.63 (Pixel 7, `?anim=off`, seed fixa, `window.__game`) | `tests/e2e/*.spec.ts` | Antes de cada release, e no CI se houver |
| Manual no aparelho | Checklist do §9.6 | — | No fim das Etapas 5 e 12 e a cada release |

**Cobertura mínima** (definida no `vite.config.ts`):

| Pasta | Linhas | Funções | Ramos |
|---|---|---|---|
| `src/engine/**` | 95% | 95% | 90% |
| `src/controller/**` | 85% | — | 80% |
| `src/engine/solver/**` | fora da cobertura (tem testes próprios) | | |

### 9.2 Testes unitários do motor

| Arquivo | O que cobre |
|---|---|
| `rng.test.ts` | Vetores fixos de `mulberry32` (5 primeiros valores das seeds 1 e 482913); `shuffle` é permutação; uniformidade por qui-quadrado (`slow`) |
| `deck.test.ts` | 52 ids únicos; distribuição 28/24; a coluna `n` tem `n−1` ocultas e o topo virado; **golden** de `newGame(1)` e `newGame(482913)`; `DEAL_VERSION` |
| `rules.test.ts` | Tabela da seção 5 em `test.each` (origem × destino × permitido); exemplos do PDF; coluna vazia só aceita Rei (inclusive bloco que começa por Rei); bloco do meio; carta oculta; F→F; F→T desligado; mesma pilha; `cardIndex` inválido. Com `autoFlip=false`: (a) 6♥ sobre um 7♠ **oculto** no topo é recusado; (b) um Rei numa coluna só com ocultas é recusado; (c) `getValidTargets` e `findSmartDestination` não devolvem essa coluna |
| `actions.test.ts` | Auto-flip (um resultado e o evento `cardFlipped`); `autoFlip=false` (`flip` legal, +5); `draw` 1/3 e "restam menos de 3"; sequência do `wasteFanCount`; `recycle` (ordem preservada, cartas viradas para baixo, limites, os 3 motivos); `moveCount` |
| `scoring.test.ts` | Cada linha das tabelas Padrão e Vegas; piso 0; 15 × 10; −52/+5/−5 e cumulativo; −100 no virar 1; A6 no virar 3; `tick`; bônus com 30.000 ms (nenhum), 30.500 ms (23.333) e 31 s (22.580); `none` = 0; `resolveConfig` no Vegas (virar 3 → `maxRecycles` 2; virar 1 → 0) |
| `undo.test.ts` | `restoreSnapshot` mantém `elapsedMs` e reconcilia os ticks; cascata = 1 entrada; lote = 1 entrada; `canUndo` após a vitória e no Vegas |
| `autoplay.test.ts` | Tabela de `isSafeToAutoPlay`; ordem do lote; lema do auto-completar (propriedade); a cascata não devolve à fundação a carta que o jogador acabou de tirar dela (F→T de um 2 com `autoPlaySafe` ligado deixa o 2 na coluna) |
| `smartClick.test.ts` | Prioridades (1)(2)(3); Rei do fundo; bloco do meio não vai para a fundação; origem na fundação |
| `hints.test.ts` | Uma posição por prioridade P0–P11 (inclusive veredito `unknown` + estoque não vazio → dica `stock`); filtros de jogadas inúteis; anti-reversão; ciclo; dica vazia em posição bloqueada |
| `status.test.ts` | `reachableWasteTops` contra força bruta; casos `dead` (sem nenhuma ação legal), `stuck` e "só via F→T"; `stuck` → `dead` ao acabarem as reciclagens; `unknown` ≠ `blocked`; correção (`slow`) |
| `invariants.test.ts` | Cada invariante quebrada à mão gera a mensagem esperada |
| `replay.test.ts` / `serialize.test.ts` | O replay é igual ao estado ao vivo (inclusive o `score` com ticks); 1 `LogEntry` = 1 `HistoryEntry`; o replay nunca roda a cascata (gravar com `autoPlaySafe` ligado e reproduzir com ele desligado, e o contrário, dá o mesmo estado e a mesma pilha); ida e volta em JSON; `undoPolicy` preservada; rejeita versão inválida |
| `daily.test.ts` / `seeds.test.ts` | Mesma data → mesma seed; troca de horário de verão; `pickSeed` evita as recentes; soluções da lista terminam em `won` |
| `regression.test.ts` | Partidas reportadas (seed + log) comparadas com um snapshot do estado final |

### 9.3 Propriedades (fast-check)

```ts
import { fc, test } from '@fast-check/vitest';   // plano B: fc.assert(fc.property(...)) dentro de it()
const arbConfig = fc.record({                     // Omit<GameConfig, 'maxRecycles'>: resolveConfig calcula o limite
  drawCount: fc.constantFrom(1, 3), scoring: fc.constantFrom('standard', 'vegas', 'none'),
  vegasCumulative: fc.boolean(), autoFlip: fc.boolean(), allowFoundationToTableau: fc.boolean(), timed: fc.boolean(),
}).map(resolveConfig);

test.prop([fc.nat(), arbConfig, fc.array(fc.nat(), { maxLength: 400 }), fc.boolean()])(
  'ações legais mantêm invariantes e o desfazer é exato',
  (seed, config, picks, autoSafe) => {
    let s = newGame(seed, config);
    for (const p of picks) {
      const acts = getLegalActions(s); if (!acts.length || s.status === 'won') break;
      const r = playTurn(s, acts[p % acts.length]!, { autoPlaySafe: autoSafe });
      expect(r.ok).toBe(true); if (!r.ok) return;
      expect(validateState(r.state)).toEqual([]);
      expect(restoreSnapshot(r.state, s)).toEqual({ ...s, status: 'playing' });
      if (config.scoring === 'standard') expect(r.state.score).toBeGreaterThanOrEqual(0);
      s = r.state;
    }
  });
```

Outras propriedades:
- `getLegalActions` só devolve ações que `playTurn` aceita, e `isLegalMove` concorda com `applyMove`.
- Determinismo: mesma seed + mesmas escolhas → estados iguais.
- `tick` intercalado com `restoreSnapshot` nunca deixa o Padrão negativo.
- No Vegas, `score` fica entre o inicial e o inicial + 260.
- De qualquer estado com `canAutoComplete`, `autoComplete` termina em `won` em ≤ 52 passos.
- `computeLayout` (1.000 seeds + jogadas aleatórias): toda carta fica dentro da sua região, `maxColumnBottom ≤ tabBottom` e as faixas `hit` cobrem as colunas sem buracos.

### 9.4 Stores, controlador e componentes

- **Stores:**
  - desfazer com tempo (A7);
  - lote = 1 entrada; cascata = mesma entrada;
  - política do Vegas congelada (`session.undoPolicy`; mudar `undoInVegas` no meio da partida não altera `canUndo`);
  - refazer zerado por ação nova;
  - jogada inválida não muda nada (nem o relógio);
  - `newGame`/`restart` zeram `past`, `future`, `hintCursor` e a `session`;
  - ciclo do bloqueio: a `BlockedSheet` não reabre depois de "Continuar olhando"; `pause('blocked')` enquanto bloqueado;
  - `pause`/`resume` idempotentes; oculto → visível → fechar a `PauseOverlay` deixa `pausedBy = []`;
  - `inputLock` bloqueia `dispatch`;
  - ida e volta pela persistência (save → replay → mesmo estado e mesma pilha);
  - save corrompido é descartado;
  - migração de `settings`.
- **Controlador:** reducer puro (`machine.test.ts`) com uma sequência de eventos por transição do diagrama, cobrindo:
  - limiar por tipo de ponteiro;
  - duplo clique × seleção;
  - Esc;
  - perda de captura;
  - lock e pulo;
  - toque longo;
  - `contextmenu` com mouse × toque.
- **`hitTest` / `dropTarget` / `focusGraph`:** layouts sintéticos; maior interseção usando o retângulo da **primeira** carta (bloco de 5 cartas cruzando duas zonas); empate; interseção zero; área mínima opcional; faixa visível × topo.
- **Componentes:**
  - `Card` não re-renderiza ao mudar o estado (contador de render);
  - `HudPanel` formata Vegas e tempo;
  - `SettingsSheet` aplica regras só na próxima partida;
  - `ImageButton` desabilitado tem `aria-disabled`;
  - `OverlayHost` com Esc e foco.

### 9.5 e2e (Playwright)

**Configuração:**
- `playwright.config.ts` com `devices['Pixel 7']` e `webServer` em array: `[{ command: 'npm run dev', port: 5173 }, { command: 'VITE_E2E=1 npm run build && vite preview --port 4173 --strictPort', port: 4173 }]` (o segundo servidor entra na Etapa 13);
- `projects`: o padrão usa `baseURL: 'http://localhost:5173'`; o projeto `offline` usa `baseURL: 'http://localhost:4173'` e `testMatch: /offline\.spec/`, porque só o build servido pelo `vite preview` tem service worker;
- as páginas abrem com `?seed=<n>&anim=off`;
- o estado é inspecionado por `window.__game` (exposto em DEV/test e, no build de preview, com `VITE_E2E=1`).

| Spec | Roteiro |
|---|---|
| `boot.spec.ts` | Carrega, mostra o progresso, entra na mesa; um toque pula a distribuição |
| `drag.spec.ts` | Seed fixa: arrasta uma carta conhecida para um destino válido e outra para um inválido (volta); confere o estado |
| `smart-tap.spec.ts` | Toque leva à fundação ou à coluna; sem destino, o estado não muda |
| `undo-hint.spec.ts` | Jogar, desfazer, refazer pelo menu; a dica cicla |
| `win.spec.ts` | `__game.load(fixtureQuaseVencida)` → "Concluir" → `VictoryOverlay`; estatísticas +1 |
| `settings.spec.ts` | Mudar a mão (as cartas trocam de lado), recarregar (persistiu); mudar para virar 3 (só vale na próxima partida); em 1366×768 (`wide`), clicar em cada botão dos trilhos abre o que deve (a `Table` não cobre os trilhos) |
| `offline.spec.ts` | Projeto `offline` (build PWA no `vite preview`, porta 4173), `context.setOffline(true)`, recarregar e jogar |
| `monkey.spec.ts` (Etapa 13) | 500 toques e arrastes aleatórios com seed; sem erro no console; `validateState` OK |

### 9.6 Checklist manual no aparelho Android

Usar pelo menos 1 aparelho modesto (2–3 GB de RAM) e 1 intermediário. Registrar modelo, versão do Android e versão do WebView.

**Instalação e abertura**
- [ ] Instalação limpa do APK; abre em modo avião.
- [ ] Splash → carregamento → mesa sem flash branco. Tempo até a mesa ≤ 3 s (registrar).

**Jogo**
- [ ] Distribuição suave; um toque pula.
- [ ] Arrastar com o polegar: coluna → coluna, bloco do meio, descarte → fundação. Soltar fora volta.
- [ ] Clique inteligente em cada caso, inclusive a tremida. Modo clássico: seleção/destino e duplo toque.
- [ ] Virar 1 e virar 3: leque, reciclagem, ⊘ no Vegas.
- [ ] Desfazer várias vezes com o tempo correndo; refazer pelo menu; dica cicla.
- [ ] Auto-completar → vitória: confete, cascata, som e vibração.
- [ ] Forçar um bloqueio (Vegas virar 1 até o fim do estoque) → `BlockedSheet` com os botões certos.

**Sistema**
- [ ] Botão voltar em cada contexto (arraste, seleção, folha aberta, mesa limpa).
- [ ] Segundo plano e volta: cronômetro pausado, música pausada, `PauseOverlay`.
- [ ] Encerrar o app nos recentes e reabrir: a partida volta com o desfazer funcionando.
- [ ] Barra de status e navegação (gestos e 3 botões): nada coberto.
- [ ] Fonte do sistema no máximo: o HUD não quebra (`TextZoom` em 100%).
- [ ] Modo escuro do sistema: o app continua claro (`color-scheme: light`), os ícones das barras do sistema ficam escuros e legíveis (`SystemBars style: 'LIGHT'`) e o splash e as faixas sob as barras ficam em `#BFE5FD`.
- [ ] TalkBack: anuncia as jogadas; os botões têm rótulo.

**Desempenho**
- [ ] Sessão de 15 min: sem aquecimento anormal. Memória no `chrome://inspect` ≤ 200 MB. fps registrado (distribuição e arraste).

### 9.7 Definição de pronto

**Uma etapa está pronta quando:**
- todas as tarefas estão marcadas e os **critérios de aceite** estão cumpridos;
- `npm run ci` passa (typecheck, lint, `assets:check`, testes com cobertura, build);
- não há P0 em aberto da etapa;
- o README foi atualizado (scripts e decisões novas);
- quando a etapa mexe em interação ou visual, o teste manual foi registrado (desktop + celular pelo `vite --host`).

**O release do MVP está pronto quando:**
- as etapas 0–9 (sem os opcionais), 11, 12 e 13 estão prontas;
- a F2 (`botao_diario_sem_badge`) foi entregue, sem fallback (senão o "!" desenhado fica permanente e sem significado);
- os e2e passam;
- o checklist do §9.6 passou em 2 aparelhos;
- **as metas foram atingidas:**

  | Meta | Valor |
  |---|---|
  | Frame p95 na distribuição e no arraste (aparelho modesto) | ≤ 22 ms |
  | Partida fria até a mesa | ≤ 3 s |
  | Bundle JS inicial | ≤ 150 KB gz |
  | Precache do PWA | ≤ 4 MB |
  | APK | ≤ 12 MB |

- a acessibilidade está ok: partida inteira pelo teclado, rótulos em todos os botões, contraste dos textos ≥ 4,5:1 (exceto os rótulos já desenhados na arte), anúncios funcionando;
- licenças e créditos estão completos;
- não há erro no console durante o `monkey.spec`.

### 9.8 Integração contínua

O projeto ainda não tem repositório remoto. O script `npm run ci` roda tudo localmente.

Se o código for para o GitHub:
- use um repositório **privado** (por causa da arte, §10);
- crie um workflow com Node 22 + `npm ci` + `npm run ci` + `npx playwright install --with-deps chromium && npm run test:e2e`;
- rode os testes `slow` num job agendado (noturno).

---

## 10. Riscos e mitigações

| # | Risco | Prob. | Impacto | Mitigação |
|---|---|---|---|---|
| R1 | **Propriedade intelectual (Sanrio).** Cinnamoroll, Pompompurin, Keroppi e Badtz-Maru são marcas e obras protegidas. Ter sido gerado por IA não torna a arte livre | Alta (se publicar) | Alto | **Uso pessoal ou presente** (APK instalado à mão, PWA privado): risco prático baixo. **Não** publicar na Play Store, em lojas alternativas nem como PWA público com essa arte. Sem nomes Sanrio no `appId`, no nome do app e em repositório público. O pipeline permite trocar por personagens originais substituindo só `assets/` |
| R2 | Desempenho no WebView barato (≈156 camadas compostas da estrutura 3D, decodificação, molas) | Média | Alto | Camada plana sem remontagem; só `transform`/`opacity`; `will-change` pontual; perspectiva em CSS no pai (carta parada com `transform: none`); `img.decode()` no boot; tier sm/lg; qualidade automática com `low`, que renderiza o `Card` **sem 3D** (uma `<img>`, flip 2D, sem partículas); medir no aparelho desde a Etapa 5 |
| R3 | Memória de imagens | Média | Médio | sm = 192 px (≈10 MB decodificado para as 52 faces); fundo em WebP; versos compartilhados; nada de atlas acima de 4096 px |
| R4 | Tamanho do APK e do precache | Média | Médio | Imagens ≈2 MB (WebP); música ≤ 1,5 MB **fora do precache** (runtime cache), assim como os mp3; fonte do ícone de 1024 px apagada do `public/`; Lottie e Pixi sob demanda; metas no §9.7 |
| R5 | Áudio no Android (gesto, `AudioContext`, segundo plano, emenda do loop) | Média | Médio | Iniciar no 1º gesto; `suspend` pausa o `<audio>` da música **e** o contexto Web Audio (a WebView continua rodando em segundo plano), via `services/lifecycle.ts` + `appStateChange`; `html5` na música (plano B: Web Audio com loop curto); teste no aparelho [não verificado] |
| R6 | Franja branca nos PNGs | Certa (medida) | Baixo | `defringe({ band: 2 })` (validado em protótipo) só onde a arte fica sobre o céu (redondos, painéis, `clima_tempestade`); só `noise: 24` na barra e nos demais climas, para não corroer as nuvens sem contorno; contact sheet de cada asset sobre o fundo real de uso como QA |
| R7 | Glifo ♠ errado (4 cartas) e defeitos de arte de IA | Certa | Alto (confunde a regra) | Correção manual P0 **feita pelo usuário depois** (o pipeline usa a versão com defeito até lá, sem bloquear as etapas); contact sheet; F15 para o cosmético |
| R8 | Faltam Lottie, sons, mascote, ícone e splash | Certa | Médio | MVP sem Lottie (sprite + `motion`); sons CC0 da Kenney; mascote provisório recortado do mockup; ícone composto com assets existentes (F4) |
| R9 | Ecossistema muito novo (Vite 8/Rolldown, ESLint 10, Vitest 5, TS 6, motion 13, Capacitor 8) | Média | Médio | Versões fixadas e `package-lock.json` versionado; TS `~6.0.3` (não 7); stack validada num projeto de teste; não atualizar majors no meio do MVP |
| R10 | `@capacitor/assets` sem manutenção (2024) | Baixa | Baixo | Rodar via `npx` (evita a CLI v5 aninhada); plano B: *Image Asset Studio* do Android Studio |
| R11 | Áreas seguras / edge-to-edge (Android 15+) e `SystemBars` | Média | Médio | `insetsHandling:'css'` + `env()` com fallback; `style: 'LIGHT'` (semântica conferida nos tipos do core 8.5.2); tema do Android com `windowBackground` `#BFE5FD` para WebView < 140; sonda no `useViewport`; checklist §9.6 [insets: não verificado no aparelho] |
| R12 | Trava de orientação ignorada em telas grandes (Android 16) | Baixa | Baixo | Modo `wide` funcional também no APK [não verificado] |
| R13 | Zoom de texto do Android quebra o HUD | Média | Baixo | `@capacitor/text-zoom` **obrigatório** (`TextZoom.set({ value: 1 })`; o fator do sistema multiplica a fonte em qualquer unidade, inclusive `cqw`); opção de texto própria só nas folhas |
| R14 | Mudar o motor de distribuição invalida as seeds e o diário | Baixa | Alto | `DEAL_VERSION` + goldens + replay das soluções no CI |
| R15 | Análise de bloqueio lenta ou errada | Baixa | Médio | Duas fases com orçamento; `unknown` nunca avisa; suíte `slow` de correção; Worker se > 8 ms |
| R16 | Perda do keystore ou da senha | Baixa | Alto | Guardar o `.jks` fora do repositório com backup; senha num gerenciador; sem a chave, só dá para reinstalar (perdendo os dados) |
| R17 | Perda de progresso (o Android mata o app) | Média | Médio | Save por log com debounce + gravação imediata no `pause`; retomada por replay validada |
| R18 | Alvo de toque pequeno (faixa de 22 px) | Média | Médio | Clique inteligente por padrão; colunas contíguas; seleção visível; teclado e TalkBack |
| R19 | Escopo crescer (Pixi, Lottie, diário antes do MVP) | Média | Médio | Roadmap com marcos (§11); opcionais só depois do MVP no aparelho |
| R20 | iOS/Safari (PWA) sem háptico e com áudio mais restrito | Baixa (não é alvo) | Baixo | Falha silenciosa; não é plataforma-alvo |

---

## 11. Roadmap e próximos passos

### 11.1 Marcos

| Versão | Conteúdo | Etapas |
|---|---|---|
| **MVP (v1.0): "jogável e bonito no celular"** | Klondike completo (virar 1/3; Padrão, Vegas, sem pontuação); arraste, toque inteligente e teclado; animações; HUD e barra do mockup; Definições, Nova partida, Personalizar (verso, fundo); dica, desfazer/refazer, auto-jogar, auto-completar; vitória com confete e cascata; bloqueio provado; sons e vibração; mascote animado (PNG); estatísticas básicas; PWA offline; APK assinado | 0–9 (sem opcionais), 11, 12, 13 |
| **v1.1: Diário** | Partidas garantidamente vencíveis (solver + listas); desafio diário; Calendário com os climas; estatísticas detalhadas; badge dinâmico; frame "boquinha" do verso no estoque; arte final do mascote e das poses (F9, F10); fundo para paisagem e tablet (F11); F13, F15, F16 | 10 + arte P1 |
| **v1.2: Extras visuais** | Lottie (carregando, vitória, travado; F12) com `lottie-react`; brilho com PixiJS (lazy); rastro ao arrastar; corações e estrelas no ambiente; repintura dos ícones da barra (F18, parte P2); versos novos (F14); alto contraste para ouros (F17); verso com ursinho e frame de olhos abertos (F19) | opcionais da 9 + arte P2 |
| **Ideias futuras** (fora da spec atual) | Lembrete diário (`@capacitor/local-notifications` 8.3.1; Android 13+ pede `POST_NOTIFICATIONS`); conquistas; temas por personagem; outras variantes (Spider, FreeCell: o modelo de dados da spec permite, trocando só o módulo de regras) | — |

### 11.2 Decisões que dependem da dona do jogo

| Decisão | Proposta deste plano |
|---|---|
| Nome do app | "Paciência nas Nuvens" (sem nomes Sanrio) |
| `appId` (definitivo depois do 1º `cap add`) | `br.com.agatha.paciencianuvens` |
| Significado dos ícones de clima | Carimbos do Diário (§4.5) |
| Verso padrão | `cinnamoroll` (olhos fechados, sorrindo; um verso de olhos abertos só existe com o F19) |
| Exibição do Vegas | `−$52` no painel PONTOS |
| Música de fundo ligada por padrão | Sim, volume 35% |
| Auto-jogada segura ligada por padrão | Sim |
| Partidas só com solução (v1.1) | Sim |

### 11.3 Próximos passos imediatos

- [ ] 1. Confirmar as decisões do §11.2 (dá para seguir com os padrões propostos e ajustar depois, **exceto o `appId`**).
- [ ] 2. **Etapa 0:** `git init`, preparar as pastas (comandos no início da Etapa 0; `assets/` fica onde está) e criar o projeto Vite com os pacotes da etapa. *Setup mínimo (Vite/React/TS, ESLint, Vitest, Tailwind) feito em 2026-10-02; falta o pipeline de imagens.*
- [ ] 3. **Pendente do usuário:** corrigir o ♠ em `espadas_9`, `espadas_10`, `espadas_Q` e `espadas_K` (F1). Não bloqueia os passos seguintes: até lá o pipeline usa a versão com defeito, e o critério "13 Espadas mostram ♠" fica em aberto. Criar `botao_diario_sem_badge.png` (F2; tem fallback).
- [ ] 4. Escrever e rodar `scripts/build-assets.mjs`. Conferir os contact sheets.
- [ ] 5. **Etapa 1:** começar por `types`, `cards`, `rng`, `deck` e os goldens de `newGame`; depois `rules` com a tabela da seção 5 em `test.each`.
- [ ] 6. Em paralelo, sem bloquear o código:
  - escolher os sons CC0 (Kenney) e uma música CC0;
  - pedir ou gerar a arte P1 do mascote (F9, F10);
  - compor o ícone (F4).
- [ ] 7. Em paralelo: instalar o Android Studio (JDK 21 + SDK 36) e o ffmpeg, porque as instalações demoram.
- [ ] 8. Ao fim da Etapa 5, fazer o primeiro teste no celular pelo `vite --host`. Se o desempenho preocupar, adiantar a Etapa 12.

---

## Apêndices

### Apêndice A — `package.json` proposto (estado final do MVP)

> Na Etapa 0 entram só as dependências daquela etapa. As outras chegam com os comandos `npm i` de cada etapa. Este é o estado final esperado. Os opcionais da v1.2 **não** estão aqui.

```json
{
  "name": "paciencia-nas-nuvens",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "engines": { "node": ">=22.12" },
  "scripts": {
    "dev": "vite --host",
    "build": "tsc --noEmit -p tsconfig.app.json && vite build",
    "build:native": "tsc --noEmit -p tsconfig.app.json && vite build --mode native",
    "preview": "vite preview --host",
    "typecheck": "tsc --noEmit -p tsconfig.app.json && tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.e2e.json",
    "lint": "eslint .",
    "format": "prettier --write .",
    "test": "vitest",
    "test:run": "vitest run",
    "test:coverage": "vitest run --coverage",
    "test:slow": "SLOW=1 vitest run",
    "test:e2e": "playwright test",
    "assets:build": "node scripts/build-assets.mjs",
    "assets:check": "node scripts/build-assets.mjs --check",
    "audio:build": "node scripts/build-audio.mjs",
    "seeds:gen": "tsx scripts/gen-seeds.ts",
    "ci": "npm run typecheck && npm run lint && npm run assets:check && npm run test:coverage && npm run build",
    "icons:pwa": "cp resources/icon-only.png public/pwa-icon.png && npx @vite-pwa/assets-generator@2.0.0 public/pwa-icon.png && rm public/pwa-icon.png",
    "icons:android": "npx @capacitor/assets@3.0.5 generate --android --assetPath resources --iconBackgroundColor '#BFE5FD' --splashBackgroundColor '#BFE5FD'",
    "cap:sync": "npm run build:native && cap sync android",
    "android:run": "npm run cap:sync && cap run android",
    "android:live": "cap run android --live-reload --host $LAN_IP --port 5173",
    "android:open": "cap open android",
    "android:apk": "npm run cap:sync && cd android && ./gradlew assembleDebug",
    "android:release": "npm run cap:sync && cap build android --androidreleasetype APK --signing-type apksigner"
  },
  "dependencies": {
    "@capacitor/android": "^8.5.2",
    "@capacitor/app": "^8.1.1",
    "@capacitor/core": "^8.5.2",
    "@capacitor/haptics": "^8.0.2",
    "@capacitor/preferences": "^8.0.1",
    "@capacitor/splash-screen": "^8.0.2",
    "@capacitor/text-zoom": "^8.0.1",
    "@fontsource-variable/baloo-2": "^5.3.0",
    "@fontsource-variable/nunito": "^5.3.0",
    "canvas-confetti": "^1.9.4",
    "clsx": "^2.1.1",
    "howler": "^2.2.4",
    "motion": "^13.5.0",
    "radix-ui": "^1.6.7",
    "react": "^19.3.0",
    "react-dom": "^19.3.0",
    "tailwind-merge": "^3.7.0",
    "zustand": "^5.0.15"
  },
  "devDependencies": {
    "@capacitor/cli": "^8.5.2",
    "@eslint/js": "^10.0.1",
    "@fast-check/vitest": "^0.5.0",
    "@playwright/test": "^1.63.0",
    "@tailwindcss/vite": "^4.3.3",
    "@testing-library/dom": "^10.4.2",
    "@testing-library/jest-dom": "^7.0.1",
    "@testing-library/react": "^16.3.3",
    "@testing-library/user-event": "^14.6.7",
    "@types/canvas-confetti": "^1.9.0",
    "@types/howler": "^2.2.13",
    "@types/node": "^22.20.5",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.1.1",
    "@vitest/coverage-v8": "^5.0.3",
    "eslint": "^10.11.0",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.7",
    "fast-check": "^4.10.2",
    "globals": "^17.13.0",
    "jsdom": "^30.1.1",
    "prettier": "^3.9.9",
    "prettier-plugin-tailwindcss": "^0.8.1",
    "sharp": "^0.35.5",
    "tailwindcss": "^4.3.3",
    "tsx": "^4.23.15",
    "typescript": "~6.0.3",
    "typescript-eslint": "^8.71.0",
    "vite": "^8.3.2",
    "vite-plugin-pwa": "^1.3.0",
    "vitest": "^5.0.3",
    "workbox-window": "^7.4.1"
  }
}
```

**Notas:**
- O `android:release` lê o keystore e as senhas de variáveis de ambiente, via `capacitor.config.ts`. **Nunca** coloque senhas no script.
- `$LAN_IP` precisa estar exportado no shell.
- O `typecheck` final inclui o `tsconfig.e2e.json`, que só existe a partir da Etapa 5; até lá o script não tem esse trecho.
- O `icons:pwa` lê o `pwa-assets.config.ts` (fundo `#BFE5FD` no maskable e no apple) e apaga a cópia de 1024 px do `public/` no fim.
- Nos scripts, `#` fica entre aspas simples; sem elas, o shell trata o resto da linha como comentário.

### Apêndice B — `vite.config.ts`

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => {
  const isNative = mode === 'native'
  return {
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { host: true, port: 5173, strictPort: true },
    build: {
      target: 'baseline-widely-available',   // Chrome 111+; casa com android.minWebViewVersion
      assetsInlineLimit: 0,                  // nunca embutir cartas em base64
      sourcemap: !isNative,
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({                              // entra na Etapa 11
        disable: isNative,                   // APK: sem service worker
        injectRegister: null,                // registro manual em src/services/pwa.ts
        registerType: 'prompt',
        includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
        manifest: {
          name: 'Paciência nas Nuvens', short_name: 'Paciência', lang: 'pt-BR',
          display: 'standalone', orientation: 'portrait',
          background_color: '#BFE5FD', theme_color: '#70BFFD',
          icons: [
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,webp,svg,png,woff2,webm,json}'],   // .mp3 fora do precache
          globIgnores: ['**/pwa-icon.png', '**/musica-ceu*.webm'],            // música (≤ 1,5 MB) só em runtime cache
          runtimeCaching: [{
            urlPattern: ({ url }) => url.pathname.endsWith('.mp3'),
            handler: 'CacheFirst',
            options: { cacheName: 'audio-mp3', expiration: { maxEntries: 4 } },
          }, {
            urlPattern: ({ url }) => /musica-ceu.*\.webm$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'audio-music', expiration: { maxEntries: 2 } },
          }],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          navigateFallback: 'index.html',
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    test: {
      environment: 'jsdom',
      setupFiles: ['src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      coverage: {
        provider: 'v8',
        include: ['src/engine/**', 'src/controller/**', 'src/layout/**'],
        exclude: ['src/engine/solver/**', '**/*.bench.ts', '**/*.test.ts'],
        thresholds: {                                    // limites por glob: conferir a sintaxe na v5
          'src/engine/**': { lines: 95, functions: 95, branches: 90 },
          'src/controller/**': { lines: 85, branches: 80 },
        },
      },
    },
  }
})
```

**Notas:**
- As imagens são importadas pelo `src/assets/gen/manifest.ts` com imports estáticos. Isso dá URLs com hash, cache-busting nas atualizações do PWA e precache granular.
- No `tsconfig.app.json`, a partir da Etapa 11 (quando o pacote é instalado), inclua `"types": ["vite/client", "vite-plugin-pwa/client"]` [verificado: só `vite-plugin-pwa/react` não declara `virtual:pwa-register`]. Antes disso, só `"vite/client"`.

### Apêndice C — `capacitor.config.ts`

```ts
import type { CapacitorConfig } from '@capacitor/cli'

const env = process.env
const config: CapacitorConfig = {
  appId: 'br.com.agatha.paciencianuvens',   // DEFINITIVO antes do 1º `cap add` — sem nomes Sanrio
  appName: 'Paciência nas Nuvens',
  webDir: 'dist',
  backgroundColor: '#BFE5FD',
  server: { errorPath: 'webview-antigo.html' }, // WebView < minWebViewVersion → página ES5 de aviso (sem isso, só Logcat)
  android: {
    minWebViewVersion: 111,                 // Vite 8 + Tailwind 4 exigem Chrome 111+
    buildOptions: {
      releaseType: 'APK',
      signingType: 'apksigner',
      ...(env.ANDROID_KEYSTORE_PATH && {    // spread condicional: compatível com exactOptionalPropertyTypes
        keystorePath: env.ANDROID_KEYSTORE_PATH,
        keystorePassword: env.ANDROID_KEYSTORE_PASSWORD ?? '',
        keystoreAlias: env.ANDROID_KEY_ALIAS ?? 'paciencia',
        keystoreAliasPassword: env.ANDROID_KEY_PASSWORD ?? '',
      }),
    },
  },
  plugins: {
    // style 'LIGHT' = conteúdo (ícones) escuro sobre fundo claro; o padrão 'DEFAULT' segue o modo noturno
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover', style: 'LIGHT' },
    // backgroundColor/androidScaleType/showSpinner não valem na abertura (API de splash do Android 12):
    // a cor do splash vem do styles.xml (windowSplashScreenBackground), editado na Etapa 12
    SplashScreen: { launchAutoHide: false },
  },
}
export default config
```

Depois do `npx cap add android`, edite `android/app/src/main/AndroidManifest.xml` e adicione `android:screenOrientation="portrait"` na `<activity>`. Edite também `res/values/styles.xml` e `colors.xml` (splash e `windowBackground` em `#BFE5FD`; Etapa 12). O `cap sync` não sobrescreve essas edições.

### Apêndice D — `src/styles/index.css` (esqueleto do `@theme` do Tailwind v4)

```css
@import "tailwindcss";

/* Fontes self-hosted: SÓ o subset latin (cobre ç ã õ é). Não importar o index.css do fontsource. */
@font-face {
  font-family: "Baloo 2 Variable"; font-style: normal; font-display: swap; font-weight: 400 800;
  src: url("@fontsource-variable/baloo-2/files/baloo-2-latin-wght-normal.woff2") format("woff2-variations");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308,
                 U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {   /* conferir o nome exato do arquivo em node_modules/@fontsource-variable/nunito/files/ */
  font-family: "Nunito Variable"; font-style: normal; font-display: swap; font-weight: 200 1000;
  src: url("@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2") format("woff2-variations");
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308,
                 U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

@theme {
  /* Tipografia */
  --font-display: "Baloo 2 Variable", ui-rounded, system-ui, sans-serif;   /* HUD, títulos, rótulos */
  --font-sans: "Nunito Variable", ui-rounded, system-ui, sans-serif;       /* texto corrido */

  /* Céu (valores reais extraídos dos assets/mockup) */
  --color-ceu-50:  #F3F9FE;  --color-ceu-100: #E6F4FD;  --color-ceu-200: #BFE5FD;
  --color-ceu-300: #8FD3FD;  --color-ceu-400: #70BFFD;  --color-ceu-500: #4EA5FD;
  --color-ceu-600: #2E87E7;  --color-ceu-700: #1E6FD0;
  /* Linhas e tintas */
  --color-card-edge: #0684EA;  --color-outline: #4393E4;
  --color-slot-line: #97C9F5;  --color-slot-glyph: #8ABDEF;
  --color-ink: #3178CC;        --color-ink-strong: #1753A2;  --color-navy: #18293B;
  /* Naipes e acentos */
  --color-suit-red: #FC375E;   --color-suit-orange: #F59D18;
  --color-heart: #FD6FA6;      --color-heart-soft: #FEC8E0;  --color-alert: #FC647D;
  --color-star: #FCC85B;       --color-star-soft: #FEEE96;
  /* Superfícies */
  --color-cloud: #FBFCF9;      --color-bar: #F0F8FE;         --color-divider: #D7D7E8;

  /* Forma e profundidade */
  --radius-card: 6.5% / 4.8%;
  --shadow-card: 0 1px 2px rgb(23 83 162 / .28), 0 3px 8px rgb(23 83 162 / .14);
  --shadow-lift: 0 10px 22px rgb(23 83 162 / .30);
  --shadow-sheet: 0 -8px 30px rgb(23 83 162 / .18);

  /* Movimento (CSS; o resto fica em src/game/anim/transitions.ts) */
  --ease-mola: cubic-bezier(.34, 1.56, .64, 1);
}

@custom-variant reduced (@media (prefers-reduced-motion: reduce));

:root {
  color-scheme: light;
  --sat: max(env(safe-area-inset-top),    var(--safe-area-inset-top, 0px));
  --sab: max(env(safe-area-inset-bottom), var(--safe-area-inset-bottom, 0px));
  --sal: max(env(safe-area-inset-left),   var(--safe-area-inset-left, 0px));
  --sar: max(env(safe-area-inset-right),  var(--safe-area-inset-right, 0px));
  --veil-k: 1;                 /* intensidade do véu em degradê (§4.6): settings.veil / 35; número, NÃO usar em bg-white/[...] */
}

@layer base {
  html, body, #root { height: 100%; }
  html, body { overscroll-behavior: none; }
  body {
    @apply bg-ceu-200 font-sans text-ink-strong antialiased select-none;
    position: fixed; inset: 0;
    -webkit-tap-highlight-color: transparent;
  }
  button { touch-action: manipulation; }
  img { -webkit-user-drag: none; }
}

@utility safe-pt { padding-top: var(--sat); }
@utility safe-pb { padding-bottom: var(--sab); }
@utility card { aspect-ratio: 340 / 458; border-radius: var(--radius-card); }
```

O CSS posicional da mesa (`.card`, `.card-flip`, `.face`, `.table-root`, `.backdrop-veil`) fica em `src/styles/table.css`:

```css
.table-root { position:absolute; touch-action:none; user-select:none; -webkit-user-select:none; -webkit-touch-callout:none; }
.card { position:absolute; left:0; top:0; width:var(--cw); height:var(--ch); pointer-events:none; contain:layout style; }
.card-juice, .card-flip { position:absolute; inset:0; }
.card-juice { perspective:800px; }          /* perspectiva no pai: carta parada (rotY 0) fica com transform: none */
.card-flip { transform-style:preserve-3d; } /* só em high/medium; em low/off o Card é uma <img> plana (§5.7) */
.backdrop-veil { position:absolute; inset:0; pointer-events:none;
  background:linear-gradient(to bottom, rgb(255 255 255 / calc(.55 * var(--veil-k))) 0%,
    rgb(255 255 255 / calc(.38 * var(--veil-k))) 50%, rgb(255 255 255 / calc(.10 * var(--veil-k))) 100%); }
.face { position:absolute; inset:0; width:100%; height:100%; backface-visibility:hidden; -webkit-backface-visibility:hidden; }
.face.back { transform:rotateY(180deg); }
.card::before { content:""; position:absolute; inset:2px; border-radius:var(--radius-card); box-shadow:var(--shadow-card); }
.card-shadow-lift { position:absolute; inset:0; border-radius:var(--radius-card); box-shadow:var(--shadow-lift); opacity:0; }
.card-ring { position:absolute; inset:-3px; border-radius:var(--radius-card); box-shadow:0 0 0 3px #fff, 0 0 0 6px var(--ring-color, var(--color-star)); opacity:0; }
```

### Apêndice E — Assinatura do script de assets (`scripts/build-assets.mjs`)

```text
Uso:      node scripts/build-assets.mjs [--check] [--force] [--only cards|backs|ui|hud|weather|bg|deco] [--hc]
Entradas: assets/**  (arquivo de mesmo nome em assets/correcoes/ tem prioridade)
Saídas:   src/assets/gen/**  +  manifest.ts  +  sources.lock.json (commitado)  +  qa/contact-sheet-{cartas,ui}.png  +  .cache/assets.json (local)
Saída do processo: 0 = ok · 1 = com --check, as fontes divergem do sources.lock.json · 2 = entrada OBRIGATÓRIA faltando
Entradas opcionais: `optional: true` ausente → aviso, código 0 e `null` no manifest.
                    `fallback` → se a fonte não existe, usa a do fallback, código 0 e `isFallback: true` no manifest.
--check:  compara SHA-256 de cada fonte (inclusive correcoes/) + hash do CONFIG + versão do sharp com o sources.lock.json;
          não depende de mtime nem do .cache (funciona num clone novo e no CI). O .cache só pula trabalho local.
```

```js
// scripts/build-assets.mjs — esqueleto (núcleo validado em protótipo com sharp 0.35.5)
import sharp from 'sharp'
import { mkdir, access, writeFile, readFile, stat } from 'node:fs/promises'
import path from 'node:path'

export const CONFIG = {
  src: 'assets', fix: 'assets/correcoes', out: 'src/assets/gen', qa: 'qa', cache: '.cache/assets.json',
  card: { inset: 2, w: 340, h: 458, rx: 22, sizes: { sm: 192, lg: 340 }, webp: { quality: 82, alphaQuality: 90, effort: 6 } },
  ui:   { scales: { '1x': 0.5, '2x': 1 }, webp: { quality: 85, alphaQuality: 95, effort: 6 } },
  decoScales: { '1x': 0.5, '2x': 1 },
  bg:   { webp: { quality: 80, effort: 6 } },
  suits: { copas: 'H', ouros: 'D', espadas: 'S', paus: 'C' },
  ranks: { A: 1, J: 11, Q: 12, K: 13 },                     // 2..10 = número
  backs: { cinnamoroll: 'versos/verso_cinnamoroll_1', nuvens: 'versos/verso_nuvens_1' },
  backFrames: { 'cinnamoroll-boca': 'versos/verso_cinnamoroll_2' },   // sm e lg; NÃO entra em CARD_BACKS
  // defringe: band 2 só nos redondos (sobre o céu); barra = só noise 24 (nuvens sem contorno, fundo `bar`)
  buttons: { definicoes: 'botoes/botao_definicoes', diario: 'botoes/botao_diario',
             'diario-sem-badge': { from: 'correcoes/botao_diario_sem_badge', fallback: 'botoes/botao_diario',
                                   trimLike: 'botoes/botao_diario' },   // mesmo bbox/tela do original (404×421)
             jogar: 'botoes/botao_jogar', dica: 'botoes/botao_dica', desfazer: 'botoes/botao_desfazer',
             menu: { from: 'botoes/botao_menu', defringe: { band: 2 } },
             personagem: { from: 'botoes/botao_personagem', defringe: { band: 2 } } },
  buttonDefaults: { defringe: { band: 0, noise: 24 } },
  // F18 (recorte): ícone da barra = botão cortado logo acima da pílula; conferir por botão no contact sheet
  barIcons: { keys: ['definicoes', 'diario', 'diario-sem-badge', 'jogar', 'dica', 'desfazer'], cropBottom: 125 },
  hud: { pontos: 'hud/painel_pontos_vazio', tempo: 'hud/painel_tempo_vazio', jogadas: 'hud/painel_jogadas_vazio' },
  hudDefaults: { defringe: { band: 2 } },
  weather: { sol: 'hud/clima_sol_com_nuvem', parcial: 'hud/clima_parcialmente_nublado', nublado: 'hud/clima_nublado',
             chuva: 'hud/clima_chuva', neve: 'hud/clima_neve', noite: 'hud/clima_noite',
             tempestade: { from: 'hud/clima_tempestade', defringe: { band: 2 } } },   // vai para o selo do HUD (céu)
  weatherDefaults: { defringe: { band: 0, noise: 24 } },
  backgrounds: { ceuEstrelas: 'cenario/fundo_ceu_estrelas', ceuPastel: 'cenario/fundo_ceu_nuvens' },
  deco: {                                                   // P1, opcionais: existem a partir da Etapa 9
    'cinnamoroll-coracao': { from: 'mascote/cinnamoroll_coracao', optional: true },
    'arco-iris-urso': { from: 'mascote/arco_iris_urso', optional: true },
    ...Object.fromEntries(['feliz', 'triste', 'dormindo', 'comemorando', 'pensando']
      .map(p => ['mascote-' + p, { from: 'mascote/mascote_' + p, optional: true }])),   // poses F10
  },
}

/** Caminho da fonte: prefere assets/correcoes/<basename>.png */
export async function pick(rel) { /* … */ }
/** Recorta `inset` px e aplica máscara de retângulo arredondado (rx 22) */
export async function cardBase(file) {
  const { w, h, rx, inset } = CONFIG.card
  const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="100%" height="100%" rx="${rx}" fill="#fff"/></svg>`)
  return sharp(file).extract({ left: inset, top: inset, width: w, height: h })
    .composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
}
/** Zera α < noise; remove em `band` passadas pixels quase brancos encostados no exterior; zera semitransparentes claros; trim + 4 px */
export async function defringe(file, { band = 2, whiteMin = 215, noise = 24 } = {}) { /* … ver relatório de assets, protótipo full.mjs */ }
/** Redimensiona (lanczos3) e grava WebP; devolve dimensões para o manifest */
export async function emit(buf, rel, width, webpOpts) { /* → { rel, w, h } */ }
/** Amostra as cores do topo e da base (gradiente de letterbox) */
export async function sampleColors(file) { /* → { top: '#70BFFD', bottom: '#D8EFFD' } */ }
/** Grade de QA (13×4 para cartas; UI: cada asset sobre o fundo real de uso — #BFE5FD, bar #F0F8FE ou ceu-50) */
export async function contactSheet(entries, outFile, { cols, bg }) { /* … */ }
/** Gera src/assets/gen/manifest.ts com imports estáticos e metadados */
export async function writeManifest(entries) { /* … */ }
/** SHA-256 das fontes + hash do CONFIG + versão do sharp → src/assets/gen/sources.lock.json */
export async function writeLock(entries) { /* … */ }
async function main(argv) { /* .cache (mtime+tamanho) só como atalho local; --check compara com o sources.lock.json, sem escrever */ }
process.exitCode = await main(process.argv.slice(2))
```

**Forma do `manifest.ts` gerado:**

```ts
export type CardId = `${'H'|'D'|'C'|'S'}${1|2|3|4|5|6|7|8|9|10|11|12|13}`;
export interface Img { src: string; w: number; h: number }
export const CARD_FACES: Record<CardId, { sm: Img; lg: Img }>;
export const CARD_BACKS: { cinnamoroll: { sm: Img; lg: Img }; nuvens: { sm: Img; lg: Img } };
export type CardBackId = keyof typeof CARD_BACKS;            // 'cinnamoroll' | 'nuvens' (selecionáveis)
export const CARD_BACK_FRAMES: { cinnamoroll: { alt: { sm: Img; lg: Img } } };   // frame "boquinha" (não selecionável)
export const CARD_METRICS: { aspect: 340/458; radius: '6.5% / 4.8%'; rankBottom: .205; suitBottom: .33; indexRight: .29;
  offsetUp: { def: .34, min: .25 }; offsetDown: { def: .16, min: .06 }; wasteFan: { def: .30, min: .24 } };
export const HUD_PANELS: {
  pontos:  { img: { '1x': Img; '2x': Img }; value: { cx: .522, cy: .668, zoneW: .46 }; aspect: 428/291 };
  tempo:   { img: …; value: { cx: .587, cy: .628, zoneW: .50 }; aspect: 418/258 };
  jogadas: { img: …; value: { cx: .501, cy: .678, zoneW: .38 }; aspect: 421/300 };
};
export const UI_BUTTONS: Record<'definicoes'|'diario'|'diarioSemBadge'|'jogar'|'dica'|'desfazer'|'menu'|'personagem',
  { '1x': Img; '2x': Img; isFallback: boolean }>;                // isFallback só pode ser true no diarioSemBadge (F2 ausente)
export const UI_BAR_ICONS: Record<'definicoes'|'diario'|'diarioSemBadge'|'jogar'|'dica'|'desfazer',
  { '1x': Img; '2x': Img; isFallback: boolean }>;                // F18 (recorte acima da pílula)
export const WEATHER: Record<WeatherId, { '1x': Img; '2x': Img }>;
export const BACKGROUNDS: Record<'ceuEstrelas'|'ceuPastel', { img: Img; top: string; bottom: string }>;
export type BackgroundId = keyof typeof BACKGROUNDS;
export const DECO: Record<'cinnamorollCoracao'|'arcoIrisUrso', { '1x': Img; '2x': Img } | null>;   // null = ainda não existe
export const MASCOT_POSES: Partial<Record<'feliz'|'triste'|'dormindo'|'comemorando'|'pensando', { '1x': Img; '2x': Img }>>;
export function preloadList(tier: 'sm' | 'lg', back: CardBackId, bg: BackgroundId, dpr: number, showMascot: boolean): string[];
// preloadList inclui o DECO (não nulo) quando showMascot
```

### Apêndice F — `tsconfig.app.json` e esboço do `eslint.config.js`

```jsonc
// tsconfig.app.json
{
  "compilerOptions": {
    "target": "ES2022", "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext", "moduleResolution": "bundler", "jsx": "react-jsx",
    "strict": true, "noUncheckedIndexedAccess": true, "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true, "noFallthroughCasesInSwitch": true,
    "verbatimModuleSyntax": true, "isolatedModules": true, "noEmit": true, "skipLibCheck": true,
    "types": ["vite/client", "vite-plugin-pwa/client"],   // estado final; nas Etapas 0–10 só "vite/client"
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src"]
}
// tsconfig.node.json → vite.config.ts, capacitor.config.ts, playwright.config.ts, pwa-assets.config.ts, scripts/**/*.ts — "types": ["node"], "lib": ["ES2023"]
// tsconfig.e2e.json  → (Etapa 5) { "include": ["tests/**/*.ts"], "compilerOptions": { "lib": ["ES2023","DOM"], "types": ["node"], "noEmit": true, "strict": true } }
// tsconfig.json      → { "files": [], "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.node.json" }, { "path": "./tsconfig.e2e.json" }] }
```

```js
// eslint.config.js (esboço; flat config verificado no projeto de teste)
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'

// pkgs: pacotes proibidos; dirs: pastas de src/ proibidas, bloqueadas pelo alias (@/x/*) E pelo caminho relativo (../x, ../../x/…)
const layer = (pkgs, dirs, message) => ['error', { patterns: [
  { group: [...pkgs, ...dirs.map(d => `@/${d}/*`)], message },
  ...(dirs.length ? [{ regex: `^(\\.\\./)+(${dirs.join('|')})(/|$)`, message }] : []),   // regex: suportado no ESLint 10
] }]

export default tseslint.config(
  { ignores: ['dist', 'dev-dist', 'android', 'coverage', 'src/assets/gen', 'playwright-report', 'test-results'] },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  reactHooks.configs.flat['recommended-latest'],
  {
    languageOptions: { globals: globals.browser, parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    plugins: { 'react-refresh': reactRefresh },
    rules: { 'react-refresh/only-export-components': ['warn', { allowConstantExport: true }] },
  },
  // JS (eslint.config.js, scripts/*.mjs) não está em nenhum tsconfig: sem regras com tipo, senão "not found by the project service"
  { files: ['**/*.{js,mjs,cjs}'], extends: [tseslint.configs.disableTypeChecked] },
  { // CAMADA 1: motor puro
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': layer(['react', 'react-dom', 'zustand', 'motion', 'motion/*', 'howler', '@capacitor/*'],
        ['store', 'ui', 'game', 'controller', 'layout', 'services', 'fx'], 'O motor é puro (camada 1).'),
      'no-restricted-globals': ['error', 'window', 'document', 'performance', 'localStorage', 'navigator'],
      'no-restricted-properties': ['error', { object: 'Math', property: 'random' }, { object: 'Date', property: 'now' }],
      'no-restricted-syntax': ['error', { selector: "NewExpression[callee.name='Date']", message: 'Datas entram por parâmetro.' }],
    },
  },
  { // CAMADA 2: controlador não conhece componentes
    files: ['src/controller/**/*.ts'],
    rules: { 'no-restricted-imports': layer(['react-dom'], ['ui', 'game'], 'O controlador recebe o diretor por injeção.') },
  },
  { files: ['src/layout/**/*.ts'], ignores: ['src/layout/useViewport.ts'],
    rules: { 'no-restricted-imports': layer(['react'], ['store', 'ui', 'game'], 'Layout é geometria pura.') } },
  { files: ['src/store/**/*.ts'],
    rules: { 'no-restricted-imports': layer([], ['ui', 'game'], 'Stores não importam componentes.') } },
  { files: ['src/services/**/*.ts'],
    rules: { 'no-restricted-imports': layer([], ['store', 'ui', 'game'], 'Serviços recebem configuração e callbacks por parâmetro.') } },
  { files: ['scripts/**', '*.config.ts'], languageOptions: { globals: globals.node } },
)
```

Alternativa às regex: `eslint-plugin-import-x` (4.17.1, peer `eslint ^10` conferido) com `import-x/no-restricted-paths` por zonas. Só vale a pena com um resolver de TypeScript para os aliases `@/…`.

### Apêndice G — `.gitignore`

```gitignore
node_modules/
dist/
dev-dist/
coverage/
.cache/
playwright-report/
test-results/
android/app/build/
android/build/
android/.gradle/
android/local.properties
*.jks
*.keystore
.env*
!.env.example
.DS_Store
```

---

*Fim do plano. Atualize este documento quando uma decisão mudar: registre a mudança na seção afetada e na tabela §8.b (ambiguidades) ou §1.3 (conflitos).*
