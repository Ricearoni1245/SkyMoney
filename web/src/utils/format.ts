export function toMoney(cents: number) {
  return (cents / 100).toLocaleString(undefined, { style: "currency", currency: "USD" });
}
export function nowLocalISOStringMinute() {
  return new Date().toISOString().slice(0, 16);
}