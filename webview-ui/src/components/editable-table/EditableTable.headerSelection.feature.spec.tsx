import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
import { EditableTable } from "./EditableTable";

// ステップの間で vi.fn の呼び出し記録は消えるため、ただの値で記録する
const recorder = vi.hoisted(() => ({ table: [] as string[][], commits: 0, clipboard: "" }));

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: (p: { onCopy?: () => void; onPaste?: () => void }) => (
    <div>
      <button onClick={p.onCopy}>copy</button>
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

const feature = await loadFeature("./EditableTable.headerSelection.feature");

const toTable = (text: string) => text.split(" / ").map((row) => row.split(","));
const INITIAL = "name,fruit,price / a,apple,1 / b,banana,2 / c,cherry,3";

const Harness = () => {
  const [csv, setCsv] = useState(toTable(INITIAL));
  recorder.table = csv;
  return (
    <EditableTable
      csvArray={csv}
      theme="light"
      setCSVArray={(next) => {
        recorder.commits += 1;
        setCsv(next);
      }}
      onApply={() => {}}
    />
  );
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
const rowIndexButton = (rowNumber: number) =>
  document.querySelector<HTMLElement>(
    `tr[data-view-row-index="${rowNumber - 1}"] td[data-col-index="-1"] [role="button"]`
  )!;
const headerButton = (name: string) =>
  screen.getByText(name, { selector: "th div" }).closest<HTMLElement>('[role="button"]')!;
const highlightedRows = () =>
  Array.from(document.querySelectorAll('td[data-col-index="-1"][data-selected="true"]'))
    .map((td) => td.textContent)
    .join(",");
const highlightedColumns = () =>
  Array.from(document.querySelectorAll('th[data-selected="true"]'))
    .map((th) => th.textContent?.replace(/[↕🔼🔽]/gu, "").trim())
    .join(",");

/** 実ブラウザと同じく、押した要素へフォーカスしてからクリックする */
const click = (element: HTMLElement, shiftKey = false) => {
  if (fireEvent.mouseDown(element, { shiftKey })) act(() => element.focus());
  fireEvent.mouseUp(element);
  fireEvent.click(element, { shiftKey });
};
const pressOnFocused = async (key: string, init: KeyboardEventInit = {}) => {
  await act(async () => {
    fireEvent.keyDown(document.activeElement!, { key, ...init });
    await Promise.resolve();
  });
};
const clickButton = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByText(name));
    await Promise.resolve();
  });
};
const sortButton = (name: string) =>
  screen.getByRole("button", { name: `列「${name}」をソート` });
const rowOrder = () =>
  Array.from(document.querySelectorAll('tbody td[data-col-index="0"]'))
    .map((td) => td.textContent)
    .join(",");
const statusBar = () => screen.getByRole("group", { name: "ステータスバー" });
const expectTable = (text: string) => expect(recorder.table).toEqual(toTable(text));

