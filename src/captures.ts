// The same change can arrive from two machines in either order.
export function planCapture(
  epoch: number,
  html: string,
  previous: string | undefined,
  next: number | undefined,
  following: string | undefined,
) {
  if (next === epoch && following !== html) {
    throw new Error("Different captures at the same second");
  }
  if (next === epoch || previous === html) return "skip";
  return following === html ? "move" : "insert";
}
