import { describe, expect, it } from "vitest";
import { fillTarget, fillValues } from "./autoFill";

describe("fillValues: 元が1セル", () => {
  it.each([
    ["整数", "5", ["6", "7", "8"]],
    ["負の整数", "-2", ["-1", "0", "1"]],
    ["小数（誤差を出さない）", "1.1", ["2.1", "3.1", "4.1"]],
    ["小数の桁を保つ", "0.10", ["1.10", "2.10", "3.10"]],
    ["先頭ゼロの桁を保つ", "001", ["002", "003", "004"]],
    ["先頭ゼロの繰り上がり", "099", ["100", "101", "102"]],
    ["前後の空白を保つ", " 5", [" 6", " 7", " 8"]],
    ["安全な整数を超える", "9007199254740993", ["9007199254740994", "9007199254740995"]],
    ["末尾の数字", "item1", ["item2", "item3", "item4"]],
    ["末尾の数字のゼロ埋め", "item009", ["item010", "item011"]],
    ["先頭の数字", "10kg", ["11kg", "12kg"]],
    ["英字＋数字", "Q1", ["Q2", "Q3"]],
    ["日付 YYYY-MM-DD", "2024-01-30", ["2024-01-31", "2024-02-01"]],
    ["閏年", "2024-02-28", ["2024-02-29", "2024-03-01"]],
    ["日付 YYYY/M/D", "2024/1/31", ["2024/2/1", "2024/2/2"]],
    ["日付のゼロ埋めを保つ", "2024/01/09", ["2024/01/10", "2024/01/11"]],
    ["年またぎ", "2024/12/31", ["2025/1/1"]],
  ])("%s: %j", (_name, source, expected) => {
    expect(fillValues([source], expected.length, false)).toEqual(expected);
  });

  it.each([
    "abc",
    "",
    "a1b",
    "v1.2",
    "10:30",
    "1,000",
    "1e3",
    "2024-02-30",
    "2024/13/1",
    "１２",
  ])("%j はコピーする", (source) => {
    expect(fillValues([source], 2, false)).toEqual([source, source]);
  });

  it.each([
    ["5", ["4", "3"]],
    ["0", ["-1", "-2"]],
    ["001", ["000", "-001"]],
    ["1.5", ["0.5", "-0.5"]],
    ["item1", ["item0", "item1", "item2"]],
    ["2024-03-01", ["2024-02-29", "2024-02-28"]],
  ])("上・左へは %j から減らす", (source, expected) => {
    expect(fillValues([source], expected.length, true)).toEqual(expected);
  });
});

describe("fillValues: 元が複数セル", () => {
  it.each([
    ["等差の整数", ["1", "3"], ["5", "7", "9"]],
    ["等差の小数（誤差を出さない）", ["0.1", "0.2"], ["0.3", "0.4"]],
    ["桁の異なる小数", ["1", "1.5"], ["2", "2.5", "3"]],
    ["同じ値", ["4", "4"], ["4", "4"]],
    ["先頭ゼロ", ["001", "003"], ["005", "007"]],
    ["等間隔の日付", ["2024-01-01", "2024-01-08"], ["2024-01-15", "2024-01-22"]],
    ["等差でない数値は繰り返し", ["1", "2", "4"], ["1", "2", "4", "1"]],
    ["等間隔でない日付は繰り返し", ["2024-01-01", "2024-01-02", "2024-01-05"], ["2024-01-01"]],
    ["書式の違う日付は繰り返し", ["2024-01-01", "2024/1/2"], ["2024-01-01", "2024/1/2"]],
    ["文字列は繰り返し", ["a", "b"], ["a", "b", "a"]],
    ["数字を含む文字列も繰り返し", ["item1", "item3"], ["item1", "item3"]],
    ["混在は繰り返し", ["1", "a"], ["1", "a", "1"]],
  ])("%s: %j", (_name, source, expected) => {
    expect(fillValues(source, expected.length, false)).toEqual(expected);
  });

  it.each([
    [
      ["1", "3"],
      ["-1", "-3"],
    ],
    [
      ["a", "b", "c"],
      ["c", "b", "a", "c"],
    ],
    [
      ["2024-01-08", "2024-01-15"],
      ["2024-01-01", "2023-12-25"],
    ],
  ])("上・左へは %j を近い順に続ける", (source, expected) => {
    expect(fillValues(source, expected.length, true)).toEqual(expected);
  });
});

describe("fillTarget: ドラッグ先から広げる範囲を決める", () => {
  const source = { startRow: 2, endRow: 3, startCol: 1, endCol: 2 };

  it.each([
    [
      "下",
      5,
      2,
      { vertical: true, backward: false, range: { ...source, startRow: 4, endRow: 5 } },
    ],
    ["上", 0, 1, { vertical: true, backward: true, range: { ...source, startRow: 0, endRow: 1 } }],
    [
      "右",
      3,
      4,
      { vertical: false, backward: false, range: { ...source, startCol: 3, endCol: 4 } },
    ],
    ["左", 2, 0, { vertical: false, backward: true, range: { ...source, startCol: 0, endCol: 0 } }],
    [
      "斜めは移動の大きい方（縦）",
      7,
      3,
      { vertical: true, backward: false, range: { ...source, startRow: 4, endRow: 7 } },
    ],
    [
      "斜めは移動の大きい方（横）",
      4,
      6,
      { vertical: false, backward: false, range: { ...source, startCol: 3, endCol: 6 } },
    ],
  ])("%s", (_name, row, col, expected) => {
    expect(fillTarget(source, row, col)).toEqual(expected);
  });

  it("元の範囲の中では広げない", () => {
    expect(fillTarget(source, 2, 1)).toBeNull();
    expect(fillTarget(source, 3, 2)).toBeNull();
  });
});

it("十数万行の範囲を元にしても続きを作れる", () => {
  const source = Array.from({ length: 200_000 }, (_, i) => String(i + 1));
  expect(fillValues(source, 2, false)).toEqual(["200001", "200002"]);
});
