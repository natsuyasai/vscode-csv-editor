import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react/pure";
import { RecordingRowSource } from "@/test-utils/largeRowSources";
import { LargeTable, type LargeTableProps } from "./LargeTable";

const feature = await loadFeature("./LargeTableColumns.feature");

/** jsdom にはレイアウトが無いため、表示領域の大きさと文字の幅を固定する */
const VIEWPORT_HEIGHT = 600;
const CHARACTER_WIDTH = 10;
const HEADER = ["id", "name", "memo"];
const ROWS = [
  ["1", "Alice", "short"],
  ["2", "Bob", "the longest memo of this file"],
  ["3", "Carol", "two\nlines"],
];
const WIDE_HEADER = Array.from({ length: 10 }, (_, i) => `c${String(i + 1)}`);

const stubbed = ["clientHeight", "clientWidth", "offsetWidth"] as const;

describeFeature(feature, ({ Scenario, BeforeEachScenario, AfterEachScenario }) => {
  let source: RecordingRowSource;
  let viewportWidth = 1000;
  let scroll: { left: number; top: number };
  let rerender: (props: Partial<LargeTableProps>) => void;

  BeforeEachScenario(() => {
    viewportWidth = 1000;
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      value: VIEWPORT_HEIGHT,
    });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => viewportWidth,
    });
    // 文字の幅の測定用: いちばん長い行の文字数に比例させる
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        const lines = (this.textContent ?? "").split("\n");
        return lines.reduce((max, line) => Math.max(max, line.length), 0) * CHARACTER_WIDTH;
      },
    });
  });

  AfterEachScenario(() => {
    cleanup();
    for (const name of stubbed) {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
    }
  });

  const scroller = () => screen.getByRole("region", { name: "大容量CSVの表" });
  const show = (header: string[], rows: string[][]) => {
    source = new RecordingRowSource(header, rows);
    const view = render(<LargeTable source={source} theme="light" />);
    rerender = (props) => view.rerender(<LargeTable source={source} theme="light" {...props} />);
    // jsdom のスクロール位置は保持されないため、値を保持する scrollTop / scrollLeft を付ける
    scroll = { left: 0, top: 0 };
    for (const [name, key] of [
      ["scrollLeft", "left"],
      ["scrollTop", "top"],
    ] as const) {
      Object.defineProperty(scroller(), name, {
        configurable: true,
        get: () => scroll[key],
        set: (value: number) => {
          scroll[key] = value;
        },
      });
    }
  };
  const threeRows = () => show(HEADER, ROWS);
  const wide = () => {
    viewportWidth = 400;
    show(
      WIDE_HEADER,
      Array.from({ length: 3 }, (_, i) => WIDE_HEADER.map((name) => `${name}-${String(i)}`))
    );
  };
  const columnHeader = (name: string) => screen.getByRole("columnheader", { name });
  const handleOf = (name: string) =>
    screen.getByRole("button", { name: `列「${name}」の幅を調整` });
  const rowOf = (n: number) => {
    const row = screen.getByRole("rowheader", { name: String(n) }).closest("tr");
    if (!row) throw new Error(`${String(n)}行目が無い`);
    return row;
  };
  const cellAt = (n: number, col: number) => within(rowOf(n)).getAllByRole("gridcell")[col];
  const widthsOf = (name: string) => {
    const col = HEADER.indexOf(name);
    return [columnHeader(name), cellAt(1, col), cellAt(3, col)].map((e) => e.style.width);
  };
  const drag = (name: string, dx: number) => {
    act(() => {
      fireEvent.mouseDown(handleOf(name), { clientX: 500, button: 0 });
    });
    act(() => {
      fireEvent.mouseMove(document, { clientX: 500 + dx, buttons: 1 });
    });
    act(() => {
      fireEvent.mouseUp(document);
      // ドラッグを終えた後の移動では幅は変わらない
      fireEvent.mouseMove(document, { clientX: 900 });
    });
  };
  const doubleClickHandle = (name: string) => {
    act(() => {
      fireEvent.mouseDown(handleOf(name), { button: 0 });
      fireEvent.mouseUp(handleOf(name));
      fireEvent.doubleClick(handleOf(name));
    });
  };
  const press = (key: string) => {
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key });
    });
  };
  const click = (element: Element) => {
    act(() => {
      fireEvent.mouseDown(element);
      fireEvent.mouseUp(element);
      fireEvent.click(element);
    });
  };

  Scenario("列ヘッダーの右端をドラッグすると、その列の幅が変わる", ({ Given, When, Then, And }) => {
    Given("3行の大容量ファイルを表示している", threeRows);
    When("「name」列の右端を右へ100ドラッグする", () => drag("name", 100));
    Then("「name」列のヘッダーとセルの幅が250になり、ほかの列は150のまま", () => {
      expect(widthsOf("name")).toEqual(["250px", "250px", "250px"]);
      expect(widthsOf("id")).toEqual(["150px", "150px", "150px"]);
      expect(widthsOf("memo")).toEqual(["150px", "150px", "150px"]);
    });
    And("列は選択されない", () => {
      expect(columnHeader("name")).toHaveAttribute("aria-selected", "false");
    });
  });

  Scenario("列幅は最小幅より狭くならない", ({ Given, When, Then }) => {
    Given("3行の大容量ファイルを表示している", threeRows);
    When("「name」列の右端を左へ500ドラッグする", () => drag("name", -500));
    Then("「name」列のヘッダーとセルの幅が50になる", () => {
      expect(widthsOf("name")).toEqual(["50px", "50px", "50px"]);
    });
  });

  Scenario(
    "右端をダブルクリックすると、描画中の行の内容に合わせた幅になる",
    ({ Given, When, Then, And }) => {
      Given("3行の大容量ファイルを表示している", threeRows);
      When("「memo」列の右端をダブルクリックする", () => doubleClickHandle("memo"));
      Then("「memo」列の幅がいちばん長い内容の幅に余白を加えた幅になる", () => {
        const expected = `${String(ROWS[1][2].length * CHARACTER_WIDTH + 18)}px`;
        expect(widthsOf("memo")).toEqual([expected, expected, expected]);
      });
      And("列名の編集欄は表示されない", () => {
        expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      });
    }
  );

  Scenario("自動で合わせる幅には上限がある", ({ Given, When, Then }) => {
    Given("とても長い内容のある大容量ファイルを表示している", () =>
      show(HEADER, [["1", "a", "x".repeat(1000)], ...ROWS.slice(1)])
    );
    When("「memo」列の右端をダブルクリックする", () => doubleClickHandle("memo"));
    Then("「memo」列の幅が600になる", () => {
      expect(widthsOf("memo")).toEqual(["600px", "600px", "600px"]);
    });
  });

  Scenario("セルを編集しソートの表示が変わっても、列幅は保たれる", ({ Given, When, Then, And }) => {
    Given("3行の大容量ファイルを表示している", threeRows);
    When("「name」列の右端を右へ100ドラッグする", () => drag("name", 100));
    And("1行目の「name」列を編集し、ソートの表示を変える", () => {
      act(() => {
        source.applyOps([{ type: "setRow", handle: 1, row: ["1", "Alicia", "short"] }]);
      });
      rerender({
        query: {
          enabled: true,
          sort: { column: 1, direction: "desc" },
          onSortToggle: () => {},
          filterRowVisible: true,
          filterTexts: [],
          onFilterChange: () => {},
        },
      });
    });
    Then("「name」列のヘッダーとセルの幅が250のままになる", () => {
      expect(widthsOf("name")).toEqual(["250px", "250px", "250px"]);
    });
  });

  Scenario(
    "キー操作で表示範囲の外の列へ移ると、見える位置まで横にスクロールする",
    ({ Given, When, Then }) => {
      Given("幅400の表示領域に10列の大容量ファイルを表示している", wide);
      When("1行目の1列目のセルをクリックして End を押す", () => {
        click(cellAt(1, 0));
        press("End");
      });
      Then("表は10列目の右端が見える位置まで横にスクロールする", () => {
        // 行番号列 40px + 10列 × 150px - 表示幅 400px
        expect(scroll.left).toBe(1140);
      });
      When("Home を押す", () => press("Home"));
      Then("表は行番号が見える左端まで戻る", () => {
        expect(scroll.left).toBe(0);
      });
    }
  );

  Scenario(
    "検索の一致へのジャンプでも、一致した列が見えるまで横にスクロールする",
    ({ Given, When, Then }) => {
      Given("幅400の表示領域に10列の大容量ファイルを表示している", wide);
      When("1行目の8列目へのジャンプが要求される", () => {
        rerender({ jump: { row: 0, col: 7, seq: 1 } });
      });
      Then("表は8列目が見える位置まで横にスクロールする", () => {
        // 8列目の右端（40 + 8 × 150）- 表示幅 400px
        expect(scroll.left).toBe(840);
      });
    }
  );

  Scenario(
    "左の列へ移っても、固定した行番号列の裏に隠れない位置まで横にスクロールする",
    ({ Given, When, Then }) => {
      Given("幅400の表示領域に10列の大容量ファイルを表示している", wide);
      When("1行目の1列目のセルをクリックして End を押し、左矢印を4回押す", () => {
        click(cellAt(1, 0));
        press("End");
        for (let i = 0; i < 4; i++) {
          press("ArrowLeft");
        }
      });
      Then("表は6列目の左端が行番号列の右に来る位置までスクロールする", () => {
        // 6列目の左端は 40 + 5 × 150。固定した行番号列（40px）の右に合わせる
        expect(scroll.left).toBe(750);
      });
    }
  );

  Scenario(
    "行番号列の裏に一部が隠れたセルの編集を始めると、見える位置まで横にスクロールする",
    ({ Given, When, Then }) => {
      Given("幅400の表示領域に10列の大容量ファイルを表示している", wide);
      When("横に少しスクロールして1行目の1列目のセルをクリックし、F2 を押す", () => {
        scroll.left = 100;
        click(cellAt(1, 0));
        press("F2");
      });
      Then("表は左端までスクロールする", () => {
        expect(scroll.left).toBe(0);
        expect(screen.getByRole("textbox", { name: "セルの編集" })).toBeInTheDocument();
      });
    }
  );

  Scenario("行番号をクリックしても横のスクロール位置は変わらない", ({ Given, When, Then }) => {
    Given("幅400の表示領域に10列の大容量ファイルを表示している", wide);
    When("横にスクロールしてから2行目の行番号をクリックする", () => {
      scroll.left = 500;
      click(screen.getByRole("rowheader", { name: "2" }));
    });
    Then("横のスクロール位置は変わらない", () => {
      expect(scroll.left).toBe(500);
    });
  });
});
