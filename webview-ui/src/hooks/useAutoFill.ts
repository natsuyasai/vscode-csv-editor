import { useCallback, useState } from "react";
import { identityRowIndexMapper } from "@/components/editable-table/rowIndexMapper";
import { fillTarget, fillValues } from "@/utilities/autoFill";
import { isInRange, unionRange, type CellRange } from "@/utilities/cellRange";

type CellPosition = { row: number; col: number };
type CellUpdate = { rowIdx: number; colIdx: number; value: string };

const range = (start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, i) => start + i);

/** source の値を target の向きへ続けたときの、書き込むセル（行は表示位置） */
const buildFillCells = (
  source: CellRange,
  target: NonNullable<ReturnType<typeof fillTarget>>,
  valueAt: (row: number, col: number) => string
): CellUpdate[] => {
  const { vertical, backward } = target;
  // 縦は列ごと、横は行ごと（lines）に、並び（positions）を続ける
  const lines = vertical
    ? range(source.startCol, source.endCol)
    : range(source.startRow, source.endRow);
  const positions = vertical
    ? range(source.startRow, source.endRow)
    : range(source.startCol, source.endCol);
  const targets = vertical
    ? range(target.range.startRow, target.range.endRow)
    : range(target.range.startCol, target.range.endCol);
  if (backward) {
    // 値は元の範囲に近い順に作る
    targets.reverse();
  }
  return lines.flatMap((line) => {
    const cellAt = (position: number) =>
      vertical ? { row: position, col: line } : { row: line, col: position };
    const values = positions.map((position) => {
      const { row, col } = cellAt(position);
      return valueAt(row, col);
    });
    return fillValues(values, targets.length, backward).map((value, i) => {
      const { row, col } = cellAt(targets[i]);
      return { rowIdx: row, colIdx: col, value };
    });
  });
};

/**
 * オートフィル機能を提供するカスタムフック
 *
 * 選択範囲の右下のフィルハンドルを縦か横へドラッグすると、選択範囲全体の値を元に続きを入力します。
 * 値の続け方は utilities/autoFill を参照してください。
 *
 * 範囲はすべて「表示位置」(ソート・フィルター後の並び)で扱い、`data` の参照と
 * `updateCellsCallback` への書き込みは `viewToDataIndex` でデータ位置へ変換して行う。
 *
 * @param selectionRange - 現在の選択範囲。ハンドルがこの中にあれば範囲全体が元になる
 * @param onFilled - 書き込んだ後に、元の範囲とフィルした範囲を合わせた矩形を受け取る
 */
export const useAutoFill = <TData extends Record<string, unknown>>(
  data: TData[],
  updateCellsCallback?: (cells: CellUpdate[]) => void,
  viewToDataIndex: (viewIndex: number) => number | undefined = identityRowIndexMapper.toDataIndex,
  selectionRange?: CellRange | null,
  onFilled?: (filledRange: CellRange) => void
) => {
  const [sourceRange, setSourceRange] = useState<CellRange | null>(null);
  const [fillStartCell, setFillStartCell] = useState<CellPosition | null>(null);
  const [fillEndCell, setFillEndCell] = useState<CellPosition | null>(null);
  const [isFilling, setIsFilling] = useState(false);

  /**
   * フィルハンドルのドラッグ開始
   */
  const handleFillStart = useCallback(
    (row: number, col: number) => {
      setSourceRange(
        selectionRange && isInRange(selectionRange, row, col)
          ? selectionRange
          : { startRow: row, endRow: row, startCol: col, endCol: col }
      );
      setFillStartCell({ row, col });
      setFillEndCell({ row, col });
      setIsFilling(true);
    },
    [selectionRange]
  );

  /**
   * フィルハンドルのドラッグ中
   */
  const handleFillMove = useCallback(
    (row: number, col: number) => {
      if (!isFilling || !fillStartCell) return;
      setFillEndCell({ row, col });
    },
    [isFilling, fillStartCell]
  );

  /** 表示位置のセルの値（行が無ければ undefined） */
  const valueAt = useCallback(
    (row: number, col: number): string | undefined => {
      const dataRow = viewToDataIndex(row);
      if (dataRow === undefined || data[dataRow] === undefined) return undefined;
      const value = data[dataRow][`col${col}`];
      return typeof value === "string" ? value : "";
    },
    [data, viewToDataIndex]
  );

  /** source の値を、(row, col) まで続けて書き込む */
  const fillTo = useCallback(
    (source: CellRange, row: number, col: number) => {
      const target = fillTarget(source, row, col);
      if (!target) return;

      const cells = buildFillCells(source, target, (r, c) => valueAt(r, c) ?? "");
      // 範囲は表示位置で計算済み。書き込み先をデータ位置へ変換する
      const dataCells = cells.flatMap((cell) => {
        const dataRow = viewToDataIndex(cell.rowIdx);
        return dataRow === undefined ? [] : [{ ...cell, rowIdx: dataRow }];
      });
      if (dataCells.length > 0 && updateCellsCallback) {
        updateCellsCallback(dataCells);
        onFilled?.(unionRange(source, target.range));
      }
    },
    [valueAt, updateCellsCallback, viewToDataIndex, onFilled]
  );

  /**
   * フィルハンドルのドラッグ終了
   */
  const handleFillEnd = useCallback(() => {
    setIsFilling(false);
    setSourceRange(null);
    setFillStartCell(null);
    setFillEndCell(null);

    if (!isFilling || !sourceRange || !fillEndCell) return;
    fillTo(sourceRange, fillEndCell.row, fillEndCell.col);
  }, [isFilling, sourceRange, fillEndCell, fillTo]);

  /**
   * フィルハンドルのダブルクリック（Excel と同じ）。
   * 左の列（続きが無ければ右の列）の値が続いている行まで、下へ埋める
   */
  const handleFillDoubleClick = useCallback(
    (row: number, col: number) => {
      const source =
        selectionRange && isInRange(selectionRange, row, col)
          ? selectionRange
          : { startRow: row, endRow: row, startCol: col, endCol: col };
      /** 隣の列で、元の範囲のすぐ下から値が続いている最後の行（続きが無ければ元の範囲の最後の行） */
      const lastFilledRow = (neighborCol: number) => {
        let last = source.endRow;
        while (neighborCol >= 0 && (valueAt(last + 1, neighborCol) ?? "") !== "") {
          last++;
        }
        return last;
      };
      const byLeft = lastFilledRow(source.startCol - 1);
      const endRow = byLeft > source.endRow ? byLeft : lastFilledRow(source.endCol + 1);
      if (endRow > source.endRow) {
        fillTo(source, endRow, source.endCol);
      }
    },
    [selectionRange, valueAt, fillTo]
  );

  /**
   * ドラッグ中の範囲（元の範囲と、これからフィルする範囲）に含まれるかチェック
   */
  const isInFillRange = useCallback(
    (row: number, col: number): boolean => {
      if (!isFilling || !sourceRange || !fillEndCell) return false;

      const target = fillTarget(sourceRange, fillEndCell.row, fillEndCell.col);
      return isInRange(
        target ? unionRange(sourceRange, target.range) : sourceRange,
        row,
        col
      );
    },
    [isFilling, sourceRange, fillEndCell]
  );

  return {
    isFilling,
    fillStartCell,
    fillEndCell,
    handleFillStart,
    handleFillMove,
    handleFillEnd,
    handleFillDoubleClick,
    isInFillRange,
  };
};
