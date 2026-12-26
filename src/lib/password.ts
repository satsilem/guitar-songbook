// Argon2id with the OWASP Password Storage Cheat Sheet parameters (19 MiB, 2 passes, 1 lane).
// Not "server-only": scripts/set-pin.mts imports it from plain Node.
import { hash, verify } from "@node-rs/argon2";

const ARGON2ID = 2; // Algorithm.Argon2id, a const enum that isolatedModules cannot read
const OPTIONS = { algorithm: ARGON2ID, memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const PIN_LENGTH = 6;

export function hashPassword(password: string): Promise<string> {
  return hash(password.normalize("NFC"), OPTIONS);
}

/** A malformed stored value reads as a wrong password, never as an error. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    return await verify(stored, password.normalize("NFC"));
  } catch {
    return false;
  }
}

const COMMON = new Set(["112233", "159753", "147258", "258369", "789456", "102030", "246810"]);

/** The reason a PIN may not be used, or null. */
export function pinProblem(pin: string): string | null {
  if (!/^[0-9]{6}$/.test(pin)) return `The PIN is exactly ${PIN_LENGTH} digits.`;
  const steps = [...pin].slice(1).map((digit, i) => (Number(digit) - Number(pin[i]) + 10) % 10);
  const isRun = steps.every((step) => step === steps[0] && [0, 1, 9].includes(step)); // 000000, 123456, 654321
  const repeats = /^(\d{2})\1\1$|^(\d{3})\2$/.test(pin); // 121212, 123123
  return isRun || repeats || COMMON.has(pin) ? "That PIN is too easy to guess." : null;
}
