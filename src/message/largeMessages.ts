/**
 * 大容量モード（`csv-editor.largeEditor`）専用のメッセージ。
 * 通常モードのメッセージ（messageTypeToExtension / messageTypeToWebview）とは type の接頭辞 `large/` で区別する。
 * 大容量モードは別 viewType・別 provider のため、通常モードの init/update は変更しない。
 * webview の App は最初に届くメッセージが `large/init` か `update` かで通常/大容量に分岐する。
 */

/** 1回の getRows で要求できる最大行数 */
export const MAX_ROWS_PER_REQUEST = 5000;

/** getRange（コピー用）で扱える最大セル数 */
export const MAX_RANGE_CELLS = 100_000;

/**
 * 編集操作。行は表示順の位置ではなくハンドルで指定する。
 * ハンドル: 0 以上＝元ファイルの行番号、負＝追加行（webview が採番）。
 */
export type LargeOp =
  /**
   * 行の置き換え。row は行全体で、cols があればそのうち書き換える列の番号。
   * webview の持つ行は古いことがある（先に送った編集や Undo が反映されていない）ので、拡張機能は今の行の
   * cols の列だけを row の値にする。省略は全ての列（モデル: formal/quint/largeRowEdit.qnt）
   */
  | { type: "setRow"; handle: number; row: string[]; cols?: number[] }
  /**
   * beforeHandle の行の直前に挿入。null は末尾。handles は追加行の負のハンドル（rows と同数）。
   * afterHandle があれば beforeHandle を使わず、その行の直後に挿入する（絞り込み・ソート中は、表示の上で次の行が
   * ファイルの上でも次とは限らないため。モデル: formal/alloy/viewOrder.als）
   */
  | {
      type: "insertRows";
      beforeHandle: number | null;
      afterHandle?: number;
      handles: number[];
      rows: string[][];
    }
  | { type: "deleteRows"; handles: number[] }
  | { type: "setHeader"; header: string[] };

