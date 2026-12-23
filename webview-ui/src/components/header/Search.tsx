import { VscodeButton, VscodeIcon, VscodeTextfield } from "@vscode-elements/react-elements";
import { FC, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { isImeComposing } from "@/utilities/ime";
import type { SearchOptions } from "@/utilities/tableSearch";
import styles from "./Search.module.scss";

/** 入力が止まってから検索するまでの待ち時間 */
const SEARCH_DEBOUNCE_MS = 150;

export interface SearchReplaceProps {
  onReplace: (replacement: string) => void;
  onReplaceAll: (replacement: string) => void;
  /** 置換欄を開いた状態で表示する */
  defaultOpen?: boolean;
}

export type SearchDirection = "forward" | "backward";

export interface SearchProps {
  isMatching?: boolean;
  /** 前へ/次へを押せるか。省略時は isMatching と同じ（一致件数を持たない呼び出し側が指定する） */
  canNavigate?: boolean;
  /** 状態表示の差し替え。指定すると件数の代わりに表示する（一致件数を持たない呼び出し側向け） */
  statusText?: string;
  machedCount: number;
  searchedSelectedItemIdx: number;
  /** 検索の開始。direction は、前の一致へ移る操作で始めたとき backward */
  onSearch: (text: string, direction: SearchDirection) => void;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  /** 入力中に検索する。省略時は Enter で検索を始める */
  incremental?: boolean;
  /** 指定すると、大文字小文字の区別・セル全体の一致の切り替えを表示する */
  options?: SearchOptions;
  onOptionsChange?: (options: SearchOptions) => void;
  /** 指定すると置換欄を使える */
  replace?: SearchReplaceProps;
}

/** VscodeTextfield の内側の input にフォーカスを当てて全選択する */
const focusTextfield = (host: HTMLElement | null) => {
  if (!host) {
    return;
  }
  const input = host.shadowRoot?.querySelector("input") ?? host;
  input.focus();
  if (input instanceof HTMLInputElement) {
    input.select();
  }
};

/** ボタンを押してもフォーカスを入力欄に残す */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

interface ToggleButtonProps {
  label: string;
  pressed: boolean;
  onToggle: () => void;
  /** アイコン。名前は収集テスト（codicons.spec）のため呼び出し側で文字列リテラルで書く */
  children: ReactNode;
}

const ToggleButton: FC<ToggleButtonProps> = ({ label, pressed, onToggle, children }) => (
  <VscodeButton
    aria-label={label}
    aria-pressed={pressed}
    title={label}
    tabIndex={0}
    secondary={!pressed}
    onMouseDown={keepFocus}
    onClick={onToggle}
  >
    {children}
  </VscodeButton>
);

export const Search: FC<SearchProps> = ({
  isMatching,
  canNavigate,
  statusText,
  machedCount,
  searchedSelectedItemIdx,
  onSearch,
  onNext,
  onPrevious,
  onClose,
  incremental = false,
  options,
  onOptionsChange,
  replace,
}) => {
  const [searchText, setSearchText] = useState("");
  const [replacement, setReplacement] = useState("");
  const [showReplace, setShowReplace] = useState(replace?.defaultOpen ?? false);
  const inputRef = useRef<HTMLElement>(null);
  const navigable = canNavigate ?? isMatching;
  const status =
    statusText ?? (isMatching ? `${machedCount}件中${searchedSelectedItemIdx + 1}件目` : undefined);

  // 呼び出し側の再レンダリングで検索の待ち時間がやり直されないよう、ref 経由で呼ぶ
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;
  /** 最後に検索した語（まだ検索していなければ空） */
  const submittedRef = useRef("");
  const submit = useCallback((text: string, direction: SearchDirection = "forward") => {
    submittedRef.current = text;
    onSearchRef.current(text, direction);
  }, []);

  useEffect(() => {
    if (!incremental || searchText === submittedRef.current) {
      return;
    }
    const timer = window.setTimeout(() => submit(searchText), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [incremental, searchText, submit]);

  // 開いたら検索欄にフォーカスを当てる
  useEffect(() => {
    let cancelled = false;
    const host: (HTMLElement & { updateComplete?: Promise<unknown> }) | null = inputRef.current;
    // 内側の input は要素の描画後に作られる
    void Promise.resolve(host?.updateComplete).then(() => {
      if (!cancelled) {
        focusTextfield(host);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** 次の一致へ。Enter で検索を始める場合（大容量モード）は、Enter のたびに呼び出し側へ渡す */
  const goNext = (byKey: boolean) => {
    if (!searchText) {
      return;
    }
    if (searchText !== submittedRef.current || (byKey && !incremental)) {
      submit(searchText);
    } else {
      onNext();
    }
  };

  const goPrevious = () => {
    if (!searchText) {
      return;
    }
    if (searchText !== submittedRef.current) {
      submit(searchText, "backward");
    } else {
      onPrevious();
    }
  };

  /** 検索欄の語がまだ検索されていなければ、置換の前に検索して一致を示す */
  const runReplace = (action: (replacement: string) => void) => {
    if (searchText !== submittedRef.current) {
      submit(searchText);
      return;
    }
    action(replacement);
  };

  // 検索欄を開いている間は、フォーカスの位置に関係なく働く
  useKeyboardShortcuts({
    shortcuts: [
      {
        key: "Escape",
        handler: (e) => {
          // セル編集などが取り消しに使った Escape と、IME 変換の取り消しでは閉じない
          if (!e.defaultPrevented && !isImeComposing({ nativeEvent: e, keyCode: e.keyCode })) {
            onClose();
          }
        },
      },
      { key: "F3", preventDefault: true, handler: () => goNext(true) },
      { key: "F3", shift: true, preventDefault: true, handler: () => goPrevious() },
      {
        key: "f",
        mod: true,
        preventDefault: true,
        handler: () => focusTextfield(inputRef.current),
      },
      {
        key: "h",
        mod: true,
        preventDefault: true,
        condition: () => replace !== undefined,
        handler: () => {
          setShowReplace(true);
          focusTextfield(inputRef.current);
        },
      },
    ],
  });

  function handleSearchKeyDown(e: React.KeyboardEvent) {
    // IME変換確定のEnterでは検索しない
    if (e.key !== "Enter" || isImeComposing(e)) {
      return;
    }
    e.preventDefault();
    if (e.shiftKey) {
      goPrevious();
    } else {
      goNext(true);
    }
  }

  function handleReplaceKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Enter" || isImeComposing(e) || !replace) {
      return;
    }
    e.preventDefault();
    runReplace(replace.onReplace);
  }

  return (
    <div role="search" className={styles.searchRoot}>
      {replace && (
        <VscodeButton
          className={styles.expandButton}
          aria-label="置換欄の表示切り替え"
          aria-expanded={showReplace}
          title="置換欄の表示切り替え"
          tabIndex={0}
          secondary
          onMouseDown={keepFocus}
          onClick={() => setShowReplace((visible) => !visible)}
        >
          <VscodeIcon name={showReplace ? "chevron-down" : "chevron-right"} action-icon />
        </VscodeButton>
      )}
      <div className={styles.rows}>
        <div className={styles.row}>
          <VscodeTextfield
            ref={inputRef as never}
            className={styles.searchInput}
            value={searchText}
            aria-label="検索語"
            placeholder="検索"
            role="searchbox"
            tabIndex={0}
            onInput={(e) => setSearchText((e.target as HTMLInputElement).value)}
            onKeyDown={handleSearchKeyDown}
          ></VscodeTextfield>
          {options && onOptionsChange && (
            <>
              <ToggleButton
                label="大文字と小文字を区別"
                pressed={options.caseSensitive}
                onToggle={() =>
                  onOptionsChange({ ...options, caseSensitive: !options.caseSensitive })
                }
              >
                <VscodeIcon name="case-sensitive" action-icon />
              </ToggleButton>
              <ToggleButton
                label="セル全体が一致"
                pressed={options.wholeCell}
                onToggle={() => onOptionsChange({ ...options, wholeCell: !options.wholeCell })}
              >
                <VscodeIcon name="whole-word" action-icon />
              </ToggleButton>
            </>
          )}
          {status !== undefined && (
            <div className={styles.searchStatus} role="status">
              {status}
            </div>
          )}
          <VscodeButton
            aria-label="前の一致"
            title="前の一致 (Shift+Enter)"
            tabIndex={0}
            onMouseDown={keepFocus}
            onClick={goPrevious}
            disabled={!searchText || !navigable}
          >
            <VscodeIcon name="arrow-up" action-icon />
          </VscodeButton>
          <VscodeButton
            aria-label="次の一致"
            title="次の一致 (Enter)"
            tabIndex={0}
            onMouseDown={keepFocus}
            onClick={() => goNext(false)}
            disabled={!searchText || !navigable}
          >
            <VscodeIcon name="arrow-down" action-icon />
          </VscodeButton>
          <VscodeButton
            aria-label="検索を閉じる"
            title="検索を閉じる (Escape)"
            tabIndex={0}
            secondary
            onClick={() => onClose()}
          >
            <VscodeIcon name="close" action-icon />
          </VscodeButton>
        </div>
        {replace && showReplace && (
          <div className={styles.row}>
            <VscodeTextfield
              className={styles.searchInput}
              value={replacement}
              aria-label="置換後の文字列"
              placeholder="置換"
              role="textbox"
              tabIndex={0}
              onInput={(e) => setReplacement((e.target as HTMLInputElement).value)}
              onKeyDown={handleReplaceKeyDown}
            ></VscodeTextfield>
            <VscodeButton
              tabIndex={0}
              secondary
              onMouseDown={keepFocus}
              onClick={() => runReplace(replace.onReplace)}
              disabled={!searchText || !isMatching}
            >
              置換
            </VscodeButton>
            <VscodeButton
              tabIndex={0}
              secondary
              onMouseDown={keepFocus}
              onClick={() => runReplace(replace.onReplaceAll)}
              disabled={!searchText || !isMatching}
            >
              すべて置換
            </VscodeButton>
          </div>
        )}
      </div>
    </div>
  );
};
