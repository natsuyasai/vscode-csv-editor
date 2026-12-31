import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
import type { CellAlignment } from "@/types";
import { EditableTable } from "./EditableTable";

// ステップの間で vi.fn の呼び出し記録は消えるため、ただの値で記録する
const recorder = vi.hoisted(() => ({ table: [] as string[][], clipboard: "" }));

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: (p: {
    onUndo: () => void;
    onInsertRow?: () => void;
    onDeleteRow?: () => void;
    onPaste?: () => void;
    onToggleFilters?: () => void;
    onAlignmentChange?: (alignment: CellAlignment) => void;
  }) => (
    <div>
      <button onClick={p.onUndo}>undo</button>
      <button onClick={p.onInsertRow}>insert row</button>
      <button onClick={p.onDeleteRow}>delete row</button>
      <button onClick={p.onPaste}>paste</button>
      <button onClick={p.onToggleFilters}>toggle filters</button>
      <button onClick={() => p.onAlignmentChange?.({ vertical: "center", horizontal: "right" })}>
        align right
      </button>
    </div>
  ),
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: (p: {
    isRowContextMenuOpen: boolean;
    isHeaderContextMenuOpen: boolean;
    rowContextMenuProps: {
      onSelect: (value: string) => void;
      count?: number;
      columnCount?: number;
    };
    headerContextMenuProps: { onSelect: (value: string) => void; count?: number };
  }) => (
    <div>
      {p.isRowContextMenuOpen && (
        <span data-testid="row-menu-count">{p.rowContextMenuProps.count}</span>
      )}
      {p.isHeaderContextMenuOpen && (
        <span data-testid="column-menu-count">{p.headerContextMenuProps.count}</span>
      )}
      {p.isRowContextMenuOpen && p.rowContextMenuProps.columnCount !== undefined && (
        <span data-testid="row-menu-column-count">{p.rowContextMenuProps.columnCount}</span>
      )}
      {p.isRowContextMenuOpen &&
        [
          "cut",
          "copy",
          "paste",
          "clear",
          "deleteRow",
          "insertRowAbove",
          "insertRowBelow",
          "insertColLeft",
          "insertColRight",
          "deleteCol",
        ].map((value) => (
          <button
            key={value}
            data-testid={`menu-${value}`}
            onClick={() => p.rowContextMenuProps.onSelect(value)}
          >
            {value}
          </button>
        ))}
      {p.isHeaderContextMenuOpen &&
        [
          "cut",
          "copy",
          "paste",
          "clear",
          "deleteHeaderCel",
          "insertHeaderCelLeft",
          "insertHeaderCelRight",
        ].map((value) => (
          <button
            key={value}
            data-testid={`menu-${value}`}
            onClick={() => p.headerContextMenuProps.onSelect(value)}
          >
            {value}
          </button>
        ))}
    </div>
  ),
}));

// jsdomでは要素サイズが0になり仮想スクロールが行を描画しないため、サイズを与える
for (const [name, value] of [
  ["offsetHeight", 600],
  ["offsetWidth", 800],
  ["clientHeight", 600],
  ["clientWidth", 800],
  ["scrollTo", () => {}],
] as const) {
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value });
}

const feature = await loadFeature("./EditableTable.rowColumnOperations.feature");

const toTable = (text: string) => text.split(" / ").map((row) => row.split(","));
const INITIAL = "name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z";

const Harness = ({ initial = INITIAL }: { initial?: string }) => {
  const [csv, setCsv] = useState(() => toTable(initial));
  recorder.table = csv;
  return <EditableTable csvArray={csv} theme="light" setCSVArray={setCsv} onApply={() => {}} />;
};

