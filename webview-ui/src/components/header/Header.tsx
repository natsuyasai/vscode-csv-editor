import {
  VscodeCheckbox,
  VscodeIcon,
  VscodeOption,
  VscodeSingleSelect,
} from "@vscode-elements/react-elements";
import { FC } from "react";
import { useAlignmentModeStore } from "@/stores/useAlignmentModeStore";
import { RowSizeType, CellAlignment } from "@/types";
import { formatShortcut } from "@/utilities/shortcutLabel";
import { CellAlignmentControls } from "./CellAlignmentControls";
import styles from "./Header.module.scss";
import { ToolbarButton } from "./ToolbarButton";

export interface HeaderProps {
  isIgnoreHeaderRow: boolean;
  onUpdateIgnoreHeaderRow: (checked: boolean) => void;
  rowSize: RowSizeType;
  onUpdateRowSize: (rowSize: RowSizeType) => void;
  onSearch: () => void;
  onUndo: () => void;
  onRedo: () => void;
  isEnabledUndo: boolean;
  isEnabledRedo: boolean;
  onClickApply: () => void;
  showFilters?: boolean;
  onToggleFilters?: () => void;
  onClearFilters?: () => void;
  hasActiveFilters?: boolean;
  selectedColumnKey?: string | null;
  currentAlignment?: CellAlignment;
  onAlignmentChange?: (alignment: CellAlignment) => void;
  // 行/列操作
  onInsertRow?: () => void;
  onDeleteRow?: () => void;
  isRowSelected?: boolean;
  onInsertColumn?: () => void;
  onDeleteColumn?: () => void;
  isColumnSelected?: boolean;
  // セル操作
  onBulkEdit?: () => void;
  onClearSelection?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  selectedCellsCount?: number;
}

const ROW_SIZE_OPTIONS: { value: RowSizeType; label: string }[] = [
  { value: "small", label: "小" },
  { value: "normal", label: "標準" },
  { value: "large", label: "大" },
  { value: "extra large", label: "特大" },
];

/** ボタンの説明にショートカット表記を添える */
const withShortcut = (description: string, shortcut: string) =>
  `${description} (${formatShortcut(shortcut)})`;

