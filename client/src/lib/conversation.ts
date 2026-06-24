// A conversation is keyed by an opaque id: a bare handle for a 1:1 DM, or
// "g:<groupId>" for a group. These helpers keep that convention in one place.

export function groupConvId(groupId: string): string { return "g:" + groupId; }
export function isGroupConv(convId: string): boolean { return convId.startsWith("g:"); }
export function groupIdOf(convId: string): string { return convId.slice(2); }