const cell = (position: string) => {
  const [row, col] = position.split(",").map(Number);
  return document.querySelector<HTMLElement>(
    `tr[data-view-row-index="${row - 1}"] td[data-col-index="${col - 1}"] > [role="button"]`
  )!;
};
const positionOf = (element: Element) => {
  const td = element.closest("td")!;
  const row = Number(td.closest("tr")!.getAttribute("data-view-row-index")) + 1;
  return `${row},${Number(td.getAttribute("data-col-index")) + 1}`;
};
const selectedRange = () => {
  const positions = Array.from(document.querySelectorAll('td[aria-selected="true"]')).map(
    positionOf
  );
  if (positions.length <= 1) return positions[0] ?? "";
  return `${positions[0]}-${positions.at(-1)}`;
};
const rowOf = (rowNumber: number) =>
  document.querySelector<HTMLElement>(`tr[data-view-row-index="${rowNumber - 1}"]`)!;
const rowIndexButton = (rowNumber: number) =>
  rowOf(rowNumber).querySelector<HTMLElement>('td[data-col-index="-1"] [role="button"]')!;
const headerTh = (colNumber: number) =>
  document.querySelector<HTMLElement>(`thead th[data-col-index="${colNumber - 1}"]`)!;

/** 実ブラウザと同じく、押した要素へフォーカスしてからクリックする */
const click = (element: HTMLElement, shiftKey = false) => {
  if (fireEvent.mouseDown(element, { shiftKey })) act(() => element.focus());
  fireEvent.mouseUp(element);
  fireEvent.click(element, { shiftKey });
};
const selectCells = (from: string, to = from) => {
  click(cell(from));
  if (to !== from) click(cell(to), true);
};
const selectRows = (from: number, to: number) => {
  click(rowIndexButton(from));
  if (to !== from) click(rowIndexButton(to), true);
};
const selectColumns = (from: number, to: number) => {
  click(headerTh(from).querySelector('[role="button"]')!);
  if (to !== from) click(headerTh(to).querySelector('[role="button"]')!, true);
};
const pressShortcut = async (key: string) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key,
      ctrlKey: true,
      shiftKey: true,
    });
    await Promise.resolve();
  });
};
const clickButton = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByText(name));
    await Promise.resolve();
  });
};
/** 右クリックメニューの項目を選ぶ（ツールバーにも同じ名前のボタンがあるため、メニューの中から探す） */
const clickMenu = async (value: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(`menu-${value}`));
    await Promise.resolve();
    await Promise.resolve();
  });
};
const filterName = (value: string) => {
  if (screen.queryAllByPlaceholderText("フィルター...").length === 0) {
    fireEvent.click(screen.getByText("toggle filters"));
  }
  fireEvent.change(screen.getAllByPlaceholderText("フィルター...")[0], { target: { value } });
};
const expectTable = (text: string) => expect(recorder.table).toEqual(toTable(text));
const expectColumn = (colNumber: number, width: string, textAlign: string) => {
  const td = cell(`1,${colNumber}`).closest("td")!;
  expect([td.style.width, td.style.textAlign]).toEqual([width, textAlign]);
};
const drag = (handle: Element, axis: "clientX" | "clientY", delta: number) => {
  fireEvent.mouseDown(handle, { [axis]: 0 });
  fireEvent.mouseMove(document, { [axis]: delta });
  fireEvent.mouseUp(document);
};

