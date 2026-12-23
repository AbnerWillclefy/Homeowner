import type { Proposal } from "../api/api";
import type { Chore, ChoreInput, ChoreWire } from "../../chores/api/api";
import type { Translate } from "../../../shared/i18n";
import { formFromChore, toChoreInput, type ChoreFormState } from "../../chores/logic/form";
import { catalogName, catalogNamesInEveryLanguage } from "./name";

/** A suggested Chore under review. Unchecking is local; only the checked ones are created. */
export interface ReviewItem {
  /** Stable for the life of the review, so a toggle never confuses one item for another. */
  key: number;
  catalogId: string;
  instance: number | null;
  form: ChoreFormState;
  /** Whether the Resident keeps it; the Chore is created only when it is. */
  checked: boolean;
  /** The Home already has a Chore with this Category and name, in any of the app's languages, so it starts unchecked. */
  existing: boolean;
}

/** The items the Resident kept, in list order. */
export function checkedItems(items: readonly ReviewItem[]): ReviewItem[] {
  return items.filter((item) => item.checked);
}

const sameChore = (name: string, category: string) => `${category}\n${name.trim().toLowerCase()}`;

/**
 * The review list for the proposals, with each name built in the app's language. A proposal the Home already has
 * (same Category as one of `existing`, and its name in any of the app's languages) is marked and starts unchecked,
 * so saving adds no duplicate.
 */
export function itemsFromProposals(proposals: readonly Proposal[], t: Translate, existing: readonly Chore[] = []): ReviewItem[] {
  const have = new Set(existing.map((chore) => sameChore(chore.name, chore.category)));
  return proposals.map((proposal, key) => {
    const name = catalogName(proposal.catalogId, proposal.instance, proposal.name, t);
    const dupe = catalogNamesInEveryLanguage(proposal.catalogId, proposal.instance, proposal.name).some((each) =>
      have.has(sameChore(each, proposal.category)),
    );
    return {
      key,
      catalogId: proposal.catalogId,
      instance: proposal.instance,
      checked: !dupe,
      existing: dupe,
      form: { ...formFromChore({ id: "", ...proposal }), name },
    };
  });
}

export interface Reviewed {
  /** The request body the list was proposed for, as text; null when the list did not come from answers. */
  proposedFor: string | null;
  /** Whether the Resident has unchecked or checked anything since. */
  edited: boolean;
}

/**
 * What continuing from the questionnaire does. The same answers keep the list as reviewed; changed answers
 * regenerate it, which throws away what was unchecked, so that asks first.
 */
export function afterQuestions(answersKey: string, reviewed: Reviewed | null): "propose" | "confirm" | "review" {
  if (reviewed === null || reviewed.proposedFor === null) return "propose";
  if (reviewed.proposedFor === answersKey) return "review";
  return reviewed.edited ? "confirm" : "propose";
}

/** An item as a Chore, to describe it in the list. A blank or unreadable interval reads as one-off. */
export function previewOf(item: ReviewItem): ChoreInput {
  const { intervalDays, ...rest } = toChoreInput(item.form);
  return { ...rest, intervalDays: typeof intervalDays === "number" ? intervalDays : null };
}

/** The Chores to send with the new Home, in list order. */
export function toWire(items: readonly ReviewItem[]): ChoreWire[] {
  return items.map((item) => toChoreInput(item.form));
}
