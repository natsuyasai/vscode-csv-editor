import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react/pure";
import * as React from "react";
import { useEffect, useState } from "react";
import { EditableTable } from "./EditableTable";

// ステップをまたいで vi.fn の記録は消えるため、現在の表は変数で記録する
const recorder = vi.hoisted(() => ({
  csv: [] as string[][],
  setExternalCsv: null as ((csv: string[][]) => void) | null,
}));

vi.mock("@vscode-elements/react-elements", async () => {
  const { createElement, forwardRef } = await import("react");
  return {
    VscodeDivider: () => null,
    VscodeIcon: () => null,
    VscodeButton: ({
      secondary: _secondary,
      ...props
    }: React.ComponentProps<"button"> & { secondary?: boolean }) => createElement("button", props),
    VscodeTextfield: forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
      function VscodeTextfield(props, ref) {
        return createElement("input", { ...props, ref });
      }
    ),
  };
});
vi.mock("../header/Header", () => ({
  Header: (p: { onUndo: () => void; onToggleFilters?: () => void }) => (
    <div>
      <button onClick={p.onUndo}>undo</button>
      <button onClick={p.onToggleFilters}>toggle filters</button>
    </div>
  ),
}));

const feature = await loadFeature("./EditableTable.search.feature");

/** .feature 中の "a,b\n1,2" 形式（\n はバックスラッシュ文字のまま）にする */
const toCsvText = (csv: string[][]) => csv.map((row) => row.join(",")).join("\\n");

const FRUITS = [
  ["fruit", "note"],
  ["apple", "red"],
  ["banana", "Apple juice"],
  ["pineapple", "apple"],
  ["cherry", "dark"],
];

/** 編集結果（setCSVArray）を反映し、外部からのデータ更新も受け付けるラッパー */
const Wrapper = () => {
  const [csv, setCsv] = useState(() => FRUITS.map((row) => [...row]));
  useEffect(() => {
    recorder.csv = csv;
    recorder.setExternalCsv = setCsv;
  }, [csv]);
  return <EditableTable csvArray={csv} theme="light" setCSVArray={setCsv} onApply={vi.fn()} />;
};

const setupDomSize = () => {
  // jsdomでは要素サイズが0になり仮想スクロールが行を描画しないため、サイズを与える
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 600 });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: () => {} });
};

const cells = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>('tbody td[data-col-index] > div[role="button"]')
  );
const cellByText = (text: string) => {
  const cell = cells().find((c) => c.textContent === text);
  if (!cell) throw new Error(`cell ${text} not found`);
  return cell;
};
const highlighted = () => document.querySelectorAll("[data-search-match]");
const currentMatchText = () => document.querySelector('[data-search-match="current"]')?.textContent;

const searchbox = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "検索語" });

const typeQuery = async (query: string) => {
  fireEvent.input(searchbox(), { target: { value: query } });
  // 入力中の検索は短い待ちの後に実行される
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
};

const openSearch = async (query: string) => {
  fireEvent.keyDown(document.body, { key: "f", ctrlKey: true });
  await waitFor(() => expect(document.activeElement).toBe(searchbox()));
  await typeQuery(query);
};

const selectCell = (text: string) => {
  const cell = cellByText(text);
  fireEvent.mouseDown(cell);
  fireEvent.mouseUp(cell);
};

const pressInSearch = (key: string, init: KeyboardEventInit = {}) => {
  fireEvent.keyDown(searchbox(), { key, ...init });
};

const replaceInput = () => screen.getByRole("textbox", { name: "置換後の文字列" });
const clickButton = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
};

