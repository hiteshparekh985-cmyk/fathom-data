// "Denish Faldu" -> "DF", "dfaldu387@gmail.com" -> "D".
export function initialsOf(name) {
  const words = String(name).replace(/@.*/, "").split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 1);
  return letters.toUpperCase();
}

// Stable colour (hue, 0-359) per name, so the same person looks the same everywhere.
export function hueOf(text) {
  let hash = 0;
  for (const char of String(text)) hash = (hash * 31 + char.codePointAt(0)) % 360;
  return hash;
}
