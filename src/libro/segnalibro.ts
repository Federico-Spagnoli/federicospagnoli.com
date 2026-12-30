// Il segnalibro resta sul dispositivo: capitoli finiti, ultimo aperto, a che punto (da 0 a 1).
type Segno = { letti: number[]; ultimo?: number; punti: Record<number, number> };
export const leggi = (): Segno => {
  try { return { letti: [], punti: {}, ...JSON.parse(localStorage.getItem('traveler') ?? '{}') }; } catch { return { letti: [], punti: {} }; }
};
export const segna = (s: Segno) => { try { localStorage.setItem('traveler', JSON.stringify(s)); } catch { /* navigazione privata */ } };
