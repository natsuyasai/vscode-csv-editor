import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { LargeRange } from "@message/largeMessages";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react/pure";
import { GeneratedRowSource, RecordingRowSource } from "@/test-utils/largeRowSources";
import type { RowSource } from "../rowSource/RowSource";
import { LargeTable, type LargeTableClipboard } from "./LargeTable";

// VscodeContextMenu（Web Components）は jsdom で操作できないため、項目をボタンとして描く代わりのものにする
vi.mock("@vscode-elements/react-elements", () => ({
  VscodeContextMenu: ({
    data,
    onVscContextMenuSelect,
  }: {
    data: { label: string; value: string }[];
    onVscContextMenuSelect: (event: { detail: { value: string } }) => void;
  }) => (
    <div role="menu">
      {data.map((item) => (
        <button
          key={item.value}
          type="button"
          role="menuitem"
          onClick={() => onVscContextMenuSelect({ detail: { value: item.value } })}
        >
          {item.label}
        </button>
      ))}
    </div>
  ),
}));

const feature = await loadFeature("./LargeTableSelection.feature");

/** jsdom にはレイアウトが無いため、表示領域の高さを固定する（仮想スクロールの範囲計算に使われる） */
const VIEWPORT_HEIGHT = 600;
const HEADER = ["id", "name", "memo"];

const rowsOf = (n: number) =>
  Array.from({ length: n }, (_, i) => [String(i + 1), `n${String(i + 1)}`, `m${String(i + 1)}`]);

/** コピーで要求された範囲を記録する生成行 */
class CopyableRowSource extends GeneratedRowSource {
  readonly ranges: LargeRange[] = [];

  getRange(range: LargeRange): Promise<string[][]> {
    this.ranges.push(range);
    return Promise.resolve([]);
  }
}

