import { describeFeature, loadFeature } from "@amiceli/vitest-cucumber";
// シナリオの各ステップは別のテストとして実行されるため、自動 cleanup のない pure を使い、
// シナリオの終わりに自分で cleanup する
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react/pure";
import { useState } from "react";
import { EditableTable } from "./EditableTable";

vi.mock("@vscode-elements/react-elements", () => ({
  VscodeDivider: () => null,
}));
vi.mock("../header/Header", () => ({
  Header: (p: { selectedCellsCount?: number }) => (
    <span data-testid="selected-count">{p.selectedCellsCount}</span>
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

const feature = await loadFeature("./EditableTable.pointer.feature");

/** 文字数×10px を内容の幅とする（jsdomは文字の幅を測れない） */
const mockTextWidth = () =>
  vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      const width = this.style.whiteSpace === "pre" ? (this.textContent ?? "").length * 10 : 0;
      return { width, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0 } as DOMRect;
    });

const Harness = ({ firstValue = "v" }: { firstValue?: string }) => {
  const [csv, setCsv] = useState(() => [
    ["name", "memo"],
    ...Array.from({ length: 100 }, (_, i) => [
      i === 0 ? firstValue : `r${i + 1}`,
      i === 1 ? "twenty characters!!!" : "x",
    ]),
  ]);
  return <EditableTable csvArray={csv} theme="light" setCSVArray={setCsv} onApply={() => {}} />;
};

const cell = (row: number, col: number) =>
  document.querySelector<HTMLElement>(
    `tr[data-view-row-index="${row - 1}"] td[data-col-index="${col - 1}"] > [role="button"]`
  )!;
const columnWidth = (col: number) => cell(1, col).closest("td")!.style.width;
const doubleClickEdge = (col: number) => {
  const th = document.querySelector(`thead th[data-col-index="${col - 1}"]`)!;
  // ダブルクリックの2回目のクリック
  fireEvent.click(th.querySelector('[aria-label="列の幅を調整"]')!, { detail: 2 });
};
const selectedCount = () => Number(screen.getByTestId("selected-count").textContent);
/** 実際の画面と同じく、自動スクロールの間隔(50ms)ごとに再描画しながら時間を進める */
const wait = (ms: number) => {
  for (let elapsed = 0; elapsed < ms; elapsed += 50) {
    act(() => {
      vi.advanceTimersByTime(50);
    });
  }
};

describeFeature(feature, ({ Background, Scenario, AfterEachScenario }) => {
  AfterEachScenario(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  Background(({ Given }) => {
    Given("100行2列の表を表示している", () => {
      render(<Harness />);
    });
  });

  Scenario("ドラッグ中にマウスを表の下へ出すと選択が広がり続ける", ({ Given, When, Then }) => {
    let countAfterDrag = 0;
    Given("1行1列のセルを押したままにしている", () => {
      vi.useFakeTimers();
      fireEvent.mouseDown(cell(1, 1));
    });
    When("マウスを表の下の外へ動かして 500 ミリ秒待つ", () => {
      // jsdomでは表の位置が(0,0)のため、表示領域の下端(600px)より下へ動かす
      fireEvent.mouseMove(document, { clientX: 100, clientY: 700, buttons: 1 });
      wait(500);
    });
    Then("10 行以上が選択されている", () => {
      countAfterDrag = selectedCount();
      expect(countAfterDrag).toBeGreaterThanOrEqual(10);
    });
    When("マウスのボタンを離して 500 ミリ秒待つ", () => {
      fireEvent.mouseUp(document);
      fireEvent.mouseMove(document, { clientX: 100, clientY: 700, buttons: 0 });
      wait(500);
    });
    Then("選択されているセルの数は変わらない", () => {
      expect(selectedCount()).toBe(countAfterDrag);
    });
  });

  Scenario("列見出しの右端のダブルクリックで内容に合わせた幅になる", ({ When, Then, And }) => {
    When("2列目の右端をダブルクリックする", () => {
      mockTextWidth();
      doubleClickEdge(2);
    });
    Then("2列目の幅は描画中の内容に合わせた 202px になる", () => {
      // 一番長い値は20文字(200px)。余白の分の2pxを足す
      expect(columnWidth(2)).toBe("202px");
    });
    And("1列目の幅は 150px のままである", () => {
      expect(columnWidth(1)).toBe("150px");
    });
  });

  Scenario("自動の列幅には上限がある", ({ When, Then }) => {
    When("とても長い値のある表の1列目の右端をダブルクリックする", () => {
      cleanup();
      render(<Harness firstValue={"a".repeat(500)} />);
      mockTextWidth();
      doubleClickEdge(1);
    });
    Then("1列目の幅は 600px になる", () => {
      expect(columnWidth(1)).toBe("600px");
    });
  });
});
