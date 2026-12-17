import type { NotificationLevel } from '@sunnymart/shared';

/**
 * In-app alert sounds, made with Web Audio so there is no file to download.
 * Browsers keep audio muted until the first tap, so the shared context is unlocked on the first tap.
 */

const SOUND_KEY = 'sunnymart.inAppSound';

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
  } catch { /* the setting just does not stick */ }
}

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  ctx = new Ctx();
  return ctx;
}

/** Call once at start-up: the first tap or key press lets later sounds play. */
export function unlockAudioOnFirstTap() {
  const unlock = () => {
    const c = audio();
    if (c?.state === 'suspended') void c.resume();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

function tones(notes: { freq: number; at: number; len: number; gain: number }[]) {
  try {
    const c = audio();
    if (!c) return;
    if (c.state === 'suspended') void c.resume();
    for (const n of notes) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = n.freq;
      const start = c.currentTime + n.at;
      gain.gain.setValueAtTime(n.gain, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + n.len);
      osc.connect(gain).connect(c.destination);
      osc.start(start);
      osc.stop(start + n.len + 0.02);
    }
  } catch {
    // Sound is a bonus; the heads-up still shows.
  }
}

/** Normal: the two-note chime. */
export const chime = () => tones([{ freq: 880, at: 0, len: 0.35, gain: 0.25 }, { freq: 1320, at: 0.18, len: 0.35, gain: 0.25 }]);

/** Urgent: a louder three-note bell, rung twice. */
export const bell = () =>
  tones([0, 0.75].flatMap((t) => [
    { freq: 1047, at: t, len: 0.5, gain: 0.4 },
    { freq: 1319, at: t + 0.16, len: 0.5, gain: 0.4 },
    { freq: 1568, at: t + 0.32, len: 0.7, gain: 0.4 },
  ]));

/** Spoken words (sellers only), in Thai. */
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'th-TH';
  window.speechSynthesis.speak(u);
}

/** Plays the sound for a level, unless the person turned in-app sound off. */
export function playLevel(level: NotificationLevel | null) {
  if (!level || level === 'silent' || !soundEnabled()) return;
  if (level === 'urgent') {
    bell();
    if ('vibrate' in navigator) navigator.vibrate([300, 120, 300]);
  } else chime();
}