/** コピー範囲（行は表示順の位置、end は排他）。セル数は MAX_RANGE_CELLS まで */
export interface LargeRange {
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

/** ソート条件。direction が null ならソート解除（2-3 で拡張する可能性あり） */
export type LargeSortDirection = "asc" | "desc" | null;

/** フィルタ条件（列ごとの部分一致。2-3 で拡張する可能性あり） */
export interface LargeFilterCondition {
  column: number;
  text: string;
}

export type LargeSearchDirection = "forward" | "backward";

/**
 * 適用中のソート・フィルタ（拡張機能が持つ表示順の条件）。
 * sort は1列だけ（null はソートなし）。filters は空でない条件だけ（空の条件は解除として扱う）
 */
export interface LargeQueryState {
  sort: { column: number; direction: "asc" | "desc" } | null;
  filters: LargeFilterCondition[];
}

export type LargeProgressKind = "index" | "sort" | "filter" | "search";

// ---- webview → 拡張機能 ----

export type LargeMessageToExtension =
  | { type: "large/ready" }
  | { type: "large/getRows"; reqId: number; start: number; count: number }
  /**
   * revision: op のハンドルを得たときに webview が持っていた revision（最後に受け取った
   * `large/invalidate` / `large/init` の revision）。保存・revert で行のハンドルの体系が変わるので、
   * 拡張機能はこれでどの体系のハンドルかを判断し、直前の保存の前のものなら付け替え、それより古いものは拒否する
   */
  | { type: "large/applyOps"; revision: number; ops: LargeOp[] }
  | { type: "large/sort"; jobId: number; column: number; direction: LargeSortDirection }
  | { type: "large/filter"; jobId: number; filters: LargeFilterCondition[] }
  /**
   * from: 検索開始位置（表示順の行位置）。
   * fromCol: 開始セルの列。渡すとセル (from, fromCol) の次（forward は右・下、backward は左・上）から探す。
   * 省略すると行 from の端（forward は左端、backward は右端）のセルから探す。端まで行ったら反対の端に折り返し、
   * 一周して開始セルに戻るまで探す（一致がそのセルだけなら、そのセルを返す）
   */
  | {
      type: "large/search";
      jobId: number;
      query: string;
      from: number;
      fromCol?: number;
      direction: LargeSearchDirection;
    }
  | { type: "large/cancel"; jobId: number }
  | { type: "large/getRange"; reqId: number; range: LargeRange }
  /** `large/flush` への応答。これより前に送ったメッセージは、拡張機能にすべて届いている */
  | { type: "large/flushed"; reqId: number };

// ---- 拡張機能 → webview ----

export type LargeMessageToWebview =
  | {
      type: "large/init";
      header: string[];
      rowCount: number;
      indexing: boolean;
      encoding: string;
      /** 制限している機能の表示名一覧 */
      restrictions: string[];
      /**
       * 次に使ってよい追加行の負のハンドル（これ以下の値から採番する）。
       * 文書がこれまでに受け取った負のハンドルの最小値 - 1（無ければ -1）。
       * webview の状態が失われて作り直されたときに、既にある追加行とハンドルが重ならないようにする
       */
      nextHandle?: number;
      /** この状態の revision（webview はこれを起点に invalidate を受け、applyOps に載せる） */
      revision?: number;
      /** 適用中のソート・フィルタ（rowCount はこれを当てた表示行数） */
      query?: LargeQueryState;
    }
  | { type: "large/rows"; reqId: number; start: number; rows: string[][]; handles: number[] }
  /**
   * 進捗。ソート・フィルタ・検索（jobId 付き）は、ジョブが終わると（完了・取り消し・失敗のいずれでも）
   * 必ず ratio: 1 を1回送る
   */
  | { type: "large/progress"; kind: LargeProgressKind; ratio: number; jobId?: number }
  /**
   * 行のキャッシュを捨てさせる（インデックス作成中の行数の増加、編集の適用、Undo/Redo、ソート・フィルタの後）。
   * rowCount は表示行数（ソート・フィルタ中はフィルタ後の行数）。
   * header はヘッダーが変わったかもしれないとき（setHeader の適用・Undo/Redo）に載せる。省略は「変わっていない」。
   * query はソート・フィルタの状態が変わったとき（適用・解除・revert での解除）に載せる。省略は「変わっていない」
   */
  | {
      type: "large/invalidate";
      revision: number;
      rowCount: number;
      header?: string[];
      query?: LargeQueryState;
    }
  | { type: "large/searchResult"; jobId: number; match: { row: number; col: number } | null }
  | { type: "large/range"; reqId: number; rows: string[][] }
  /**
   * 保存の前の確認。webview は受け取ったら `large/flushed` を返す。
   * 保存のキー操作は、webview の postMessage より先に VSCode へ届くことがあるので、
   * 応答を待ってから書き出して、確定した直後の編集を取りこぼさない
   */
  | { type: "large/flush"; reqId: number }
  /** jobId は失敗・取り消し（保存・revert による）したソート・フィルタ・検索のジョブ */
  | { type: "large/error"; message: string; reqId?: number; jobId?: number };

// ---- 型ガード ----

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 有限な 0 以上の整数 */
const isNonNegInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/** 有限な整数（負のハンドルを許す） */
const isInt = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((cell) => typeof cell === "string");

const isRows = (value: unknown): value is string[][] =>
  Array.isArray(value) && value.every(isStringArray);

const isIntArray = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every(isInt);

function isLargeOp(value: unknown): value is LargeOp {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.type) {
    case "setRow":
      return (
        isInt(value.handle) &&
        isStringArray(value.row) &&
        (value.cols === undefined || (Array.isArray(value.cols) && value.cols.every(isNonNegInt)))
      );
    case "insertRows":
      return (
        (value.beforeHandle === null || isInt(value.beforeHandle)) &&
        (value.afterHandle === undefined || isInt(value.afterHandle)) &&
        isIntArray(value.handles) &&
        value.handles.every((h) => h < 0) &&
        isRows(value.rows) &&
        value.handles.length === value.rows.length
      );
    case "deleteRows":
      return isIntArray(value.handles);
    case "setHeader":
      return isStringArray(value.header);
    default:
      return false;
  }
}

function isLargeRange(value: unknown): value is LargeRange {
  if (!isRecord(value)) {
    return false;
  }
  const { startRow, endRow, startCol, endCol } = value;
  return (
    isNonNegInt(startRow) &&
    isNonNegInt(endRow) &&
    isNonNegInt(startCol) &&
    isNonNegInt(endCol) &&
    startRow <= endRow &&
    startCol <= endCol &&
    (endRow - startRow) * (endCol - startCol) <= MAX_RANGE_CELLS
  );
}

function isFilterCondition(value: unknown): value is LargeFilterCondition {
  return isRecord(value) && isNonNegInt(value.column) && typeof value.text === "string";
}

