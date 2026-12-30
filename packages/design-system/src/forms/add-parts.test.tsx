import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { AddRow } from '../actions/add-row.tsx';
import { Badge } from '../content/badge.tsx';
import { renderWithI18n } from '../testing/render.tsx';
import { MultiSelect } from './multi-select.tsx';
import { PriceInput } from './price-input.tsx';
import { QuantityInput } from './quantity-input.tsx';
import { Select } from './select.web.tsx';
import { TextInputField } from './text-input.tsx';

const PLACES = [
    { value: 'home', label: 'Marketplace' },
    { value: 'business', label: 'Business (B2B)' },
    { value: 'counter', label: 'Counter', disabled: true },
];

describe('MultiSelect', () => {
    it('names what is ticked, and stays open while more are ticked', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <MultiSelect
                testID="sells"
                label="Sells in"
                options={PLACES}
                value={['business']}
                onChange={onChange}
            />,
        );
        expect(screen.getByTestId('sells-value')).toHaveTextContent('Business (B2B)');

        await fireEvent.press(screen.getByTestId('sells-trigger'));
        await fireEvent.press(screen.getByTestId('sells-option-home'));
        // In the options' own order, not the order they were pressed in.
        expect(onChange).toHaveBeenLastCalledWith(['home', 'business']);
        expect(screen.getByTestId('sells-option-business').props.accessibilityState.selected).toBe(
            true,
        );

        await fireEvent.press(screen.getByTestId('sells-option-business'));
        expect(onChange).toHaveBeenLastCalledWith([]);
    });

    it('does not tick a place it may not', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <MultiSelect
                testID="sells"
                label="Sells in"
                options={PLACES}
                value={[]}
                onChange={onChange}
            />,
        );
        await fireEvent.press(screen.getByTestId('sells-trigger'));
        await fireEvent.press(screen.getByTestId('sells-option-counter'));
        expect(onChange).not.toHaveBeenCalled();
    });
});

describe('MultiSelect trigger="pill"', () => {
    it('says how many are ticked, and filters a long list', async () => {
        const onChange = jest.fn();
        const parts = Array.from({ length: 10 }, (_, index) => ({
            value: `p${String(index)}`,
            label: index === 7 ? 'Cap 38 mm' : `Label ${String(index)}`,
        }));
        await renderWithI18n(
            <MultiSelect
                trigger="pill"
                testID="parts"
                label="Packaging"
                options={parts}
                value={['p1', 'p2']}
                onChange={onChange}
            />,
        );
        expect(screen.getByTestId('parts-count')).toHaveTextContent('2');

        await fireEvent.press(screen.getByTestId('parts-trigger'));
        await fireEvent.changeText(screen.getByTestId('parts-search-input'), 'cap');
        expect(screen.queryByTestId('parts-option-p1')).toBeNull();
        // What the filter hides stays ticked.
        await fireEvent.press(screen.getByTestId('parts-option-p7'));
        expect(onChange).toHaveBeenLastCalledWith(['p1', 'p2', 'p7']);
    });
});

describe('PriceInput', () => {
    it('names each side of its switch, and reports a turn', async () => {
        const onModeChange = jest.fn();
        await renderWithI18n(
            <PriceInput
                testID="price"
                label="Counter price"
                labelHidden
                mode="fixed"
                currencySign="$"
                value="4.50"
                onChangeText={jest.fn()}
                onModeChange={onModeChange}
            />,
        );
        // A glyph says neither "fixed" nor "margin": the name does, and on the web the hover.
        expect(screen.getByTestId('price-fixed').props.accessibilityLabel).toBe('Fixed price');
        expect(screen.getByTestId('price-margin').props.accessibilityLabel).toBe('Margin');
        expect(screen.getByTestId('price-fixed').props.accessibilityState.checked).toBe(true);

        await fireEvent.press(screen.getByTestId('price-fixed'));
        expect(onModeChange).not.toHaveBeenCalled();
        await fireEvent.press(screen.getByTestId('price-margin'));
        expect(onModeChange).toHaveBeenCalledWith('margin');
    });

    it('draws the unit alone when there is nothing to switch', async () => {
        await renderWithI18n(
            <PriceInput
                testID="price"
                label="Price"
                mode="fixed"
                currencySign="$"
                value=""
                onChangeText={jest.fn()}
            />,
        );
        expect(screen.queryByTestId('price-margin')).toBeNull();
        expect(screen.getByTestId('price-unit', { includeHiddenElements: true })).toHaveTextContent(
            '$',
        );
    });
});

