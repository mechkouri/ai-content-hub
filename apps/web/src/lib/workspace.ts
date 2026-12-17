/** Deleting is permanent, so the name must be typed exactly. The server checks this again. */
export const nameMatches = (typed: string, name: string) =>
  !!name.trim() && typed.trim() === name.trim();

/** Same limits as the server, so the button is only offered when saving will work. */
export function newNameOk(typed: string, current?: string): boolean {
  const name = typed.trim();
  return name.length >= 2 && name.length <= 100 && name !== current?.trim();
}

/** An owner who is alone cannot leave, only delete, so the button would always fail. */
export const canLeave = (role: string, members?: number) => !(role === 'OWNER' && members === 1);

/** True only when the server said there is nothing in it. */
export const isEmptyOrg = (count?: {
  contentPieces?: number;
  sources?: number;
  mediaAssets?: number;
}) => count?.contentPieces === 0 && count.sources === 0 && count.mediaAssets === 0;