describeFeature(feature, ({ Background, Scenario, ScenarioOutline, AfterEachScenario }) => {
  AfterEachScenario(() => {
    cleanup();
  });

  Background(({ Given }) => {
    Given("果物の表を開いている", () => {
      setupDomSize();
      render(<Wrapper />);
    });
  });

  Scenario(
    "入力するとフォーカスしているセル以降の最初の一致が現在の一致になる",
    ({ Given, When, Then, And }) => {
      Given('"banana" のセルを選んでいる', () => selectCell("banana"));
      When('検索欄を開いて "apple" と入力する', () => openSearch("apple"));
      Then('現在の一致は "Apple juice" のセルである', () => {
        expect(currentMatchText()).toBe("Apple juice");
      });
      And("4個のセルが強調されている", () => {
        expect(highlighted()).toHaveLength(4);
      });
      And('"4件中2件目" と表示される', () => {
        expect(screen.getByRole("status")).toHaveTextContent("4件中2件目");
      });
      And("フォーカスは検索欄にある", () => {
        expect(document.activeElement).toBe(searchbox());
      });
    }
  );

  Scenario("Enter と Shift+Enter で次と前の一致へ移る", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When("検索欄で Enter を押す", () => pressInSearch("Enter"));
    Then('現在の一致は "Apple juice" のセルである', () => {
      expect(currentMatchText()).toBe("Apple juice");
    });
    When("検索欄でもう一度 Enter を押す", () => pressInSearch("Enter"));
    Then('現在の一致は "pineapple" のセルである', () => {
      expect(currentMatchText()).toBe("pineapple");
    });
    And("フォーカスは検索欄にある", () => {
      expect(document.activeElement).toBe(searchbox());
    });
    When("検索欄で Shift+Enter を押す", () => pressInSearch("Enter", { shiftKey: true }));
    Then('"4件中2件目" と表示される', () => {
      expect(screen.getByRole("status")).toHaveTextContent("4件中2件目");
    });
  });

  Scenario("F3 と Shift+F3 で次と前の一致へ移る", ({ Given, When, Then }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When("検索欄で F3 を押す", () => pressInSearch("F3"));
    Then('現在の一致は "Apple juice" のセルである', () => {
      expect(currentMatchText()).toBe("Apple juice");
    });
    When("検索欄で Shift+F3 を押す", () => pressInSearch("F3", { shiftKey: true }));
    Then('"4件中1件目" と表示される', () => {
      expect(screen.getByRole("status")).toHaveTextContent("4件中1件目");
    });
  });

  Scenario("IME の変換を確定する Enter では次の一致へ移らない", ({ Given, When, Then }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When("検索欄で IME 変換中の Enter を押す", () => pressInSearch("Enter", { isComposing: true }));
    Then('"4件中1件目" と表示される', () => {
      expect(screen.getByRole("status")).toHaveTextContent("4件中1件目");
    });
  });

  Scenario("Escape で閉じると現在の一致のセルにフォーカスが移る", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When("検索欄で Enter を押す", () => pressInSearch("Enter"));
    And("検索欄で Escape を押す", () => pressInSearch("Escape"));
    Then("検索欄は閉じている", () => {
      expect(screen.queryByRole("searchbox")).toBeNull();
    });
    And('"Apple juice" のセルにフォーカスがある', () => {
      expect(document.activeElement).toBe(cellByText("Apple juice"));
    });
    And("0個のセルが強調されている", () => {
      expect(highlighted()).toHaveLength(0);
    });
  });

  Scenario("セルの編集を取り消す Escape では検索欄を閉じない", ({ Given, When, Then }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When('"cherry" のセルの編集を始めて Escape を押す', () => {
      fireEvent.keyDown(cellByText("cherry"), { key: "F2" });
      fireEvent.keyDown(screen.getByDisplayValue("cherry"), { key: "Escape" });
    });
    Then("検索欄は開いたままである", () => {
      expect(searchbox()).toBeInTheDocument();
    });
  });

  Scenario("一致が無いと見つからないことを表示して前の強調を消す", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When('検索欄に "mango" と入力する', () => typeQuery("mango"));
    Then('"見つかりません" と表示される', () => {
      expect(screen.getByRole("status")).toHaveTextContent("見つかりません");
    });
    And("0個のセルが強調されている", () => {
      expect(highlighted()).toHaveLength(0);
    });
  });

  Scenario("検索欄を開いたまま Ctrl+F を押すと検索語を全選択する", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When('"cherry" のセルをクリックする', () => {
      selectCell("cherry");
      act(() => cellByText("cherry").focus());
    });
    And("セルで Ctrl+F を押す", () => {
      fireEvent.keyDown(cellByText("cherry"), { key: "f", ctrlKey: true });
    });
    Then("フォーカスは検索欄にある", () => {
      expect(document.activeElement).toBe(searchbox());
    });
    And("検索語がすべて選択されている", () => {
      expect(searchbox().selectionStart).toBe(0);
      expect(searchbox().selectionEnd).toBe("apple".length);
    });
  });

  Scenario("検索後にセルを消すと一致が更新される", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When('1行目の "apple" のセルの内容を消す', () => {
      fireEvent.keyDown(cellByText("apple"), { key: "Delete" });
    });
    Then("3個のセルが強調されている", () => {
      expect(highlighted()).toHaveLength(3);
    });
    And('現在の一致は "Apple juice" のセルである', () => {
      expect(currentMatchText()).toBe("Apple juice");
    });
  });

  Scenario("検索後に行が削除されても現在の一致は同じ行を指す", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When("検索欄で Enter を押す", () => pressInSearch("Enter"));
    And("1行目が削除される", () => {
      act(() => recorder.setExternalCsv!([recorder.csv[0], ...recorder.csv.slice(2)]));
    });
    Then('現在の一致は "Apple juice" のセルである', () => {
      expect(currentMatchText()).toBe("Apple juice");
    });
    And('"3件中1件目" と表示される', () => {
      expect(screen.getByRole("status")).toHaveTextContent("3件中1件目");
    });
  });

  ScenarioOutline("一致の条件を切り替える", ({ Given, When, Then }, vars) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When('"<切り替え>" を押す', () => clickButton(String(vars["切り替え"])));
    Then("<件数>個のセルが強調されている", () => {
      expect(highlighted()).toHaveLength(Number(vars["件数"]));
    });
  });

  Scenario("Ctrl+H で置換欄を開き、1件ずつ置換して次へ進む", ({ Given, When, Then, And }) => {
    Given('"banana" のセルを選んでいる', () => selectCell("banana"));
    When("セルで Ctrl+H を押す", async () => {
      fireEvent.keyDown(cellByText("banana"), { key: "h", ctrlKey: true });
      await waitFor(() => expect(document.activeElement).toBe(searchbox()));
    });
    And('検索欄に "apple" と入力する', () => typeQuery("apple"));
    And('"kiwi" に置換する', () => {
      fireEvent.input(replaceInput(), { target: { value: "kiwi" } });
      clickButton("置換");
    });
    Then(
      '表の内容は "fruit,note\\napple,red\\nbanana,kiwi juice\\npineapple,apple\\ncherry,dark" である',
      () => {
        expect(toCsvText(recorder.csv)).toBe(
          "fruit,note\\napple,red\\nbanana,kiwi juice\\npineapple,apple\\ncherry,dark"
        );
      }
    );
    And('現在の一致は "pineapple" のセルである', () => {
      expect(currentMatchText()).toBe("pineapple");
    });
  });

  Scenario("置換欄は開閉ボタンでも表示できる", ({ Given, When, Then }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When('"置換欄の表示切り替え" を押す', () => clickButton("置換欄の表示切り替え"));
    Then("置換後の文字列の入力欄がある", () => {
      expect(replaceInput()).toBeInTheDocument();
    });
  });

  const replaceAll = (replacement: string) => {
    if (!screen.queryByRole("textbox", { name: "置換後の文字列" })) {
      clickButton("置換欄の表示切り替え");
    }
    fireEvent.input(replaceInput(), { target: { value: replacement } });
    clickButton("すべて置換");
  };

  Scenario("すべて置換は件数を表示し、1回の元に戻すで戻る", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "apple" と入力している', () => openSearch("apple"));
    When('"kiwi" にすべて置換する', () => replaceAll("kiwi"));
    Then(
      '表の内容は "fruit,note\\nkiwi,red\\nbanana,kiwi juice\\npinekiwi,kiwi\\ncherry,dark" である',
      () => {
        expect(toCsvText(recorder.csv)).toBe(
          "fruit,note\\nkiwi,red\\nbanana,kiwi juice\\npinekiwi,kiwi\\ncherry,dark"
        );
      }
    );
    And('"4件のセルを置換しました" と表示される', () => {
      expect(screen.getByRole("status")).toHaveTextContent("4件のセルを置換しました");
    });
    When("元に戻すを1回押す", () => clickButton("undo"));
    Then(
      '表の内容は "fruit,note\\napple,red\\nbanana,Apple juice\\npineapple,apple\\ncherry,dark" である',
      () => {
        expect(toCsvText(recorder.csv)).toBe(toCsvText(FRUITS));
      }
    );
  });

  Scenario("検索語と置換文字列は文字どおりに扱う", ({ Given, When, Then, And }) => {
    Given('検索欄を開いて "." と入力している', () => openSearch("."));
    Then('"見つかりません" と表示される', () => {
      expect(screen.getByRole("status")).toHaveTextContent("見つかりません");
    });
    When('検索欄に "red" と入力する', () => typeQuery("red"));
    And('"$&$1" にすべて置換する', () => replaceAll("$&$1"));
    Then(
      '表の内容は "fruit,note\\napple,$&$1\\nbanana,Apple juice\\npineapple,apple\\ncherry,dark" である',
      () => {
        expect(toCsvText(recorder.csv)).toBe(
          "fruit,note\\napple,$&$1\\nbanana,Apple juice\\npineapple,apple\\ncherry,dark"
        );
      }
    );
  });

  Scenario("フィルター中のすべて置換は表示中の行だけが対象になる", ({ Given, When, Then, And }) => {
    Given('1列目を "banana" で絞り込んでいる', () => {
      clickButton("toggle filters");
      fireEvent.change(screen.getAllByPlaceholderText("フィルター...")[0], {
        target: { value: "banana" },
      });
    });
    When('検索欄を開いて "apple" と入力する', () => openSearch("apple"));
    And('"kiwi" にすべて置換する', () => replaceAll("kiwi"));
    Then(
      '表の内容は "fruit,note\\napple,red\\nbanana,kiwi juice\\npineapple,apple\\ncherry,dark" である',
      () => {
        expect(toCsvText(recorder.csv)).toBe(
          "fruit,note\\napple,red\\nbanana,kiwi juice\\npineapple,apple\\ncherry,dark"
        );
      }
    );
  });
});
