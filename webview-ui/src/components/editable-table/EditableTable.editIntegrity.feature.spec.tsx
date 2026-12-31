import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
import type { CellAlignment } from "@/types";
import { EditableTable } from "./EditableTable";

// ステップの間で vi.fn の呼び出し記録は消えるため、ただの配列で記録する
const recorder = vi.hoisted(() => ({
  /** 表を書き換えた内容（新しい順に末尾へ追加） */
  commits: [] as string[][][],
  clipboard: { text: "", failsToWrite: false },
}));

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: (props: {
    onUndo: () => void;
    onRedo: () => void;
    isEnabledUndo: boolean;
    isEnabledRedo: boolean;
    onCopy?: () => void;
    onPaste?: () => void;
    onBulkEdit?: () => void;
    onAlignmentChange?: (alignment: CellAlignment) => void;
    selectedCellsCount?: number;
  }) => (
    <div>
      <button disabled={!props.isEnabledUndo} onClick={() => props.onUndo()}>
        undo
      </button>
      <button disabled={!props.isEnabledRedo} onClick={() => props.onRedo()}>
        redo
      </button>
      <button onClick={() => props.onCopy?.()}>copy</button>
      <button onClick={() => props.onPaste?.()}>paste</button>
      <button onClick={() => props.onBulkEdit?.()}>bulk-edit</button>
      <button
        onClick={() => props.onAlignmentChange?.({ vertical: "center", horizontal: "right" })}
      >
        align-right
      </button>
      <span data-testid="selected-count">{props.selectedCellsCount}</span>
    </div>
  ),
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: () => null,
}));

/** "a,b / 1,2" の形の表記を2次元配列にする */
const toTable = (text: string) => text.split(" / ").map((row) => row.split(","));

const Harness = ({ initial }: { initial: string[][] }) => {
  const [csv, setCsv] = useState(initial);
  return (
    <EditableTable
      csvArray={csv}
      theme="light"
      setCSVArray={(next) => {
        recorder.commits.push(next);
        setCsv(next);
      }}
      onApply={() => {}}
    />
  );
};

const columnIndexOf = (name: string) => {
  const headers = Array.from(document.querySelectorAll("thead tr:first-child th"));
  // ソート中は見出しに矢印が付くため取り除いて比べる。先頭は行番号列
  return headers.findIndex((th) => th.textContent?.replace(/↕|🔼|🔽/u, "").trim() === name) - 1;
};
/** 表示位置(1始まり)の行のセル */
const cell = (rowNumber: number, columnIndex: number) => {
  const target = document.querySelector<HTMLElement>(
    `tr[data-view-row-index="${rowNumber - 1}"] td[data-col-index="${columnIndex}"] > div[role="button"]`
  );
  if (!target) throw new Error(`cell ${rowNumber}:${columnIndex} not found`);
  return target;
};
const startCellEditing = (rowNumber: number, column: string) => {
  fireEvent.keyDown(cell(rowNumber, columnIndexOf(column)), { key: "F2" });
  return screen.getByRole("textbox");
};
const editCell = (rowNumber: number, column: string, value: string) => {
  const textarea = startCellEditing(rowNumber, column);
  fireEvent.change(textarea, { target: { value } });
  fireEvent.keyDown(textarea, { key: "Enter" });
};
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

/** 直近に書き換えた表（元に戻すも含む） */
const currentTable = () => recorder.commits.at(-1);

/** 表示位置(1始まり)の行の範囲を、ドラッグと同じ操作で選択する */
const selectCells = (fromRow: number, toRow: number, column: string) => {
  const columnIndex = columnIndexOf(column);
  fireEvent.mouseDown(cell(fromRow, columnIndex));
  if (toRow !== fromRow) fireEvent.mouseEnter(cell(toRow, columnIndex));
  fireEvent.mouseUp(cell(toRow, columnIndex));
};

const paste = async (text: string) => {
  recorder.clipboard.text = text;
  await act(async () => {
    fireEvent.click(button("paste"));
    await Promise.resolve();
  });
};

const headerCell = (column: string) =>
  screen.getByText(column, { selector: "th div" }).closest("th")!;
