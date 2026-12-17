/**
 * iOS Safari does not shrink the layout viewport when the on-screen keyboard opens, so anything
 * pinned with `position: fixed; bottom: 0` (bottom sheets, chat composers) ends up hidden behind
 * the keyboard. Publish the visible area as CSS variables so those elements can follow it:
 *   --vv-top  distance from the layout viewport's top to the visible area
 *   --vv-h    height of the visible area
 *   --kb      height covered at the bottom (the keyboard), 0 when it is closed
 */
export function trackVisualViewport() {
  const v = window.visualViewport;
  if (!v) return;
  const root = document.documentElement.style;
  let frame = 0;
  const update = () => {
    frame = 0;
    // While pinch-zoomed the visual viewport also shrinks; leave the layout alone then.
    if (Math.abs(v.scale - 1) > 0.01) {
      root.removeProperty('--vv-top');
      root.removeProperty('--vv-h');
      root.removeProperty('--kb');
      return;
    }
    const kb = Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop));
    root.setProperty('--vv-top', `${Math.round(v.offsetTop)}px`);
    root.setProperty('--vv-h', `${Math.round(v.height)}px`);
    root.setProperty('--kb', `${kb}px`);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  update();
  v.addEventListener('resize', schedule);
  v.addEventListener('scroll', schedule);
}
