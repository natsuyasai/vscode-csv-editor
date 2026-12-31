import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
import type { RowOp } from "@shared/csv/ops";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import App from "./App";

// シナリオの各ステップは別のテストとして実行され、テストの間で vi.fn の呼び出し記録が消えるため、
// 送信したメッセージとマウント回数はただの配列とカウンタで記録する
const recorder = vi.hoisted(() => ({ sent: [] as unknown[], mountCount: 0 }));

vi.mock("./utilities/vscode", () => ({
  vscode: { postMessage: (message: unknown) => recorder.sent.push(message) },
}));

// EditableTableはApp連携の検証に必要な最小限のスタブに置き換える。
// 実際の hook と同じく、編集しない行は同じ参照のまま新しい配列を作る
vi.mock("./components/editable-table/EditableTable", async () => {
  const React = await import("react");
  return {
    EditableTable: ({
      csvArray,
      setCSVArray,
      onApply,
    }: {
      csvArray: string[][];
      setCSVArray: (csv: string[][]) => void;
      onApply: () => void;
    }) => {
      React.useEffect(() => {
        recorder.mountCount += 1;
      }, []);
      return (
        <div>
          <div data-testid="cells">{JSON.stringify(csvArray)}</div>
          <button onClick={() => setCSVArray([csvArray[0], ["1", "9"], ...csvArray.slice(2)])}>
            editRow1
          </button>
          <button onClick={() => setCSVArray([...csvArray, ["3", "3"]])}>appendRow</button>
          <button onClick={() => setCSVArray([...csvArray.slice(0, -1), ["5", "6", "7"]])}>
            editLastRow
          </button>
          <button onClick={onApply}>apply</button>
        </div>
      );
    },
  };
});

const feature = await loadFeature("./App.incrementalSync.feature");

/** 送信済みメッセージ */
interface SentMessage {
  type: string;
  payload?: string;
  epoch?: number;
  ops?: RowOp[];
}

function sent(): SentMessage[] {
  return recorder.sent as SentMessage[];
}

function receiveUpdate(epoch: number, payload: string) {
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data: { type: "update", payload, epoch } }));
  });
}

function elapseDebounce() {
  act(() => {
    vi.advanceTimersByTime(1000);
  });
}

