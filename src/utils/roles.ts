import { normalizeRole } from '../config/userRoles';
export { normalizeRole } from '../config/userRoles';

/** UI affordances follow server-issued roles; email patterns never grant permissions. */
export const checkIsMasterOrAdmin = (_email?: string, role?: string): boolean => {
  return ['ADMIN', 'PASTOR', 'SUPERADMIN'].includes(normalizeRole(role));
};

export function canManageCell(role?: string, memberId?: string, leaderId?: string): boolean {
  return checkIsMasterOrAdmin(undefined, role) ||
    (normalizeRole(role) === 'LEADER' && !!memberId && memberId === leaderId);
}

/** Mirrors existing scanner/Kids role eligibility; explicit selections keep narrowing the shortcuts. */
export function getOperationalToolPermissions(role?: string, permissions: string[] = []): string[] {
  const normalized = normalizeRole(role);
  const tools = ['kids_checkin', 'kids_checkout', 'events_checkin', 'kids_calls'];
  if (checkIsMasterOrAdmin(undefined, normalized)) return tools;
  const eligible = ['LEADER', 'VOLUNTEER'].includes(normalized) ? tools
    : normalized === 'TREASURER' ? ['events_checkin'] : [];
  return permissions.length ? eligible.filter(tool => permissions.includes(tool)) : eligible;
}