const sortDescending = (column: string) => {
  const header = screen.getByText(column, { selector: "th div" }).closest('[role="button"]')!;
  fireEvent.focus(header);
  fireEvent.click(header);
  fireEvent.keyDown(header, { key: "Enter" });
  fireEvent.keyDown(header, { key: "Enter" });
};
const pressKey = async (key: string, options: KeyboardEventInit = {}) => {
  let notPrevented = true;
  await act(async () => {
    notPrevented = fireEvent.keyDown(document.activeElement ?? document.body, { key, ...options });
    await Promise.resolve();
  });
  return notPrevented;
};

/** ダイアログが閉じ、選択を始めた列のセルにフォーカスが戻っていること */
const expectFocusOnColumn = (column: string) => {
  expect(screen.queryByRole("dialog")).toBeNull();
  const td = document.activeElement?.closest("td");
  expect(td?.getAttribute("data-col-index")).toBe(String(columnIndexOf(column)));
};

const styleOfColumn = (columnIndex: number) => {
  const td = cell(1, columnIndex).closest("td")!;
  return { width: td.style.width, textAlign: td.style.textAlign };
};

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

const feature = await loadFeature("./EditableTable.editIntegrity.feature");

describeFeature(
  feature,
  ({ Background, Scenario, ScenarioOutline, BeforeEachScenario, AfterEachScenario }) => {
  /** 操作の直前までの書き換え回数 */
  let commitCount = 0;

  BeforeEachScenario(() => {
    // システムのクリップボードには触れず、テスト内の文字列を読み書きする
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        readText: () => Promise.resolve(recorder.clipboard.text),
        writeText: (text: string) => {
          if (recorder.clipboard.failsToWrite) {
            return Promise.reject(new Error("クリップボードに書き込めません"));
          }
          recorder.clipboard.text = text;
          return Promise.resolve();
        },
      },
    });
    recorder.commits = [];
    recorder.clipboard.text = "";
    recorder.clipboard.failsToWrite = false;
    commitCount = 0;
  });

  AfterEachScenario(() => {
    cleanup();
  });

  Background(({ Given }) => {
    Given('"name,fruit / 1,apple / 2,banana / 3,cherry" の表を表示している', () => {
      render(<Harness initial={toTable("name,fruit / 1,apple / 2,banana / 3,cherry")} />);
    });
  });

  Scenario("値を変えずにセルの編集を確定しても履歴は積まれない", ({ When, Then, And }) => {
    When('1行目の "fruit" 列の編集を値を変えずに確定する', () => {
      fireEvent.keyDown(startCellEditing(1, "fruit"), { key: "Enter" });
    });
    Then("表は書き換えられない", () => {
      expect(recorder.commits).toHaveLength(commitCount);
    });
    And("元に戻すは使えない", () => {
      expect(button("undo").disabled).toBe(true);
    });
  });

  Scenario("値を変えずに確定してもやり直しは残る", ({ Given, When, Then }) => {
    Given('1行目の "fruit" 列を "melon" に編集して元に戻している', () => {
      editCell(1, "fruit", "melon");
      fireEvent.click(button("undo"));
    });
    When('2行目の "fruit" 列の編集を値を変えずに確定する', () => {
      fireEvent.keyDown(startCellEditing(2, "fruit"), { key: "Enter" });
    });
    Then("やり直しが使える", () => {
      expect(button("redo").disabled).toBe(false);
    });
  });

  Scenario("値を変えずにヘッダーの編集を確定しても履歴は積まれない", ({ When, Then, And }) => {
    When('"fruit" のヘッダーの編集を値を変えずに確定する', () => {
      fireEvent.doubleClick(screen.getByText("fruit").closest('[role="button"]')!);
      fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    });
    Then("表は書き換えられない", () => {
      expect(recorder.commits).toHaveLength(commitCount);
    });
    And("元に戻すは使えない", () => {
      expect(button("undo").disabled).toBe(true);
    });
  });

  Scenario("右端を超える貼り付けは全行に列を足す", ({ Given, When, Then, And }) => {
    Given('1行目の "fruit" のセルを選択している', () => {
      selectCells(1, 1, "fruit");
    });
    When('"a\\tb\\tc" を貼り付ける', async () => {
      await paste("a\tb\tc");
    });
    Then(
      '表は "name,fruit,new column,new column / 1,a,b,c / 2,banana,, / 3,cherry,," になる',
      () => {
        expect(currentTable()).toEqual(
          toTable("name,fruit,new column,new column / 1,a,b,c / 2,banana,, / 3,cherry,,")
        );
      }
    );
    And("貼り付けた範囲の 3 セルが選択されている", () => {
      expect(screen.getByTestId("selected-count").textContent).toBe("3");
    });
    When("元に戻す", () => {
      fireEvent.click(button("undo"));
    });
    Then('表は "name,fruit / 1,apple / 2,banana / 3,cherry" になる', () => {
      expect(currentTable()).toEqual(toTable("name,fruit / 1,apple / 2,banana / 3,cherry"));
    });
    And("元に戻すは使えない", () => {
      expect(button("undo").disabled).toBe(true);
    });
    And("選択されているセルは 1 個である", () => {
      expect(screen.getByTestId("selected-count").textContent).toBe("1");
    });
  });

  Scenario("下端を超える貼り付けは行を足す", ({ Given, When, Then, And }) => {
    Given('3行目の "fruit" のセルを選択している', () => {
      selectCells(3, 3, "fruit");
    });
    When('"x\\ny" を貼り付ける', async () => {
      await paste("x\ny");
    });
    Then('表は "name,fruit / 1,apple / 2,banana / 3,x / ,y" になる', () => {
      expect(currentTable()).toEqual(toTable("name,fruit / 1,apple / 2,banana / 3,x / ,y"));
    });
    And("貼り付けた範囲の 2 セルが選択されている", () => {
      expect(screen.getByTestId("selected-count").textContent).toBe("2");
    });
    When("元に戻す", () => {
      fireEvent.click(button("undo"));
    });
    Then('表は "name,fruit / 1,apple / 2,banana / 3,cherry" になる', () => {
      expect(currentTable()).toEqual(toTable("name,fruit / 1,apple / 2,banana / 3,cherry"));
    });
    And("元に戻すは使えない", () => {
      expect(button("undo").disabled).toBe(true);
    });
  });

  Scenario("ソート中に下端を超えた分はデータの末尾に足す", ({ Given, When, Then, And }) => {
    Given('"fruit" 列を降順にソートしている', () => {
      sortDescending("fruit");
      expect(cell(1, 1).textContent).toBe("cherry");
    });
    And('3行目の "fruit" のセルを選択している', () => {
      selectCells(3, 3, "fruit");
    });
    When('"x\\ny" を貼り付ける', async () => {
      await paste("x\ny");
    });
    Then('表は "name,fruit / 1,x / 2,banana / 3,cherry / ,y" になる', () => {
      expect(currentTable()).toEqual(toTable("name,fruit / 1,x / 2,banana / 3,cherry / ,y"));
    });
  });

  Scenario("列が足されても列の幅と文字寄せは同じ列に残る", ({ Given, When, Then, And }) => {
    Given('"fruit" 列を幅 250px の右寄せにしている', () => {
      const handle = headerCell("fruit").querySelector('[class*="headerResizeHandle"]')!;
      fireEvent.mouseDown(handle, { clientX: 0 });
      fireEvent.mouseMove(document, { clientX: 100 });
      fireEvent.mouseUp(document);
      const header = headerCell("fruit").querySelector('[role="button"]')!;
      fireEvent.focus(header);
      fireEvent.click(header);
      fireEvent.click(button("align-right"));
      expect(styleOfColumn(1)).toEqual({ width: "250px", textAlign: "right" });
    });
    And('1行目の "fruit" のセルを選択している', () => {
      selectCells(1, 1, "fruit");
    });
    When('"a\\tb" を貼り付ける', async () => {
      await paste("a\tb");
    });
    Then('"fruit" 列は幅 250px の右寄せのままである', () => {
      expect(styleOfColumn(1)).toEqual({ width: "250px", textAlign: "right" });
    });
    And("足された列は幅 150px の左寄せである", () => {
      expect(styleOfColumn(2)).toEqual({ width: "150px", textAlign: "left" });
    });
  });

  Scenario("値1つを複数セルに貼り付けると選択全体に入る", ({ Given, When, Then, And }) => {
    Given('1行目から3行目の "fruit" のセルを選択している', () => {
      selectCells(1, 3, "fruit");
    });
    When('"kiwi" を貼り付ける', async () => {
      await paste("kiwi");
    });
    Then('表は "name,fruit / 1,kiwi / 2,kiwi / 3,kiwi" になる', () => {
      expect(currentTable()).toEqual(toTable("name,fruit / 1,kiwi / 2,kiwi / 3,kiwi"));
    });
    And("貼り付けた範囲の 3 セルが選択されている", () => {
      expect(screen.getByTestId("selected-count").textContent).toBe("3");
    });
  });

  Scenario("Deleteは選択中の全セルを消し、1回で元に戻せる", ({ Given, When, Then, And }) => {
    Given('1行目から3行目の "fruit" のセルを選択している', () => {
      selectCells(1, 3, "fruit");
    });
    When("Deleteキーを押す", async () => {
      await pressKey("Delete");
    });
    Then('表は "name,fruit / 1, / 2, / 3," になる', () => {
      expect(currentTable()).toEqual(toTable("name,fruit / 1, / 2, / 3,"));
    });
    And("貼り付けた範囲の 3 セルが選択されている", () => {
      expect(screen.getByTestId("selected-count").textContent).toBe("3");
    });
    When("元に戻す", () => {
      fireEvent.click(button("undo"));
    });
    Then('表は "name,fruit / 1,apple / 2,banana / 3,cherry" になる', () => {
      expect(currentTable()).toEqual(toTable("name,fruit / 1,apple / 2,banana / 3,cherry"));
    });
    And("元に戻すは使えない", () => {
      expect(button("undo").disabled).toBe(true);
    });
  });

  const clipMarkCount = () => document.querySelectorAll("[data-clip-mark]").length;

  Scenario(
    "切り取りはコピーだけをして、貼り付けたときに元のセルを消す",
    ({ Given, When, Then, And }) => {
      Given('1行目から2行目の "fruit" のセルを選択している', () => {
        selectCells(1, 2, "fruit");
      });
      When("Ctrl+Xを押す", async () => {
        await pressKey("x", { ctrlKey: true });
      });
      Then('クリップボードは "apple\\nbanana" になる', () => {
        expect(recorder.clipboard.text).toBe("apple\nbanana");
      });
      And("表は書き換えられず、切り取った2セルに目印が付く", () => {
        expect(recorder.commits).toHaveLength(commitCount);
        expect(document.querySelectorAll('[data-clip-mark="cut"]')).toHaveLength(2);
      });
      When('2行目の "name" のセルを選択してCtrl+Vを押す', async () => {
        selectCells(2, 2, "name");
        await pressKey("v", { ctrlKey: true });
      });
      Then('表は "name,fruit / 1, / apple, / banana,cherry" になる', () => {
        expect(currentTable()).toEqual(toTable("name,fruit / 1, / apple, / banana,cherry"));
      });
      And("目印は消える", () => {
        expect(clipMarkCount()).toBe(0);
      });
    }
  );

  Scenario(
    "切り取りの後にEscを押すと、貼り付けても元のセルは消えない",
    ({ Given, When, Then }) => {
      Given('1行目から2行目の "fruit" のセルを選択している', () => {
        selectCells(1, 2, "fruit");
      });
      When("Ctrl+XとEscを押す", async () => {
        await pressKey("x", { ctrlKey: true });
        expect(clipMarkCount()).toBe(2);
        await pressKey("Escape");
      });
      Then("目印は消える", () => {
        expect(clipMarkCount()).toBe(0);
      });
      When('3行目の "name" のセルを選択してCtrl+Vを押す', async () => {
        selectCells(3, 3, "name");
        await pressKey("v", { ctrlKey: true });
      });
      Then('表は "name,fruit / 1,apple / 2,banana / apple,cherry / banana," になる', () => {
        expect(currentTable()).toEqual(
          toTable("name,fruit / 1,apple / 2,banana / apple,cherry / banana,")
        );
      });
    }
  );

  ScenarioOutline("Ctrl+DとCtrl+Rは上・左のセルの値を写す", ({ Given, When, Then }, vars) => {
    Given('2行目の "fruit" のセルを選択している', () => {
      selectCells(2, 2, "fruit");
    });
    When("<キー>を押す", async () => {
      await pressKey(String(vars["キー"]) === "Ctrl+D" ? "d" : "r", { ctrlKey: true });
    });
    Then('表は "<表>" になる', () => {
      expect(currentTable()).toEqual(toTable(String(vars["表"])));
    });
  });

  Scenario("コピーに失敗した場合は切り取りで消さない", ({ Given, When, Then, And }) => {
    Given('1行目から2行目の "fruit" のセルを選択している', () => {
      selectCells(1, 2, "fruit");
    });
    And("クリップボードに書き込めない", () => {
      recorder.clipboard.failsToWrite = true;
    });
    When("Ctrl+Xを押す", async () => {
      await pressKey("x", { ctrlKey: true });
    });
    Then("表は書き換えられない", () => {
      expect(recorder.commits).toHaveLength(commitCount);
    });
  });

  Scenario("入力欄のDeleteと切り取りは文字の操作のままにする", ({ Given, When, Then, And }) => {
    let notPrevented: boolean[] = [];
    Given('1行目から2行目の "fruit" のセルを選択している', () => {
      selectCells(1, 2, "fruit");
    });
    And('3行目の "fruit" のセルの編集を始めている', () => {
      startCellEditing(3, "fruit").focus();
    });
    When("入力欄でDeleteキーとCtrl+Xを押す", async () => {
      notPrevented = [await pressKey("Delete"), await pressKey("x", { ctrlKey: true })];
    });
    Then("キーの既定動作は止められない", () => {
      expect(notPrevented).toEqual([true, true]);
    });
    And("表は書き換えられない", () => {
      expect(recorder.commits).toHaveLength(commitCount);
    });
  });

  Scenario("選択していない列のヘッダーでのDeleteは何も消さない", ({ Given, When, Then }) => {
    Given('1行目から2行目の "fruit" のセルを選択している', () => {
      selectCells(1, 2, "fruit");
    });
    When('"name" のヘッダーにフォーカスしてDeleteキーを押す', async () => {
      const header = screen.getByText("name", { selector: "th div" }).closest('[role="button"]')!;
      act(() => (header as HTMLElement).focus());
      await pressKey("Delete");
    });
    Then("表は書き換えられない", () => {
      expect(recorder.commits).toHaveLength(commitCount);
    });
  });

  Scenario(
    "一括編集はダイアログで入力した値を選択中の全セルに入れ、表にフォーカスを戻す",
    ({ Given, When, Then, And }) => {
      Given('1行目から2行目の "fruit" のセルを選択している', () => {
        selectCells(1, 2, "fruit");
      });
      When('一括編集を開いて "kiwi" を適用する', () => {
        fireEvent.click(button("bulk-edit"));
        fireEvent.change(screen.getByRole("textbox", { name: "設定する値" }), {
          target: { value: "kiwi" },
        });
        fireEvent.click(button("適用"));
      });
      Then('表は "name,fruit / 1,kiwi / 2,kiwi / 3,cherry" になる', () => {
        expect(currentTable()).toEqual(toTable("name,fruit / 1,kiwi / 2,kiwi / 3,cherry"));
      });
      And('ダイアログは閉じて "fruit" 列の表のセルにフォーカスがある', () => {
        expectFocusOnColumn("fruit");
      });
    }
  );

  Scenario(
    "一括編集をキャンセルすると何も変えずに表へフォーカスを戻す",
    ({ Given, When, Then, And }) => {
      Given('1行目から2行目の "fruit" のセルを選択している', () => {
        selectCells(1, 2, "fruit");
      });
      When("一括編集を開いてキャンセルする", () => {
        fireEvent.click(button("bulk-edit"));
        fireEvent.click(button("キャンセル"));
      });
      Then("表は書き換えられない", () => {
        expect(recorder.commits).toHaveLength(commitCount);
      });
      And('ダイアログは閉じて "fruit" 列の表のセルにフォーカスがある', () => {
        expectFocusOnColumn("fruit");
      });
    }
  );
});