describeFeature(
  feature,
  ({ Background, Scenario, ScenarioOutline, BeforeEachScenario, AfterEachScenario }) => {
    BeforeEachScenario(() => {
      recorder.clipboard = "";
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          readText: () => Promise.resolve(recorder.clipboard),
          writeText: (text: string) => {
            recorder.clipboard = text;
            return Promise.resolve();
          },
        },
      });
    });

    AfterEachScenario(() => {
      cleanup();
    });

    Background(({ Given }) => {
      Given('"name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z" の表を表示している', () => {
        render(<Harness />);
      });
    });

    Scenario(
      "範囲にまたがる行を1回のUndoで削除し、次の行を選択する",
      ({ Given, When, Then, And }) => {
        Given('"1,2" から "2,2" までを選んでいる', () => selectCells("1,2", "2,2"));
        When("Ctrl+Shift+Dを押す", async () => pressShortcut("D"));
        Then('表は "name,num,memo / c,3,y / d,4,z" になる', () => {
          expectTable("name,num,memo / c,3,y / d,4,z");
        });
        And('選択範囲は "1,2" である', () => {
          expect(selectedRange()).toBe("1,2");
        });
        When("元に戻す", async () => clickButton("undo"));
        Then('表は "name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable(INITIAL);
        });
      }
    );

    Scenario("選択した行の数だけ下に挿入し、新しい行を選択する", ({ Given, When, Then, And }) => {
      Given('"2,1" から "3,2" までを選んでいる', () => selectCells("2,1", "3,2"));
      When("Ctrl+Shift+Bを押す", async () => pressShortcut("B"));
      Then('表は "name,num,memo / a,1,w / b,2,x / c,3,y / ,, / ,, / d,4,z" になる', () => {
        expectTable("name,num,memo / a,1,w / b,2,x / c,3,y / ,, / ,, / d,4,z");
      });
      And('選択範囲は "4,1-5,2" である', () => {
        expect(selectedRange()).toBe("4,1-5,2");
      });
    });

    Scenario("ツールバーの行を追加は選択している行の下に入れる", ({ Given, When, Then, And }) => {
      Given('"1,1" のセルを選んでいる', () => selectCells("1,1"));
      When('ツールバーの "insert row" を押す', async () => clickButton("insert row"));
      Then('表は "name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z" になる', () => {
        expectTable("name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z");
      });
      And('選択範囲は "2,1" である', () => {
        expect(selectedRange()).toBe("2,1");
      });
    });

    Scenario("選択がなければツールバーの行を追加は末尾に入れる", ({ When, Then, And }) => {
      When('ツールバーの "insert row" を押す', async () => clickButton("insert row"));
      Then('表は "name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z / ,," になる', () => {
        expectTable("name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z / ,,");
      });
      And('選択範囲は "5,1" である', () => {
        expect(selectedRange()).toBe("5,1");
      });
    });

    Scenario("行番号で選択した複数の行をツールバーで削除する", ({ Given, When, Then, And }) => {
      Given("2行目から3行目の行番号を選んでいる", () => selectRows(2, 3));
      When('ツールバーの "delete row" を押す', async () => clickButton("delete row"));
      Then('表は "name,num,memo / a,1,w / d,4,z" になる', () => {
        expectTable("name,num,memo / a,1,w / d,4,z");
      });
      And('選択範囲は "2,1-2,3" である', () => {
        expect(selectedRange()).toBe("2,1-2,3");
      });
    });

    Scenario(
      "選択範囲の中の行番号を右クリックすると選択した行すべてが対象になる",
      ({ Given, When, Then }) => {
        Given("2行目から3行目の行番号を選んでいる", () => selectRows(2, 3));
        When('3行目の行番号を右クリックして "insertRowAbove" を選ぶ', async () => {
          fireEvent.contextMenu(rowIndexButton(3));
          await clickButton("insertRowAbove");
        });
        Then('表は "name,num,memo / a,1,w / ,, / ,, / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable("name,num,memo / a,1,w / ,, / ,, / b,2,x / c,3,y / d,4,z");
        });
      }
    );

    Scenario("右クリックメニューには対象の行数と列数を渡す", ({ Given, When, Then }) => {
      Given("2行目から3行目の行番号を選んでいる", () => selectRows(2, 3));
      When("2行目の行番号を右クリックする", () => {
        fireEvent.contextMenu(rowIndexButton(2));
      });
      Then("行のメニューの対象は 2 件である", () => {
        expect(screen.getByTestId("row-menu-count").textContent).toBe("2");
      });
      When("1列目の列見出しを右クリックする", () => {
        fireEvent.contextMenu(headerTh(1));
      });
      Then("列のメニューの対象は 1 件である", () => {
        expect(screen.getByTestId("column-menu-count").textContent).toBe("1");
      });
    });

    Scenario("選択範囲の外の行番号を右クリックするとその行を選び直す", ({ Given, When, Then }) => {
      Given("2行目から3行目の行番号を選んでいる", () => selectRows(2, 3));
      When('4行目の行番号を右クリックして "deleteRow" を選ぶ', async () => {
        fireEvent.contextMenu(rowIndexButton(4));
        await clickButton("deleteRow");
      });
      Then('表は "name,num,memo / a,1,w / b,2,x / c,3,y" になる', () => {
        expectTable("name,num,memo / a,1,w / b,2,x / c,3,y");
      });
    });

    Scenario(
      "選択した複数の列を1回のUndoで削除し、次の列を選択する",
      ({ Given, When, Then, And }) => {
        Given("1列目から2列目の列見出しを選んでいる", () => selectColumns(1, 2));
        When("Ctrl+Shift+Dを押す", async () => pressShortcut("D"));
        Then('表は "memo / w / x / y / z" になる', () => {
          expectTable("memo / w / x / y / z");
        });
        And('選択範囲は "1,1-4,1" である', () => {
          expect(selectedRange()).toBe("1,1-4,1");
        });
        When("元に戻す", async () => clickButton("undo"));
        Then('表は "name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable(INITIAL);
        });
      }
    );

    Scenario("選択した列の数だけ右に挿入し、新しい列を選択する", ({ Given, When, Then, And }) => {
      Given("1列目から2列目の列見出しを選んでいる", () => selectColumns(1, 2));
      When("Ctrl+Shift+Rを押す", async () => pressShortcut("R"));
      Then(
        '表は "name,num,new column,new column,memo / a,1,,,w / b,2,,,x / c,3,,,y / d,4,,,z" になる',
        () => {
          expectTable(
            "name,num,new column,new column,memo / a,1,,,w / b,2,,,x / c,3,,,y / d,4,,,z"
          );
        }
      );
      And('選択範囲は "1,3-4,4" である', () => {
        expect(selectedRange()).toBe("1,3-4,4");
      });
    });

    Scenario(
      "選択範囲の外の列見出しを右クリックするとその列を選び直す",
      ({ Given, When, Then }) => {
        Given("1列目から2列目の列見出しを選んでいる", () => selectColumns(1, 2));
        When('3列目の列見出しを右クリックして "deleteHeaderCel" を選ぶ', async () => {
          fireEvent.contextMenu(headerTh(3));
          await clickButton("deleteHeaderCel");
        });
        Then('表は "name,num / a,1 / b,2 / c,3 / d,4" になる', () => {
          expectTable("name,num / a,1 / b,2 / c,3 / d,4");
        });
      }
    );

    Scenario(
      "複数の列を削除しても残った列の幅と文字寄せは付いたままになる",
      ({ Given, And, When, Then }) => {
        Given("3列目を幅 250px の右寄せにしている", () => {
          drag(headerTh(3).querySelector('[class*="headerResizeHandle"]')!, "clientX", 100);
          selectColumns(3, 3);
          fireEvent.click(screen.getByText("align right"));
          expectColumn(3, "250px", "right");
        });
        And("1列目から2列目の列見出しを選んでいる", () => selectColumns(1, 2));
        When("Ctrl+Shift+Dを押す", async () => pressShortcut("D"));
        Then("1列目は幅 250px の右寄せである", () => {
          expectColumn(1, "250px", "right");
        });
      }
    );

    Scenario(
      "複数の行を挿入・削除しても個別の行の高さは同じ行に付いたままになる",
      ({ Given, And, When, Then }) => {
        Given("3行目の高さを 60px にしている", () => {
          drag(rowOf(3).querySelector('[class*="resizeHandle"]')!, "clientY", 20);
          expect(rowOf(3).style.height).toBe("60px");
        });
        And("1行目から2行目の行番号を選んでいる", () => selectRows(1, 2));
        When("Ctrl+Shift+Iを押す", async () => pressShortcut("I"));
        Then("5行目の高さは 60px である", () => {
          expect(rowOf(5).style.height).toBe("60px");
        });
        When('ツールバーの "delete row" を押す', async () => clickButton("delete row"));
        Then("3行目の高さは 60px である", () => {
          expect(rowOf(3).style.height).toBe("60px");
        });
      }
    );

    Scenario(
      "列を選択した状態で行番号を右クリックするとその行だけが対象になる",
      ({ Given, When, Then }) => {
        Given("1列目から2列目の列見出しを選んでいる", () => selectColumns(1, 2));
        When('3行目の行番号を右クリックして "deleteRow" を選ぶ', async () => {
          fireEvent.contextMenu(rowIndexButton(3));
          await clickButton("deleteRow");
        });
        Then('表は "name,num,memo / a,1,w / b,2,x / d,4,z" になる', () => {
          expectTable("name,num,memo / a,1,w / b,2,x / d,4,z");
        });
      }
    );

    Scenario(
      "列を選択した状態の行の挿入はアクティブセルの行だけを対象にする",
      ({ Given, When, Then }) => {
        Given("2列目から2列目の列見出しを選んでいる", () => selectColumns(2, 2));
        When("Ctrl+Shift+Bを押す", async () => pressShortcut("B"));
        Then('表は "name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable("name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z");
        });
      }
    );

    Scenario("フィルター中に追加した行は条件を変えるまで表示する", ({ Given, And, When, Then }) => {
      Given('name の列を "a" で絞り込んでいる', () => filterName("a"));
      And('"1,1" のセルを選んでいる', () => selectCells("1,1"));
      When('ツールバーの "insert row" を押す', async () => clickButton("insert row"));
      Then("表示している行の数は 2 である", () => {
        expect(document.querySelectorAll("tbody tr")).toHaveLength(2);
      });
      And('選択範囲は "2,1" である', () => {
        expect(selectedRange()).toBe("2,1");
      });
      When('name の列を "b" で絞り込む', () => filterName("b"));
      Then("表示している行の数は 1 である", () => {
        expect(document.querySelectorAll("tbody tr")).toHaveLength(1);
      });
    });

    Scenario("フィルター中に下端を超えて貼り付けた行も表示する", ({ Given, And, When, Then }) => {
      Given('name の列を "a" で絞り込んでいる', () => filterName("a"));
      And('"1,1" のセルを選んでいる', () => selectCells("1,1"));
      When('"x\\ny" を貼り付ける', async () => {
        // 1行目は a を含んだままにして、2行目を足す
        recorder.clipboard = "ax\ny";
        await clickButton("paste");
      });
      Then("表示している行の数は 2 である", () => {
        expect(document.querySelectorAll("tbody tr")).toHaveLength(2);
      });
    });

    Scenario("データ行がなくても列見出しで列を選んで削除できる", ({ Given, When, Then }) => {
      Given("見出しだけの表を表示し直している", () => {
        cleanup();
        render(<Harness initial="name,num,memo" />);
      });
      When("1列目から1列目の列見出しを選んでいる状態でCtrl+Shift+Dを押す", async () => {
        selectColumns(1, 1);
        await pressShortcut("D");
      });
      Then('表は "num,memo" になる', () => {
        expectTable("num,memo");
      });
    });

    const pressCtrl = async (key: string, shiftKey: boolean) => {
      await act(async () => {
        fireEvent.keyDown(document.activeElement ?? document.body, {
          key,
          ctrlKey: true,
          shiftKey,
        });
        await Promise.resolve();
      });
    };

    Scenario(
      "セルの右クリックメニューから切り取って、別のセルへ貼り付ける",
      ({ When, And, Then }) => {
        When('"1,1" のセルを右クリックして "cut" を選ぶ', async () => {
          fireEvent.contextMenu(cell("1,1"));
          await clickMenu("cut");
        });
        And('"3,3" のセルを右クリックして "paste" を選ぶ', async () => {
          fireEvent.contextMenu(cell("3,3"));
          await clickMenu("paste");
        });
        Then('表は "name,num,memo / ,1,w / b,2,x / c,3,a / d,4,z" になる', () => {
          expectTable("name,num,memo / ,1,w / b,2,x / c,3,a / d,4,z");
        });
      }
    );

    Scenario("セルの右クリックメニューから値を消す", ({ When, Then }) => {
      When('"2,2" のセルを右クリックして "clear" を選ぶ', async () => {
        fireEvent.contextMenu(cell("2,2"));
        await clickMenu("clear");
      });
      Then('表は "name,num,memo / a,1,w / b,,x / c,3,y / d,4,z" になる', () => {
        expectTable("name,num,memo / a,1,w / b,,x / c,3,y / d,4,z");
      });
    });

    Scenario(
      "セルの右クリックメニューには列の操作も出し、そのセルの列が対象になる",
      ({ When, Then }) => {
        When('"2,2" のセルを右クリックする', () => {
          fireEvent.contextMenu(cell("2,2"));
        });
        Then("行のメニューに出す列の操作の対象は 1 件である", () => {
          expect(screen.getByTestId("row-menu-column-count").textContent).toBe("1");
        });
        When('メニューの "insertColLeft" を選ぶ', async () => {
          await clickMenu("insertColLeft");
        });
        Then('表は "name,new column,num,memo / a,,1,w / b,,2,x / c,,3,y / d,,4,z" になる', () => {
          expectTable("name,new column,num,memo / a,,1,w / b,,2,x / c,,3,y / d,,4,z");
        });
      }
    );

    Scenario("行番号の右クリックメニューには列の操作を出さない", ({ When, Then }) => {
      When("2行目の行番号を右クリックする", () => {
        fireEvent.contextMenu(rowIndexButton(2));
      });
      Then("行のメニューに列の操作は出ない", () => {
        expect(screen.getByTestId("row-menu-count").textContent).toBe("1");
        expect(screen.queryByTestId("row-menu-column-count")).toBeNull();
      });
    });

    Scenario("列見出しの右クリックメニューからコピーする", ({ When, Then }) => {
      When('2列目の列見出しを右クリックして "copy" を選ぶ', async () => {
        fireEvent.contextMenu(headerTh(2));
        await clickMenu("copy");
      });
      Then('クリップボードは "1 / 2 / 3 / 4" になる', () => {
        expect(recorder.clipboard).toBe("1\n2\n3\n4");
      });
    });

    Scenario(
      "行を選んでCtrl+プラスを押すと上に行を挿入し、Ctrl+マイナスで削除する",
      ({ Given, When, Then }) => {
        Given("2行目から2行目の行番号を選んでいる", () => selectRows(2, 2));
        When("Ctrl+プラスを押す", () => pressCtrl("+", true));
        Then('表は "name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable("name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z");
        });
        When("Ctrl+マイナスを押す", () => pressCtrl("-", false));
        Then('表は "name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable(INITIAL);
        });
      }
    );

    Scenario(
      "列を選んでCtrl+プラスを押すと左に列を挿入し、Ctrl+マイナスで削除する",
      ({ Given, When, Then }) => {
        Given("2列目から2列目の列見出しを選んでいる", () => selectColumns(2, 2));
        When("Ctrl+プラスを押す", () => pressCtrl("+", true));
        Then('表は "name,new column,num,memo / a,,1,w / b,,2,x / c,,3,y / d,,4,z" になる', () => {
          expectTable("name,new column,num,memo / a,,1,w / b,,2,x / c,,3,y / d,,4,z");
        });
        When("Ctrl+マイナスを押す", () => pressCtrl("-", false));
        Then('表は "name,num,memo / a,1,w / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable(INITIAL);
        });
      }
    );

    ScenarioOutline(
      "セルを選んでいるときのCtrl+プラスは上に行を挿入する（テンキーやShift無しでも同じ）",
      ({ Given, When, Then }, vars) => {
        Given('"2,2" のセルを選んでいる', () => selectCells("2,2"));
        When('Ctrlを押しながら "<キー>" を押す（Shiftは<Shift>）', () =>
          pressCtrl(String(vars["キー"]), String(vars["Shift"]) === "あり")
        );
        Then('表は "name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z" になる', () => {
          expectTable("name,num,memo / a,1,w / ,, / b,2,x / c,3,y / d,4,z");
        });
      }
    );
  }
);