describeFeature(feature, (context) => {
  const { Background, Scenario, ScenarioOutline, BeforeEachScenario, AfterEachScenario } = context;
  let mountCount = 0;

  BeforeEachScenario(() => {
    vi.useFakeTimers();
    recorder.sent = [];
    recorder.mountCount = 0;
  });

  AfterEachScenario(() => {
    cleanup();
    vi.useRealTimers();
  });

  Background(({ Given }) => {
    Given('拡張機能からエポック 5 で "a,b\\n1,1\\n2,2\\n" の全文を受け取っている', () => {
      render(<App />);
      receiveUpdate(5, "a,b\n1,1\n2,2\n");
      recorder.sent = [];
    });
  });

  /** 1件目はすぐに送られるため、送信の記録を空にして2件目以降を確かめる */
  const editAndForget = () => {
    fireEvent.click(screen.getByText("editRow1"));
    recorder.sent = [];
  };

  Scenario("最初の編集は待たずに差分の操作が送られる", ({ When, And, Then }) => {
    When('2行目を "1,9" に編集する', () => {
      fireEvent.click(screen.getByText("editRow1"));
    });
    Then("拡張機能へ1回だけ操作が送られる", () => {
      expect(sent()).toHaveLength(1);
      expect(sent()[0].type).toBe("applyOps");
    });
    And('送られた操作は 1 行目から 1 行を [["1","9"]] に置き換える', () => {
      expect(sent()[0].ops).toEqual([
        { type: "replaceRows", start: 1, deleteCount: 1, rows: [["1", "9"]] },
      ]);
    });
  });

  Scenario("続く編集はデバウンスして順序を保ってまとめて送られる", ({ Given, When, And, Then }) => {
    Given('2行目を "1,9" に編集して送っている', editAndForget);
    When('末尾に "3,3" の行を追加する', () => {
      fireEvent.click(screen.getByText("appendRow"));
    });
    And('最終行を "5,6,7" に編集する', () => {
      fireEvent.click(screen.getByText("editLastRow"));
    });
    Then("拡張機能へ何も送られない", () => {
      expect(sent()).toHaveLength(0);
    });
    When("デバウンスの時間が経過する", () => {
      elapseDebounce();
    });
    Then("拡張機能へ1回だけ操作が送られる", () => {
      expect(sent()).toHaveLength(1);
      expect(sent()[0].type).toBe("applyOps");
    });
    And("送られた操作は編集した順に 2 件である", () => {
      expect(sent()[0].ops).toEqual([
        { type: "replaceRows", start: 3, deleteCount: 0, rows: [["3", "3"]] },
        { type: "replaceRows", start: 3, deleteCount: 1, rows: [["5", "6", "7"]] },
      ]);
    });
  });

  Scenario(
    "デバウンスの時間が経過した後の編集は再び待たずに送られる",
    ({ Given, When, And, Then }) => {
      Given('2行目を "1,9" に編集して送っている', editAndForget);
      And("デバウンスの時間が経過する", () => {
        elapseDebounce();
      });
      When('末尾に "3,3" の行を追加する', () => {
        fireEvent.click(screen.getByText("appendRow"));
      });
      Then("拡張機能へ1回だけ操作が送られる", () => {
        expect(sent()).toHaveLength(1);
      });
    }
  );

  ScenarioOutline(
    "画面が隠れるときは保留中の操作をすぐに送る",
    ({ Given, When, And, Then }, vars) => {
      Given('2行目を "1,9" に編集して送っている', editAndForget);
      And('末尾に "3,3" の行を追加する', () => {
        fireEvent.click(screen.getByText("appendRow"));
      });
      When("<出来事>", () => {
        act(() => {
          if (String(vars["出来事"]) === "画面が非表示になる") {
            Object.defineProperty(document, "visibilityState", {
              configurable: true,
              value: "hidden",
            });
            document.dispatchEvent(new Event("visibilitychange"));
            Reflect.deleteProperty(document, "visibilityState");
          } else {
            window.dispatchEvent(new Event("pagehide"));
          }
        });
      });
      Then("拡張機能へ1回だけ操作が送られる", () => {
        expect(sent()).toHaveLength(1);
        expect(sent()[0].type).toBe("applyOps");
      });
    }
  );

  Scenario("送る操作には最後に受け取ったエポックが付く", ({ Given, When, Then }) => {
    Given('拡張機能からエポック 6 で "x,y\\n0,0\\n" の全文を受け取っている', () => {
      receiveUpdate(6, "x,y\n0,0\n");
    });
    When('2行目を "1,9" に編集する', () => {
      fireEvent.click(screen.getByText("editRow1"));
    });
    Then("送られた操作のエポックは 6 である", () => {
      expect(sent()).toHaveLength(1);
      expect(sent()[0]).toMatchObject({ type: "applyOps", epoch: 6 });
    });
  });

  Scenario("保存時は保留中の操作を送ってから保存する", ({ Given, When, And, Then }) => {
    Given('2行目を "1,9" に編集して送っている', editAndForget);
    When('末尾に "3,3" の行を追加する', () => {
      fireEvent.click(screen.getByText("appendRow"));
    });
    And("保存する", () => {
      fireEvent.click(screen.getByText("apply"));
    });
    Then("拡張機能へ操作、内容を持たない保存の順に送られる", () => {
      expect(sent()).toEqual([
        {
          type: "applyOps",
          epoch: 5,
          ops: [{ type: "replaceRows", start: 3, deleteCount: 0, rows: [["3", "3"]] }],
        },
        { type: "save" },
      ]);
    });
    When("デバウンスの時間が経過する", () => {
      elapseDebounce();
    });
    Then("拡張機能へそれ以上何も送られない", () => {
      expect(sent()).toHaveLength(2);
    });
  });

  Scenario("編集がなければ保存だけが送られる", ({ When, Then }) => {
    When("保存する", () => {
      fireEvent.click(screen.getByText("apply"));
    });
    Then("拡張機能へ内容を持たない保存だけが送られる", () => {
      expect(sent()).toEqual([{ type: "save" }]);
    });
  });

  Scenario(
    "拡張機能から全文が届くと保留中の操作は捨てられ、古いエポックのまま拡張機能に知らされる",
    ({ Given, When, And, Then }) => {
      Given('2行目を "1,9" に編集して送っている', editAndForget);
      When('末尾に "3,3" の行を追加する', () => {
        fireEvent.click(screen.getByText("appendRow"));
      });
      And('拡張機能からエポック 6 で "x,y\\n0,0\\n" の全文を受け取る', () => {
        receiveUpdate(6, "x,y\n0,0\n");
      });
      Then("拡張機能へ1回だけ操作が送られる", () => {
        expect(sent()).toHaveLength(1);
        expect(sent()[0].type).toBe("applyOps");
      });
      And("送られた操作のエポックは 5 である", () => {
        expect(sent()[0].epoch).toBe(5);
      });
      And('表は "x,y\\n0,0\\n" の内容になる', () => {
        expect(screen.getByTestId("cells").textContent).toBe(
          JSON.stringify([
            ["x", "y"],
            ["0", "0"],
          ])
        );
      });
      When("デバウンスの時間が経過する", () => {
        elapseDebounce();
      });
      Then("拡張機能へそれ以上何も送られない", () => {
        expect(sent()).toHaveLength(1);
      });
    }
  );

  Scenario("編集していない不揃いな行は操作に含まれない", ({ Given, When, Then }) => {
    Given('拡張機能からエポック 6 で "a,b,c\\n1\\n2,3,4\\n" の全文を受け取っている', () => {
      receiveUpdate(6, "a,b,c\n1\n2,3,4\n");
    });
    When('最終行を "5,6,7" に編集する', () => {
      fireEvent.click(screen.getByText("editLastRow"));
    });
    Then('送られた操作は 2 行目から 1 行を [["5","6","7"]] に置き換えるものだけである', () => {
      // 表示用に空セルで埋めた2行目("1","","")は送られない
      expect(sent()).toEqual([
        {
          type: "applyOps",
          epoch: 6,
          ops: [{ type: "replaceRows", start: 2, deleteCount: 1, rows: [["5", "6", "7"]] }],
        },
      ]);
    });
  });

  Scenario("自分の編集と同じ内容の全文が届いても表を作り直す", ({ When, And, Then }) => {
    When('2行目を "1,9" に編集する', () => {
      fireEvent.click(screen.getByText("editRow1"));
      mountCount = recorder.mountCount;
    });
    And('拡張機能からエポック 6 で "a,b\\n1,9\\n2,2\\n" の全文を受け取る', () => {
      receiveUpdate(6, "a,b\n1,9\n2,2\n");
    });
    Then("表は作り直される", () => {
      expect(recorder.mountCount).toBe(mountCount + 1);
    });
  });
});
