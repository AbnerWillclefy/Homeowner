// The phone artboards (.rv-phone__scroll in docs/design/revenue/revenue.css) stack cards 16px apart; desktop (.rv-grid) uses 24px.
/** A screen body: one column below 1024px, twelve from there. Cells take `desktop:col-span-*`. */
export const BODY_GRID = "grid gap-4 desktop:gap-6 desktop:grid-cols-12";
/** A `desktop:col-span-*` cell that holds several cards. */
export const BODY_COLUMN = "flex flex-col gap-4 desktop:gap-6";
