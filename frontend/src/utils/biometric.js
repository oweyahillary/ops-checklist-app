/**
 * utils/biometric.js — fingerprint / face unlock for the Android app lock.
 *
 * Opt-in per phone (an admin turns it on under More). It only unlocks the app
 * for the person already logged in: logging in and switching person still
 * take a PIN, because a fingerprint can't say which staff member it is — any
 * fingerprint enrolled on the phone will unlock it.
 *
 * Everything here is a safe no-op in a browser (website / tests).
 */

import { Capacitor } from '@capacitor/core';

const KEY = 'ops_biometric_unlock';

async function plugin() {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    return (await import('@capgo/capacitor-native-biometric')).NativeBiometric;
  } catch {
    return null;
  }
}

/** biometricAvailable() -> Promise<boolean> — the phone has a fingerprint/face set up. */
export async function biometricAvailable() {
  const p = await plugin();
  if (!p) return false;
  try {
    return !!(await p.isAvailable()).isAvailable;
  } catch {
    return false;
  }
}

/** biometricEnabled() -> boolean — fingerprint unlock is turned on for this phone. */
export function biometricEnabled() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setBiometricEnabled(on) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

/** verifyBiometric(subtitle) -> Promise<boolean> — shows the system fingerprint prompt. */
export async function verifyBiometric(subtitle) {
  const p = await plugin();
  if (!p) return false;
  try {
    await p.verifyIdentity({
      title: 'Unlock OPS Checklist',
      subtitle,
      negativeButtonText: 'Use PIN',
      maxAttempts: 5,
    });
    return true;
  } catch {
    return false;
  }
}
