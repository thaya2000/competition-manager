/** Page buttons to show: first, last and the neighbours of the current page; null marks a gap. */
export function pageNumbers(page: number, count: number): (number | null)[] {
  const wanted = [...new Set([1, page - 1, page, page + 1, count])].filter((n) => n >= 1 && n <= count).sort((a, b) => a - b);
  return wanted.flatMap((n, i) => {
    const skipped = n - (wanted[i - 1] ?? 0) - 1;
    // a gap standing for a single page is shown as that page
    return skipped === 0 ? [n] : skipped === 1 ? [n - 1, n] : [null, n];
  });
}
