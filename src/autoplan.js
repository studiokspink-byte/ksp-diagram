// 自動構成: 条件（用途・台数）から機材を選び、配線し、配置する。
// ここは UI から独立した純粋関数だけを置く。
// 出力（devices / links）は AI 選定に差し替えても同じ形で使えるよう、
// 「どの役割の機材を、どの端子とどの端子でつなぐか」だけを持つ。

import { normalizeText } from './presets';

/** 用途。台数の初期値を決めるためだけに使う（配線には影響しない） */
export const EVENT_PRESETS = [
  { value: 'streaming', label: '配信', defaults: { monitors: 1, record: true } },
  { value: 'recording', label: '収録', defaults: { monitors: 2, record: true } },
  { value: 'meeting', label: '会議・セミナー', defaults: { monitors: 2, record: false } },
  { value: 'live', label: 'ライブ', defaults: { monitors: 2, record: true } },
];

// 役割ごとの機材の探し方。カテゴリ名（genre）に当てはまれば強く優先し、
// メーカー・機材名にしか無い場合は弱く拾う。
export const ROLES = {
  camera: {
    label: 'カメラ',
    stage: 'source',
    keywords: ['camera', 'カメラ', 'ビデオカメラ', 'camcorder'],
  },
  player: {
    label: 'PC・プレーヤー',
    stage: 'source',
    keywords: ['pc', 'player', 'プレーヤー', 'computer', 'パソコン', 'ノート', 'encoder', 'エンコーダー', 'server'],
  },
  switcher: {
    label: 'スイッチャー',
    stage: 'process',
    keywords: ['switcher', 'スイッチャー'],
  },
  converter: {
    label: '変換機',
    stage: 'converter',
    keywords: ['converter', 'コンバーター', '変換'],
  },
  recorder: {
    label: 'レコーダー',
    stage: 'sink',
    keywords: ['recorder', 'レコーダー', '録画', '収録', 'hyperdeck'],
  },
  monitor: {
    label: 'モニター',
    stage: 'sink',
    keywords: ['monitor', 'モニター', 'display', 'ディスプレイ', 'projector', 'プロジェクター', 'テレビ'],
  },
};

