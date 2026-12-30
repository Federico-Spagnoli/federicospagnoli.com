// Cosa può indossare un pinguino. Tutto disponibile da subito: niente da sbloccare.
export const LOOKS = {
  hat: ['none', 'beanie', 'headphones', 'crown', 'party'],
  face: ['none', 'glasses', 'shades'],
  neck: ['none', 'scarf', 'bow'],
  tone: ['orange', 'red', 'pink', 'blue', 'green', 'yellow', 'white'],
} as const;
export type Look = { [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number] };
export const PLAIN: Look = { hat: 'none', face: 'none', neck: 'scarf', tone: 'orange' };
export const TONES: Record<Look['tone'], number> = { orange: 0xff6a1a, red: 0xd9252a, pink: 0xf06fa5, blue: 0x2f6fe8, green: 0x2c9a5b, yellow: 0xf5b81c, white: 0xe9e9ee };
/** Tiene solo valori conosciuti, qualunque cosa arrivi. */
export const cleanLook = (v: unknown): Look => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(LOOKS).map(([k, all]) => [k, (all as readonly unknown[]).includes(o[k]) ? o[k] : PLAIN[k as keyof Look]])) as Look;
};
