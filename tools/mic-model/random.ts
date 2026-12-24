export type Rand = () => number;
export const between = (r: Rand, a: number, b: number): number => a + (b - a) * r();
/** A whole number from a to b, both included. */
export const whole = (r: Rand, a: number, b: number): number => Math.floor(between(r, a, b + 1));
export const pick = <T>(r: Rand, a: readonly T[]): T => a[Math.floor(r() * a.length)];
export const db = (x: number): number => Math.pow(10, x / 20);
