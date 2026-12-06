import { fireEvent, screen } from '@testing-library/react-native';

import { BilingualField } from '../forms/bilingual-field.tsx';
import { AiMark } from '../status/ai-mark.tsx';
import { assertSubtreeIsLogical, renderWithI18n } from '../testing/render.tsx';
import { ASSIST_BAR_TONES, AssistBar } from './assist-bar.tsx';
import { BarcodeCard } from './barcode-card.tsx';
import { barcodeBars } from './barcode-glyph.tsx';
import { MatchCard } from './match-card.tsx';
import { ProductCard } from './product-card.tsx';
import { ResultRow } from './result-row.tsx';
import { Tag } from './tag.tsx';

describe('AssistBar', () => {
    it.each(ASSIST_BAR_TONES)('draws the %s tone as a status region', async (tone) => {
        await renderWithI18n(
            <AssistBar testID="bar" tone={tone} title="AI assistant" detail="Fills three fields" />,
        );

        // A live region: what the assistant is doing is announced as it changes.
        expect(screen.getByTestId('bar').props.role).toBe('status');
        expect(screen.getByTestId('bar-title')).toHaveTextContent('AI assistant');
        expect(screen.getByTestId('bar-detail')).toHaveTextContent('Fills three fields');
        assertSubtreeIsLogical(screen.getByTestId('bar'));
    });

    it('shows the working bar only while working', async () => {
        const view = await renderWithI18n(<AssistBar testID="bar" title="Filling" working />);
        expect(screen.getByTestId('bar-working')).toBeTruthy();

        await view.rerender(<AssistBar testID="bar" title="Done" />);
        expect(screen.queryByTestId('bar-working')).toBeNull();
    });

    it('presses a done chip and leaves a pending one inert', async () => {
        const open = jest.fn();
        await renderWithI18n(
            <AssistBar
                testID="bar"
                title="AI filled 2 fields"
                chips={[
                    { key: 'arabic', label: 'Arabic name', state: 'done', onPress: open },
                    { key: 'units', label: 'Units', state: 'pending', onPress: open },
                ]}
            />,
        );

        await fireEvent.press(screen.getByTestId('bar-chip-arabic'));
        expect(open).toHaveBeenCalledTimes(1);
        // Not a button while it is still being worked out.
        expect(screen.getAllByRole('button')).toHaveLength(1);
    });
});

describe('MatchCard', () => {
    it('names the pick, its source and what it brings', async () => {
        await renderWithI18n(
            <MatchCard testID="match" title="Chicken, breast, raw" detail="USDA 171077">
                <Tag label="Milk · Contains" tone="danger" />
            </MatchCard>,
        );

        expect(screen.getByTestId('match-title')).toHaveTextContent('Chicken, breast, raw');
        expect(screen.getByText('USDA 171077')).toBeTruthy();
        expect(screen.getByText('Milk · Contains')).toBeTruthy();
        assertSubtreeIsLogical(screen.getByTestId('match'));
    });
});

describe('ResultRow', () => {
    it('keeps the source under the name and the figure before the action', async () => {
        await renderWithI18n(
            <ResultRow
                testID="row"
                title="Chicken, broilers or fryers, breast, skinless, boneless, meat only, raw"
                detail="USDA 171077 · Foundation"
                metric="120 kcal"
                tags={<Tag label="Missing fibre" tone="warning" />}
                action={<Tag label="Use this" />}
            />,
        );

        // The whole name: a results row wraps it rather than cutting it short.
        expect(screen.getByTestId('row-title').props.numberOfLines).toBeUndefined();
        expect(screen.getByTestId('row-detail')).toHaveTextContent('USDA 171077 · Foundation');
        expect(screen.getByTestId('row-metric')).toHaveTextContent('120 kcal');
        expect(screen.getByText('Missing fibre')).toBeTruthy();
        expect(screen.getByText('Use this')).toBeTruthy();
        assertSubtreeIsLogical(screen.getByTestId('row'));
    });

    it('leaves out what it is not given', async () => {
        await renderWithI18n(<ResultRow testID="row" title="Milk chocolate couverture" />);

        expect(screen.queryByTestId('row-detail')).toBeNull();
        expect(screen.queryByTestId('row-metric')).toBeNull();
    });
});

describe('AiMark', () => {
    it('says in words that the assistant filled the field', async () => {
        await renderWithI18n(<AiMark testID="mark" />);

        expect(screen.getByLabelText('Filled by AI')).toBeTruthy();
        expect(screen.getByTestId('mark')).toHaveTextContent(/AI$/);
    });

    it('rides on the Arabic half of a bilingual field', async () => {
        await renderWithI18n(
            <BilingualField
                testID="name"
                layout="row"
                fieldLabel="Item"
                value={{ en: 'Chicken', ar: 'دجاج' }}
                onChange={() => undefined}
                arabicAside={<AiMark testID="name-ai" />}
            />,
        );

        expect(screen.getByTestId('name-ai')).toBeTruthy();
    });
});

describe('ProductCard', () => {
    it('groups what the product declares, with counts', async () => {
        await renderWithI18n(
            <ProductCard
                testID="product"
                code="7622210449283"
                title="Milk chocolate bar 100 g"
                detail="Cacao House · Open Food Facts"
                groups={[
                    {
                        key: 'contains',
                        label: 'Contains',
                        tone: 'danger',
                        items: ['Milk', 'Soybeans'],
                    },
                    { key: 'may', label: 'May contain', tone: 'warning', items: ['Tree nuts'] },
                    {
                        key: 'not-listed',
                        label: 'Not listed',
                        tone: 'neutral',
                        items: ['Eggs', 'Fish'],
                        display: 'text',
                    },
                ]}
                footnote="Matched from the name"
            />,
        );

        expect(screen.getByTestId('product-title')).toHaveTextContent('Milk chocolate bar 100 g');
        expect(screen.getByTestId('product-group-contains-count')).toHaveTextContent('2');
        expect(screen.getByText('Eggs, Fish')).toBeTruthy();
        expect(screen.getByTestId('product-footnote')).toHaveTextContent('Matched from the name');
        assertSubtreeIsLogical(screen.getByTestId('product'));
    });
});

describe('BarcodeCard', () => {
    it('says what one scan counts', async () => {
        await renderWithI18n(
            <BarcodeCard
                testID="code"
                code="5449000000996"
                kind="Supplier pack"
                symbology="EAN-13"
                scanLabel="One scan ="
                scanValue="2 kg"
            />,
        );

        expect(screen.getByText('Supplier pack')).toBeTruthy();
        expect(screen.getByTestId('code-scan')).toHaveTextContent('One scan = 2 kg');
        assertSubtreeIsLogical(screen.getByTestId('code'));
    });

    it('draws a code not made yet as a note', async () => {
        await renderWithI18n(
            <BarcodeCard
                testID="code"
                code={null}
                placeholder="Made on save"
                kind="Kitchen label"
                kindTone="kitchen"
                note="The number is made when you save"
            />,
        );

        expect(screen.getByText('Made on save')).toBeTruthy();
        expect(screen.getByText('The number is made when you save')).toBeTruthy();
        expect(screen.queryByTestId('code-scan')).toBeNull();
    });

    it('draws one more bar group per digit', () => {
        expect(barcodeBars('12').length).toBe(barcodeBars('1').length + 4 + 5);
    });
});
