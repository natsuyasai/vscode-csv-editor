import type { LargeMessageToExtension, LargeMessageToWebview } from "@message/largeMessages";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { LargeApp } from "./LargeApp";
import { createLargeMessageHub, type LargeMessageHub } from "./largeMessageHub";

const { postMessage, webviewState } = vi.hoisted(() => {
  // webview の状態（vscode.getState / setState）の代わり
  const state: { value: unknown } = { value: undefined };
  return { postMessage: vi.fn(), webviewState: state };
});

vi.mock("@/utilities/vscode", () => ({
  vscode: {
    postMessage,
    getState: () => webviewState.value,
    setState: (state: unknown) => {
      webviewState.value = state;
      return state;
    },
  },
}));

type LargeInit = Extract<LargeMessageToWebview, { type: "large/init" }>;
type GetRows = Extract<LargeMessageToExtension, { type: "large/getRows" }>;

const INIT: LargeInit = {
  type: "large/init",
  header: ["id", "name"],
  rowCount: 1_000_000,
  indexing: true,
  encoding: "UTF-8",
  restrictions: ["列の挿入・削除", "オートフィル"],
};

// メッセージの検証と振り分けは AppRouter が行い、LargeApp は中継（hub）から受け取る
let hub: LargeMessageHub;

function show(init: LargeInit = INIT) {
  hub = createLargeMessageHub();
  return render(<LargeApp init={init} theme="light" messages={hub} />);
}

function receive(data: LargeMessageToWebview) {
  act(() => {
    hub.dispatch(data);
  });
}

const sent = () => postMessage.mock.calls.map((call) => call[0] as { type: string });
const getRowsRequests = () =>
  sent().filter((message): message is GetRows => message.type === "large/getRows");

/** 最後の getRows に、ハンドルがファイルの行番号（1 始まり）の行で応答する */
function respondLatestRows() {
  const requests = getRowsRequests();
  const request = requests[requests.length - 1];
  receive({
    type: "large/rows",
    reqId: request.reqId,
    start: request.start,
    rows: Array.from({ length: request.count }, (_, i) => [String(i), `row${String(i)}`]),
    handles: Array.from({ length: request.count }, (_, i) => request.start + i + 1),
  });
}

const cellOf = (rowNumber: number, col: number) => {
  const row = screen.getByRole("rowheader", { name: String(rowNumber) }).closest("tr");
  if (!row) throw new Error("行が無い");
  return within(row).getAllByRole("gridcell")[col];
};

const applyOpsMessages = () => sent().filter((message) => message.type === "large/applyOps");