describeFeature(feature, ({ Background, Scenario, BeforeEachScenario, AfterEachScenario }) => {
  BeforeEachScenario(() => {
    recorder.commits = 0;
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
    Given('"name,fruit,price / a,apple,1 / b,banana,2 / c,cherry,3" の表を表示している', () => {
      render(<Harness />);
    });
  });

  Scenario(
    "行番号のクリックで行全体を選択し、行番号と列見出しを強調する",
    ({ When, Then, And }) => {
      When("2行目の行番号をクリックする", () => click(rowIndexButton(2)));
      Then('選択範囲は "2,1-2,3" である', () => {
        expect(selectedRange()).toBe("2,1-2,3");
      });
      And('強調されている行番号は "2" で、列見出しは "name,fruit,price" である', () => {
        expect(highlightedRows()).toBe("2");
        expect(highlightedColumns()).toBe("name,fruit,price");
      });
      And('アクティブセルは "2,1" である', () => {
        expect(positionOf(document.activeElement!)).toBe("2,1");
      });
    }
  );

  Scenario("行番号をShiftクリックすると行の範囲が広がる", ({ When, Then, And }) => {
    When("3行目の行番号をクリックする", () => click(rowIndexButton(3)));
    And("1行目の行番号をShiftを押しながらクリックする", () => click(rowIndexButton(1), true));
    Then('選択範囲は "1,1-3,3" である', () => {
      expect(selectedRange()).toBe("1,1-3,3");
    });
    And('アクティブセルは "3,1" である', () => {
      expect(positionOf(document.activeElement!)).toBe("3,1");
    });
  });

  Scenario("列見出しのクリックで列全体を選択する", ({ When, Then, And }) => {
    When('"fruit" の列見出しをクリックする', () => click(headerButton("fruit")));
    Then('選択範囲は "1,2-3,2" である', () => {
      expect(selectedRange()).toBe("1,2-3,2");
    });
    And('強調されている行番号は "1,2,3" で、列見出しは "fruit" である', () => {
      expect(highlightedRows()).toBe("1,2,3");
      expect(highlightedColumns()).toBe("fruit");
    });
  });

  Scenario("列見出しをShiftクリックすると列の範囲が広がる", ({ When, And, Then }) => {
    When('"fruit" の列見出しをクリックする', () => click(headerButton("fruit")));
    And('"price" の列見出しをShiftを押しながらクリックする', () =>
      click(headerButton("price"), true)
    );
    Then('選択範囲は "1,2-3,3" である', () => {
      expect(selectedRange()).toBe("1,2-3,3");
    });
  });

  Scenario("セルを選択すると対応する行番号と列見出しを強調する", ({ When, Then }) => {
    When('"2,2" のセルを選ぶ', () => click(cell("2,2")));
    Then('強調されている行番号は "2" で、列見出しは "fruit" である', () => {
      expect(highlightedRows()).toBe("2");
      expect(highlightedColumns()).toBe("fruit");
    });
  });

  Scenario("選択した行をコピーして別の行へ貼り付ける", ({ When, And, Then }) => {
    When("1行目の行番号をクリックする", () => click(rowIndexButton(1)));
    And("コピーする", async () => clickButton("copy"));
    Then('クリップボードは "a\\tapple\\t1" になる', () => {
      expect(recorder.clipboard).toBe("a\tapple\t1");
    });
    When("3行目の行番号をクリックする", () => click(rowIndexButton(3)));
    And("貼り付ける", async () => clickButton("paste"));
    Then('表は "name,fruit,price / a,apple,1 / b,banana,2 / a,apple,1" になる', () => {
      expectTable("name,fruit,price / a,apple,1 / b,banana,2 / a,apple,1");
    });
  });

  Scenario("選択した列をDeleteで消すと列名は残る", ({ When, And, Then }) => {
    When('"fruit" の列見出しをクリックする', () => click(headerButton("fruit")));
    And("列見出しにフォーカスしたままDeleteキーを押す", async () => pressOnFocused("Delete"));
    Then('表は "name,fruit,price / a,,1 / b,,2 / c,,3" になる', () => {
      expectTable("name,fruit,price / a,,1 / b,,2 / c,,3");
    });
  });

  Scenario("選択した列を切り取る", ({ When, And, Then }) => {
    When('"fruit" の列見出しをクリックする', () => click(headerButton("fruit")));
    And("列見出しにフォーカスしたままCtrl+Xを押す", async () =>
      pressOnFocused("x", { ctrlKey: true })
    );
    Then('クリップボードは "apple\\nbanana\\ncherry" になる', () => {
      expect(recorder.clipboard).toBe("apple\nbanana\ncherry");
    });
    When('"price" の列見出しをクリックして貼り付ける', async () => {
      click(headerButton("price"));
      await clickButton("paste");
    });
    Then('表は "name,fruit,price / a,,apple / b,,banana / c,,cherry" になる', () => {
      expectTable("name,fruit,price / a,,apple / b,,banana / c,,cherry");
    });
  });

  Scenario("列を選択して値1つを貼り付けると列全体に入る", ({ When, And, Then }) => {
    When('"price" の列見出しをクリックする', () => click(headerButton("price")));
    And('"0" を貼り付ける', async () => {
      recorder.clipboard = "0";
      await clickButton("paste");
    });
    Then('表は "name,fruit,price / a,apple,0 / b,banana,0 / c,cherry,0" になる', () => {
      expectTable("name,fruit,price / a,apple,0 / b,banana,0 / c,cherry,0");
    });
  });

  Scenario("列を選択した状態のF2は列名を編集する", ({ When, And, Then }) => {
    When('"fruit" の列見出しをクリックする', () => click(headerButton("fruit")));
    And("列見出しにフォーカスしたままF2キーを押す", async () => pressOnFocused("F2"));
    Then('列名の入力欄の値は "fruit" である', () => {
      const textarea = screen.getByRole<HTMLTextAreaElement>("textbox");
      expect(textarea.closest("th")).not.toBeNull();
      expect(textarea.value).toBe("fruit");
    });
  });

  Scenario("選択していない列の見出しでDeleteを押しても何も消さない", ({ When, And, Then }) => {
    When('"2,2" のセルを選ぶ', () => click(cell("2,2")));
    And('"name" の列見出しにフォーカスしてDeleteキーを押す', async () => {
      act(() => headerButton("name").focus());
      await pressOnFocused("Delete");
    });
    Then("表は書き換えられない", () => {
      expect(recorder.commits).toBe(0);
    });
  });

  Scenario("列の選択はShift+矢印で列全体のまま広がる", ({ When, And, Then }) => {
    When('"fruit" の列見出しをクリックする', () => click(headerButton("fruit")));
    And("列見出しにフォーカスしたままShift+右矢印キーを押す", async () =>
      pressOnFocused("ArrowRight", { shiftKey: true })
    );
    Then('選択範囲は "1,2-3,3" である', () => {
      expect(selectedRange()).toBe("1,2-3,3");
    });
    And('強調されている行番号は "1,2,3" で、列見出しは "fruit,price" である', () => {
      expect(highlightedRows()).toBe("1,2,3");
      expect(highlightedColumns()).toBe("fruit,price");
    });
  });

  Scenario(
    "見出しのソートボタンで昇順・降順・解除を切り替え、列は選択しない",
    ({ When, Then, And }) => {
      const press = (times: number) => {
        for (let i = 0; i < times; i++) click(sortButton("price"));
      };
      When('"price" の列のソートボタンを 2 回押す', () => press(2));
      Then('行の並びは "c,b,a" である', () => {
        expect(rowOrder()).toBe("c,b,a");
      });
      And('"price" の列のソートボタンの表示は "🔽" である', () => {
        expect(sortButton("price").textContent).toBe("🔽");
      });
      And('選択範囲は "" である', () => {
        expect(selectedRange()).toBe("");
      });
      When('"price" の列のソートボタンを 1 回押す', () => press(1));
      Then('行の並びは "a,b,c" である', () => {
        expect(rowOrder()).toBe("a,b,c");
      });
      And('"price" の列のソートボタンの表示は "↕" である', () => {
        expect(sortButton("price").textContent).toBe("↕");
      });
    }
  );

  Scenario("列見出しを続けてクリックしてもソートしない", ({ When, And, Then }) => {
    When('"price" の列見出しをクリックする', () => click(headerButton("price")));
    And('"price" の列見出しをもう一度クリックして 1 秒待つ', () => {
      vi.useFakeTimers();
      click(headerButton("price"));
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      vi.useRealTimers();
    });
    Then('行の並びは "a,b,c" である', () => {
      expect(rowOrder()).toBe("a,b,c");
    });
    And('"price" の列のソートボタンの表示は "↕" である', () => {
      expect(sortButton("price").textContent).toBe("↕");
    });
  });

  Scenario("行・列・全体の選択の集計をステータスバーに出す", ({ When, Then }) => {
    When("1行目の行番号をクリックする", () => click(rowIndexButton(1)));
    Then('ステータスバーの選択は "選択: 3 セル" である', () => {
      expect(statusBar().textContent).toContain("選択: 3 セル");
    });
    When('"price" の列見出しをクリックする', () => click(headerButton("price")));
    Then('ステータスバーの合計は "合計: 6" である', () => {
      expect(statusBar().textContent).toContain("合計: 6");
    });
    When("Ctrl+Aを押す", async () => {
      act(() => cell("1,1").focus());
      await pressOnFocused("a", { ctrlKey: true });
    });
    Then('ステータスバーの選択は "選択: 9 セル" である', () => {
      expect(statusBar().textContent).toContain("選択: 9 セル");
    });
  });
});
