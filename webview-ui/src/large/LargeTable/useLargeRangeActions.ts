import { MAX_RANGE_CELLS, type LargeOp, type LargeRange } from "@message/largeMessages";
import { useRef } from "react";
import { parseTsv, toTsv } from "../../utilities/tsv";
import type { FetchedRows, RowSource } from "../rowSource/RowSource";
import { HEADER_ROW, type CellPosition } from "./cellNavigation";
import {
  buildAppendOp,
  buildClearOps,
  buildPasteOps,
  planPaste,
  sliceRangeRows,
} from "./largeClipboard";
import {
  clearLimitMessage,
  copyLimitMessage,
  cutLimitMessage,
  deleteRowsLimitMessage,
  pasteLimitMessage,
  TRUNCATED_COLUMNS_MESSAGE,
} from "./largeLimits";
import { clampRange, rangeCellCount } from "./largeSelection";
import { isTextEntry } from "./textEntry";

/** コピー・貼り付けに使うクリップボード（既定は navigator.clipboard。Story・テストで差し替える） */
export type LargeTableClipboard = Pick<Clipboard, "readText" | "writeText">;

export interface UseLargeRangeActionsOptions {
  source: RowSource;
  /** false なら書き換えない（インデックス作成中・編集できない RowSource）。コピーはできる */
  editable: boolean;
  /** 選択している範囲（データ行だけ） */
  selection: LargeRange | null;
  /** 貼り付けた範囲を選択する（from が起点、to が選択中のセル） */
  selectRange: (from: CellPosition, to: CellPosition) => void;
  /** 削除した位置のセルを選択する */
  select: (cell: CellPosition) => void;
  /** 貼り付けで追加する行の負のハンドルを採番する */
  allocateHandle: () => number;
  clipboard?: LargeTableClipboard;
  /** 利用者に知らせるメッセージ（上限を超えたとき・失敗したとき）。null は前のメッセージを消す */
  onNotice?: (message: string | null) => void;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * 大容量モードの表の、選択した範囲への操作（コピー・切り取り・貼り付け・消去・行の削除）。
 * クリップボードの形式は通常モードと同じ TSV（utilities/tsv.ts）。
 * - コピー: 選択した範囲を表示順の位置で RowSource.getRange に要求し（拡張機能が読む）、TSV にしてクリップボードへ書く
 * - 切り取り: 対象の行を取り寄せてクリップボードへ書き、書けたら取り寄せた行のセルを空にする
 * - 貼り付け: クリップボードの TSV を選択の左上から貼り付ける（選択が整数倍なら繰り返す。largeClipboard.ts）。
 *   末尾の行を超える分は行を追加し、右端の列を超える分は切り詰めて知らせる
 * - 書き換える操作は、対象の行全体を RowSource.fetchRows で（未取得なら拡張機能から）取り寄せ、
 *   まとめて1回の applyOps で送る（Undo の1単位）。ハンドルは取り寄せたときの revision を添える。
 *   取り寄せの途中は、次の書き換えを受け付けない
 * - どれも10万セル（MAX_RANGE_CELLS）を超えたら送らずにメッセージを出す
 * - 編集欄・入力欄でのキー、Ctrl+Shift などの組み合わせは処理しない（既定の動作に任せる）
 */
export function useLargeRangeActions({
  source,
  editable,
  selection,
  selectRange,
  select,
  allocateHandle,
  clipboard,
  onNotice,
}: UseLargeRangeActionsOptions) {
  const busyRef = useRef(false);
  const clipboardOf = () => clipboard ?? navigator.clipboard;
  const bounds = () => ({ rowCount: source.rowCount, colCount: source.header.length });
  const notify = (message: string | null) => onNotice?.(message);

  /** 取り寄せと書き換えができる RowSource なら、その操作を返す */
  const rowAccess = () => {
    if (!editable || !source.fetchRows || !source.applyOps) {
      return null;
    }
    return {
      fetchRows: source.fetchRows.bind(source),
      applyOps: source.applyOps.bind(source),
    };
  };

  /** 書き換えを1つずつ実行する（実行中なら何もしない） */
  const runExclusive = (failure: string, task: () => Promise<void>) => {
    if (busyRef.current) {
      return;
    }
    busyRef.current = true;
    void (async () => {
      try {
        await task();
      } catch (error) {
        notify(`${failure}: ${reasonOf(error)}`);
      } finally {
        busyRef.current = false;
      }
    })();
  };

  const applyIfAny = (
    applyOps: (ops: LargeOp[], revision?: number) => void,
    ops: LargeOp[],
    target: FetchedRows
  ) => {
    if (ops.length > 0) {
      applyOps(ops, target.revision);
    }
  };

  /** コピーを始めたら true（範囲が無い・取得できない RowSource なら false） */
  const copy = (): boolean => {
    const range = clampRange(selection, bounds());
    if (!range || !source.getRange) {
      return false;
    }
    const count = rangeCellCount(range);
    if (count > MAX_RANGE_CELLS) {
      notify(copyLimitMessage(count));
      return true;
    }
    notify(null);
    const getRange = source.getRange.bind(source);
    void (async () => {
      try {
        const rows = await getRange(range);
        await clipboardOf().writeText(toTsv(rows));
      } catch (error) {
        notify(`コピーできませんでした: ${reasonOf(error)}`);
      }
    })();
    return true;
  };

  /** 切り取りを始めたら true（編集できない・範囲が無いなら false） */
  const cut = (): boolean => {
    const range = clampRange(selection, bounds());
    const access = rowAccess();
    if (!range || !access) {
      return false;
    }
    const count = rangeCellCount(range);
    if (count > MAX_RANGE_CELLS) {
      notify(cutLimitMessage(count));
      return true;
    }
    notify(null);
    runExclusive("切り取りできませんでした", async () => {
      const target = await access.fetchRows(range.startRow, range.endRow);
      await clipboardOf().writeText(toTsv(sliceRangeRows(target.rows, range)));
      applyIfAny(access.applyOps, buildClearOps(target, range, source.header.length), target);
    });
    return true;
  };

  /** 選択した範囲のセルを空にする。編集できない・範囲が無いなら false */
  const clear = (): boolean => {
    const range = clampRange(selection, bounds());
    const access = rowAccess();
    if (!range || !access) {
      return false;
    }
    const count = rangeCellCount(range);
    if (count > MAX_RANGE_CELLS) {
      notify(clearLimitMessage(count));
      return true;
    }
    notify(null);
    runExclusive("削除できませんでした", async () => {
      const target = await access.fetchRows(range.startRow, range.endRow);
      applyIfAny(access.applyOps, buildClearOps(target, range, source.header.length), target);
    });
    return true;
  };

  /** 表示位置 [startRow, endRow) の行を1回の編集で削除し、削除した位置の col 列を選択する */
  const deleteRows = (startRow: number, endRow: number, col: number): void => {
    const access = rowAccess();
    if (!access) {
      return;
    }
    const count = (endRow - startRow) * source.header.length;
    if (count > MAX_RANGE_CELLS) {
      notify(deleteRowsLimitMessage(count));
      return;
    }
    notify(null);
    runExclusive("行を削除できませんでした", async () => {
      const target = await access.fetchRows(startRow, endRow);
      if (target.handles.length === 0) {
        return;
      }
      applyIfAny(access.applyOps, [{ type: "deleteRows", handles: target.handles }], target);
      const rowCount = source.rowCount;
      select({ row: rowCount === 0 ? HEADER_ROW : Math.min(startRow, rowCount - 1), col });
    });
  };

  /** 貼り付けを始めたら true（編集できない・範囲が無いなら false） */
  const paste = (): boolean => {
    const range = clampRange(selection, bounds());
    const access = rowAccess();
    if (!range || !access) {
      return false;
    }
    runExclusive("貼り付けできませんでした", async () => {
      const text = await clipboardOf().readText();
      const plan = planPaste(range, parseTsv(text), bounds());
      if (!plan) {
        return;
      }
      if (plan.cellCount > MAX_RANGE_CELLS) {
        notify(pasteLimitMessage(plan.cellCount));
        return;
      }
      notify(null);
      const target = await access.fetchRows(plan.startRow, plan.endRow);
      const colCount = source.header.length;
      const values = Array.from({ length: plan.height }, (_, i) => plan.rowValues(i));
      const existing = plan.endRow - plan.startRow;
      const ops = buildPasteOps(
        target,
        { startCol: plan.startCol, values: values.slice(0, existing) },
        colCount
      );
      // 取り寄せる間に行が減っていたら、追加はしない
      const appended = target.rows.length === existing ? plan.appendRows : 0;
      if (appended > 0) {
        const handles = Array.from({ length: appended }, () => allocateHandle());
        ops.push(buildAppendOp(values.slice(existing), plan.startCol, handles, colCount));
      }
      applyIfAny(access.applyOps, ops, target);
      const pastedRows = target.rows.length + appended;
      if (pastedRows > 0) {
        // 選択中のセル（フォーカス）は左上に置き、表示位置を動かさない
        selectRange(
          { row: plan.startRow + pastedRows - 1, col: plan.startCol + plan.width - 1 },
          { row: plan.startRow, col: plan.startCol }
        );
      }
      if (plan.truncatedColumns) {
        notify(TRUNCATED_COLUMNS_MESSAGE);
      }
    });
    return true;
  };

  /**
   * 表（grid）の keydown。Ctrl+C / Ctrl+X / Ctrl+V（macOS は Cmd）を処理したら true（既定の動作を止める）
   */
  const handleClipboardKey = (e: React.KeyboardEvent, isEditing: boolean): boolean => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || isEditing || isTextEntry(e.target)) {
      return false;
    }
    const action = { c: copy, x: cut, v: paste }[e.key.toLowerCase()];
    const handled = action?.() ?? false;
    if (handled) {
      e.preventDefault();
    }
    return handled;
  };

  return { copy, cut, paste, clear, deleteRows, handleClipboardKey };
}