describe("LargeApp", () => {
  beforeEach(() => {
    postMessage.mockClear();
    webviewState.value = undefined;
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      value: 600,
    });
  });

  afterEach(() => {
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
  });

  test("large/init の内容でバナーと表を表示し、先頭の行を要求する", () => {
    show();
    expect(screen.getByText("大容量モード（一部機能制限中）")).toBeInTheDocument();
    expect(screen.getByText("文字コード: UTF-8")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "name" })).toBeInTheDocument();
    const requests = getRowsRequests();
    expect(requests.length).toBeGreaterThan(0);
    expect(requests[0].start).toBe(0);
    // 全体ではなくページ単位で要求する
    expect(requests.every((request) => request.count <= 5000)).toBe(true);
  });

  test("保存の前の確認（large/flush）には、先に送った編集の後で応答する", () => {
    show({ ...INIT, indexing: false });
    respondLatestRows();
    fireEvent.doubleClick(cellOf(1, 1));
    const editor = screen.getByRole("textbox", { name: "セルの編集" });
    fireEvent.change(editor, { target: { value: "edited" } });
    fireEvent.keyDown(editor, { key: "s", ctrlKey: true });

    receive({ type: "large/flush", reqId: 7 });

    const types = sent().map((message) => message.type);
    expect(sent().at(-1)).toEqual({ type: "large/flushed", reqId: 7 });
    expect(types.indexOf("large/applyOps")).toBeGreaterThanOrEqual(0);
    expect(types.indexOf("large/applyOps")).toBeLessThan(types.indexOf("large/flushed"));
  });

  test("届いた行を表示する", () => {
    show();
    const request = getRowsRequests()[0];
    receive({
      type: "large/rows",
      reqId: request.reqId,
      start: request.start,
      rows: Array.from({ length: request.count }, (_, i) => [String(i), `row${String(i)}`]),
      handles: Array.from({ length: request.count }, (_, i) => i),
    });
    expect(screen.getByText("row0")).toBeInTheDocument();
  });

  test("インデックス作成の進捗を表示し、完了したら消す", () => {
    show();
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "0");
    receive({ type: "large/progress", kind: "index", ratio: 0.5 });
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "50");
    // インデックス以外の進捗はバナーのインデックス表示に影響しない
    receive({ type: "large/progress", kind: "sort", ratio: 0.9, jobId: 1 });
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "50");
    receive({ type: "large/progress", kind: "index", ratio: 1 });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  test("インデックス作成済みなら進捗を表示しない", () => {
    show({ ...INIT, indexing: false });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  test("行数の変化（無効化）を表に反映する", () => {
    show({ ...INIT, rowCount: 3 });
    expect(screen.queryByRole("rowheader", { name: "5" })).not.toBeInTheDocument();
    receive({ type: "large/invalidate", revision: 1, rowCount: 5 });
    expect(screen.getByRole("rowheader", { name: "5" })).toBeInTheDocument();
  });

  test("拡張機能からのエラーを表示する", () => {
    show();
    receive({ type: "large/error", message: "読み込みに失敗しました" });
    expect(screen.getByRole("alert")).toHaveTextContent("読み込みに失敗しました");
  });

  test("エラーの表示は閉じるボタンで消せ、次のエラーはまた表示される", () => {
    show();
    receive({ type: "large/error", message: "保存したためソートを取り消しました" });

    fireEvent.click(screen.getByRole("button", { name: "エラーを閉じる" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    receive({ type: "large/error", message: "読み込みに失敗しました" });
    expect(screen.getByRole("alert")).toHaveTextContent("読み込みに失敗しました");
  });

  test("Ctrl+Shift+H でフィルター行の表示を切り替える（通常モードと同じキー）", () => {
    show({ ...INIT, indexing: false });
    const toggle = screen.getByRole("button", { name: "フィルター" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.keyDown(document.body, { key: "H", ctrlKey: true, shiftKey: true });
    expect(toggle).toHaveAttribute("aria-pressed", "true");

    fireEvent.keyDown(document.body, { key: "H", ctrlKey: true, shiftKey: true });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  test("フィルターと検索のボタンは、説明にショートカットを添える", () => {
    show({ ...INIT, indexing: false });
    expect(screen.getByRole("button", { name: "フィルター" }).title).toMatch(/Shift\+H/);
    expect(screen.getByRole("button", { name: "検索" }).title).toMatch(/\+F/);
  });

  test("window に直接届いたメッセージは処理しない（受信は AppRouter の中継だけ）", () => {
    show();
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", { data: { type: "large/progress", kind: "index", ratio: 1 } })
      );
    });
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "0");
  });

  test("セルを編集すると large/applyOps でハンドルを指定した行の置き換えを送り、即座に表示する", () => {
    show({ ...INIT, rowCount: 3, indexing: false });
    respondLatestRows();
    fireEvent.doubleClick(cellOf(2, 1));
    fireEvent.change(screen.getByRole("textbox", { name: "セルの編集" }), {
      target: { value: "edited" },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "セルの編集" }), { key: "Enter" });
    expect(applyOpsMessages()).toEqual([
      {
        type: "large/applyOps",
        revision: 0,
        ops: [{ type: "setRow", handle: 2, row: ["1", "edited"], cols: [1] }],
      },
    ]);
    expect(cellOf(2, 1)).toHaveTextContent("edited");
  });

  test("インデックス作成中は編集できず、作成が終わると編集できる", () => {
    show({ ...INIT, rowCount: 3, indexing: true });
    respondLatestRows();
    fireEvent.doubleClick(cellOf(1, 1));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    receive({ type: "large/progress", kind: "index", ratio: 1 });
    fireEvent.doubleClick(cellOf(1, 1));
    expect(screen.getByRole("textbox", { name: "セルの編集" })).toHaveValue("row0");
  });

  test("インデックス作成中の large/init で開き直すと編集できなくなる", () => {
    show({ ...INIT, rowCount: 3, indexing: false });
    receive({ ...INIT, rowCount: 3, indexing: true });
    respondLatestRows();
    expect(cellOf(1, 1)).toHaveTextContent("row0");
    fireEvent.doubleClick(cellOf(1, 1));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  test("追加行のハンドルは webview の状態に保存した続きから採番し、次の値を保存する", () => {
    webviewState.value = { largeNextHandle: -7 };
    show({ ...INIT, rowCount: 3, indexing: false });
    respondLatestRows();
    fireEvent.mouseDown(cellOf(1, 0));
    fireEvent.keyDown(cellOf(1, 0), { key: "I", ctrlKey: true, shiftKey: true });
    expect(applyOpsMessages()).toEqual([
      {
        type: "large/applyOps",
        revision: 0,
        ops: [{ type: "insertRows", beforeHandle: 1, handles: [-7], rows: [["", ""]] }],
      },
    ]);
    expect(webviewState.value).toEqual({ largeNextHandle: -8 });
  });

  test("large/init の nextHandle が webview の状態の値より小さければ、そこから採番する", () => {
    webviewState.value = { largeNextHandle: -2 };
    show({ ...INIT, rowCount: 3, indexing: false, nextHandle: -9 });
    respondLatestRows();
    fireEvent.mouseDown(cellOf(1, 0));
    fireEvent.keyDown(cellOf(1, 0), { key: "I", ctrlKey: true, shiftKey: true });
    expect(applyOpsMessages()).toEqual([
      {
        type: "large/applyOps",
        revision: 0,
        ops: [{ type: "insertRows", beforeHandle: 1, handles: [-9], rows: [["", ""]] }],
      },
    ]);
    expect(webviewState.value).toEqual({ largeNextHandle: -10 });
  });

  test("開き直しの large/init の nextHandle でも採番の起点を進める", () => {
    show({ ...INIT, rowCount: 3, indexing: false });
    receive({ ...INIT, rowCount: 3, indexing: false, nextHandle: -5 });
    respondLatestRows();
    fireEvent.mouseDown(cellOf(1, 0));
    fireEvent.keyDown(cellOf(1, 0), { key: "I", ctrlKey: true, shiftKey: true });
    expect(applyOpsMessages()).toEqual([
      {
        type: "large/applyOps",
        revision: 0,
        ops: [{ type: "insertRows", beforeHandle: 1, handles: [-5], rows: [["", ""]] }],
      },
    ]);
  });

  test("編集中に取り直し（保存など）が起きても、確定した編集には編集を始めたときの revision を載せる", () => {
    show({ ...INIT, rowCount: 3, indexing: false, revision: 2 });
    respondLatestRows();
    fireEvent.doubleClick(cellOf(2, 1));
    receive({ type: "large/invalidate", revision: 5, rowCount: 3 });
    respondLatestRows();
    fireEvent.change(screen.getByRole("textbox", { name: "セルの編集" }), {
      target: { value: "edited" },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "セルの編集" }), { key: "Enter" });
    expect(applyOpsMessages()).toEqual([
      {
        type: "large/applyOps",
        revision: 2,
        ops: [{ type: "setRow", handle: 2, row: ["1", "edited"], cols: [1] }],
      },
    ]);
  });

  test("編集を始めた後に revision が変わったら、同じハンドルの行が取り直されていても編集を始めたときの行を元にする", () => {
    show({ ...INIT, rowCount: 3, indexing: false, revision: 2 });
    respondLatestRows();
    fireEvent.doubleClick(cellOf(2, 1));
    // 保存で行のハンドルが振り直され、同じハンドル 2 が別の行になった
    receive({ type: "large/invalidate", revision: 5, rowCount: 3 });
    const request = getRowsRequests().at(-1);
    if (!request) throw new Error("取り直しの要求が無い");
    receive({
      type: "large/rows",
      reqId: request.reqId,
      start: request.start,
      rows: [
        ["inserted", "x"],
        ["0", "row0"],
        ["1", "row1"],
      ],
      handles: [1, 2, 3],
    });
    fireEvent.change(screen.getByRole("textbox", { name: "セルの編集" }), {
      target: { value: "edited" },
    });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "セルの編集" }), { key: "Enter" });
    expect(applyOpsMessages()).toEqual([
      {
        type: "large/applyOps",
        revision: 2,
        ops: [{ type: "setRow", handle: 2, row: ["1", "edited"], cols: [1] }],
      },
    ]);
  });

  test("行の挿入には最後に受け取った revision を載せる", () => {
    show({ ...INIT, rowCount: 3, indexing: false, revision: 2 });
    receive({ type: "large/invalidate", revision: 5, rowCount: 3 });
    respondLatestRows();
    fireEvent.mouseDown(cellOf(1, 0));
    fireEvent.keyDown(cellOf(1, 0), { key: "I", ctrlKey: true, shiftKey: true });
    expect(applyOpsMessages()).toEqual([
      {
        type: "large/applyOps",
        revision: 5,
        ops: [{ type: "insertRows", beforeHandle: 1, handles: [-1], rows: [["", ""]] }],
      },
    ]);
  });

  test("範囲のコピーに失敗したときは表の上にメッセージを表示する", async () => {
    show({ ...INIT, indexing: false, rowCount: 10 });
    respondLatestRows();
    fireEvent.mouseDown(cellOf(1, 0));
    fireEvent.mouseDown(cellOf(2, 1), { shiftKey: true });
    fireEvent.keyDown(cellOf(2, 1), { key: "c", ctrlKey: true });
    const request = sent().find((message) => message.type === "large/getRange") as
      { reqId: number } | undefined;
    expect(request).toBeDefined();
    receive({ type: "large/error", message: "読めません", reqId: request?.reqId ?? -1 });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "コピーできませんでした: 読めません"
    );
  });

  test("large/invalidate の header で列名を更新する", () => {
    show({ ...INIT, rowCount: 3, indexing: false });
    receive({ type: "large/invalidate", revision: 1, rowCount: 3, header: ["id", "氏名"] });
    expect(screen.getByRole("columnheader", { name: "氏名" })).toBeInTheDocument();
  });

  test.each([
    ["z", false],
    ["y", false],
    ["z", true],
    ["s", false],
  ])(
    "Ctrl+%s（Shift: %s）は処理せず止めもしない（VSCode の Undo/Redo に委ねる）",
    (key, shiftKey) => {
      show();
      postMessage.mockClear();
      const reached = vi.fn();
      window.addEventListener("keydown", reached);
      const event = new KeyboardEvent("keydown", {
        key,
        ctrlKey: true,
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      act(() => {
        document.body.dispatchEvent(event);
      });
      window.removeEventListener("keydown", reached);
      expect(reached).toHaveBeenCalledTimes(1);
      expect(event.defaultPrevented).toBe(false);
      expect(sent()).toEqual([]);
    }
  );

  test("large/invalidate の query（拡張機能が持つソート・フィルタ）に注記と表示を合わせる", () => {
    show({ ...INIT, indexing: false });
    expect(screen.queryByRole("button", { name: "再適用" })).not.toBeInTheDocument();
    receive({
      type: "large/invalidate",
      revision: 1,
      rowCount: 10,
      query: { sort: { column: 1, direction: "desc" }, filters: [] },
    });
    expect(screen.getByRole("button", { name: "再適用" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "name" })).toHaveAttribute(
      "aria-sort",
      "descending"
    );
    // revert などで解除された
    receive({
      type: "large/invalidate",
      revision: 2,
      rowCount: 1_000_000,
      query: { sort: null, filters: [] },
    });
    expect(screen.queryByRole("button", { name: "再適用" })).not.toBeInTheDocument();
  });

  test("開き直し（large/init）の query を適用中の条件として表示する", () => {
    show({
      ...INIT,
      indexing: false,
      query: { sort: { column: 0, direction: "asc" }, filters: [] },
    });
    expect(screen.getByRole("columnheader", { name: "id" })).toHaveAttribute(
      "aria-sort",
      "ascending"
    );
    expect(screen.getByRole("button", { name: "再適用" })).toBeInTheDocument();
  });
});