describeFeature(feature, ({ Scenario, BeforeEachScenario, AfterEachScenario }) => {
  let source: RowSource;
  let clipboard: LargeTableClipboard;
  let notices: (string | null)[];

  BeforeEachScenario(() => {
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      value: VIEWPORT_HEIGHT,
    });
    notices = [];
    clipboard = {
      readText: () => Promise.resolve(""),
      writeText: () => Promise.resolve(),
    };
  });

  AfterEachScenario(() => {
    cleanup();
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
  });

  const settle = async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  const scroller = () => screen.getByRole("region", { name: "大容量CSVの表" });
  const show = (shown: RowSource) => {
    source = shown;
    render(
      <LargeTable
        source={source}
        theme="light"
        clipboard={clipboard}
        onNotice={(message) => notices.push(message)}
      />
    );
    // jsdom の scrollTop は保持されないため、値を保持する scrollTop を付ける
    let top = 0;
    Object.defineProperty(scroller(), "scrollTop", {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = value;
      },
    });
  };
  const showRows = (n: number) => show(new RecordingRowSource(HEADER, rowsOf(n)));
  const batches = () => (source as RecordingRowSource).batches;
  const rowHeader = (n: number) => screen.getByRole("rowheader", { name: String(n) });
  const columnHeader = (name: string) => screen.getByRole("columnheader", { name });
  /** 右クリック（mousedown は右ボタン）してメニューの項目を選ぶ */
  const selectFromMenu = async (element: Element, label: string) => {
    act(() => {
      fireEvent.mouseDown(element, { button: 2 });
      fireEvent.contextMenu(element);
    });
    act(() => {
      fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: label }));
    });
    await settle();
  };
  const rowOf = (n: number) => {
    const row = screen.getByRole("rowheader", { name: String(n) }).closest("tr");
    if (!row) throw new Error(`${String(n)}行目が無い`);
    return row;
  };
  const cellOf = (n: number, column: string) =>
    within(rowOf(n)).getAllByRole("gridcell")[HEADER.indexOf(column)];
  const focused = () => document.activeElement ?? document.body;
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    let notPrevented = true;
    act(() => {
      notPrevented = fireEvent.keyDown(focused(), { key, ...init });
    });
    await settle();
    return notPrevented;
  };
  const clickCell = (element: Element, init: MouseEventInit = {}) => {
    act(() => {
      fireEvent.mouseDown(element, init);
      fireEvent.mouseUp(element, init);
      fireEvent.click(element, init);
    });
  };
  const expectFocused = (n: number, column: string) => {
    expect(cellOf(n, column)).toHaveFocus();
    expect(cellOf(n, column)).toHaveAttribute("aria-selected", "true");
  };
  /** 描画しているセルのうち選択されているものを「行番号:列名」で返す */
  const selectedCells = () =>
    within(screen.getAllByRole("rowgroup")[1])
      .getAllByRole("gridcell")
      .filter((cell) => cell.getAttribute("aria-selected") === "true")
      .map((cell) => {
        const row = cell.closest("tr")?.querySelector("th")?.textContent ?? "";
        const col = HEADER[Array.from(cell.parentElement?.children ?? []).indexOf(cell) - 1];
        return `${row}:${col}`;
      });
  /** first 行目から last 行目のうち、描画している行の cols 列 */
  const renderedCells = (first: number, last: number, cols: string[]) =>
    screen
      .getAllByRole("rowheader")
      .map((header) => Number(header.textContent))
      .filter((n) => n >= first && n <= last)
      .flatMap((row) => cols.map((col) => `${String(row)}:${col}`));

  Scenario("Home と End で行の先頭と末尾へ移る", ({ Given, When, Then }) => {
    Given("100行の大容量ファイルを表示している", () => showRows(100));
    When("3行目の「name」列のセルをクリックして End を押す", async () => {
      clickCell(cellOf(3, "name"));
      expect(await press("End")).toBe(false);
    });
    Then("3行目の「memo」列のセルが選択されフォーカスされる", () => expectFocused(3, "memo"));
    When("Home を押す", async () => {
      await press("Home");
    });
    Then("3行目の「id」列のセルが選択されフォーカスされる", () => expectFocused(3, "id"));
  });

  Scenario("PageDown と PageUp で表示行数分だけ移る", ({ Given, When, Then }) => {
    Given("100行の大容量ファイルを表示している", () => showRows(100));
    When("1行目の「name」列のセルをクリックして PageDown を押す", async () => {
      clickCell(cellOf(1, "name"));
      expect(await press("PageDown")).toBe(false);
    });
    Then("15行目の「name」列のセルが選択されフォーカスされる", () => expectFocused(15, "name"));
    When("PageUp を押す", async () => {
      await press("PageUp");
    });
    Then("1行目の「name」列のセルが選択されフォーカスされる", () => expectFocused(1, "name"));
  });

  Scenario("Ctrl+End と Ctrl+Home で表の末尾と先頭へ移る", ({ Given, When, Then }) => {
    Given("1000行の大容量ファイルを表示している", () => showRows(1000));
    When("1行目の「id」列のセルをクリックして Ctrl+End を押す", async () => {
      clickCell(cellOf(1, "id"));
      expect(await press("End", { ctrlKey: true })).toBe(false);
    });
    Then("1000行目の「memo」列のセルが選択されフォーカスされる", () => expectFocused(1000, "memo"));
    When("Cmd+Home を押す", async () => {
      await press("Home", { metaKey: true });
    });
    Then("1行目の「id」列のセルが選択されフォーカスされる", () => expectFocused(1, "id"));
  });

  Scenario("Ctrl+矢印で表の端まで移る", ({ Given, When, Then }) => {
    Given("1000行の大容量ファイルを表示している", () => showRows(1000));
    When("2行目の「name」列のセルをクリックして Ctrl+下矢印を押す", async () => {
      clickCell(cellOf(2, "name"));
      expect(await press("ArrowDown", { ctrlKey: true })).toBe(false);
    });
    Then("1000行目の「name」列のセルが選択されフォーカスされる", () => expectFocused(1000, "name"));
    When("Cmd+右矢印を押す", async () => {
      await press("ArrowRight", { metaKey: true });
    });
    Then("1000行目の「memo」列のセルが選択されフォーカスされる", () => expectFocused(1000, "memo"));
  });

  Scenario("Shift を足すと起点から範囲が広がる", ({ Given, When, Then }) => {
    Given("100行の大容量ファイルを表示している", () => showRows(100));
    When("2行目の「name」列のセルをクリックして Shift+PageDown と Shift+End を押す", async () => {
      clickCell(cellOf(2, "name"));
      await press("PageDown", { shiftKey: true });
      await press("End", { shiftKey: true });
    });
    Then("2行目から16行目の「name」列から「memo」列までが選択される", () => {
      expect(selectedCells()).toEqual(renderedCells(2, 16, ["name", "memo"]));
      expectFocused(16, "memo");
    });
    When("Ctrl+Shift+上矢印と Shift+Home を押す", async () => {
      await press("ArrowUp", { ctrlKey: true, shiftKey: true });
      await press("Home", { shiftKey: true });
    });
    Then("1行目から2行目の「id」列から「name」列までが選択される", () => {
      expect(selectedCells()).toEqual(renderedCells(1, 2, ["id", "name"]));
      expectFocused(1, "id");
    });
  });

  Scenario(
    "Ctrl+A は行を読まずに全体を選択し、大きすぎるコピーは知らせる",
    ({ Given, When, Then, And }) => {
      let copyable: CopyableRowSource;
      Given("100万行の大容量ファイルを表示している", () => {
        copyable = new CopyableRowSource(HEADER, 1_000_000);
        show(copyable);
      });
      When("2行目の「name」列のセルをクリックして Ctrl+A を押す", async () => {
        clickCell(cellOf(2, "name"));
        expect(await press("a", { ctrlKey: true })).toBe(false);
      });
      Then("描画しているすべてのセルが選択され、選択中のセルは動かない", () => {
        expect(selectedCells()).toEqual(renderedCells(1, 1_000_000, HEADER));
        expect(cellOf(2, "name")).toHaveFocus();
      });
      And("行の読み出しは要求されない", () => {
        expect(copyable.ranges).toEqual([]);
        expect(copyable.requests.every(([start, end]) => end - start < 100)).toBe(true);
      });
      When("Ctrl+C を押す", async () => {
        await press("c", { ctrlKey: true });
      });
      Then("10万セルまでしかコピーできないことが知らされる", () => {
        expect(notices.at(-1)).toMatch(/10万セル.*3,000,000/);
        expect(copyable.ranges).toEqual([]);
      });
    }
  );

  Scenario(
    "行番号をクリックすると行全体を選択し、Shift+クリックで広げる",
    ({ Given, When, Then }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When("2行目の行番号をクリックする", () => {
        clickCell(rowHeader(2));
      });
      Then("2行目のすべての列が選択され、2行目の「id」列のセルがフォーカスされる", () => {
        expect(selectedCells()).toEqual(renderedCells(2, 2, HEADER));
        expect(cellOf(2, "id")).toHaveFocus();
        expect(rowHeader(2)).toHaveAttribute("aria-selected", "true");
      });
      When("4行目の行番号を Shift を押しながらクリックする", () => {
        clickCell(rowHeader(4), { shiftKey: true });
      });
      Then("2行目から4行目のすべての列が選択される", () => {
        expect(selectedCells()).toEqual(renderedCells(2, 4, HEADER));
      });
      When("Shift+上矢印と Shift+右矢印を押す", async () => {
        await press("ArrowUp", { shiftKey: true });
        await press("ArrowRight", { shiftKey: true });
      });
      Then("2行目から3行目のすべての列が選択される", () => {
        expect(selectedCells()).toEqual(renderedCells(2, 3, HEADER));
      });
    }
  );

  Scenario(
    "列ヘッダーをクリックすると列全体を選択し、ヘッダーから列名を編集できる",
    ({ Given, When, Then }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When("「name」列のヘッダーをクリックする", async () => {
        clickCell(columnHeader("name"));
        await settle();
      });
      Then("「name」列のすべてのセルが選択され、ヘッダーがフォーカスされる", () => {
        expect(selectedCells()).toEqual(renderedCells(1, 5, ["name"]));
        expect(columnHeader("name")).toHaveFocus();
        expect(columnHeader("name")).toHaveAttribute("aria-selected", "true");
        expect(columnHeader("memo")).toHaveAttribute("aria-selected", "false");
      });
      When("F2 を押す", async () => {
        await press("F2");
      });
      Then("列名の編集欄が表示される", () => {
        expect(screen.getByRole("textbox", { name: "列名の編集" })).toHaveValue("name");
      });
    }
  );

  Scenario(
    "列ヘッダーの Shift+クリックと Shift+矢印で複数の列に広げる",
    ({ Given, When, Then }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When(
        "「id」列のヘッダーをクリックし、「name」列のヘッダーを Shift を押しながらクリックする",
        async () => {
          clickCell(columnHeader("id"));
          clickCell(columnHeader("name"), { shiftKey: true });
          await settle();
        }
      );
      Then("「id」列と「name」列のすべてのセルが選択される", () => {
        expect(selectedCells()).toEqual(renderedCells(1, 5, ["id", "name"]));
      });
      When("Shift+右矢印と Shift+下矢印を押す", async () => {
        await press("ArrowRight", { shiftKey: true });
        await press("ArrowDown", { shiftKey: true });
      });
      Then("すべての列のすべてのセルが選択される", () => {
        expect(selectedCells()).toEqual(renderedCells(1, 5, HEADER));
      });
    }
  );

  Scenario("選択した列を Delete すると値だけが消え、列名は残る", ({ Given, When, Then }) => {
    Given("5行の大容量ファイルを表示している", () => showRows(5));
    When("「name」列のヘッダーをクリックして Delete を押す", async () => {
      clickCell(columnHeader("name"));
      await settle();
      await press("Delete");
    });
    Then("5行の「name」列を空にする操作が1回の編集として送られ、列名は変わらない", () => {
      expect(batches()).toEqual([
        rowsOf(5).map((row, i) => ({
          type: "setRow",
          handle: i + 1,
          row: [row[0], "", row[2]],
          cols: [1],
        })),
      ]);
      expect(columnHeader("name")).toHaveTextContent("name");
    });
  });

  Scenario("選択中の行と列の見出しを強調表示する", ({ Given, When, Then }) => {
    const activeHeaders = () =>
      [...screen.getAllByRole("rowheader"), ...screen.getAllByRole("columnheader")]
        .filter((header) => header.getAttribute("data-active") === "true")
        .map((header) => header.textContent);
    Given("5行の大容量ファイルを表示している", () => showRows(5));
    When(
      "2行目の「name」列のセルから3行目の「memo」列のセルまでを Shift+クリックで選択する",
      () => {
        clickCell(cellOf(2, "name"));
        clickCell(cellOf(3, "memo"), { shiftKey: true });
      }
    );
    Then("2行目と3行目の行番号と「name」列と「memo」列のヘッダーが強調される", () => {
      expect(activeHeaders()).toEqual(["2", "3", "name", "memo"]);
    });
    When("4行目の行番号をクリックする", () => {
      clickCell(rowHeader(4));
    });
    Then("4行目の行番号が選択中になり、すべての列のヘッダーが強調される", () => {
      expect(rowHeader(4)).toHaveAttribute("aria-selected", "true");
      expect(rowHeader(3)).toHaveAttribute("aria-selected", "false");
      expect(activeHeaders()).toEqual(["4", ...HEADER]);
    });
  });

  Scenario(
    "複数の行を選択して Ctrl+Shift+D を押すと、全行を1回の編集で削除する",
    ({ Given, When, Then, And }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When("2行目の行番号をクリックし、3行目の行番号を Shift を押しながらクリックする", () => {
        clickCell(rowHeader(2));
        clickCell(rowHeader(3), { shiftKey: true });
      });
      And("Ctrl+Shift+D を押す", async () => {
        expect(await press("D", { ctrlKey: true, shiftKey: true })).toBe(false);
      });
      Then("2行目と3行目のハンドルの行を削除する操作が1回の編集として送られる", () => {
        expect(batches()).toEqual([[{ type: "deleteRows", handles: [2, 3] }]]);
      });
      And("3行になり2行目の「id」列のセルが選択される", () => {
        expect(source.rowCount).toBe(3);
        expectFocused(2, "id");
        expect(selectedCells()).toEqual(["2:id"]);
      });
    }
  );

  Scenario(
    "複数の行を選択して 上に2行を挿入 を選ぶと、選択した行数の空行を挿入する",
    ({ Given, When, Then, And }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When("2行目の行番号をクリックし、3行目の行番号を Shift を押しながらクリックする", () => {
        clickCell(rowHeader(2));
        clickCell(rowHeader(3), { shiftKey: true });
      });
      And("3行目の行番号を右クリックして 上に2行を挿入 を選ぶ", () =>
        selectFromMenu(rowHeader(3), "上に2行を挿入")
      );
      Then("2行目のハンドルの直前に空行を2行挿入する操作が1回の編集として送られる", () => {
        const empty = HEADER.map(() => "");
        expect(batches()).toEqual([
          [{ type: "insertRows", beforeHandle: 2, handles: [-1, -2], rows: [empty, empty] }],
        ]);
      });
      And("7行になる", () => {
        expect(source.rowCount).toBe(7);
      });
    }
  );

  Scenario(
    "選択した行の中を右クリックして 3行を削除 を選ぶと、選択中の全行を削除する",
    ({ Given, When, Then, And }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When(
        "2行目の「id」列のセルから4行目の「name」列のセルまでを Shift+クリックで選択する",
        () => {
          clickCell(cellOf(2, "id"));
          clickCell(cellOf(4, "name"), { shiftKey: true });
        }
      );
      And("3行目の「name」列のセルを右クリックして 3行を削除 を選ぶ", () =>
        selectFromMenu(cellOf(3, "name"), "3行を削除")
      );
      Then("2行目から4行目の行を削除する操作が1回の編集として送られる", () => {
        expect(batches()).toEqual([[{ type: "deleteRows", handles: [2, 3, 4] }]]);
      });
    }
  );

  Scenario(
    "選択の外の行番号を右クリックして 行を削除 を選ぶと、その行だけを削除する",
    ({ Given, When, Then, And }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When("1行目の行番号をクリックし、2行目の行番号を Shift を押しながらクリックする", () => {
        clickCell(rowHeader(1));
        clickCell(rowHeader(2), { shiftKey: true });
      });
      And("4行目の行番号を右クリックして 行を削除 を選ぶ", () =>
        selectFromMenu(rowHeader(4), "行を削除")
      );
      Then("4行目の行を削除する操作が送られる", () => {
        expect(batches()).toEqual([[{ type: "deleteRows", handles: [4] }]]);
      });
    }
  );

  Scenario(
    "列を選択しているときの 行を削除 は、右クリックした行だけを削除する",
    ({ Given, When, Then, And }) => {
      Given("5行の大容量ファイルを表示している", () => showRows(5));
      When("「name」列のヘッダーをクリックする", async () => {
        clickCell(columnHeader("name"));
        await settle();
      });
      And("3行目の「name」列のセルを右クリックして 行を削除 を選ぶ", () =>
        selectFromMenu(cellOf(3, "name"), "行を削除")
      );
      Then("3行目の行を削除する操作が送られる", () => {
        expect(batches()).toEqual([[{ type: "deleteRows", handles: [3] }]]);
      });
    }
  );

  Scenario("10万セルを超える行は削除できず、メッセージが出る", ({ Given, When, Then }) => {
    Given("6万行の大容量ファイルを表示している", () => showRows(60_000));
    When("2行目の「name」列のセルをクリックして Ctrl+A と Ctrl+Shift+D を押す", async () => {
      clickCell(cellOf(2, "name"));
      await press("a", { ctrlKey: true });
      await press("D", { ctrlKey: true, shiftKey: true });
    });
    Then("10万セルまでしか削除できないことが知らされ、操作は送られない", () => {
      expect(notices.at(-1)).toMatch(/削除できる.*10万セル.*180,000/);
      expect(batches()).toEqual([]);
    });
  });

  /** ms の間、自動スクロールのタイマーを進める（1回ごとに再描画されるよう、間隔より短く区切る） */
  const wait = async (ms: number) => {
    for (let elapsed = 0; elapsed < ms; elapsed += 20) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
  };
  /** 表示領域を画面の (0, 0) から幅・高さ 600px にする（jsdom にはレイアウトが無い） */
  const placeScroller = () => {
    Object.defineProperty(scroller(), "clientWidth", { configurable: true, value: 600 });
    scroller().getBoundingClientRect = () => new DOMRect(0, 0, 600, VIEWPORT_HEIGHT);
  };
  const dragFrom = (element: Element) => {
    act(() => {
      fireEvent.mouseDown(element, { button: 0 });
    });
  };
  const moveMouse = (clientX: number, clientY: number) => {
    act(() => {
      fireEvent.mouseMove(document, { clientX, clientY, buttons: 1 });
    });
  };
  const focusedPosition = () => {
    const cell = document.activeElement?.getAttribute("data-cell") ?? "";
    const [row, col] = cell.split(":").map(Number);
    return { row, col };
  };

  Scenario(
    "ドラッグ中にマウスを表の下へ出すと、スクロールしながら範囲が広がり、離すと止まる",
    ({ Given, When, Then }) => {
      let stopped = { row: 0, col: 0 };
      Given("100行の大容量ファイルを表示している", () => showRows(100));
      When("1行目の「name」列のセルからドラッグしてマウスを表の下へ出す", () => {
        placeScroller();
        dragFrom(cellOf(1, "name"));
        moveMouse(200, VIEWPORT_HEIGHT + 100);
      });
      Then("表示範囲より下の行まで選択が広がり、その行が見える位置までスクロールする", async () => {
        await wait(600);
        // 表示できるのは14行
        expect(focusedPosition().row).toBeGreaterThan(15);
        expect(focusedPosition().col).toBe(1);
        expect(scroller().scrollTop).toBeGreaterThan(0);
        expect(selectedCells().every((cell) => cell.endsWith(":name"))).toBe(true);
      });
      When("マウスを離す", () => {
        act(() => {
          fireEvent.mouseUp(document);
        });
        stopped = focusedPosition();
        moveMouse(200, VIEWPORT_HEIGHT + 100);
      });
      Then("選択はそれ以上広がらない", async () => {
        await wait(200);
        expect(focusedPosition()).toEqual(stopped);
      });
    }
  );

  Scenario(
    "ドラッグ中にマウスを表の中へ戻すと、自動のスクロールは止まる",
    ({ Given, When, Then }) => {
      let stopped = { row: 0, col: 0 };
      Given("100行の大容量ファイルを表示している", () => showRows(100));
      When("1行目の「id」列のセルからドラッグしてマウスを表の右へ出し、表の中へ戻す", async () => {
        placeScroller();
        dragFrom(cellOf(1, "id"));
        moveMouse(700, 100);
        await wait(400);
        moveMouse(300, 100);
        stopped = focusedPosition();
      });
      Then("右の列まで選択が広がった後は、選択は変わらない", async () => {
        expect(stopped).toEqual({ row: 0, col: 2 });
        await wait(200);
        expect(focusedPosition()).toEqual(stopped);
      });
    }
  );
});
