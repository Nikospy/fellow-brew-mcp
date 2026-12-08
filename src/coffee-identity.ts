// Matches the same coffee written differently by the agent on different days,
// e.g. "Burundi Burunga — Figa Coffee", "Burundi Burunga" and
// "Burundi Burunga Washed" (roaster Figa, process washed).

export type CoffeeIdentityInput = {
  name: string;
  roaster?: string | null;
  origin?: string | null;
  process?: string | null;
};

const STOPWORDS = new Set([
  "coffee", "kawa", "kawy", "kaw", "kawowa", "ziarnista", "ziarno", "beans", "bean", "roasters", "roastery", "palarnia",
  "the", "and", "i", "z", "w", "de", "la", "el",
]);

export function normalizeText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("en")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokens(value: string | null | undefined) {
  return normalizeText(value).split(" ").filter(Boolean);
}

/** Name tokens without roaster, process and filler words. */
export function nameTokens(coffee: CoffeeIdentityInput) {
  const drop = new Set([...tokens(coffee.roaster), ...tokens(coffee.process), ...STOPWORDS]);
  return [...new Set(tokens(coffee.name).filter((token) => !drop.has(token)))];
}

export function identityKey(coffee: CoffeeIdentityInput) {
  return nameTokens(coffee).sort().join(" ");
}

export function roastersCompatible(a: CoffeeIdentityInput, b: CoffeeIdentityInput) {
  const left = new Set(tokens(a.roaster).filter((token) => !STOPWORDS.has(token)));
  const right = new Set(tokens(b.roaster).filter((token) => !STOPWORDS.has(token)));
  if (!left.size || !right.size) return true;
  // "Figa Coffee" vs "Figa Coffee Palarnia Kawy – Filip Kucharczyk": the shorter name is contained in the longer.
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  return [...small].every((token) => large.has(token));
}

/** 0..1 similarity used to offer "is this the same coffee?" candidates. */
export function similarity(a: CoffeeIdentityInput, b: CoffeeIdentityInput) {
  if (!roastersCompatible(a, b)) return 0;
  const left = new Set(nameTokens(a));
  const right = new Set(nameTokens(b));
  if (!left.size || !right.size) return 0;
  const shared = [...left].filter((token) => right.has(token)).length;
  return shared / new Set([...left, ...right]).size;
}

export function isSameCoffee(a: CoffeeIdentityInput, b: CoffeeIdentityInput) {
  const key = identityKey(a);
  return key.length > 0 && key === identityKey(b) && roastersCompatible(a, b);
}
