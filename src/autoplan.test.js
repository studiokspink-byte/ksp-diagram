import { describe, it, expect } from 'vitest';
import {
  buildPlan,
  findConverterPreset,
  layoutDevices,
  listPorts,
  nodeSize,
  samePortType,
  scorePreset,
  selectPresets,
  summarizePlan,
  toFlow,
  ROLES,
} from './autoplan';

const camera = { maker: 'Sony', genre: 'Camera', model: 'FX6', inputs: [{ type: 'SDI', count: 1 }], outputs: [{ type: 'SDI', count: 1 }] };
const player = { maker: 'Apple', genre: 'PC', model: 'MacBook Pro', inputs: [], outputs: [{ type: 'HDMI', count: 1 }] };
const switcher = {
  maker: 'Blackmagic Design',
  genre: 'Video Switcher',
  model: 'ATEM Mini Extreme',
  inputs: [{ type: 'SDI', count: 4 }, { type: 'HDMI', count: 1 }],
  outputs: [{ type: 'SDI', count: 4 }],
};
const monitor = { maker: 'Sony', genre: 'Monitor', model: 'LMD-B170', inputs: [{ type: 'SDI', count: 1 }], outputs: [] };
const recorder = { maker: 'Blackmagic Design', genre: 'Recorder', model: 'HyperDeck Studio', inputs: [{ type: 'SDI', count: 1 }], outputs: [] };
const converter = { maker: 'Blackmagic Design', genre: 'Converter', model: 'Mini Converter HDMI to SDI', inputs: [{ type: 'HDMI', count: 1 }], outputs: [{ type: 'SDI', count: 1 }] };

describe('scorePreset', () => {
  it('カテゴリ名で役割を判定する', () => {
    expect(scorePreset(camera, ROLES.camera)).toBeGreaterThan(0);
    expect(scorePreset(switcher, ROLES.switcher)).toBeGreaterThan(0);
    expect(scorePreset({ genre: 'Audio Mixer', model: 'X32' }, ROLES.switcher)).toBe(0);
  });

  it('短い英字（pc）は単語としてのみ一致する', () => {
    expect(scorePreset({ genre: 'XPC Station' }, ROLES.player)).toBe(0);
    expect(scorePreset({ genre: 'PC' }, ROLES.player)).toBeGreaterThan(0);
  });

  it('役割に合わない機材は 0', () => {
    expect(scorePreset(camera, ROLES.recorder)).toBe(0);
    expect(scorePreset({}, ROLES.camera)).toBe(0);
  });
});

describe('selectPresets', () => {
  it('台数ぶん選び、足りなければ同じ機材を使い回す', () => {
    const picked = selectPresets([camera, switcher], ROLES.camera, 3);
    expect(picked).toHaveLength(3);
    expect(picked.every((preset) => preset.model === 'FX6')).toBe(true);
  });

  it('合う機材が無ければ空', () => {
    expect(selectPresets([camera], ROLES.recorder, 1)).toEqual([]);
  });
});

describe('listPorts', () => {
  it('端子を機材ノードと同じ並びに開く', () => {
    const ports = listPorts([{ type: 'SDI', count: 2 }, { type: 'HDMI', count: 1 }]);
    expect(ports.map((port) => port.label)).toEqual(['SDI 1', 'SDI 2', 'HDMI 1']);
    expect(ports.map((port) => port.index)).toEqual([0, 1, 2]);
  });

  it('個数や種類が壊れていても 1 本として扱う', () => {
    expect(listPorts([{ type: '', count: 0 }]).map((port) => port.label)).toEqual(['HDMI 1']);
  });
});

describe('samePortType', () => {
  it('表記ゆれは同じとみなす', () => {
    expect(samePortType('SDI', 'sdi')).toBe(true);
    expect(samePortType('3G-SDI', 'SDI')).toBe(true);
    expect(samePortType('HDMI', 'SDI')).toBe(false);
  });
});

describe('nodeSize', () => {
  it('端子数で小さめ表示を切り替える', () => {
    expect(nodeSize(1, 1).isCompact).toBe(true);
    expect(nodeSize(4, 2).isCompact).toBe(false);
    expect(nodeSize(4, 2).h).toBeGreaterThan(nodeSize(1, 1).h);
  });
});

