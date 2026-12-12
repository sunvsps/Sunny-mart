/** All money is stored as integer satang (1 baht = 100 satang) to avoid float errors. */
export const toSatang = (baht: number) => Math.round(baht * 100);

export function formatBaht(satang: number): string {
  const baht = satang / 100;
  return `฿${baht.toLocaleString('th-TH', { minimumFractionDigits: Number.isInteger(baht) ? 0 : 2, maximumFractionDigits: 2 })}`;
}