// 段（信号の流れ）ごとの列。変換機は前後に置けるので 2 列に分ける。
export const COLUMNS = { source: 0, 'converter-in': 1, process: 2, 'converter-out': 3, sink: 4 };
const COLUMN_GAP = 250;
const ROW_GAP = 60;
const NODE_MAX_WIDTH = 110;

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LATIN = /^[a-z0-9 .+#/-]+$/;

/** 短い英字キーワード（pc など）は単語として一致させる（"xpc" に反応させない） */
function hasKeyword(text, keyword) {
  const kw = normalizeText(keyword);
  if (!kw) return false;
  if (LATIN.test(kw) && kw.length <= 3) {
    return new RegExp(`(^|[^a-z0-9])${escapeRegExp(kw)}([^a-z0-9]|$)`).test(text);
  }
  return text.includes(kw);
}

/** 機材が役割にどれだけ合うか。0 は「合わない」 */
export function scorePreset(preset = {}, role) {
  if (!role || !Array.isArray(role.keywords)) return 0;
  const genre = normalizeText(preset.genre);
  const text = [preset.maker, preset.genre, preset.model].map(normalizeText).join(' ');
  let score = 0;
  for (const keyword of role.keywords) {
    const kw = normalizeText(keyword);
    if (!kw) continue;
    if (genre && hasKeyword(genre, kw)) score = Math.max(score, 100 + kw.length);
    else if (hasKeyword(text, kw)) score = Math.max(score, 10 + kw.length);
  }
  return score;
}

/** 役割に合う機材を上から count 台ぶん選ぶ。足りないときは同じ機材を使い回す */
export function selectPresets(presets = [], role, count = 1) {
  const quantity = Math.max(0, Math.floor(Number(count) || 0));
  if (quantity === 0) return [];
  const ranked = (Array.isArray(presets) ? presets : [])
    .map((preset, index) => ({ preset, index, score: scorePreset(preset, role) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  if (ranked.length === 0) return [];
  const picked = [];
  for (let i = 0; i < quantity; i += 1) {
    picked.push(ranked[Math.min(i, ranked.length - 1)].preset);
  }
  return picked;
}

/** プリセットの端子（{type, count} の配列）を、機材ノードの端子行と同じ並びに開く */
export function listPorts(terminals = []) {
  const ports = [];
  for (const terminal of Array.isArray(terminals) ? terminals : []) {
    const type = String((terminal && terminal.type) || '').trim() || 'HDMI';
    const count = Math.max(1, Math.floor(Number(terminal && terminal.count) || 1));
    for (let i = 0; i < count; i += 1) {
      ports.push({ type, label: `${type} ${i + 1}`, index: ports.length });
    }
  }
  return ports;
}

/** 端子形状がつながるか（3G-SDI と SDI のような表記ゆれは同じとみなす） */
export function samePortType(a, b) {
  const left = normalizeText(a);
  const right = normalizeText(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

/** 機材ノードの寸法（機材追加ダイアログの生成と同じ計算） */
export function nodeSize(inputCount, outputCount) {
  const isCompact = inputCount + outputCount <= 3;
  const rows = Math.max(inputCount, outputCount);
  return isCompact
    ? { w: 85, h: Math.max(22, 12 + rows * 9), isCompact }
    : { w: 100, h: Math.max(40, 30 + rows * 11), isCompact };
}

/** 変換機として使えるプリセットを探す（fromType を受けて toType を出せるもの） */
export function findConverterPreset(presets = [], fromType, toType) {
  for (const preset of Array.isArray(presets) ? presets : []) {
    if (scorePreset(preset, ROLES.converter) === 0) continue;
    const inputs = listPorts(preset.inputs);
    const outputs = listPorts(preset.outputs);
    const accepts = inputs.some((port) => samePortType(port.type, fromType));
    const emits = outputs.some((port) => samePortType(port.type, toType));
    if (accepts && emits) return preset;
  }
  return null;
}

/**
 * 条件から構成を作る。
 * requirements: { cameras, players, monitors, record }
 * 返り値: { devices, links, warnings }
 */
export function buildPlan({ presets = [], requirements = {}, pageWidth = 1120 } = {}) {
  const warnings = [];
  const devices = [];
  const links = [];
  const usedOut = new Map();
  const usedIn = new Map();

  const req = {
    cameras: Math.max(0, Math.floor(Number(requirements.cameras) || 0)),
    players: Math.max(0, Math.floor(Number(requirements.players) || 0)),
    monitors: Math.max(0, Math.floor(Number(requirements.monitors) || 0)),
    record: Boolean(requirements.record),
  };

  const addDevice = (role, preset, column) => {
    const inputs = listPorts(preset.inputs);
    const outputs = listPorts(preset.outputs);
    const size = nodeSize(inputs.length, outputs.length);
    const device = { key: `d${devices.length}`, role, preset, inputs, outputs, column, ...size };
    devices.push(device);
    usedOut.set(device.key, new Set());
    usedIn.set(device.key, new Set());
    return device;
  };

  const addRole = (roleKey, count) => {
    if (count <= 0) return [];
    const role = ROLES[roleKey];
    const picked = selectPresets(presets, role, count);
    if (picked.length === 0) {
      warnings.push(
        `「${role.label}」に該当する機材がありません。機材リストにカテゴリ「${role.label}」を足してください。`
      );
      return [];
    }
    return picked.map((preset) => addDevice(roleKey, preset, COLUMNS[role.stage]));
  };

  const sourceDevices = [
    ...addRole('camera', req.cameras),
    ...addRole('player', req.players),
  ];
  const switchers = addRole('switcher', sourceDevices.length > 0 ? 1 : 0);
  const sinks = [
    ...addRole('monitor', req.monitors),
    ...addRole('recorder', req.record ? 1 : 0),
  ];
  const switcher = switchers[0] || null;

  if (sourceDevices.length === 0) {
    warnings.push('入力（カメラ・PC）が 0 台のため、映像の流れを作りませんでした。');
  }

  const freePorts = (device, kind) => {
    const ports = kind === 'out' ? device.outputs : device.inputs;
    const used = kind === 'out' ? usedOut : usedIn;
    const taken = used.get(device.key) || new Set();
    return ports.filter((port) => !taken.has(port.index));
  };

  const connect = (from, to) => {
    const outs = freePorts(from, 'out');
    const ins = freePorts(to, 'in');
    for (const out of outs) {
      for (const input of ins) {
        if (!samePortType(out.type, input.type)) continue;
        usedOut.get(from.key).add(out.index);
        usedIn.get(to.key).add(input.index);
        links.push({ from: from.key, to: to.key, fromPort: out.index, toPort: input.index });
        return true;
      }
    }
    return false;
  };

  const describe = (device) => {
    const preset = device.preset || {};
    return [preset.maker, preset.model].filter(Boolean).join(' ') || ROLES[device.role].label;
  };

  // 変換機を挟んでつなぐ。挟めなければ理由を警告に残す。
  const connectViaConverter = (from, to, column) => {
    const outPort = freePorts(from, 'out')[0];
    const inPort = freePorts(to, 'in')[0];
    if (!outPort || !inPort) {
      warnings.push(`${describe(from)} → ${describe(to)}: 空いている端子が足りません。`);
      return false;
    }
    const preset = findConverterPreset(presets, outPort.type, inPort.type);
    if (!preset) {
      warnings.push(
        `${describe(from)}（${outPort.type}）→ ${describe(to)}（${inPort.type}）は形状が違い、変換機もありません。変換機を追加してください。`
      );
      return false;
    }
    const converter = addDevice('converter', preset, column);
    const first = connect(from, converter);
    const second = connect(converter, to);
    if (!first || !second) {
      warnings.push(`${describe(from)} → ${describe(to)}: 変換機の端子が合いません。`);
      return false;
    }
    return true;
  };

  if (switcher) {
    for (const source of sourceDevices) {
      if (!connect(source, switcher)) connectViaConverter(source, switcher, COLUMNS['converter-in']);
    }
    for (const sink of sinks) {
      if (!connect(switcher, sink)) connectViaConverter(switcher, sink, COLUMNS['converter-out']);
    }
  } else if (sinks.length > 0 && sourceDevices.length === 0) {
    // 入力もスイッチャーも無いので配線しない（警告は上で出している）
  }

  // 端子の余り具合を警告に出す（図が「繋がっている」と誤解されないように）
  if (switcher) {
    const unusedSources = sourceDevices.filter((source) =>
      links.every((link) => link.from !== source.key)
    );
    if (unusedSources.length > 0) {
      warnings.push(
        `${unusedSources.map(describe).join('、')} はスイッチャーに接続できませんでした（入力端子の不足か形状違い）。`
      );
    }
    const unusedSinks = sinks.filter((sink) => links.every((link) => link.to !== sink.key));
    if (unusedSinks.length > 0) {
      warnings.push(
        `${unusedSinks.map(describe).join('、')} はスイッチャーから接続できませんでした（出力端子の不足か形状違い）。`
      );
    }
  }

  layoutDevices(devices, { maxWidth: pageWidth });

  return { devices, links, warnings, requirements: req };
}

/**
 * 段ごとの列に並べ、列の中では縦に積む（列の高さは中央揃え）。
 * 用紙の幅（maxWidth）に収まるよう、列の間隔を詰める。
 */
export function layoutDevices(devices = [], { maxWidth = 1120 } = {}) {
  const columns = new Map();
  for (const device of devices) {
    if (!columns.has(device.column)) columns.set(device.column, []);
    columns.get(device.column).push(device);
  }
  const totals = new Map();
  for (const [column, list] of columns) {
    const total = list.reduce((sum, device) => sum + device.h, 0) + ROW_GAP * (list.length - 1);
    totals.set(column, total);
  }
  const tallest = Math.max(0, ...totals.values());
  const widest = Math.max(0, ...columns.keys());
  const usable = Math.max(NODE_MAX_WIDTH + 120, Number(maxWidth) || 1120);
  const columnGap = Math.max(120, Math.min(COLUMN_GAP, (usable - NODE_MAX_WIDTH) / Math.max(1, widest)));
  for (const [column, list] of columns) {
    let y = (tallest - totals.get(column)) / 2;
    for (const device of list) {
      device.x = column * columnGap;
      device.y = y;
      y += device.h + ROW_GAP;
    }
  }
  return devices;
}

/** 構成を ReactFlow の nodes / edges に変換する */
export function toFlow(plan, { edgeType = 'custom', showArrow = true, idPrefix = 'auto' } = {}) {
  const devices = (plan && plan.devices) || [];
  const nodeIds = new Map(devices.map((device, index) => [device.key, `${idPrefix}-${index}`]));

  const nodes = devices.map((device) => {
    const preset = device.preset || {};
    return {
      id: nodeIds.get(device.key),
      type: 'device',
      position: { x: device.x, y: device.y },
      zIndex: 0,
      style: { width: device.w, height: device.h },
      data: {
        manufacturer: preset.maker || '',
        genre: preset.genre || '',
        model: preset.model || '',
        inputs: device.inputs.map((port) => port.label),
        outputs: device.outputs.map((port) => port.label),
        isCompact: device.isCompact,
        backgroundColor: '',
        borderColor: '',
        textColor: '#000000',
        comment: '',
        fontFamily: 'sans-serif',
      },
    };
  });

  const edges = ((plan && plan.links) || [])
    .filter((link) => nodeIds.has(link.from) && nodeIds.has(link.to))
    .map((link, index) => ({
      id: `${idPrefix}-e${index}`,
      source: nodeIds.get(link.from),
      target: nodeIds.get(link.to),
      sourceHandle: `out-s-${link.fromPort}`,
      targetHandle: `in-t-${link.toPort}`,
      type: edgeType,
      style: { stroke: '#888888', strokeWidth: 1.5 },
      ...(showArrow ? { markerEnd: 'custom-arrow-888888' } : {}),
    }));

  return { nodes, edges };
}

/** 確認用の一覧（役割ごとの台数）を作る */
export function summarizePlan(plan) {
  const groups = new Map();
  const devices = (plan && plan.devices) || [];
  for (const device of devices) {
    const label = ROLES[device.role] ? ROLES[device.role].label : device.role;
    const preset = device.preset || {};
    const name = [preset.maker, preset.model].filter(Boolean).join(' ') || '(名称なし)';
    const key = `${label}|${name}`;
    if (!groups.has(key)) groups.set(key, { label, name, count: 0 });
    groups.get(key).count += 1;
  }
  return [...groups.values()];
}
