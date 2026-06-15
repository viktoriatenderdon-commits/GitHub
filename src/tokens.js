// Token = {{entity.FIELD}}. Shared parsing/replacement helpers.
export const TOKEN_RE = /\{\{\s*([a-zA-Z]+)\.([A-Za-z0-9_]+)\s*\}\}/g;

export function extractTokens(text) {
  const found = new Map();
  if (!text) return [];
  let m;
  const re = new RegExp(TOKEN_RE.source, 'g');
  while ((m = re.exec(text)) !== null) {
    const entity = m[1].toLowerCase();
    const field = m[2];
    const token = `${entity}.${field}`;
    if (!found.has(token)) found.set(token, { entity, fieldName: field, token });
  }
  return [...found.values()];
}

export function replaceTokens(text, valueMap) {
  if (!text) return text;
  return text.replace(new RegExp(TOKEN_RE.source, 'g'), (_full, entity, field) => {
    const key = `${entity.toLowerCase()}.${field}`;
    const v = valueMap[key];
    return v == null ? '' : String(v);
  });
}
