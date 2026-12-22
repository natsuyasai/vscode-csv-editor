import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
import { EditableTable } from "./EditableTable";

// ステップの間で vi.fn の呼び出し記録は消えるため、ただの値で記録する
const recorder = vi.hoisted(() => ({ clipboard: "" }));

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: (p: { onToggleFilters?: () => void; onPaste?: () => void }) => (
    <div>
      <button onClick={p.onToggleFilters}>toggle filters</button>
      <button onClick={p.onPaste}>paste</button>
    </div>
  ),
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: () => null,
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

const feature = await loadFeature("./EditableTable.followRows.feature");

const toTable = (text: string) => text.split(" / ").map((row) => row.split(","));

const Harness = () => {
  const [csv, setCsv] = useState(toTable("name,num / a,1 / b,2 / c,3"));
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
const nameOfRow = (element: Element) =>
  element.closest("tr")!.querySelector('td[data-col-index="0"]')!.textContent;
const selectedNames = () => [
  ...new Set(Array.from(document.querySelectorAll('td[aria-selected="true"]')).map(nameOfRow)),
];

const selectCell = (position: string, shiftKey = false) => {
  const target = cell(position);
  if (fireEvent.mouseDown(target, { shiftKey })) act(() => target.focus());
  fireEvent.mouseUp(target);
};
const sortButtonClick = (times: number) => {
  const th = Array.from(document.querySelectorAll("thead th")).find((e) =>
    e.textContent?.includes("num")
  )!;
  const header = th.querySelector('[role="button"]')!;
  act(() => (header as HTMLElement).focus());
  fireEvent.click(header);
  for (let i = 0; i < times; i++) {
    fireEvent.keyDown(header, { key: "Enter" });
  }
};
const pasteInto = async (text: string) => {
  recorder.clipboard = text;
  await act(async () => {
    fireEvent.click(screen.getByText("paste"));
    await Promise.resolve();
  });
};

describeFeature(feature, ({ Background, Scenario, BeforeEachScenario, AfterEachScenario }) => {
  BeforeEachScenario(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: () => Promise.resolve(recorder.clipboard) },
    });
  });

  AfterEachScenario(() => {
    cleanup();
  });

  Background(({ Given }) => {
    Given('"name,num / a,1 / b,2 / c,3" の表を "num" 列で昇順にソートしている', () => {
      render(<Harness />);
      sortButtonClick(1);
    });
  });

  Scenario("編集で行が移動したら選択も同じ行へ移る", ({ Given, When, Then, And }) => {
    Given('"1,2" のセルを選んでいる', () => selectCell("1,2"));
    When('選択範囲に "9" を貼り付ける', async () => pasteInto("9"));
    Then('選択しているセルの行の name は "a" だけである', () => {
      expect(selectedNames()).toEqual(["a"]);
    });
    And('アクティブセルは "3,2" である', () => {
      expect(positionOf(document.activeElement!)).toBe("3,2");
    });
  });

  Scenario("範囲の行が離れる場合はアクティブセルの行だけを選択する", ({ Given, When, Then }) => {
    Given('"1,2" から "2,2" までを選んでいる', () => {
      selectCell("1,2");
      selectCell("2,2", true);
    });
    // a は 9、b は 0 になり、間に c が入って離れる
    When('選択範囲に "9\\n0" を貼り付ける', async () => pasteInto("9\n0"));
    Then('選択しているセルの行の name は "a" だけである', () => {
      expect(selectedNames()).toEqual(["a"]);
    });
  });

  Scenario("ソート中にEnterで確定すると直下にあった行へ移る", ({ Given, When, Then, And }) => {
    Given('"1,2" のセルの編集を始めて "9" と入力している', () => {
      selectCell("1,2");
      fireEvent.keyDown(cell("1,2"), { key: "F2" });
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "9" } });
    });
    When('"Enter" を押す', () => {
      fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    });
    Then('選択しているセルの行の name は "b" だけである', () => {
      expect(selectedNames()).toEqual(["b"]);
    });
    And('フォーカスは "b" の行にある', () => {
      expect(nameOfRow(document.activeElement!)).toBe("b");
    });
  });

  Scenario("ソートを切り替えても選択は同じ行に残る", ({ Given, When, Then, And }) => {
    Given('"1,1" のセルを選んでいる', () => selectCell("1,1"));
    When('"num" 列を降順にする', () => sortButtonClick(1));
    Then('選択しているセルの行の name は "a" だけである', () => {
      expect(selectedNames()).toEqual(["a"]);
    });
    And('アクティブセルは "3,1" である', () => {
      expect(positionOf(document.querySelector('td[aria-selected="true"]')!)).toBe("3,1");
    });
  });

  Scenario("フィルターで隠れた行の選択は解除する", ({ Given, When, Then }) => {
    Given('"1,1" のセルを選んでいる', () => selectCell("1,1"));
    When('name のフィルターに "b" を入力する', () => {
      fireEvent.click(screen.getByText("toggle filters"));
      const [nameFilter] = screen.getAllByPlaceholderText("フィルター...");
      fireEvent.change(nameFilter, { target: { value: "b" } });
    });
    Then("選択しているセルはない", () => {
      expect(selectedNames()).toEqual([]);
    });
  });
});
