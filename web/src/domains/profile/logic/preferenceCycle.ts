import type { Preference, Profile } from "../api/api";

const NEXT: Record<Preference, Preference> = { neutral: "like", like: "dislike", dislike: "neutral" };

/** What a tap on a Preference chip sets: neutral, then like, then dislike, then neutral again. */
export const nextPreference = (current: Preference): Preference => NEXT[current];

/** The Categories the Resident likes and dislikes, each in the order of `categories`. */
export function likedAndDisliked(preferences: Profile["preferences"], categories: readonly string[]): { likes: string[]; dislikes: string[] } {
  return {
    likes: categories.filter((id) => preferences[id] === "like"),
    dislikes: categories.filter((id) => preferences[id] === "dislike"),
  };
}
