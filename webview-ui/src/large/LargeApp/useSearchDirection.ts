import type { LargeSearchDirection } from "@message/largeMessages";
import { useEffect, useRef } from "react";

/** 検索欄の「前の一致」ボタン（components/header/Search.tsx のアクセシブルネーム） */
const PREVIOUS_BUTTON = '[aria-label="前の一致"]';

/**
 * 直前の検索の操作が向いている方向を持つ。
 * 検索欄（Search）は、語を変えた直後は「前へ」の操作でも onSearch(語) だけを呼ぶので、
 * 呼ばれる前のキー（Shift+Enter・Shift+F3）とボタン（前の一致）から向きを覚えておく
 */
export function useSearchDirection() {
  const directionRef = useRef<LargeSearchDirection>("forward");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === "F3") {
        directionRef.current = e.shiftKey ? "backward" : "forward";
      }
    };
    const onClick = (e: MouseEvent) => {
      const previous = e.target instanceof Element && e.target.closest(PREVIOUS_BUTTON) !== null;
      directionRef.current = previous ? "backward" : "forward";
    };
    // 検索欄が処理するより先に受け取る
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("click", onClick, true);
    };
  }, []);

  return directionRef;
}
