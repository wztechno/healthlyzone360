/**
 * What the barcode add box can tell about a code while it is typed, before anything is sent (New
 * ingredient boards, 2026-12-06): its length, its check digit, and whether it is a scale label.
 * The server still decides on save; this is only so a wrong digit is said at once.
 */
export type BarcodeCheck =
    | { readonly kind: 'empty' }
    | { readonly kind: 'incomplete' }
    | { readonly kind: 'wrong-digit' }
    | { readonly kind: 'scale' }
    | { readonly kind: 'kitchen-range' }
    | { readonly kind: 'ok'; readonly digits: number; readonly symbology: string };

/** The GTIN names people know a code by, by its length. Product names: never translated. */
const SYMBOLOGY: Readonly<Record<number, string>> = {
    8: 'EAN-8',
    12: 'UPC-A',
    13: 'EAN-13',
    14: 'GTIN-14',
};

/** The name of a code's type, from its digits; `undefined` when it is not a GTIN length. */
export function barcodeSymbology(code: string): string | undefined {
    return SYMBOLOGY[code.replace(/\D/g, '').length];
}

/** The GS1 check: weights 3 and 1 from the right, the last digit makes the sum a multiple of ten. */
export function gtinCheckDigitValid(digits: string): boolean {
    const body = digits.slice(0, -1);
    let sum = 0;
    for (let index = 0; index < body.length; index += 1) {
        const digit = Number(body[body.length - 1 - index]);
        sum += index % 2 === 0 ? digit * 3 : digit;
    }
    return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

export function checkBarcode(raw: string): BarcodeCheck {
    const code = raw.trim();
    if (code === '') return { kind: 'empty' };
    if (!/^[0-9]+$/.test(code) || SYMBOLOGY[code.length] === undefined) {
        return { kind: 'incomplete' };
    }
    if (!gtinCheckDigitValid(code)) return { kind: 'wrong-digit' };
    // EAN-13 prefixes 20–29 are in-store numbers: weighed items and price labels.
    if (code.length === 13 && code.startsWith('2')) return { kind: 'scale' };
    if (code.length === 13 && code.startsWith('04')) return { kind: 'kitchen-range' };
    return { kind: 'ok', digits: code.length, symbology: SYMBOLOGY[code.length] ?? '' };
}
