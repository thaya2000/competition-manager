/** How an edition is named on screen: the year goes in front only when the name does not already say it. */
export function editionLabel(year: number, name: string): string {
  return name.includes(String(year)) ? name : `${year} · ${name}`;
}
