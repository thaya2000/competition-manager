/** One warm colour per age group, in the order the groups appear. */
export const CATEGORY_COLOURS = ["#c2571a", "#0f8a7e", "#6f861c", "#b23a2a", "#c4850c", "#2a8f4c", "#8a5a3c", "#0f625a", "#9a6310", "#6b625a"];

export const categoryColour = (groups: readonly string[], name: string) => CATEGORY_COLOURS[Math.max(0, groups.indexOf(name)) % CATEGORY_COLOURS.length];
