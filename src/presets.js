// 機材プリセット（機材リスト）の共有ロジック。
// 手元（localStorage）のリストと Firestore の共通プリセットを同じ並びで扱うための純粋関数。

export const normalizeText = (value) => String(value ?? '').trim().toLowerCase();

/** 同じ機材かどうかを判定するキー（メーカー・カテゴリ・機材名） */
export const presetKey = (preset = {}) =>
  [normalizeText(preset.maker), normalizeText(preset.genre), normalizeText(preset.model)].join('|');

/** Firestore のドキュメント ID。同じ機材は同じ ID になる */
export const presetSlug = (preset = {}) => {
  const base = presetKey(preset)
    .replace(/[^0-9a-z\u3040-\u30ff\u4e00-\u9faf]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `p_${base || 'preset'}`.slice(0, 140);
};

/** Firestore のドキュメント → アプリ内のプリセット */
export const toPresetRecord = (doc) => ({
  id: doc.id,
  maker: doc.maker || '',
  genre: doc.genre || '',
  model: doc.model || '',
  inputs: Array.isArray(doc.inputs) ? doc.inputs : [],
  outputs: Array.isArray(doc.outputs) ? doc.outputs : [],
});

/**
 * 手元のリストと共通リストをマージする。
 * 並びは手元を優先し（使い慣れた順を保つ）、共通側にしかないものは後ろに足す。
 * 同じ機材が両方にあるときは共通側の内容を採用する（他ユーザーの更新を反映するため）。
 */
export function mergePresets(local = [], cloud = []) {
  const cloudByKey = new Map();
  for (const item of cloud) {
    const key = presetKey(item);
    if (!cloudByKey.has(key)) cloudByKey.set(key, item);
  }

  const seen = new Set();
  const merged = [];
  for (const item of local) {
    const key = presetKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(cloudByKey.get(key) || item);
  }
  for (const item of cloud) {
    const key = presetKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(cloudByKey.get(key) || item);
  }
  return merged;
}

/** Firestore へ書くレコード（id は含めない） */
export const toPresetDoc = (preset = {}) => ({
  schemaVersion: 1,
  slug: presetSlug(preset),
  maker: preset.maker || '',
  genre: preset.genre || '',
  model: preset.model || '',
  inputs: preset.inputs || [],
  outputs: preset.outputs || [],
});
