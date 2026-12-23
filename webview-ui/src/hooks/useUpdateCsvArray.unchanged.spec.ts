import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { useUpdateCsvArray } from "./useUpdateCsvArray";

const INITIAL = [
  ["name", "fruit"],
  ["1", "apple"],
  ["2", "banana"],
];

/** csvArray を状態として持つ hook。書き換えの回数も数える */
const setup = (isIgnoreHeaderRow = false) => {
  const commits: string[][][] = [];
  const hook = renderHook(() => {
    const [csv, setCsv] = useState(INITIAL);
    const update = useUpdateCsvArray(
      csv,
      (next) => {
        commits.push(next);
        setCsv(next);
      },
      isIgnoreHeaderRow
    );
    return { csv, ...update };
  });
  return { hook, commits };
};

describe("useUpdateCsvArray 変化のない更新", () => {
  it.each([
    [
      "updateCell",
      (h: ReturnType<typeof setup>) => h.hook.result.current.updateCell(0, 1, "apple"),
    ],
    [
      "updateCells",
      (h: ReturnType<typeof setup>) =>
        h.hook.result.current.updateCells([
          { rowIdx: 0, colIdx: 1, value: "apple" },
          { rowIdx: 1, colIdx: 0, value: "2" },
        ]),
    ],
    ["updateCol", (h: ReturnType<typeof setup>) => h.hook.result.current.updateCol(1, "fruit")],
  ])("%s は値が変わらなければ表を書き換えず、履歴にも積まない", (_name, update) => {
    const context = setup();

    act(() => update(context));

    expect(context.commits).toHaveLength(0);
    expect(context.hook.result.current.isEnabledUndo).toBe(false);
  });

  it("値が変わらない更新では、やり直しの履歴が残る", () => {
    const context = setup();
    act(() => context.hook.result.current.updateCell(0, 1, "melon"));
    act(() => context.hook.result.current.undo());

    act(() => context.hook.result.current.updateCell(1, 1, "banana"));
    act(() => context.hook.result.current.updateCol(0, "name"));

    expect(context.hook.result.current.isEnabledRedo).toBe(true);
  });

  it("一部だけ変わる updateCells は、変わった行だけを作り直す", () => {
    const context = setup();

    act(() =>
      void context.hook.result.current.updateCells([
        { rowIdx: 0, colIdx: 1, value: "apple" },
        { rowIdx: 1, colIdx: 1, value: "kiwi" },
      ])
    );

    const [next] = context.commits;
    expect(next[1]).toBe(INITIAL[1]);
    expect(next[2]).toEqual(["2", "kiwi"]);
  });

  it("ヘッダー行を無視している間の updateCol は、先頭のデータ行を書き換えない", () => {
    const context = setup(true);

    act(() => context.hook.result.current.updateCol(1, ""));

    expect(context.commits).toHaveLength(0);
  });
});