describe('a figure begun at its decimal point', () => {
    it('is written with its zero once the field is left', async () => {
        const quantity = jest.fn();
        const price = jest.fn();
        const text = jest.fn();
        await renderWithI18n(
            <>
                <QuantityInput testID="qty" label="Fill" value=".5" onChangeText={quantity} />
                <PriceInput
                    testID="price"
                    label="Price"
                    mode="fixed"
                    currencySign="$"
                    value=".75"
                    onChangeText={price}
                />
                <TextInputField
                    testID="count"
                    label="Counted"
                    keyboardType="decimal-pad"
                    value=".25"
                    onChangeText={text}
                />
                <TextInputField
                    testID="note"
                    label="Note"
                    value=".5 less salt"
                    onChangeText={text}
                />
                <QuantityInput testID="whole" label="Yield" value="2" onChangeText={quantity} />
            </>,
        );
        await fireEvent(screen.getByTestId('qty-input'), 'blur');
        await fireEvent(screen.getByTestId('price-input'), 'blur');
        await fireEvent(screen.getByTestId('whole-input'), 'blur');
        await fireEvent(screen.getByTestId('count-input'), 'blur');
        // Words are left as typed.
        await fireEvent(screen.getByTestId('note-input'), 'blur');
        expect(quantity.mock.calls).toEqual([['0.5']]);
        expect(price.mock.calls).toEqual([['0.75']]);
        expect(text.mock.calls).toEqual([['0.25']]);
    });
});

describe('Select trigger="row"', () => {
    it('is an add row that opens its list, with each price at the end of its line', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <Select
                testID="add"
                trigger="row"
                label="Add an ingredient…"
                placeholder="Add an ingredient…"
                options={[{ value: 'milk', label: 'Milk', trailing: '$1.10 / L' }]}
                value={null}
                onChange={onChange}
            />,
        );
        await fireEvent.press(screen.getByTestId('add-trigger'));
        expect(screen.getByTestId('add-option-milk')).toHaveTextContent(/Milk.*\$1\.10 \/ L/);

        await fireEvent.press(screen.getByTestId('add-option-milk'));
        expect(onChange).toHaveBeenCalledWith('milk');
    });
});

describe('the small ones', () => {
    it('AddRow adds, and not while it is off', async () => {
        const onPress = jest.fn();
        const { rerender } = await renderWithI18n(
            <AddRow testID="step" label="Add a step" onPress={onPress} />,
        );
        await fireEvent.press(screen.getByRole('button', { name: 'Add a step' }));
        expect(onPress).toHaveBeenCalledTimes(1);

        await rerender(<AddRow testID="step" label="Add a step" onPress={onPress} disabled />);
        await fireEvent.press(screen.getByTestId('step'));
        expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('a mark reads its reason out with its label', async () => {
        await renderWithI18n(<Badge label="12%" tone="warning" hoverText="Was $21.43 last week" />);
        expect(screen.getByLabelText('12%. Was $21.43 last week')).toBeTruthy();
    });

    it('a quantity carries a mark beside its label', async () => {
        await renderWithI18n(
            <QuantityInput
                label="Waste"
                labelAside={<Text>Auto</Text>}
                value="5.72"
                onChangeText={jest.fn()}
            />,
        );
        expect(screen.getByText('Auto')).toBeTruthy();
    });
});
