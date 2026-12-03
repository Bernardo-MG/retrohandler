export function normalizeLaunchBoxName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}
