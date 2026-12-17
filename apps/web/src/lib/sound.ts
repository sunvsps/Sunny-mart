import type { NotificationLevel } from '@sunnymart/shared';

/**
 * In-app alert sounds, made with Web Audio so there is no file to download.
 * Browsers keep audio muted until the first tap, so the shared context is unlocked by a tap (see below).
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
  const c = new Ctx();
  // Suspended again later (iOS: backgrounded, a phone call): wait for the next tap to resume.
  c.onstatechange = () => { if (c.state !== 'running') arm(); };
  ctx = c;
  return c;
}

/**
 * Only some events count as the user's permission to play sound: a touch-down does not, a touch-up,
 * click or key press does. Listening for `pointerdown` alone left phones muted until the in-app
 * sound switch was flipped (its click did unlock audio).
 */
const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;
let armed = false;

/** Inside a gesture: resume the context and play one silent sample (iOS Safari needs real playback). */
function unlockNow() {
  const c = audio();
  if (!c) return;
  try {
    const silent = c.createBuffer(1, 1, 22050);
    const src = c.createBufferSource();
    src.buffer = silent;
    src.connect(c.destination);
    src.start(0);
  } catch { /* resume() below is what matters on most browsers */ }
  if (c.state !== 'running') void c.resume().then(() => { if (c.state === 'running') disarm(); }, () => undefined);
  else disarm();
}

function arm() {
  if (armed) return;
  armed = true;
  for (const e of UNLOCK_EVENTS) window.addEventListener(e, unlockNow, { capture: true, passive: true });
}

function disarm() {
  if (!armed) return;
  armed = false;
  for (const e of UNLOCK_EVENTS) window.removeEventListener(e, unlockNow, { capture: true });
}

/**
 * Call once at start-up. Listens for gestures until audio really runs, and again whenever the
 * browser suspends it later (iOS does when the app goes to the background or a call comes in).
 */
export function unlockAudioOnFirstTap() {
  arm();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !ctx || ctx.state === 'running') return;
    // Coming back may resume by itself; if not, the next tap will.
    void ctx.resume().catch(() => undefined);
    arm();
  });
}

/** Whether a sound played now would be heard (false until the first tap). For tests and diagnostics. */
export const audioReady = () => ctx?.state === 'running';

function tones(notes: { freq: number; at: number; len: number; gain: number }[]) {
  try {
    const c = audio();
    if (!c) return;
    // 'suspended' before the first tap, 'interrupted' on iOS after a call or backgrounding.
    if (c.state !== 'running') void c.resume().catch(() => undefined);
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
