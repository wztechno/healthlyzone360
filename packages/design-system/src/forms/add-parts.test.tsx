import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { AddRow } from '../actions/add-row.tsx';
import { Badge } from '../content/badge.tsx';
import { renderWithI18n } from '../testing/render.tsx';
import { MultiSelect } from './multi-select.tsx';
import { QuantityInput } from './quantity-input.tsx';
import { Select } from './select.web.tsx';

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
