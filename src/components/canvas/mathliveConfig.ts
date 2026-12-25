import { MathfieldElement } from 'mathlive';

let configured = false;

/**
 * Configures MathLive once for strictly offline operation:
 * - Points fontsDirectory at the locally bundled woff2 assets in public/mathlive/fonts
 * - Disables external sound asset lookups
 */
export function ensureMathLiveOfflineConfigured(): typeof MathfieldElement {
  if (!configured) {
    MathfieldElement.fontsDirectory = '/mathlive/fonts';
    MathfieldElement.soundsDirectory = null;
    configured = true;
  }
  return MathfieldElement;
}
