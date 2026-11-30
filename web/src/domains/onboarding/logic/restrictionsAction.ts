import type { MessageKey } from "../../../shared/i18n";

/** The Restrictions button promises "None" until one Restriction is checked, so going on without answering reads as an answer. */
export const restrictionsActionKey = (checked: number): MessageKey => (checked === 0 ? "onboarding.restrictions.none" : "onboarding.next");
