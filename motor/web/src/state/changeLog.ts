// Human summaries of edits since the last save ("Moved Hook title to 1.20 s; Changed Colour"), sent with the save
// so the server's revision history reads like an edit log.
const pending: string[] = [];

/** `replaceLast`: the same gesture moved on (a coalesced drag): its label replaces the previous one */
export function noteEdit(label: string, replaceLast = false) {
  if (!label) return;
  if (pending[pending.length - 1] === label) return;
  if (replaceLast && pending.length) pending[pending.length - 1] = label;
  else pending.push(label);
  if (pending.length > 40) pending.shift();
}

/** The summary of everything noted since the last call (and forget it). */
export function takeSummary(): string {
  const uniq = [...new Set(pending)];
  pending.length = 0;
  if (!uniq.length) return '';
  const head = uniq.slice(0, 3).join('; ');
  return uniq.length > 3 ? `${head} (+${uniq.length - 3} more)` : head;
}

/** Put a summary back when its save failed (it will go with the retry). */
export function restoreSummary(s: string) {
  if (s) pending.unshift(s);
}
