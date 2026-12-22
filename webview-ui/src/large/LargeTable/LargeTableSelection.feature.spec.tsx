import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { LargeRange } from "@message/largeMessages";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react/pure";
import { GeneratedRowSource, RecordingRowSource } from "@/test-utils/largeRowSources";
import type { RowSource } from "../rowSource/RowSource";
import { LargeTable, type LargeTableClipboard } from "./LargeTable";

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
});
