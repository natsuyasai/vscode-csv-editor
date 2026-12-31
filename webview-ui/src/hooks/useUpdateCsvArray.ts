import { getRowId, inheritRowId } from "@/utilities/rowIdentity";
import type { StructureChange, StructureDirection } from "@/utilities/structureChange";
import { useHistory } from "./useHistory";

const NEW_COLUMN_HEADER = "new column";

/** 空ファイルから作る表の行数（1行目はヘッダー）と列数 */
const NEW_TABLE_ROW_COUNT = 3;
const NEW_TABLE_COLUMN_COUNT = 3;

/** 行・列の位置に紐づく設定を、元に戻す・やり直しに合わせるための操作（useStructureSettings） */
export interface StructureSettings<Saved> {
  /** 表から消える行・列の設定を取り出す */
  saveSettings: (axis: "row" | "column", indices: readonly number[]) => Saved;
  /** 並びの変化を元に戻す・やり直すときに設定を付け替え、履歴の反対側に残す変化を返す */
  restoreSettings: (
    change: StructureChange<Saved>,
    direction: StructureDirection
  ) => StructureChange<Saved>;
}

const span = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i);

export function useUpdateCsvArray<Saved = unknown>(
  csvArray: Array<Array<string>>,
  setCSVArray: (csv: Array<Array<string>>) => void,
  isIgnoreHeaderRow: boolean,
  /** 省略すると、設定の付け替えはしない */
  settingsRef?: React.RefObject<StructureSettings<Saved> | null>
) {
  const {
    setDataAndPushHistory,
    undo: undoHistory,
    redo: redoHistory,
    isEnabledUndo,
    isEnabledRedo,
  } = useHistory<string[][], StructureChange<Saved>[]>(setCSVArray);

  function undo() {
    const settings = settingsRef?.current;
    undoHistory(
      csvArray,
      settings
        ? (changes) => changes.map((change) => settings.restoreSettings(change, "undo"))
        : undefined
    );
  }

  function redo() {
    const settings = settingsRef?.current;
    redoHistory(
      csvArray,
      settings
        ? (changes) => changes.map((change) => settings.restoreSettings(change, "redo"))
        : undefined
    );
  }

  /** changes は行・列の並びの変化（行と列の両方が変わってもよい。互いに影響しない） */
  function setCSVArrayAndPushHistory(
    newArray: Array<Array<string>>,
    changes?: StructureChange<Saved>[]
  ) {
    setDataAndPushHistory(newArray, csvArray, changes);
  }

  function inserted(axis: "row" | "column", start: number, count: number): StructureChange<Saved> {
    return { kind: "insert", axis, indices: span(start, count) };
  }

  function deleted(axis: "row" | "column", indices: readonly number[]): StructureChange<Saved> {
    return {
      kind: "delete",
      axis,
      indices,
      saved: settingsRef?.current?.saveSettings(axis, indices),
    };
  }

  /** 行も列も存在しない状態（空ファイル） */
  function isEmptyCsv() {
    return csvArray.length === 0 || csvArray[0].length === 0;
  }

  /** 空ファイルに空の表を作る。1回の元に戻すで取り消せる */
  function createTable() {
    setCSVArrayAndPushHistory(
      Array.from({ length: NEW_TABLE_ROW_COUNT }, () =>
        Array<string>(NEW_TABLE_COLUMN_COUNT).fill("")
      )
    );
  }

  /** data 行の位置 insertRowIdx に空の行を count 行入れて、追加した行の行IDを返す */
  function insertRows(insertRowIdx: number, count: number): string[] {
    if (isEmptyCsv()) {
      // 空ファイルは1列のCSVとして作成する（ヘッダー有効時はヘッダー行も作る）
      const rows = Array.from({ length: count }, () => [""]);
      setCSVArrayAndPushHistory(isIgnoreHeaderRow ? rows : [[NEW_COLUMN_HEADER], ...rows]);
      return rows.map(getRowId);
    }
    const newRows = Array.from({ length: count }, () => csvArray[0].map(() => ""));
    // insertRowIdx はデータ行(ヘッダー行を除く)の位置。範囲外は先頭/末尾に丸める
    const headerOffset = isIgnoreHeaderRow ? 0 : 1;
    const dataRowCount = csvArray.length - headerOffset;
    const position = Math.min(Math.max(insertRowIdx, 0), dataRowCount) + headerOffset;
    setCSVArrayAndPushHistory(
      [...csvArray.slice(0, position), ...newRows, ...csvArray.slice(position)],
      [inserted("row", position, count)]
    );
    return newRows.map(getRowId);
  }

  function insertRow(insertRowIdx: number) {
    insertRows(insertRowIdx, 1);
  }

  /** 指定したデータ行をまとめて削除する */
  function deleteRows(deleteRowIndices: number[]) {
    const headerOffset = isIgnoreHeaderRow ? 0 : 1;
    const targets = new Set(
      deleteRowIndices
        .map((index) => index + headerOffset)
        .filter((position) => position >= headerOffset && position < csvArray.length)
    );
    setCSVArrayAndPushHistory(
      csvArray.filter((_, position) => !targets.has(position)),
      [
        deleted(
          "row",
          [...targets].sort((a, b) => a - b)
        ),
      ]
    );
  }

  function deleteRow(deleteRowIdx: number) {
    deleteRows([deleteRowIdx]);
  }

  function updateRow(updatedRows: Array<Record<string, string>>) {
    if (isIgnoreHeaderRow) {
      const updatedCSVArray = [
        ...updatedRows.map((row) => csvArray[0].map((_, colIndex) => row[`col${colIndex}`] || "")),
      ];
      setCSVArrayAndPushHistory(updatedCSVArray);
    } else {
      const updatedCSVArray = [
        csvArray[0],
        ...updatedRows.map((row) => csvArray[0].map((_, colIndex) => row[`col${colIndex}`] || "")),
      ];
      setCSVArrayAndPushHistory(updatedCSVArray);
    }
  }

  function updateCell(rowIdx: number, colIdx: number, text: string) {
    updateCells([{ rowIdx, colIdx, value: text }]);
  }

  function insertCols(insertColIdx: number, count: number) {
    if (isEmptyCsv()) {
      setCSVArrayAndPushHistory(isIgnoreHeaderRow ? [[""]] : [[NEW_COLUMN_HEADER]]);
      return;
    }
    const updatedCSVArray = csvArray.map((row, rowIdx) => {
      const newRow = [...row];
      const isHeaderRow = !isIgnoreHeaderRow && rowIdx === 0;
      const added = Array<string>(count).fill(isHeaderRow ? NEW_COLUMN_HEADER : "");
      newRow.splice(insertColIdx, 0, ...added);
      return inheritRowId(row, newRow);
    });
    setCSVArrayAndPushHistory(updatedCSVArray, [inserted("column", insertColIdx, count)]);
  }

  function insertCol(insertColIdx: number) {
    insertCols(insertColIdx, 1);
  }

  function deleteCols(deleteColIdx: number, count: number) {
    if (csvArray.length === 0) {
      return;
    }
    const updatedCSVArray = csvArray.map((row) => {
      const newRow = [...row];
      newRow.splice(deleteColIdx, count);
      return inheritRowId(row, newRow);
    });
    setCSVArrayAndPushHistory(updatedCSVArray, [deleted("column", span(deleteColIdx, count))]);
  }

  function deleteCol(deleteColIdx: number) {
    deleteCols(deleteColIdx, 1);
  }

  function updateCol(idx: number, text: string) {
    // ヘッダー行を無視している間はヘッダーが存在しない（先頭行はデータ行なので書き換えない）
    if (csvArray.length === 0 || isIgnoreHeaderRow || csvArray[0][idx] === text) {
      return;
    }
    const updatedCSVArray = csvArray.map((row, rowIdx) => {
      if (rowIdx !== 0) {
        return row;
      }
      const newRow = [...row];
      newRow[idx] = text;
      return inheritRowId(row, newRow);
    });
    setCSVArrayAndPushHistory(updatedCSVArray);
  }

  function moveColumns(sourceIdx: number, targetIdx: number) {
    const newCsvArray = csvArray.map((row) => {
      const newRow = [...row];
      const [movedCell] = newRow.splice(sourceIdx, 1);
      newRow.splice(targetIdx, 0, movedCell);
      return inheritRowId(row, newRow);
    });

    setCSVArrayAndPushHistory(newCsvArray, [
      { kind: "move", axis: "column", from: sourceIdx, to: targetIdx },
    ]);
  }

  function moveRows(sourceIdx: number, targetIdx: number) {
    // ヘッダー行を無視する場合、インデックス調整
    // sourceIdxとtargetIdxは実データの1行目を0としてくる
    // そのためヘッダー表示がある場合はcsvArrayの2要素目を0としてやってくるため補正が必要
    const correctionSourceIdx = isIgnoreHeaderRow ? sourceIdx : sourceIdx + 1;
    const correctionTargetIdx = isIgnoreHeaderRow ? targetIdx : targetIdx + 1;
    const offset = isIgnoreHeaderRow ? 0 : 1;
    const maxIdx = csvArray.length - 1;
    if (
      correctionSourceIdx < offset ||
      correctionTargetIdx < offset ||
      correctionSourceIdx > maxIdx ||
      correctionTargetIdx > maxIdx ||
      correctionSourceIdx === correctionTargetIdx
    ) {
      return;
    }
    const movingRow = csvArray[correctionSourceIdx];
    const newCsvArray = csvArray.filter((_, idx) => idx !== correctionSourceIdx);
    newCsvArray.splice(correctionTargetIdx, 0, movingRow);
    setCSVArrayAndPushHistory(newCsvArray, [
      { kind: "move", axis: "row", from: correctionSourceIdx, to: correctionTargetIdx },
    ]);
  }

  /**
   * 複数のセルを1回の履歴で書き換える。rowIdx はデータ行の位置。
   * 表の範囲外への書き込みは無視する（不揃いな行を作らない）。
   * `expand` を指定すると、足りない列を全行に、足りない行を末尾に足してから書き込む。
   * 足した行の行IDを返す
   */
  function updateCells(
    cells: Array<{ rowIdx: number; colIdx: number; value: string }>,
    { expand = false }: { expand?: boolean } = {}
  ): string[] {
    if (csvArray.length === 0) {
      return [];
    }

    const headerOffset = isIgnoreHeaderRow ? 0 : 1;
    const columnCount = csvArray[0].length;
    const requiredColumnCount = expand
      ? cells.reduce((max, { colIdx }) => Math.max(max, colIdx + 1), columnCount)
      : columnCount;
    const requiredRowCount = expand
      ? cells.reduce((max, { rowIdx }) => Math.max(max, rowIdx + 1 + headerOffset), csvArray.length)
      : csvArray.length;

    // 変わる行だけ、行IDを引き継いで作り直す。それ以外は同じ参照のまま使う
    const updatedCSVArray = [...csvArray];
    const copiedRows = new Set<number>();

    if (requiredColumnCount > columnCount) {
      csvArray.forEach((row, position) => {
        const isHeaderRow = !isIgnoreHeaderRow && position === 0;
        const added = Array<string>(requiredColumnCount - columnCount).fill(
          isHeaderRow ? NEW_COLUMN_HEADER : ""
        );
        updatedCSVArray[position] = inheritRowId(row, [...row, ...added]);
        copiedRows.add(position);
      });
    }
    while (updatedCSVArray.length < requiredRowCount) {
      copiedRows.add(updatedCSVArray.length);
      updatedCSVArray.push(Array<string>(requiredColumnCount).fill(""));
    }

    cells.forEach(({ rowIdx, colIdx, value }) => {
      const position = rowIdx + headerOffset;
      const isOutOfRange =
        rowIdx < 0 ||
        position >= updatedCSVArray.length ||
        colIdx < 0 ||
        colIdx >= requiredColumnCount;
      if (isOutOfRange || updatedCSVArray[position][colIdx] === value) {
        return;
      }
      if (!copiedRows.has(position)) {
        copiedRows.add(position);
        updatedCSVArray[position] = inheritRowId(csvArray[position], [...csvArray[position]]);
      }
      updatedCSVArray[position][colIdx] = value;
    });

    // 何も変わらない場合は履歴に積まない（やり直しの履歴も残す）
    if (copiedRows.size === 0) {
      return [];
    }
    setCSVArrayAndPushHistory(
      updatedCSVArray,
      [
        inserted("column", columnCount, requiredColumnCount - columnCount),
        inserted("row", csvArray.length, requiredRowCount - csvArray.length),
      ].filter((change) => change.kind === "move" || change.indices.length > 0)
    );
    return updatedCSVArray.slice(csvArray.length).map(getRowId);
  }

  return {
    createTable,
    insertRow,
    insertRows,
    deleteRow,
    deleteRows,
    updateRow,
    insertCol,
    insertCols,
    deleteCol,
    deleteCols,
    updateCol,
    updateCell,
    updateCells,
    moveColumns,
    moveRows,
    undo,
    redo,
    isEnabledUndo,
    isEnabledRedo,
  };
}
