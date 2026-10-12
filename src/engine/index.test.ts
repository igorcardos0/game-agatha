// @vitest-environment node
import { describe, expect, it } from 'vitest';
import * as engine from './index';
import {
  DEFAULT_CONFIG,
  decodeSave,
  encodeSave,
  getLegalActions,
  historyEntry,
  makeSave,
  newGame,
  playTurn,
  restoreSnapshot,
  tick,
  validateState,
  type GameState,
  type HistoryEntry,
} from './index';

describe('index (API pública)', () => {
  it('exporta exatamente a API combinada (mudar aqui é uma decisão, não um acidente)', () => {
    const api = `
      ALL_PILES COLUMNS DROP_TARGETS FOUNDATIONS STOCK WASTE
      DEAL_VERSION DEFAULT_CONFIG LETTER_SUIT PRESETS RANKS SAVE_VERSION SCORING SUIT_LETTER SUITS
      assertInvariants canAutoComplete canAutoPlayAny canFlip canPick canPlace canPlaceOnFoundation
      canPlaceOnTableau canUndo cardId colorOf createDeck deal decodeSave encodeSave explainAction
      explainMove findCard findFoundationFor findSmartDestination firstFaceUpIndex fmix32 fnv1a32
      foundationCount getLegalActions getLegalMoves getPile getValidTargets hiddenCount
      historyEntry initialScore isLegalAction isLegalMove isRank isSafeToAutoPlay isTimedScoring
      isValidRef isWon makeCard makeSave maxRecyclesFor mulberry32 newGame nextAutoCompleteMove
      nextAutoPlayMove normalizeSeed parseCardId pileKey playBatch playTurn profileKey replay
      resolveConfig restartGame restoreSnapshot samePile shuffle stockClickAction tick tickTo
      timeTicks topOf validateState victoryBonus withFace`;
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(Object.keys(engine).sort(byName)).toEqual(api.trim().split(/\s+/).sort(byName));
  });

  it('as transições cruas ficam dentro do motor', () => {
    const internals = [
      'applyAction',
      'applyMove',
      'applyMoveRaw',
      'draw',
      'recycle',
      'flip',
      'withPiles',
      'finalize',
      'autoPlayToFoundations',
      'autoComplete',
      'moveScoreDelta',
      'applyScore',
    ];
    for (const name of internals) expect(engine).not.toHaveProperty(name);
  });

  it('uma sessão completa só pela API pública: jogar, tempo, desfazer, salvar e retomar', () => {
    let game: GameState = newGame(2026, { ...DEFAULT_CONFIG, timed: true });
    const past: HistoryEntry[] = [];
    for (let i = 0; i < 40; i++) {
      game = tick(game, 1_500);
      const acts = getLegalActions(game);
      const r = playTurn(game, acts[(i * 31) % acts.length]!, { autoPlaySafe: true });
      if (!r.ok) throw new Error(r.reason);
      past.push(historyEntry(game, r.state, r.applied, 'tap'));
      game = r.state;
    }
    game = restoreSnapshot(game, past.pop()!.before);
    expect(validateState(game)).toEqual([]);
    const save = makeSave({
      game,
      past,
      undoPolicy: 'always',
      vegasBankAtStart: 0,
      dailyKey: null,
      savedAt: 0,
    });
    const r = decodeSave(encodeSave(save));
    expect(r.ok && r.state).toEqual(game);
    expect(r.ok && r.past.length).toBe(39);
  });
});
