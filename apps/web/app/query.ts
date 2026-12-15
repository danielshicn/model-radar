export function offset(value: string | null | undefined) {
  const parsed = Number(value ?? '0');
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}
