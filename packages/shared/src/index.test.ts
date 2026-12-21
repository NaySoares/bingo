import { describe, expect, it } from "vitest";
import {
  boardColumns,
  createDrawState,
  currentNumber,
  drawNext,
  isComplete,
  letterFor,
  remainingNumbers,
  resetDraw,
  undoLast,
} from "./index.js";

describe("sorteio", () => {
  it("sorteia todos os números sem repetir e depois para", () => {
    let state = createDrawState(75);
    for (let i = 0; i < 75; i += 1) {
      const result = drawNext(state, () => 0);
      expect(result.number).not.toBeNull();
      state = result.state;
    }
    expect(new Set(state.drawn).size).toBe(75);
    expect(isComplete(state)).toBe(true);
    expect(drawNext(state, () => 0).number).toBeNull();
  });

  it("respeita o índice escolhido entre os restantes", () => {
    const state = { maxNumber: 90 as const, drawn: [1, 2, 3] };
    const result = drawNext(state, (count) => count - 1);
    expect(result.number).toBe(90);
    expect(currentNumber(result.state)).toBe(90);
    expect(remainingNumbers(result.state)).not.toContain(90);
  });

  it("rejeita índice fora do intervalo", () => {
    expect(() => drawNext(createDrawState(75), () => 75)).toThrow(RangeError);
  });

  it("desfazer devolve o último número e reiniciar limpa tudo", () => {
    let state = createDrawState(75);
    state = drawNext(state, () => 0).state;
    state = drawNext(state, () => 0).state;
    expect(undoLast(state).drawn).toEqual([1]);
    expect(resetDraw(state).drawn).toEqual([]);
    expect(undoLast(createDrawState(75)).drawn).toEqual([]);
  });
});

describe("letras e painel", () => {
  it("mapeia as letras do bingo de 75", () => {
    expect(letterFor(1, 75)).toBe("B");
    expect(letterFor(15, 75)).toBe("B");
    expect(letterFor(16, 75)).toBe("I");
    expect(letterFor(45, 75)).toBe("N");
    expect(letterFor(60, 75)).toBe("G");
    expect(letterFor(75, 75)).toBe("O");
    expect(letterFor(10, 90)).toBeNull();
  });

  it("monta o painel de 75 em 5 colunas e o de 90 em 9 dezenas", () => {
    const board75 = boardColumns(75);
    expect(board75.map((c) => c.label)).toEqual(["B", "I", "N", "G", "O"]);
    expect(board75.flatMap((c) => c.numbers)).toHaveLength(75);

    const board90 = boardColumns(90);
    expect(board90).toHaveLength(9);
    expect(board90.flatMap((c) => c.numbers)).toHaveLength(90);
    expect(board90[8].numbers).toContain(90);
  });
});