describe('buildPlan', () => {
  const presets = [camera, player, switcher, monitor, recorder, converter];

  it('入力 → スイッチャー → 出力をつなぐ', () => {
    const plan = buildPlan({ presets, requirements: { cameras: 2, players: 1, monitors: 2, record: true } });
    expect(plan.warnings).toEqual([]);
    expect(plan.devices).toHaveLength(7);
    expect(plan.links).toHaveLength(6);
    const switcherDevice = plan.devices.find((device) => device.role === 'switcher');
    expect(plan.links.filter((link) => link.to === switcherDevice.key)).toHaveLength(3);
    expect(plan.links.filter((link) => link.from === switcherDevice.key)).toHaveLength(3);
  });

  it('端子形状が違えば変換機を挟む', () => {
    const hdmiCamera = { ...camera, outputs: [{ type: 'HDMI', count: 1 }] };
    const sdiSwitcher = { ...switcher, inputs: [{ type: 'SDI', count: 4 }] };
    const plan = buildPlan({
      presets: [hdmiCamera, sdiSwitcher, monitor, converter],
      requirements: { cameras: 1, monitors: 1, record: false },
    });
    const converterDevice = plan.devices.find((device) => device.role === 'converter');
    expect(converterDevice).toBeTruthy();
    expect(plan.links).toHaveLength(3);
    expect(plan.warnings).toEqual([]);
  });

  it('変換機が無ければつながず、警告を出す', () => {
    const hdmiCamera = { ...camera, outputs: [{ type: 'HDMI', count: 1 }] };
    const sdiSwitcher = { ...switcher, inputs: [{ type: 'SDI', count: 4 }] };
    const plan = buildPlan({
      presets: [hdmiCamera, sdiSwitcher, monitor],
      requirements: { cameras: 1, monitors: 1, record: false },
    });
    expect(plan.devices.some((device) => device.role === 'converter')).toBe(false);
    expect(plan.warnings.join('\n')).toContain('変換機');
  });

  it('該当する機材が無い役割は警告して先へ進む', () => {
    const plan = buildPlan({ presets: [switcher, monitor], requirements: { cameras: 2, monitors: 1 } });
    expect(plan.warnings.join('\n')).toContain('カメラ');
    expect(plan.devices.length).toBeGreaterThan(0);
  });

  it('用紙の幅に収まるよう列間隔を詰める', () => {
    const plan = buildPlan({
      presets: [camera, player, switcher, monitor, recorder, converter],
      requirements: { cameras: 2, players: 1, monitors: 2, record: true },
      pageWidth: 800,
    });
    const rightEdge = Math.max(...plan.devices.map((device) => device.x + device.w));
    expect(rightEdge).toBeLessThanOrEqual(800);
    expect(Math.min(...plan.devices.map((device) => device.x))).toBe(0);
  });

  it('入力 0 台でも落ちない', () => {
    const plan = buildPlan({ presets, requirements: { cameras: 0, players: 0, monitors: 1 } });
    expect(plan.warnings.join('\n')).toContain('0 台');
    expect(plan.links).toEqual([]);
  });

  it('端子が足りないときは接続せず警告する', () => {
    const plan = buildPlan({
      presets: [camera, switcher, monitor],
      requirements: { cameras: 5, monitors: 1 },
    });
    expect(plan.warnings.join('\n')).toContain('入力端子の不足');
  });

  it('変換機を探す', () => {
    expect(findConverterPreset([camera, converter], 'HDMI', 'SDI')).toBe(converter);
    expect(findConverterPreset([camera], 'HDMI', 'SDI')).toBeNull();
  });
});

describe('layoutDevices', () => {
  it('段ごとの列に並べ、同じ列では重ならない', () => {
    const devices = [
      { key: 'a', column: 0, w: 100, h: 50 },
      { key: 'b', column: 0, w: 100, h: 80 },
      { key: 'c', column: 2, w: 100, h: 60 },
    ];
    layoutDevices(devices);
    const [a, b] = devices;
    expect(a.x).toBe(0);
    expect(b.x).toBe(0);
    expect(a.y + a.h).toBeLessThanOrEqual(b.y);
    expect(devices[2].x).toBeGreaterThan(a.x + a.w);
  });
});

describe('toFlow', () => {
  it('端子 ID と接続線を持つ nodes / edges に変換する', () => {
    const plan = buildPlan({
      presets: [camera, switcher, monitor],
      requirements: { cameras: 2, monitors: 1 },
    });
    const flow = toFlow(plan, { idPrefix: 'auto' });
    expect(flow.nodes).toHaveLength(plan.devices.length);
    expect(flow.edges).toHaveLength(plan.links.length);
    expect(new Set(flow.nodes.map((node) => node.id)).size).toBe(flow.nodes.length);
    for (const edge of flow.edges) {
      expect(edge.sourceHandle).toMatch(/^out-s-\d+$/);
      expect(edge.targetHandle).toMatch(/^in-t-\d+$/);
      expect(flow.nodes.some((node) => node.id === edge.source)).toBe(true);
      expect(flow.nodes.some((node) => node.id === edge.target)).toBe(true);
    }
    const switchingNode = flow.nodes.find((node) => node.data.genre === 'Video Switcher');
    expect(switchingNode.data.inputs).toHaveLength(5);
    expect(switchingNode.data.outputs).toHaveLength(4);
    expect(switchingNode.type).toBe('device');
  });
});

describe('summarizePlan', () => {
  it('役割と機材ごとの台数にまとめる', () => {
    const plan = buildPlan({
      presets: [camera, switcher, monitor],
      requirements: { cameras: 2, monitors: 1 },
    });
    const summary = summarizePlan(plan);
    expect(summary[0]).toEqual({ label: 'カメラ', name: 'Sony FX6', count: 2 });
  });
});
