import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { EditableTable } from "./EditableTable";

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: () => (
    <div>
      <button>toolbar button</button>
    </div>
  ),
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: () => null,
}));

const feature = await loadFeature("./EditableTable.keyboardScope.feature");

const CSV = [
  ["name", "num"],
  ["a", "1"],
  ["b", "2"],
];

const setupDomSize = () => {
  // jsdomでは要素サイズが0になり仮想スクロールが行を描画しないため、サイズを与える
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: () => {} });
};

const cellOf = (row: number, col: number) =>
  document.querySelector<HTMLElement>(
    `tr[data-view-row-index="${row}"] td[data-col-index="${col}"] > div[role="button"]`
  )!;

const outsiders: HTMLElement[] = [];
/** ステップをまたぐと vi.fn の記録は消えるため、保存回数を数える */
const recorder = { saveCount: 0 };

const appendButtonIn = (parent: HTMLElement) => {
  const button = document.createElement("button");
  parent.appendChild(button);
  document.body.appendChild(parent);
  outsiders.push(parent);
  return button;
};

const divWithRole = (role: string) => {
  const div = document.createElement("div");
  div.setAttribute("role", role);
  return div;
};

/** 部品を用意して、キー操作の発生元になる要素を返す */
const createPart: Record<string, () => HTMLElement> = {
  "Shadow DOM の入力欄": () => {
    const host = document.createElement("vscode-textfield");
    const input = document.createElement("input");
    host.attachShadow({ mode: "open" }).appendChild(input);
    document.body.appendChild(host);
    outsiders.push(host);
    return input;
  },
  "単一選択の部品": () => appendButtonIn(document.createElement("vscode-single-select")),
  "ダイアログのボタン": () => appendButtonIn(divWithRole("dialog")),
  "検索欄のボタン": () => appendButtonIn(divWithRole("search")),
  "ツールバーのボタン": () => screen.getByRole("button", { name: "toolbar button" }),
};

describeFeature(feature, ({ Background, Scenario, ScenarioOutline, AfterEachScenario }) => {
  let part: HTMLElement | null = null;
  let notPrevented = false;

  AfterEachScenario(() => {
    cleanup();
    outsiders.splice(0).forEach((element) => element.remove());
  });

  Background(({ Given }) => {
    Given("2行2列の表を開いて左上のセルを選んでいる", () => {
      setupDomSize();
      recorder.saveCount = 0;
      const save = () => {
        recorder.saveCount += 1;
      };
      render(<EditableTable csvArray={CSV} theme="light" setCSVArray={save} onApply={vi.fn()} />);
      fireEvent.mouseDown(cellOf(0, 0));
      fireEvent.mouseUp(cellOf(0, 0));
    });
  });

  Scenario("表のセルで矢印キーを押すと隣のセルへ移る", ({ When, Then }) => {
    When("セルで下矢印キーを押す", () => {
      fireEvent.keyDown(cellOf(0, 0), { key: "ArrowDown" });
    });
    Then("2行目の左のセルにフォーカスがある", () => {
      expect(document.activeElement).toBe(cellOf(1, 0));
    });
  });

  Scenario("検索欄のボタンで Delete を押してもセルの内容は消えない", ({ When, Then }) => {
    When('"検索欄のボタン" にフォーカスして Delete キーを押す', () => {
      const button = createPart["検索欄のボタン"]();
      act(() => button.focus());
      fireEvent.keyDown(button, { key: "Delete" });
    });
    Then("表の内容は変わらない", () => {
      expect(recorder.saveCount).toBe(0);
    });
  });

  ScenarioOutline(
    "表の外の部品で矢印キーを押してもセルは移動しない",
    ({ When, Then, And }, vars) => {
      When('"<部品>" にフォーカスして下矢印キーを押す', () => {
        part = createPart[String(vars["部品"])]();
        act(() => part!.focus());
        notPrevented = fireEvent.keyDown(part, { key: "ArrowDown", composed: true });
      });
      Then('フォーカスは "<部品>" に残る', () => {
        const root = part!.getRootNode();
        const focused = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
        expect(focused).toBe(part);
      });
      And("矢印キーの標準の動作は妨げられない", () => {
        expect(notPrevented).toBe(true);
      });
    }
  );
});
