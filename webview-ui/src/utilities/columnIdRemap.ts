/**
 * 列ID（`col${列インデックス}`）をキーにした状態（ソート・列フィルター）を、
 * 列の挿入/削除/移動に追従させる。
 */

const COLUMN_ID_PATTERN = /^col(\d+)$/;

/** 列インデックスをキーにした Map の付け替え（indexKeyRemap の関数を渡す） */
type RemapKeys = (keys: Map<number, true>) => Map<number, true>;

/**
 * 各項目の列IDを remap に従って付け替える。付け替え先のない項目（削除された列）は取り除く。
 * 並び順（複数列ソートの優先順）は保ち、変化がなければ同じ配列を返す。
 */
export const remapColumnIds = <T extends { id: string }>(
  items: readonly T[],
  remap: RemapKeys
): readonly T[] => {
  let changed = false;
  const result: T[] = [];
  items.forEach((item) => {
    const match = COLUMN_ID_PATTERN.exec(item.id);
    if (!match) {
      result.push(item);
      return;
    }
    const index = Number(match[1]);
    const [newIndex] = remap(new Map([[index, true]])).keys();
    if (newIndex === undefined) {
      changed = true;
      return;
    }
    if (newIndex === index) {
      result.push(item);
      return;
    }
    changed = true;
    result.push({ ...item, id: `col${newIndex}` });
  });
  return changed ? result : items;
};