export const Header: FC<HeaderProps> = ({
  isIgnoreHeaderRow,
  onUpdateIgnoreHeaderRow,
  rowSize,
  onUpdateRowSize,
  onSearch,
  onUndo,
  onRedo,
  isEnabledUndo,
  isEnabledRedo,
  onClickApply,
  showFilters = false,
  onToggleFilters,
  onClearFilters,
  hasActiveFilters = false,
  selectedColumnKey,
  currentAlignment,
  onAlignmentChange,
  onInsertRow,
  onDeleteRow,
  isRowSelected = false,
  onInsertColumn,
  onDeleteColumn,
  isColumnSelected = false,
  onBulkEdit,
  onClearSelection,
  onCopy,
  onPaste,
  selectedCellsCount = 0,
}) => {
  // Zustandの状態を分割して取得（再レンダリングを確実にするため）
  const isAlignmentModeEnabled = useAlignmentModeStore((state) => state.isAlignmentModeEnabled);
  const setAlignmentModeEnabled = useAlignmentModeStore((state) => state.setAlignmentModeEnabled);
  return (
    <>
      <div className={styles.headerRoot} role="toolbar" aria-label="ツールバー">
        <div className={styles.group} role="group" aria-label="元に戻す・検索">
          <ToolbarButton
            label="undo"
            title={withShortcut("元に戻す", "Mod+Z")}
            disabled={!isEnabledUndo}
            onClick={onUndo}
          >
            <VscodeIcon name="discard" />
          </ToolbarButton>
          <ToolbarButton
            label="redo"
            title={withShortcut("やり直す", "Mod+Y")}
            disabled={!isEnabledRedo}
            onClick={onRedo}
          >
            <VscodeIcon name="redo" />
          </ToolbarButton>
          <ToolbarButton label="search" title={withShortcut("検索", "Mod+F")} onClick={onSearch}>
            <VscodeIcon name="search" />
          </ToolbarButton>
        </div>

        <div className={styles.group} role="group" aria-label="行と列の操作">
          {onInsertRow && (
            <ToolbarButton
              label="insert row"
              title={withShortcut("行を追加（選択行の下に同じ行数。未選択なら末尾）", "Mod+Shift+B")}
              onClick={onInsertRow}
            >
              <VscodeIcon name="add" />行
            </ToolbarButton>
          )}
          {onDeleteRow && (
            <ToolbarButton
              label="delete row"
              title={withShortcut("選択した行をすべて削除", "Mod+Shift+D")}
              disabled={!isRowSelected}
              onClick={onDeleteRow}
            >
              <VscodeIcon name="trash" />行
            </ToolbarButton>
          )}
          {onInsertColumn && (
            <ToolbarButton
              label="insert column"
              title={withShortcut("列を追加（選択列の左に同じ列数。未選択なら末尾）", "Mod+Shift+L")}
              onClick={onInsertColumn}
            >
              <VscodeIcon name="add" />列
            </ToolbarButton>
          )}
          {onDeleteColumn && (
            <ToolbarButton
              label="delete column"
              title={withShortcut("選択した列をすべて削除", "Mod+Shift+D")}
              disabled={!isColumnSelected}
              onClick={onDeleteColumn}
            >
              <VscodeIcon name="trash" />列
            </ToolbarButton>
          )}
        </div>

        <div className={styles.group} role="group" aria-label="クリップボードと一括編集">
          {onCopy && (
            <ToolbarButton
              label="copy"
              title={withShortcut(`選択中の${selectedCellsCount}セルをコピー`, "Mod+C")}
              disabled={selectedCellsCount === 0}
              onClick={onCopy}
            >
              <VscodeIcon name="copy" />
            </ToolbarButton>
          )}
          {onPaste && (
            <ToolbarButton
              label="paste"
              title={withShortcut("貼り付け", "Mod+V")}
              disabled={selectedCellsCount === 0}
              onClick={onPaste}
            >
              <VscodeIcon name="clippy" />
            </ToolbarButton>
          )}
          {onBulkEdit && (
            <ToolbarButton
              label="bulk edit"
              title={`選択中の${selectedCellsCount}セルを一括編集`}
              disabled={selectedCellsCount === 0}
              onClick={onBulkEdit}
            >
              <VscodeIcon name="edit" />
            </ToolbarButton>
          )}
          {onClearSelection && (
            <ToolbarButton
              label="clear selection"
              title="選択を解除"
              disabled={selectedCellsCount === 0}
              onClick={onClearSelection}
            >
              <VscodeIcon name="close" />
            </ToolbarButton>
          )}
        </div>

        <div className={styles.group} role="group" aria-label="表示">
          {onToggleFilters && (
            <ToolbarButton
              label="toggle filters"
              title={withShortcut("列のフィルターを表示・非表示", "Mod+Shift+H")}
              pressed={showFilters}
              onClick={onToggleFilters}
            >
              <VscodeIcon name={showFilters ? "filter-filled" : "filter"} />
            </ToolbarButton>
          )}
          {onClearFilters && hasActiveFilters && (
            <ToolbarButton
              label="clear filters"
              title="すべてのフィルターを解除"
              onClick={onClearFilters}
            >
              <VscodeIcon name="clear-all" />
            </ToolbarButton>
          )}
          <ToolbarButton
            label="toggle alignment mode"
            title="列の文字の配置を調整"
            primary={isAlignmentModeEnabled}
            pressed={isAlignmentModeEnabled}
            onClick={() => setAlignmentModeEnabled(!isAlignmentModeEnabled)}
          >
            <VscodeIcon name="layout" />
          </ToolbarButton>
          <div className={styles.rowSize} title="行の高さ">
            <span aria-hidden="true">行の高さ</span>
            <VscodeSingleSelect
              tabIndex={0}
              aria-label="Row size"
              className={styles.rowSizeSelect}
              onChange={(e) => {
                if (e.target instanceof HTMLElement) {
                  const target = e.target as HTMLSelectElement;
                  onUpdateRowSize(target.value as RowSizeType);
                }
              }}
            >
              {ROW_SIZE_OPTIONS.map((option) => (
                <VscodeOption
                  key={option.value}
                  value={option.value}
                  selected={rowSize === option.value}
                >
                  {option.label}
                </VscodeOption>
              ))}
            </VscodeSingleSelect>
          </div>
          <VscodeCheckbox
            className={styles.headerCheckbox}
            label="1行目をヘッダーにする"
            tabIndex={0}
            aria-label="1行目をヘッダーにする"
            checked={!isIgnoreHeaderRow}
            onChange={(e) => {
              if (e.target instanceof HTMLElement) {
                const target = e.target as HTMLInputElement;
                onUpdateIgnoreHeaderRow(!target.checked);
              }
            }}
          ></VscodeCheckbox>
        </div>

        <div className={styles.apply}>
          <ToolbarButton
            label="save"
            title={withShortcut("保存", "Mod+S")}
            primary
            onClick={onClickApply}
          >
            <VscodeIcon name="save" />
            保存
          </ToolbarButton>
        </div>
      </div>
      {onAlignmentChange && currentAlignment && isAlignmentModeEnabled && (
        <CellAlignmentControls
          selectedColumnKey={selectedColumnKey ?? null}
          currentAlignment={currentAlignment}
          onAlignmentChange={onAlignmentChange}
        />
      )}
    </>
  );
};
