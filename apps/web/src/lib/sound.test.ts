import { beforeEach, describe, expect, it, vi } from 'vitest';

/** A stand-in for the browser: an AudioContext that only starts when resumed inside a real gesture. */
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  static inGesture = false;
  state: 'suspended' | 'running' | 'interrupted' = 'suspended';
  onstatechange: (() => void) | null = null;
  destination = {};
  currentTime = 0;
  played = 0;
  constructor() { FakeAudioContext.instances.push(this); }
  resume() {
    if (FakeAudioContext.inGesture) this.setState('running');
    return Promise.resolve();
  }
  setState(s: FakeAudioContext['state']) { this.state = s; this.onstatechange?.(); }
  createBuffer() { return {}; }
  createBufferSource() { return { buffer: null, connect: () => undefined, start: () => undefined }; }
  createOscillator() { const ctx = this; return { type: '', frequency: { value: 0 }, connect: (g: unknown) => g, start: () => { ctx.played++; }, stop: () => undefined }; }
  createGain() { return { gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined }, connect: (d: unknown) => d }; }
}

const win = new EventTarget() as EventTarget & Record<string, unknown>;
const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const store = new Map<string, string>();

async function gesture(type: string) {
  FakeAudioContext.inGesture = ['pointerup', 'touchend', 'click', 'keydown'].includes(type);
  win.dispatchEvent(new Event(type));
  FakeAudioContext.inGesture = false;
  await Promise.resolve();
  await Promise.resolve();
}

beforeEach(() => {
  vi.resetModules();
  FakeAudioContext.instances = [];
  store.clear();
  win.AudioContext = FakeAudioContext;
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});

describe('in-app sound unlock', () => {
  it('is on by default and starts working after the first real tap, without touching the switch', async () => {
    const sound = await import('./sound');
    sound.unlockAudioOnFirstTap();
    expect(sound.soundEnabled()).toBe(true);
    // A touch-down alone is not permission to play: audio must stay listening for the next event.
    await gesture('pointerdown');
    expect(sound.audioReady()).toBe(false);
    await gesture('pointerup');
    expect(sound.audioReady()).toBe(true);
    sound.playLevel('normal');
    expect(FakeAudioContext.instances[0]!.played).toBeGreaterThan(0);
  });

  it('listens again after the browser suspends audio (iOS backgrounding)', async () => {
    const sound = await import('./sound');
    sound.unlockAudioOnFirstTap();
    await gesture('click');
    expect(sound.audioReady()).toBe(true);
    FakeAudioContext.instances[0]!.setState('interrupted');
    expect(sound.audioReady()).toBe(false);
    await gesture('touchend');
    expect(sound.audioReady()).toBe(true);
  });

  it('stays quiet when the person turned in-app sound off', async () => {
    const sound = await import('./sound');
    sound.unlockAudioOnFirstTap();
    await gesture('click');
    sound.setSoundEnabled(false);
    sound.playLevel('urgent');
    expect(FakeAudioContext.instances[0]!.played).toBe(0);
  });
});
