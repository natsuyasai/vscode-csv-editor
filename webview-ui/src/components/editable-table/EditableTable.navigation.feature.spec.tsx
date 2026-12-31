import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
import { EditableTable } from "./EditableTable";

// ステップの間で vi.fn の呼び出し記録は消えるため、ただの値で記録する
const recorder = vi.hoisted(() => ({
  table: [] as string[][],
  clipboard: "",
  notPrevented: true,
}));

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: () => <div />,
}));
vi.mock("../common/PortalManager", () => ({
  PortalManager: () => null,
}));

// jsdomでは要素サイズが0になり仮想スクロールが行を描画しないため、サイズを与える。
// 見出し行は1行分(40px)にする（PageDownの行数は見出しを除いた高さから求める）
Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
  configurable: true,
  get(this: HTMLElement) {
    return this.tagName === "THEAD" ? 40 : 600;
  },
});
for (const [name, value] of [
  ["offsetWidth", 800],
  ["clientHeight", 600],
  ["clientWidth", 800],
  ["scrollTo", () => {}],
] as const) {
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value });
}

const feature = await loadFeature("./EditableTable.navigation.feature");

/** "a,b / 1,2" の形の表記を2次元配列にする */
const toTable = (text: string) => text.split(" / ").map((row) => row.split(","));

const Harness = ({ initial }: { initial: string[][] }) => {
  const [csv, setCsv] = useState(initial);
  recorder.table = csv;
  return (
    <EditableTable csvArray={csv} theme="light" setCSVArray={setCsv} onApply={() => {}} />
  );
};

/** "2,3" の形の表示位置(1始まり)のセルを含む td */
const cellTd = (position: string) => {
  const [row, col] = position.split(",").map(Number);
  const td = document.querySelector<HTMLElement>(
    `tr[data-view-row-index="${row - 1}"] td[data-col-index="${col - 1}"]`
  );
  if (!td) throw new Error(`cell ${position} not found`);
  return td;
};
const cell = (position: string) => cellTd(position).querySelector<HTMLElement>('[role="button"]')!;
const positionOf = (td: Element) =>
  `${Number(td.closest("tr")!.getAttribute("data-view-row-index")) + 1},${
    Number(td.getAttribute("data-col-index")) + 1
  }`;
const activePosition = () => {
  const td = document.activeElement?.closest("td");
  return td ? positionOf(td) : null;
};
/** 選択されているセルを "左上-右下" の形にする（1セルなら "行,列"） */
const selectedRange = () => {
  const positions = Array.from(document.querySelectorAll('td[aria-selected="true"]')).map(
    positionOf
  );
  if (positions.length <= 1) return positions[0] ?? "";
  return `${positions[0]}-${positions.at(-1)}`;
};

const selectCell = (position: string, shiftKey = false) => {
  const target = cell(position);
  // jsdom はマウス操作でフォーカスを移さないため、標準の動作が止められていなければ移す
  const moved = fireEvent.mouseDown(target, { shiftKey });
  if (moved) act(() => target.focus());
  fireEvent.mouseUp(target);
};

const press = async (combination: string) => {
  const keys = combination.split("+");
  const key = keys.at(-1)!;
  await act(async () => {
    recorder.notPrevented = fireEvent.keyDown(document.activeElement ?? document.body, {
      key,
      ctrlKey: keys.includes("Ctrl"),
      metaKey: keys.includes("Cmd"),
      shiftKey: keys.includes("Shift"),
      altKey: keys.includes("Alt"),
    });
    await Promise.resolve();
  });
};

const startEditing = (position: string, value: string) => {
  selectCell(position);
  fireEvent.keyDown(cell(position), { key: "F2" });
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
};

/** セルを選び、文字のキーを押して入力を始める（Excel の「入力」の状態） */
const typeInto = (position: string, key: string) => {
  selectCell(position);
  fireEvent.keyDown(cell(position), { key });
};

const expectSingle = (position: string) => {
  expect(activePosition()).toBe(position);
  expect(selectedRange()).toBe(position);
};
const expectRange = (range: string, active: string) => {
  expect(selectedRange()).toBe(range);
  expect(activePosition()).toBe(active);
};

