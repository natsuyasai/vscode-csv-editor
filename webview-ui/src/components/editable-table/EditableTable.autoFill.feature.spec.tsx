import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
import { EditableTable } from "./EditableTable";

/** オートフィル（EditableTable.autoFill.feature） */

// ステップをまたいで vi.fn の記録は消えるため、保存された CSV は配列で記録する
const recorder = vi.hoisted(() => ({ saved: [] as string[][][] }));

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: (p: { selectedCellsCount: number }) => (
    <div data-testid="selected-count">{p.selectedCellsCount}</div>
  ),
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: () => null,
}));

const feature = await loadFeature("./EditableTable.autoFill.feature");

/** .feature 中の "a,b\n1,2" 形式（\n はバックスラッシュ文字のまま）を CSV 配列にする */
const parseCsv = (text: string): string[][] => text.split("\\n").map((line) => line.split(","));

const Wrapper = ({ initialCsv }: { initialCsv: string[][] }) => {
  const [csv, setCsv] = useState(initialCsv);
  const handleSetCsv = (next: string[][]) => {
    recorder.saved.push(next);
    setCsv(next);
  };
  return (
    <EditableTable csvArray={csv} theme="light" setCSVArray={handleSetCsv} onApply={vi.fn()} />
  );
};

const dataRows = () => Array.from(document.querySelectorAll<HTMLElement>("tbody tr"));
/** 表示上の row 行 col 列目（1始まり）のセル */
const cellAt = (row: string, col: string) =>
  dataRows()[Number(row) - 1].querySelector<HTMLElement>(
    `td[data-col-index="${Number(col) - 1}"] > div[role="button"]`
  )!;

const select = (fromRow: string, fromCol: string, toRow: string, toCol: string) => {
  fireEvent.mouseDown(cellAt(fromRow, fromCol));
  fireEvent.mouseEnter(cellAt(toRow, toCol));
  fireEvent.mouseUp(cellAt(toRow, toCol));
};

const dragFillHandle = (row: string, col: string) => {
  fireEvent.mouseDown(screen.getByLabelText("Auto fill handle"));
  fireEvent.mouseEnter(cellAt(row, col));
  act(() => {
    fireEvent.mouseUp(document);
  });
};

const expectHandleOnlyAt = (row: string, col: string) => {
  const handles = screen.getAllByLabelText("Auto fill handle");
  expect(handles).toHaveLength(1);
  expect(cellAt(row, col)).toContainElement(handles[0]);
};

const savedShouldBe = (csvText: string) => {
  expect(recorder.saved.at(-1)).toEqual(parseCsv(csvText));
};

