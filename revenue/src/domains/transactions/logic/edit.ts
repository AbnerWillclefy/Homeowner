import type { Transaction, TransactionEdit, TransactionType } from "../api";

export const NOTE_MAX = 200;

/** The Note as sent: control characters (a pasted tab) become spaces, since the server refuses them. */
const clean = (text: string) => text.replace(/\p{Cc}/gu, " ").trim();

/** Whether the Note is over the server's limit. It counts code points, as the server does, not UTF-16 units. */
export const noteTooLong = (text: string) => [...clean(text)].length > NOTE_MAX;

/** The PATCH body for a new type, or null when it is the row's. An Expense needs a category with it; the API refuses one on anything else. */
export function typeEdit(tx: Transaction, type: TransactionType): TransactionEdit | null {
  if (type === tx.type) return null;
  return type === "expense" ? { type, spendingCategory: "other" } : { type };
}

/** The PATCH body for a Note as typed, or null when it comes to the one the row has. */
export function noteEdit(tx: Transaction, text: string): TransactionEdit | null {
  return clean(text) === (tx.note ?? "") ? null : { note: clean(text) };
}

/**
 * The PATCH body that puts `before` back over `after`: its type, its category when it was an Expense, its Note.
 * An Expense that had no category comes back as "other", since the API takes no null.
 */
export function undoFor(before: Transaction, after: Transaction): TransactionEdit {
  const edit: TransactionEdit = {};
  if (before.type !== after.type) edit.type = before.type;
  if (before.type === "expense" && (before.type !== after.type || before.spendingCategory !== after.spendingCategory)) edit.spendingCategory = before.spendingCategory ?? "other";
  if (before.note !== after.note) edit.note = before.note ?? "";
  return edit;
}

/** The row as the edit will leave it, for the optimistic update. */
export function applyEdit(tx: Transaction, edit: TransactionEdit): Transaction {
  const type = edit.type ?? tx.type;
  const note = edit.note === undefined ? tx.note : edit.note === "" ? null : edit.note;
  return { ...tx, type, spendingCategory: type === "expense" ? (edit.spendingCategory ?? tx.spendingCategory) : null, note };
}
