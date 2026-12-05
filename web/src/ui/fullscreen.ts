// Fullscreen toggle (Android Chrome, desktop). iPhone Safari has no element fullscreen:
// there `fsSupported()` is false and the button is not shown at all.

type FsDoc = Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };

const doc = document as FsDoc;

export function fsSupported(): boolean {
  return !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

export function isFullscreen(): boolean {
  return !!(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function toggleFullscreen(): Promise<void> {
  try {
    if (isFullscreen()) {
      if (doc.exitFullscreen) await doc.exitFullscreen();
      else await doc.webkitExitFullscreen?.();
      return;
    }
    const el = document.documentElement as FsEl;
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else await el.webkitRequestFullscreen?.();
    // keep the phone from flipping mid-fight: hold whatever orientation the player chose
    const o = screen.orientation as ScreenOrientation & { lock?: (t: string) => Promise<void> };
    const want = window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
    await o?.lock?.(want).catch(() => undefined);
  } catch {
    /* refused (no user gesture, iframe, policy): stay as we are */
  }
}

export function onFullscreenChange(cb: (on: boolean) => void): void {
  const fire = () => cb(isFullscreen());
  document.addEventListener('fullscreenchange', fire);
  document.addEventListener('webkitfullscreenchange', fire);
}