function isQueryState(value: unknown): value is LargeQueryState {
  if (
    !isRecord(value) ||
    !Array.isArray(value.filters) ||
    !value.filters.every(isFilterCondition)
  ) {
    return false;
  }
  const { sort } = value;
  return (
    sort === null ||
    (isRecord(sort) &&
      isNonNegInt(sort.column) &&
      (sort.direction === "asc" || sort.direction === "desc"))
  );
}

/**
 * webview から受信した値が大容量モードの拡張機能向けメッセージとして妥当かを検証する型ガード。
 * webview は信頼境界の外側のため、数値は有限な 0 以上の整数、getRows の count は
 * 1..MAX_ROWS_PER_REQUEST などを実行時に確認する。
 */
export function isLargeMessageToExtension(value: unknown): value is LargeMessageToExtension {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.type) {
    case "large/ready":
      return true;
    case "large/getRows":
      return (
        isNonNegInt(value.reqId) &&
        isNonNegInt(value.start) &&
        isNonNegInt(value.count) &&
        value.count >= 1 &&
        value.count <= MAX_ROWS_PER_REQUEST
      );
    case "large/applyOps":
      return isNonNegInt(value.revision) && Array.isArray(value.ops) && value.ops.every(isLargeOp);
    case "large/sort":
      return (
        isNonNegInt(value.jobId) &&
        isNonNegInt(value.column) &&
        (value.direction === "asc" || value.direction === "desc" || value.direction === null)
      );
    case "large/filter":
      return (
        isNonNegInt(value.jobId) &&
        Array.isArray(value.filters) &&
        value.filters.every(isFilterCondition)
      );
    case "large/search":
      return (
        isNonNegInt(value.jobId) &&
        typeof value.query === "string" &&
        isNonNegInt(value.from) &&
        (value.fromCol === undefined || isNonNegInt(value.fromCol)) &&
        (value.direction === "forward" || value.direction === "backward")
      );
    case "large/cancel":
      return isNonNegInt(value.jobId);
    case "large/flushed":
      return isNonNegInt(value.reqId);
    case "large/getRange":
      return isNonNegInt(value.reqId) && isLargeRange(value.range);
    default:
      return false;
  }
}

const PROGRESS_KINDS: readonly unknown[] = ["index", "sort", "filter", "search"];

/** 拡張機能から受信した値が大容量モードの webview 向けメッセージとして妥当かを検証する型ガード */
export function isLargeMessageToWebview(value: unknown): value is LargeMessageToWebview {
  if (!isRecord(value)) {
    return false;
  }
  switch (value.type) {
    case "large/init":
      return (
        isStringArray(value.header) &&
        isNonNegInt(value.rowCount) &&
        typeof value.indexing === "boolean" &&
        typeof value.encoding === "string" &&
        isStringArray(value.restrictions) &&
        (value.nextHandle === undefined || (isInt(value.nextHandle) && value.nextHandle < 0)) &&
        (value.revision === undefined || isNonNegInt(value.revision)) &&
        (value.query === undefined || isQueryState(value.query))
      );
    case "large/rows":
      return (
        isNonNegInt(value.reqId) &&
        isNonNegInt(value.start) &&
        isRows(value.rows) &&
        isIntArray(value.handles) &&
        value.handles.length === value.rows.length
      );
    case "large/progress":
      return (
        PROGRESS_KINDS.includes(value.kind) &&
        typeof value.ratio === "number" &&
        value.ratio >= 0 &&
        value.ratio <= 1 &&
        (value.jobId === undefined || isNonNegInt(value.jobId))
      );
    case "large/invalidate":
      return (
        isNonNegInt(value.revision) &&
        isNonNegInt(value.rowCount) &&
        (value.header === undefined || isStringArray(value.header)) &&
        (value.query === undefined || isQueryState(value.query))
      );
    case "large/searchResult":
      return (
        isNonNegInt(value.jobId) &&
        (value.match === null ||
          (isRecord(value.match) && isNonNegInt(value.match.row) && isNonNegInt(value.match.col)))
      );
    case "large/range":
      return isNonNegInt(value.reqId) && isRows(value.rows);
    case "large/flush":
      return isNonNegInt(value.reqId);
    case "large/error":
      return (
        typeof value.message === "string" &&
        (value.reqId === undefined || isNonNegInt(value.reqId)) &&
        (value.jobId === undefined || isNonNegInt(value.jobId))
      );
    default:
      return false;
  }
}
