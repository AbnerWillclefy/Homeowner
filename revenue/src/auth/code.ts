/** How many digits the e-mailed code has. */
export const CODE_LENGTH = 6;

/** The digits of what was typed or pasted, cut to the code's length: "193 027" and " 193027" both give "193027". */
export function codeDigits(raw: string, length = CODE_LENGTH): string {
  return raw.replace(/\D/g, "").slice(0, length);
}
