/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// Public site key. Bound to allowed hostnames in the Cloudflare dashboard
// (stopherjones.github.io covers every project page under that user, and localhost for dev).
export const TURNSTILE_SITEKEY = '0x4AAAAAAGclzHrR5VtJ673f';

const TURNSTILE_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js';

interface TurnstileApi {
  render(container: HTMLElement, options: {
    sitekey: string;
    callback: (token: string) => void;
    'error-callback'?: () => void;
    'expired-callback'?: () => void;
    'timeout-callback'?: () => void;
  }): string;
  remove(widgetId?: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;

// Loads Cloudflare's api.js once, on first use.
function loadTurnstileScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TURNSTILE_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        script.remove();
        reject(new Error('Turnstile script failed to load'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

/**
 * Resolves with a fresh single-use token. Each call renders its own widget and removes it
 * once it has finished, because tokens cannot be reused. Rejects on challenge failure,
 * expiry, script failure or timeout, so callers can fall back.
 */
export async function getTurnstileToken(timeoutMs = 30000): Promise<string> {
  await loadTurnstileScript();
  const api = window.turnstile;
  if (!api) throw new Error('Turnstile is not available');

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.bottom = '8px';
  container.style.right = '8px';
  container.style.zIndex = '1000';
  document.body.appendChild(container);

  return new Promise<string>((resolve, reject) => {
    let widgetId: string | undefined;
    let settled = false;

    const finish = (err: Error | null, token?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        api.remove(widgetId);
      } catch {
        // widget may already be gone
      }
      container.remove();
      if (err) reject(err);
      else resolve(token as string);
    };

    const timer = setTimeout(
      () => finish(new Error('Turnstile timed out')),
      timeoutMs
    );

    widgetId = api.render(container, {
      sitekey: TURNSTILE_SITEKEY,
      callback: (token) => finish(null, token),
      'error-callback': () => finish(new Error('Turnstile challenge failed')),
      'expired-callback': () => finish(new Error('Turnstile token expired')),
      'timeout-callback': () => finish(new Error('Turnstile challenge timed out')),
    });
  });
}
