/** 行番号列の幅(px)。番号が切れないように桁数に合わせて広げる（大容量モードと同じ考え方） */
export const rowIndexWidth = (rowCount: number) => Math.max(40, String(rowCount).length * 8 + 16);