describeFeature(feature, ({ Scenario, ScenarioOutline, BeforeEachScenario, AfterEachScenario }) => {
  BeforeEachScenario(() => {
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
    recorder.saved = [];
  });

  AfterEachScenario(() => {
    cleanup();
  });

  const givenTable = (csvText: string) => {
    render(<Wrapper initialCsv={parseCsv(csvText)} />);
  };

  Scenario("フィルハンドルは選択範囲の右下の1セルにだけ表示される", ({ Given, When, Then }) => {
    Given('"name,num\\na,1\\nb,3\\nc,\\nd," の表を表示している', () =>
      givenTable("name,num\\na,1\\nb,3\\nc,\\nd,")
    );
    When("1行1列目から2行2列目までを選択する", () => select("1", "1", "2", "2"));
    Then("フィルハンドルは2行2列目にだけ表示される", () => expectHandleOnlyAt("2", "2"));
  });

  Scenario("選択した2つの数値を同じ差で下へ続ける", ({ Given, When, Then, And }) => {
    Given('"name,num\\na,1\\nb,3\\nc,\\nd," の表を表示している', () =>
      givenTable("name,num\\na,1\\nb,3\\nc,\\nd,")
    );
    When("1行2列目から2行2列目までを選択する", () => select("1", "2", "2", "2"));
    And("フィルハンドルを4行2列目までドラッグする", () => dragFillHandle("4", "2"));
    Then('保存された表は "name,num\\na,1\\nb,3\\nc,5\\nd,7" である', () =>
      savedShouldBe("name,num\\na,1\\nb,3\\nc,5\\nd,7")
    );
    And("4セルが選択され、フィルハンドルは4行2列目にある", () => {
      expect(screen.getByTestId("selected-count")).toHaveTextContent("4");
      expectHandleOnlyAt("4", "2");
    });
  });

  ScenarioOutline("1つの値を下へ続ける", ({ Given, When, Then, And }, vars) => {
    Given('値が "<元>" で下が空の表を表示している', () => {
      render(<Wrapper initialCsv={[["v"], [String(vars["元"])], [""], [""]]} />);
    });
    When("1行1列目から1行1列目までを選択する", () => select("1", "1", "1", "1"));
    And("フィルハンドルを3行1列目までドラッグする", () => dragFillHandle("3", "1"));
    Then('1列目の値は上から "<元>", "<次>", "<次の次>" である', () => {
      expect(recorder.saved.at(-1)?.slice(1)).toEqual(
        [vars["元"], vars["次"], vars["次の次"]].map((v) => [String(v)])
      );
    });
  });

  Scenario("上へ向けてフィルする", ({ Given, When, Then, And }) => {
    Given('"name,num\\na,\\nb,\\nc,5\\nd,6" の表を表示している', () =>
      givenTable("name,num\\na,\\nb,\\nc,5\\nd,6")
    );
    When("3行2列目から4行2列目までを選択する", () => select("3", "2", "4", "2"));
    And("フィルハンドルを1行2列目までドラッグする", () => dragFillHandle("1", "2"));
    Then('保存された表は "name,num\\na,3\\nb,4\\nc,5\\nd,6" である', () =>
      savedShouldBe("name,num\\na,3\\nb,4\\nc,5\\nd,6")
    );
  });

  Scenario("斜めにドラッグしたときは移動の大きい方向にだけ広げる", ({ Given, When, Then, And }) => {
    Given('"name,num\\na,1\\nb,\\nc,\\nd," の表を表示している', () =>
      givenTable("name,num\\na,1\\nb,\\nc,\\nd,")
    );
    When("1行1列目から1行1列目までを選択する", () => select("1", "1", "1", "1"));
    And("フィルハンドルを4行2列目までドラッグする", () => dragFillHandle("4", "2"));
    Then('保存された表は "name,num\\na,1\\na,\\na,\\na," である', () =>
      savedShouldBe("name,num\\na,1\\na,\\na,\\na,")
    );
  });

  Scenario("ソート中は表示されている順に続ける", ({ Given, When, Then, And }) => {
    Given('"name,num\\na,3\\nb,1\\nc,2\\nd," の表を表示している', () =>
      givenTable("name,num\\na,3\\nb,1\\nc,2\\nd,")
    );
    When('列 "num" でソートする', () => {
      // ヘッダーはフォーカス→クリック(選択)→Enter でソートされる
      const header = screen.getByText("num").closest<HTMLElement>("[tabindex]")!;
      fireEvent.focus(header);
      fireEvent.click(header);
      fireEvent.keyDown(header, { key: "Enter" });
    });
    And("1行1列目から1行1列目までを選択する", () => select("1", "1", "1", "1"));
    And("フィルハンドルを2行1列目までドラッグする", () => dragFillHandle("2", "1"));
    Then('保存された表は "name,num\\na,3\\nb,1\\nb,2\\nd," である', () =>
      savedShouldBe("name,num\\na,3\\nb,1\\nb,2\\nd,")
    );
  });

  Scenario("フィルは1回の元に戻すで取り消せる", ({ Given, When, Then, And }) => {
    Given('"name,num\\na,1\\nb,3\\nc,\\nd," の表を表示している', () =>
      givenTable("name,num\\na,1\\nb,3\\nc,\\nd,")
    );
    When("1行1列目から2行2列目までを選択する", () => select("1", "1", "2", "2"));
    And("フィルハンドルを4行2列目までドラッグする", () => dragFillHandle("4", "2"));
    Then('保存された表は "name,num\\na,1\\nb,3\\na,5\\nb,7" である', () =>
      savedShouldBe("name,num\\na,1\\nb,3\\na,5\\nb,7")
    );
    When("元に戻す", () => {
      fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    });
    Then('保存された表は "name,num\\na,1\\nb,3\\nc,\\nd," である', () =>
      savedShouldBe("name,num\\na,1\\nb,3\\nc,\\nd,")
    );
  });
});
