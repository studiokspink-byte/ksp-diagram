import { describe, it, expect } from 'vitest';
import { presetKey, presetSlug, mergePresets, toPresetRecord, toPresetDoc } from './presets';

const p = (maker, model, genre = 'Video Switcher', extra = {}) => ({
  maker, genre, model, inputs: [{ type: 'HDMI', count: 2 }], outputs: [{ type: 'SDI', count: 1 }], ...extra,
});

describe('presetKey', () => {
  it('is stable across case and spacing', () => {
    expect(presetKey(p('Sony', 'MVS-3000'))).toBe(presetKey(p(' sony ', 'mvs-3000 ')));
  });

  it('distinguishes genre', () => {
    expect(presetKey(p('Sony', 'X'))).not.toBe(presetKey(p('Sony', 'X', 'Audio Mixer')));
  });
});

describe('presetSlug', () => {
  it('is deterministic and filesystem safe', () => {
    const slug = presetSlug(p('Sony', 'MVS-3000'));
    expect(slug).toBe(presetSlug(p('Sony', 'MVS-3000')));
    expect(slug).not.toMatch(/[/\\.#[\]]/);
  });

  it('keeps japanese model names readable', () => {
    expect(presetSlug(p('ソニー', 'スイッチャー'))).toContain('スイッチャー');
  });

  it('never returns an empty id', () => {
    expect(presetSlug({})).toBe('p_preset');
  });
});

describe('mergePresets', () => {
  it('keeps local order and appends cloud-only items', () => {
    const local = [p('Sony', 'A'), p('Sony', 'B')];
    const cloud = [p('Sony', 'C'), p('Sony', 'A')];
    const merged = mergePresets(local, cloud);
    expect(merged.map((x) => x.model)).toEqual(['A', 'B', 'C']);
  });

  it('lets the cloud copy win for the same machine', () => {
    const local = [p('Sony', 'A', 'Video Switcher', { id: 'local' })];
    const cloud = [p('Sony', 'A', 'Video Switcher', { id: 'p_sony_video_switcher_a', outputs: [{ type: 'SDI', count: 4 }] })];
    const merged = mergePresets(local, cloud);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe('p_sony_video_switcher_a');
    expect(merged[0].outputs[0].count).toBe(4);
  });

  it('drops duplicates on both sides', () => {
    const local = [p('Sony', 'A'), p('sony', 'a')];
    const cloud = [p('Sony', 'A'), p('Sony', 'A')];
    expect(mergePresets(local, cloud)).toHaveLength(1);
  });

  it('returns the local list when the cloud is empty', () => {
    const local = [p('Sony', 'A')];
    expect(mergePresets(local, [])).toEqual(local);
  });
});

describe('records', () => {
  it('reads a firestore doc into an app preset', () => {
    const record = toPresetRecord({ id: 'p_x', maker: 'Sony', genre: 'Camera', model: 'FX6', inputs: [{ type: 'SDI', count: 1 }] });
    expect(record).toEqual({ id: 'p_x', maker: 'Sony', genre: 'Camera', model: 'FX6', inputs: [{ type: 'SDI', count: 1 }], outputs: [] });
  });

  it('builds the firestore payload without the local id', () => {
    const payload = toPresetDoc(p('Sony', 'A', 'Camera', { id: 'local' }));
    expect(payload.slug).toBe(presetSlug(p('Sony', 'A', 'Camera')));
    expect(payload).not.toHaveProperty('id');
    expect(payload.model).toBe('A');
  });
});

import { collectGenres, collectTerminalTypes, unseenValues } from './presets';

describe('taxonomy helpers', () => {
  const list = [
    { maker: 'Sony', genre: 'Camera', model: 'FX6', inputs: [{ type: 'SDI', count: 2 }], outputs: [{ type: 'HDMI', count: 1 }] },
    { maker: 'Sony', genre: 'Camera', model: 'FX3', inputs: [{ type: 'SDI', count: 1 }], outputs: [{ type: 'HDMI', count: 1 }] },
    { maker: 'Yamaha', genre: 'Audio Mixer', model: 'DM7', inputs: [{ type: 'Dante', count: 64 }], outputs: [] },
  ];

  it('collects unique genres in order', () => {
    expect(collectGenres(list)).toEqual(['Camera', 'Audio Mixer']);
  });

  it('collects unique terminal types from inputs and outputs', () => {
    expect(collectTerminalTypes(list)).toEqual(['SDI', 'HDMI', 'Dante']);
  });

  it('ignores blank values', () => {
    expect(collectGenres([{ genre: '  ' }, { genre: null }])).toEqual([]);
    expect(collectTerminalTypes([{ inputs: [{ type: '' }], outputs: [{ type: null }] }])).toEqual([]);
  });

  it('returns only values not already known, ignoring case and spaces', () => {
    expect(unseenValues(['Camera', 'hdmi'], [' camera ', 'HDMI ', 'NDI', 'ndi'])).toEqual(['NDI']);
  });

  it('creates no duplicates within the incoming list', () => {
    expect(unseenValues([], ['Dante', 'dante', 'DANTE'])).toEqual(['Dante']);
  });
});
