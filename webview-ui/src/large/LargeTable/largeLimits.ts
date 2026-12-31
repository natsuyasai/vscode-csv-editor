import { MAX_RANGE_CELLS } from "@message/largeMessages";

/** 範囲の操作は1回 MAX_RANGE_CELLS まで。超えたときのメッセージ */

/** 10万セルのように、上限を万の単位で表す */
const LIMIT_TEXT = `${String(MAX_RANGE_CELLS / 10_000)}万セル`;
const formatCount = (count: number) => count.toLocaleString("ja-JP");

const limitMessage = (operation: string, subject: string, count: number) =>
  `${operation}のは1回${LIMIT_TEXT}までです（${subject}: ${formatCount(count)}セル）`;

export const copyLimitMessage = (count: number) =>
  `${limitMessage("コピーできる", "選択", count)}。範囲を狭めてください`;
export const cutLimitMessage = (count: number) =>
  `${limitMessage("切り取れる", "選択", count)}。範囲を狭めてください`;
export const clearLimitMessage = (count: number) =>
  `${limitMessage("消せる", "選択", count)}。範囲を狭めてください`;
export const TRUNCATED_COLUMNS_MESSAGE =
  "列は追加できないため、右端の列を超える分は貼り付けていません";
export const deleteRowsLimitMessage = (count: number) =>
  `${limitMessage("削除できる", "選択", count)}。範囲を狭めてください`;
export const pasteLimitMessage = (count: number) =>
  limitMessage("貼り付けできる", "貼り付け", count);
export const insertRowsLimitMessage = (count: number) =>
  `${limitMessage("挿入できる", "選択", count)}。範囲を狭めてください`;
