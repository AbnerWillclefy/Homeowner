import { CategoryIcon } from "@homeowner/bedrock/finance";
import { ArrowDownLeft, ArrowLeftRight, Receipt, Shield, type LucideIcon } from "lucide-react";
import type { Transaction, TransactionType } from "../api";
import { tagOf } from "../logic/categories";

/** The artboards' glyphs: arrow-in for Income (ri-in), receipt for Expense, shield for Saving (ri-shield). The Transfer's is ours. */
export const TYPE_ICONS: Record<TransactionType, LucideIcon> = { income: ArrowDownLeft, expense: Receipt, transfer: ArrowLeftRight, saving: Shield };

/** A row's leading icon: an Expense's Spending Category, otherwise its type on a tile (Income in the brand tone, the rest neutral). Decorative: the text beside it names it. */
export function RowIcon({ tx }: { tx: Transaction }) {
  if (tx.type === "expense") return <CategoryIcon category={tagOf(tx.spendingCategory)} />;
  const Icon = TYPE_ICONS[tx.type];
  const tone = tx.type === "income" ? "bg-brand-soft text-brand" : "bg-surface-sunken text-text-muted";
  return (
    <span aria-hidden className={`inline-flex size-8 shrink-0 items-center justify-center rounded-md ${tone}`}>
      <Icon className="size-4" />
    </span>
  );
}
