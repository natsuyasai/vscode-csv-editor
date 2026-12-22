import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import App from "./App";

// ステップの間で vi.fn の呼び出し記録は消えるため、ただの配列で記録する
const recorder = vi.hoisted(() => ({ sent: [] as unknown[] }));

vi.mock("./utilities/vscode", () => ({
  vscode: { postMessage: (message: unknown) => recorder.sent.push(message) },
}));
vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("./components/header/Header", () => ({
  Header: (props: { onClickApply: () => void }) => (
    <button onClick={() => props.onClickApply()}>Save</button>
  ),
}));
vi.mock("./components/common/PortalManager", () => ({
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

const feature = await loadFeature("./App.saveWhileEditing.feature");

const typeIntoCell = (current: string, value: string) => {
  fireEvent.keyDown(screen.getByRole("button", { name: current }), { key: "F2" });
  const textarea = screen.getByRole("textbox");
  act(() => textarea.focus());
  fireEvent.change(textarea, { target: { value } });
};

const pressCtrlS = () => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "s", ctrlKey: true });
};

const expectOpsThenSave = (start: number, row: string[]) => {
  expect(recorder.sent).toEqual([
    {
      type: "applyOps",
      epoch: 1,
      ops: [{ type: "replaceRows", start, deleteCount: 1, rows: [row] }],
    },
    { type: "save" },
  ]);
};

describeFeature(feature, ({ Background, Scenario, AfterEachScenario }) => {
  AfterEachScenario(() => {
    cleanup();
    document.querySelectorAll("body > input").forEach((e) => e.remove());
  });

  Background(({ Given }) => {
    Given('拡張機能から "name,fruit\\n1,apple\\n" の全文を受け取っている', () => {
      render(<App />);
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { type: "update", payload: "name,fruit\n1,apple\n", epoch: 1 },
          })
        );
      });
      recorder.sent = [];
    });
  });

  Scenario("セルの編集中にCtrl+Sを押すと入力中の値も保存される", ({ Given, When, Then, And }) => {
    Given('1行目の "apple" のセルに "melon" と入力している', () => {
      typeIntoCell("apple", "melon");
    });
    When("Ctrl+Sを押す", () => {
      pressCtrlS();
    });
    Then('1行目を ["1","melon"] にする操作のあとに保存が送られる', () => {
      expectOpsThenSave(1, ["1", "melon"]);
    });
    And("入力欄は閉じる", () => {
      expect(screen.queryByRole("textbox")).toBeNull();
    });
  });

  Scenario("セルの編集中にSaveボタンを押すと入力中の値も保存される", ({ Given, When, Then }) => {
    Given('1行目の "apple" のセルに "melon" と入力している', () => {
      typeIntoCell("apple", "melon");
    });
    When("Saveボタンを押す", () => {
      // フォーカスが移らない(blurが起きない)クリックでも確定されること
      fireEvent.click(screen.getByText("Save"));
    });
    Then('1行目を ["1","melon"] にする操作のあとに保存が送られる', () => {
      expectOpsThenSave(1, ["1", "melon"]);
    });
  });

  Scenario("ヘッダーの編集中にCtrl+Sを押すと入力中の値も保存される", ({ Given, When, Then }) => {
    Given('"fruit" のヘッダーに "item" と入力している', () => {
      fireEvent.doubleClick(screen.getByText("fruit").closest('[role="button"]')!);
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "item" } });
    });
    When("Ctrl+Sを押す", () => {
      pressCtrlS();
    });
    Then('ヘッダーを ["name","item"] にする操作のあとに保存が送られる', () => {
      expectOpsThenSave(0, ["name", "item"]);
    });
  });

  Scenario("表の外の入力欄で保存してもフォーカスは移らない", ({ Given, When, Then, And }) => {
    Given("表の外の入力欄にフォーカスがある", () => {
      const input = document.createElement("input");
      document.body.appendChild(input);
      input.focus();
    });
    When("Ctrl+Sを押す", () => {
      pressCtrlS();
    });
    Then("フォーカスは入力欄に残る", () => {
      expect(document.activeElement?.tagName).toBe("INPUT");
    });
    And("保存だけが送られる", () => {
      expect(recorder.sent).toEqual([{ type: "save" }]);
    });
  });
});
