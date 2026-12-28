import { fireEvent, screen } from '@testing-library/react-native';

import { renderWithI18n } from '../testing/render.tsx';
import { StepNav } from './step-nav.tsx';

const ITEMS = [
    { value: 'details', label: 'Details' },
    { value: 'contacts', label: 'Named contacts' },
    { value: 'items', label: 'What you buy here' },
] as const;

describe('StepNav', () => {
    it('opens with Next alone, naming the step it goes to', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <StepNav testID="nav" items={ITEMS} value="details" onChange={onChange} />,
        );
        expect(screen.queryByTestId('nav-back')).toBeNull();
        expect(screen.getByTestId('nav-next')).toHaveTextContent(/Next: Named contacts/);
        fireEvent.press(screen.getByTestId('nav-next'));
        expect(onChange).toHaveBeenCalledWith('contacts');
    });

    it('goes back one step, and ends with Back alone', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <StepNav testID="nav" items={ITEMS} value="items" onChange={onChange} />,
        );
        expect(screen.queryByTestId('nav-next')).toBeNull();
        fireEvent.press(screen.getByTestId('nav-back'));
        expect(onChange).toHaveBeenCalledWith('contacts');
    });

    it('hands the press to the page when Next also saves', async () => {
        const onChange = jest.fn();
        const save = jest.fn();
        await renderWithI18n(
            <StepNav
                testID="nav"
                items={ITEMS}
                value="details"
                onChange={onChange}
                next={{ saves: true, onPress: save }}
            />,
        );
        expect(screen.getByTestId('nav-next')).toHaveTextContent(/Save and next: Named contacts/);
        fireEvent.press(screen.getByTestId('nav-next'));
        expect(save).toHaveBeenCalledTimes(1);
        expect(onChange).not.toHaveBeenCalled();
    });

    it('draws nothing for a form of one step', async () => {
        await renderWithI18n(
            <StepNav testID="nav" items={[ITEMS[0]]} value="details" onChange={() => undefined} />,
        );
        expect(screen.queryByTestId('nav')).toBeNull();
    });
});
