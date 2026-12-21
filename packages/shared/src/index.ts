export type MaxNumber = 75 | 90;

export interface DrawState {
  maxNumber: MaxNumber;
  /** Números já sorteados, na ordem em que saíram. */
  drawn: number[];
}

export function isMaxNumber(value: unknown): value is MaxNumber {
  return value === 75 || value === 90;
}

export function createDrawState(maxNumber: MaxNumber): DrawState {
  return { maxNumber, drawn: [] };
}

export function remainingNumbers(state: DrawState): number[] {
  const drawn = new Set(state.drawn);
  const remaining: number[] = [];
  for (let n = 1; n <= state.maxNumber; n += 1) {
    if (!drawn.has(n)) remaining.push(n);
  }
  return remaining;
}

export function currentNumber(state: DrawState): number | null {
  return state.drawn.length > 0 ? state.drawn[state.drawn.length - 1] : null;
}

export function isComplete(state: DrawState): boolean {
  return state.drawn.length >= state.maxNumber;
}

/**
 * Sorteia o próximo número sem repetir.
 * `pickIndex` recebe quantos números restam e devolve o índice escolhido —
 * a API injeta um gerador criptográfico; os testes injetam um determinístico.
 */
export function drawNext(
  state: DrawState,
  pickIndex: (remainingCount: number) => number,
): { state: DrawState; number: number | null } {
  const remaining = remainingNumbers(state);
  if (remaining.length === 0) return { state, number: null };

  const index = pickIndex(remaining.length);
  if (!Number.isInteger(index) || index < 0 || index >= remaining.length) {
    throw new RangeError(`Índice de sorteio fora do intervalo: ${index}`);
  }

  const number = remaining[index];
  return {
    state: { maxNumber: state.maxNumber, drawn: [...state.drawn, number] },
    number,
  };
}

/** Desfaz o último sorteio (o número volta para o globo). */
export function undoLast(state: DrawState): DrawState {
  return { maxNumber: state.maxNumber, drawn: state.drawn.slice(0, -1) };
}

export function resetDraw(state: DrawState): DrawState {
  return createDrawState(state.maxNumber);
}

/** Letra da coluna no bingo de 75 bolas (B 1–15, I 16–30, N 31–45, G 46–60, O 61–75). */
export function letterFor(number: number, maxNumber: MaxNumber): string | null {
  if (maxNumber !== 75 || number < 1 || number > 75) return null;
  return "BINGO"[Math.floor((number - 1) / 15)];
}

/** Agrupa os números do painel: 5 colunas BINGO (75) ou 9 dezenas (90). */
export function boardColumns(maxNumber: MaxNumber): { label: string; numbers: number[] }[] {
  if (maxNumber === 75) {
    return "BINGO".split("").map((label, column) => ({
      label,
      numbers: Array.from({ length: 15 }, (_, i) => column * 15 + i + 1),
    }));
  }
  return Array.from({ length: 9 }, (_, column) => {
    const start = column === 0 ? 1 : column * 10;
    const end = column === 8 ? 90 : column * 10 + 9;
    return {
      label: `${start}–${end}`,
      numbers: Array.from({ length: end - start + 1 }, (_, i) => start + i),
    };
  });
}
