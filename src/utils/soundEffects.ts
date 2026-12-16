/**
 * Sound Effects Manager - 100% Silent Mode.
 * All audio effects disabled as requested by the user.
 */

class SoundManager {
  playAddToCartSound() {
    // 100% completely silent - zero audio
  }

  playWaterDrop() {
    // 100% completely silent - zero audio
  }

  toggleMute(): boolean {
    return true;
  }
}

export const soundFx = new SoundManager();
export function playWaterDropSound() {
  // Silent
}