describeFeature(feature, (context) => {
  const { Background, Scenario, ScenarioOutline, BeforeEachScenario, AfterEachScenario } = context;

  BeforeEachScenario(() => {
    recorder.clipboard = "";
    recorder.notPrevented = true;
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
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
    Given('"name,num,memo / a,1,x / b,2, / c,, / d,4,y / e,5,z" の表を表示している', () => {
      render(<Harness initial={toTable("name,num,memo / a,1,x / b,2, / c,, / d,4,y / e,5,z")} />);
    });
  });

  ScenarioOutline("移動キーでアクティブセルが移る", ({ Given, When, Then }, vars) => {
    Given('"<開始>" のセルを選んでいる', () => {
      selectCell(String(vars["開始"]));
    });
    When('"<キー>" を押す', async () => {
      await press(String(vars["キー"]));
    });
    Then('アクティブセルは "<移動先>" で、選択されているのはそのセルだけである', () => {
      expectSingle(String(vars["移動先"]));
    });
  });

  ScenarioOutline(
    "Shiftを付けると範囲が広がり、アクティブセルは始点に残る",
    ({ Given, When, Then }, vars) => {
      Given('"1,1" のセルを選んでいる', () => {
        selectCell("1,1");
      });
      When('"<キー>" を押す', async () => {
        await press(String(vars["キー"]));
      });
      Then('選択範囲は "<範囲>" で、アクティブセルは "1,1" である', () => {
        expectRange(String(vars["範囲"]), "1,1");
      });
    }
  );

  Scenario("広げた後に文字を入力すると始点のセルが編集される", ({ Given, When, And, Then }) => {
    Given('"2,1" のセルを選んでいる', () => selectCell("2,1"));
    When('"Shift+ArrowDown" を押す', async () => press("Shift+ArrowDown"));
    And('"Shift+ArrowRight" を押す', async () => press("Shift+ArrowRight"));
    Then('選択範囲は "2,1-3,2" で、アクティブセルは "2,1" である', () => {
      expectRange("2,1-3,2", "2,1");
    });
    When('"z" を押す', async () => press("z"));
    Then('"2,1" のセルを "z" で編集している', () => {
      const textarea = screen.getByRole<HTMLTextAreaElement>("textbox");
      expect(positionOf(textarea.closest("td")!)).toBe("2,1");
      expect(textarea.value).toBe("z");
    });
  });

  Scenario("Shiftクリックでは始点がアクティブセルのまま範囲が広がる", ({ Given, When, Then }) => {
    Given('"2,1" のセルを選んでいる', () => selectCell("2,1"));
    When('"4,2" のセルをShiftを押しながらクリックする', () => selectCell("4,2", true));
    Then('選択範囲は "2,1-4,2" で、アクティブセルは "2,1" である', () => {
      expectRange("2,1-4,2", "2,1");
    });
  });

  ScenarioOutline(
    "Tabは右へ、Shift+Tabは左へ、行の端では次の行へ移る",
    ({ Given, When, Then }, vars) => {
      Given('"<開始>" のセルを選んでいる', () => selectCell(String(vars["開始"])));
      When('"<キー>" を押す', async () => press(String(vars["キー"])));
      Then('アクティブセルは "<移動先>" で、選択されているのはそのセルだけである', () => {
        expectSingle(String(vars["移動先"]));
      });
    }
  );

  ScenarioOutline("表の端のTabは表の外への移動を妨げない", ({ Given, When, Then }, vars) => {
    Given('"<開始>" のセルを選んでいる', () => selectCell(String(vars["開始"])));
    When('"<キー>" を押す', async () => press(String(vars["キー"])));
    Then("キーの標準の動作は妨げられない", () => {
      expect(recorder.notPrevented).toBe(true);
    });
  });

  Scenario("複数セルを選択している間のTabは範囲の中を巡回する", ({ Given, When, And, Then }) => {
    Given('"1,1" のセルを選んでいる', () => selectCell("1,1"));
    When('"Shift+ArrowRight" を押す', async () => press("Shift+ArrowRight"));
    And('"Tab" を押す', async () => press("Tab"));
    Then('選択範囲は "1,1-1,2" で、アクティブセルは "1,2" である', () => {
      expectRange("1,1-1,2", "1,2");
    });
    When('"Tab" を押す', async () => press("Tab"));
    Then('選択範囲は "1,1-1,2" で、アクティブセルは "1,1" である', () => {
      expectRange("1,1-1,2", "1,1");
    });
  });

  ScenarioOutline("編集中のキーで値を確定して移る", ({ Given, When, Then, And }, vars) => {
    Given('"2,2" のセルの編集を始めて "9" と入力している', () => startEditing("2,2", "9"));
    When('"<キー>" を押す', async () => press(String(vars["キー"])));
    Then('2行目は "b,9," になる', () => {
      expect(recorder.table[2]).toEqual(["b", "9", ""]);
    });
    And('アクティブセルは "<移動先>" で、選択されているのはそのセルだけである', () => {
      expectSingle(String(vars["移動先"]));
    });
  });

  Scenario("最後の行でEnterを押しても1セルが選択されたままになる", ({ Given, When, Then }) => {
    Given('"5,1" のセルの編集を始めて "f" と入力している', () => startEditing("5,1", "f"));
    When('"Enter" を押す', async () => press("Enter"));
    Then('アクティブセルは "5,1" で、選択されているのはそのセルだけである', () => {
      expectSingle("5,1");
    });
  });

  Scenario("Enterで確定した直後にコピーできる", ({ Given, When, And, Then }) => {
    Given('"1,1" のセルの編集を始めて "k" と入力している', () => startEditing("1,1", "k"));
    When('"Enter" を押す', async () => press("Enter"));
    And('"Ctrl+c" を押す', async () => press("Ctrl+c"));
    Then('クリップボードは "b" になる', () => {
      expect(recorder.clipboard).toBe("b");
    });
  });

  Scenario("編集中のAlt+Enterはカーソル位置に改行を入れる", ({ Given, When, Then }) => {
    Given('"1,1" のセルの編集を始めて "ab" と入力している', () => startEditing("1,1", "ab"));
    When('カーソルを1文字目の後ろに置いて "Alt+Enter" を押す', async () => {
      screen.getByRole<HTMLTextAreaElement>("textbox").setSelectionRange(1, 1);
      await press("Alt+Enter");
    });
    Then('入力欄の値は改行を挟んだ "a" と "b" である', () => {
      expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("a\nb");
    });
  });

  ScenarioOutline(
    "選択中のEnterとShift+Enterは編集を始めずに上下へ移る",
    ({ Given, When, Then, And }, vars) => {
      Given('"<開始>" のセルを選んでいる', () => selectCell(String(vars["開始"])));
      When('"<キー>" を押す', async () => press(String(vars["キー"])));
      Then('アクティブセルは "<移動先>" で、選択されているのはそのセルだけである', () => {
        expectSingle(String(vars["移動先"]));
      });
      And("どのセルも編集していない", () => {
        expect(screen.queryByRole("textbox")).toBeNull();
      });
    }
  );

  Scenario("複数セルを選択している間のEnterは範囲の中を縦に巡回する", ({ Given, When, And, Then }) => {
    Given('"1,1" のセルを選んでいる', () => selectCell("1,1"));
    When('"Shift+ArrowRight" を押す', async () => press("Shift+ArrowRight"));
    And('"Shift+ArrowDown" を押す', async () => press("Shift+ArrowDown"));
    And('"Enter" を押す', async () => press("Enter"));
    Then('選択範囲は "1,1-2,2" で、アクティブセルは "2,1" である', () => {
      expectRange("1,1-2,2", "2,1");
    });
    When('"Enter" を押す', async () => press("Enter"));
    Then('選択範囲は "1,1-2,2" で、アクティブセルは "1,2" である', () => {
      expectRange("1,1-2,2", "1,2");
    });
    When('"Shift+Enter" を2回押す', async () => {
      await press("Shift+Enter");
      await press("Shift+Enter");
    });
    Then('選択範囲は "1,1-2,2" で、アクティブセルは "1,1" である', () => {
      expectRange("1,1-2,2", "1,1");
    });
  });

  Scenario("Tabで進んだ後のEnterは、Tabを始めた列の次の行へ移る", ({ Given, When, And, Then }) => {
    Given('"2,1" のセルを選んでいる', () => selectCell("2,1"));
    When('"Tab" を押す', async () => press("Tab"));
    And('"Tab" を押す', async () => press("Tab"));
    And('"Enter" を押す', async () => press("Enter"));
    Then('アクティブセルは "3,1" で、選択されているのはそのセルだけである', () => {
      expectSingle("3,1");
    });
  });

  Scenario("Tabの後に矢印キーで移ると、Enterは同じ列の下へ移る", ({ Given, When, And, Then }) => {
    Given('"2,1" のセルを選んでいる', () => selectCell("2,1"));
    When('"Tab" を押す', async () => press("Tab"));
    And('"ArrowDown" を押す', async () => press("ArrowDown"));
    And('"Enter" を押す', async () => press("Enter"));
    Then('アクティブセルは "4,2" で、選択されているのはそのセルだけである', () => {
      expectSingle("4,2");
    });
  });

  Scenario("Tabの後に別のセルへ移ってから戻ると、Enterは真下へ移る", ({ Given, When, And, Then }) => {
    Given('"2,1" のセルを選んでいる', () => selectCell("2,1"));
    When('"Tab" を押す', async () => press("Tab"));
    And('"ArrowRight" を押す', async () => press("ArrowRight"));
    And('"ArrowLeft" を押す', async () => press("ArrowLeft"));
    And('"Enter" を押す', async () => press("Enter"));
    Then('アクティブセルは "3,2" で、選択されているのはそのセルだけである', () => {
      expectSingle("3,2");
    });
  });

  ScenarioOutline(
    "文字の入力で始めた編集では、矢印キーで確定して移る",
    ({ Given, When, Then, And }, vars) => {
      Given('"2,2" のセルを選んで "9" と入力している', () => typeInto("2,2", "9"));
      When('"<キー>" を押す', async () => press(String(vars["キー"])));
      Then('2行目は "b,9," になる', () => {
        expect(recorder.table[2]).toEqual(["b", "9", ""]);
      });
      And('アクティブセルは "<移動先>" で、選択されているのはそのセルだけである', () => {
        expectSingle(String(vars["移動先"]));
      });
    }
  );

  Scenario("F2で始めた編集では、矢印キーは入力欄の中の移動に使う", ({ Given, When, Then, And }) => {
    Given('"2,2" のセルの編集を始めて "9" と入力している', () => startEditing("2,2", "9"));
    When('"ArrowLeft" を押す', async () => press("ArrowLeft"));
    Then("キーの標準の動作は妨げられない", () => {
      expect(recorder.notPrevented).toBe(true);
    });
    And('"2,2" のセルを "9" で編集している', () => {
      expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("9");
    });
  });

  Scenario(
    "文字の入力で始めた編集でF2を押すと、矢印キーは入力欄の中の移動になる",
    ({ Given, When, Then, And }) => {
      Given('"2,2" のセルを選んで "9" と入力している', () => typeInto("2,2", "9"));
      When('"F2" を押す', async () => press("F2"));
      And('"ArrowLeft" を押す', async () => press("ArrowLeft"));
      Then("キーの標準の動作は妨げられない", () => {
        expect(recorder.notPrevented).toBe(true);
      });
      And('"2,2" のセルを "9" で編集している', () => {
        expect(screen.getByRole<HTMLTextAreaElement>("textbox").value).toBe("9");
      });
    }
  );

  Scenario(
    "1セルだけを選んで編集中のCtrl+Enterは、確定してそのセルに留まる",
    ({ Given, When, Then, And }) => {
      Given('"2,2" のセルの編集を始めて "9" と入力している', () => startEditing("2,2", "9"));
      When('"Ctrl+Enter" を押す', async () => press("Ctrl+Enter"));
      Then('2行目は "b,9," になる', () => {
        expect(recorder.table[2]).toEqual(["b", "9", ""]);
      });
      And('アクティブセルは "2,2" で、選択されているのはそのセルだけである', () => {
        expectSingle("2,2");
      });
    }
  );

  Scenario("Ctrl+Aで全セルを選択し、Escapeで1セルに戻す", ({ Given, When, Then }) => {
    Given('"2,2" のセルを選んでいる', () => selectCell("2,2"));
    When('"Ctrl+a" を押す', async () => press("Ctrl+a"));
    Then('選択範囲は "1,1-5,3" で、アクティブセルは "2,2" である', () => {
      expectRange("1,1-5,3", "2,2");
    });
    When('"Escape" を押す', async () => press("Escape"));
    Then('アクティブセルは "2,2" で、選択されているのはそのセルだけである', () => {
      expectSingle("2,2");
    });
  });

  Scenario("PageDownとPageUpは表示している行数だけ移る", ({ Given, When, Then, And }) => {
    Given('30行の表を表示し直して "1,1" のセルを選んでいる', () => {
      cleanup();
      const rows = Array.from({ length: 30 }, (_, i) => [`r${i + 1}`]);
      render(<Harness initial={[["name"], ...rows]} />);
      selectCell("1,1");
    });
    When('"PageDown" を押す', async () => press("PageDown"));
    Then('アクティブセルは "15,1" で、選択されているのはそのセルだけである', () => {
      expectSingle("15,1");
    });
    When('"Shift+PageDown" を押す', async () => press("Shift+PageDown"));
    And('"Ctrl+c" を押す', async () => press("Ctrl+c"));
    Then('クリップボードは "r15" から "r29" までになる', () => {
      // 画面外の行は描画されないため、コピーした内容で範囲を確かめる
      expect(recorder.clipboard).toBe(Array.from({ length: 15 }, (_, i) => `r${i + 15}`).join("\n"));
      expect(activePosition()).toBe("15,1");
    });
    When('"PageUp" を押す', async () => press("PageUp"));
    Then('アクティブセルは "1,1" で、選択されているのはそのセルだけである', () => {
      expectSingle("1,1");
    });
  });
});
