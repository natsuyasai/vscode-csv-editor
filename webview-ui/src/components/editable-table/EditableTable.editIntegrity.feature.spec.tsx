import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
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
  }) => (
    <div>
      <button disabled={!props.isEnabledUndo} onClick={() => props.onUndo()}>
        undo
      </button>
      <button disabled={!props.isEnabledRedo} onClick={() => props.onRedo()}>
        redo
      </button>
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
  return headers.findIndex((th) => th.textContent?.trim() === name) - 1; // 先頭は行番号列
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

describeFeature(feature, ({ Background, Scenario, BeforeEachScenario, AfterEachScenario }) => {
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
});
