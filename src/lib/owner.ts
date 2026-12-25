export function isOwner(account: { email?: string | null; id?: string | null } | null | undefined): boolean {
  const ownerEmail = ((import.meta as any).env?.VITE_OWNER_EMAIL as string | undefined) || "owner@chaosbit.app";
  if (!account || !account.email) return false;
  return account.email.toLowerCase() === ownerEmail.toLowerCase();
}