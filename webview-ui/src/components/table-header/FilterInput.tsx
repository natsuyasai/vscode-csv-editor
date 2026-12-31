import { FC } from "react";
import { isImeComposing } from "@/utilities/ime";
import { FilterInputProps } from "../editable-table/types";
import styles from "./FilterInput.module.scss";

/**
 * フィルター入力コンポーネント
 *
 * 列のフィルタリングを行うための入力フィールドを提供します。
 * ユーザーが入力したテキストに基づいて列の値をフィルタリングします。
 * Escape で入力した条件を消します（通常モード・大容量モード共通）。
 */
export const FilterInput: FC<FilterInputProps> = ({ column, ariaLabel }) => {
  const columnFilterValue = column.getFilterValue() as string;

  return (
    <input
      type="text"
      className={styles.filterInput}
      value={columnFilterValue ?? ""}
      onChange={(e) => {
        column.setFilterValue(e.target.value);
      }}
      onKeyDown={(e) => {
        // Escape で入力した条件を消す（検索欄を閉じるなど、ほかの Escape の処理には伝えない）
        if (e.key === "Escape" && !isImeComposing(e) && (columnFilterValue ?? "") !== "") {
          e.preventDefault();
          e.stopPropagation();
          column.setFilterValue("");
        }
      }}
      placeholder="フィルター..."
      title="Escape で条件を消します"
      aria-label={ariaLabel}
    />
  );
};
