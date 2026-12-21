import type { MessageKey } from "../../../shared/i18n";

/** The line under "no Home" that says which Home was left; a Home made before names has "" and gets the line without one. */
export const leftLineKey = (name: string): MessageKey => (name === "" ? "home.left.unnamed" : "home.left");
