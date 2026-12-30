/**
 * How many window pixels one CSS pixel is drawn as: 1, except where the page is enlarged with CSS
 * `zoom` (the web shop on a large monitor).
 *
 * `getBoundingClientRect` answers in window pixels while `style.top` is read in CSS pixels, so code
 * that places one element by another's rectangle divides by this. Measured rather than read from the
 * style, because browsers disagree about which of the two a rectangle is in.
 */
export function layoutScale(): number {
    if (typeof document === 'undefined') return 1;
    const { body } = document;
    if (body === null || !(body.offsetWidth > 0)) return 1;
    const scale = body.getBoundingClientRect().width / body.offsetWidth;
    // A window a fraction of a pixel wide is rounding, not an enlarged page.
    return Number.isFinite(scale) && Math.abs(scale - 1) > 0.01 ? scale : 1;
}
