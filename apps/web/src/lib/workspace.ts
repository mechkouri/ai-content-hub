/** Deleting is permanent, so the name must be typed exactly. The server checks this again. */
export const nameMatches = (typed: string, name: string) =>
  !!name.trim() && typed.trim() === name.trim();

/** Same limits as the server, so the button is only offered when saving will work. */
export function newNameOk(typed: string, current?: string): boolean {
  const name = typed.trim();
  return name.length >= 2 && name.length <= 100 && name !== current?.trim();
}
