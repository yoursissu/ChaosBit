const ID_KEY = "chaosbit:user:id";
const GUEST_NAME_KEY = "chaosbit:user:guestName";

const ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function getUserId(): string {
  let id = localStorage.getItem(ID_KEY);
  if (id) return id;
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  id = "CB-" + Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join("");
  localStorage.setItem(ID_KEY, id);
  return id;
}

export function getGuestName(): string {
  let name = localStorage.getItem(GUEST_NAME_KEY);
  if (name) return name;
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  const num = (bytes[0] * 256 + bytes[1]) % 10000;
  name = `Listener${String(num).padStart(4, "0")}`;
  localStorage.setItem(GUEST_NAME_KEY, name);
  return name;
}

export function setGuestName(name: string): void {
  localStorage.setItem(GUEST_NAME_KEY, name);
}

export function getDisplayName(accountName: string | null | undefined): string {
  if (accountName) return accountName;
  return getGuestName();
}