// (traveler-2: il libro del 2027; i segni del vecchio libro non valgono più)
// Il segnalibro resta sul dispositivo: capitoli finiti, ultimo aperto, a che punto (da 0 a 1).
type Segno = { letti: number[]; ultimo?: number; punti: Record<number, number> };
export const leggi = (): Segno => {
  try { return { letti: [], punti: {}, ...JSON.parse(localStorage.getItem('traveler-2') ?? '{}') }; } catch { return { letti: [], punti: {} }; }
};
export const segna = (s: Segno) => { try { localStorage.setItem('traveler-2', JSON.stringify(s)); } catch { /* navigazione privata */ } };
