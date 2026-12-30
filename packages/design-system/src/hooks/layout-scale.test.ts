import { layoutScale } from './layout-scale.ts';

/** Jest runs these as native, so the page is stood in for by the two numbers the hook reads. */
function drawPage(offsetWidth: number, drawnWidth: number) {
    Object.defineProperty(globalThis, 'document', {
        configurable: true,
        value: { body: { offsetWidth, getBoundingClientRect: () => ({ width: drawnWidth }) } },
    });
}

describe('layoutScale', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'document');

    afterEach(() => {
        if (original === undefined) Reflect.deleteProperty(globalThis, 'document');
        else Object.defineProperty(globalThis, 'document', original);
    });

    it('is 1 on a page drawn at its own size, rounding included', () => {
        drawPage(1280, 1280);
        expect(layoutScale()).toBe(1);
        drawPage(1280, 1280.4);
        expect(layoutScale()).toBe(1);
    });

    it('is how much bigger the page is drawn on a large monitor', () => {
        drawPage(1600, 1920);
        expect(layoutScale()).toBeCloseTo(1.2);
    });

    it('is 1 before the page has a width', () => {
        drawPage(0, 0);
        expect(layoutScale()).toBe(1);
    });
});
