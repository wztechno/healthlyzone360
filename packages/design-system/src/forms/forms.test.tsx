import { fireEvent, screen } from '@testing-library/react-native';
import { Platform, Text as RNText, StyleSheet } from 'react-native';

import { Text } from '../primitives/text.tsx';
import { assertSubtreeIsLogical, renderWithI18n, withI18n } from '../testing/render.tsx';
import { Checkbox } from './checkbox.tsx';
import { FileUploadField } from './file-upload-field.tsx';
import {
    daysInMonth,
    isIsoDate,
    isoFromParts,
    monthNames,
    partsFromIso,
    yearRange,
} from './date-field-shared.ts';
import { DateField } from './date-field.native.tsx';
import { DateField as WebDateField } from './date-field.web.tsx';
import { SliderField } from './slider-field.native.tsx';
import { SliderField as WebSliderField } from './slider-field.web.tsx';
import { FormField, NUMBER_FIELD_MAX_WIDTH, NUMBER_MAX_LENGTH } from './form-field.tsx';
import { FormIssueBanner } from './form-issue-banner.tsx';
import { FormIssueScope } from './form-issue-scope.tsx';
import { NumberStepper, clampToStep } from './number-stepper.tsx';
import { PasswordInput } from './password-input.tsx';
import { QuantityInput } from './quantity-input.tsx';
import { RangeFilter, isInvertedRange } from './range-filter.tsx';
import { Select } from './select.native.tsx';
import { TextInputField, inputFrameClassName } from './text-input.tsx';

describe('FormField', () => {
    it('links label, hint and error to the control with one describedby chain', async () => {
        await renderWithI18n(
            <FormField
                testID="field"
                id="email"
                label="Email address"
                hint="We only use this to sign you in."
                error="Enter a valid email address."
                required
            >
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );

        const control = screen.getByTestId('control');
        expect(control.props.nativeID).toBe('email');
        expect(control.props['aria-labelledby']).toBe('email-label');
        expect(control.props['aria-describedby']).toBe('email-hint email-error');
        expect(control.props['aria-invalid']).toBe(true);
        expect(control.props['aria-required']).toBe(true);
    });

    it('carries the same description as a native hint, so neither platform loses it', async () => {
        await renderWithI18n(
            <FormField testID="field" id="name" label="Full name" hint="As it appears on your ID.">
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        expect(screen.getByTestId('control').props.accessibilityHint).toBe(
            'As it appears on your ID.',
        );
    });

    it('draws the hint as an info tip beside the label, never as a line above the control', async () => {
        await renderWithI18n(
            <FormField testID="field" id="name" label="Full name" hint="As it appears on your ID.">
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        // The tip is on the label's row and named for the field; the sentence itself is the
        // unseen text the control is described by, so the field is no taller than one without.
        expect(screen.getByTestId('field-info-trigger')).toHaveAccessibleName('About Full name');
        expect(screen.getByTestId('field-hint', { includeHiddenElements: true })).toHaveTextContent(
            'As it appears on your ID.',
        );
    });

    it('prefers the error over the hint for the native announcement', async () => {
        await renderWithI18n(
            <FormField testID="field" id="name" label="Full name" hint="A hint." error="A problem.">
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        expect(screen.getByTestId('control').props.accessibilityHint).toBe('A problem.');
    });

    it('omits describedby entirely when there is nothing to describe', async () => {
        await renderWithI18n(
            <FormField testID="field" id="plain" label="Plain">
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        const control = screen.getByTestId('control');
        expect(control.props['aria-describedby']).toBeUndefined();
        expect(control.props['aria-invalid']).toBe(false);
    });

    it('announces the error as a live alert, not as silent red text', async () => {
        await renderWithI18n(
            <FormField testID="field" id="email" label="Email" error="Required.">
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        const error = screen.getByTestId('field-error');
        expect(error.props.accessibilityRole).toBe('alert');
        expect(error).toHaveTextContent('Required.');
    });

    it('marks required fields for sighted users as well as assistive technology', async () => {
        await renderWithI18n(
            <FormField testID="field" id="email" label="Email" required>
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        expect(screen.getByTestId('field-label')).toHaveTextContent('Email *');
        expect(screen.getByTestId('control').props.accessibilityLabel).toBe('Email *');
    });

    it('generates a stable id when none is supplied', async () => {
        await renderWithI18n(
            <FormField testID="field" label="Email" hint="hint">
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        const control = screen.getByTestId('control');
        expect(control.props.nativeID).toMatch(/^field-/);
        expect(control.props['aria-describedby']).toBe(`${control.props.nativeID}-hint`);
    });

    it('uses no physical direction utility anywhere in its tree', async () => {
        await renderWithI18n(
            <FormField testID="field" label="Email" hint="hint" error="error" required>
                {(control) => <Text testID="control" {...control} />}
            </FormField>,
        );
        assertSubtreeIsLogical(screen.getByTestId('field'));
    });
});

describe('FormField — warning', () => {
    it('states a caution without marking the control invalid', async () => {
        await renderWithI18n(
            <TextInputField testID="waste" label="Waste" value="12" warning="Above 10%" />,
        );

        expect(screen.getByTestId('waste-warning')).toHaveTextContent('Above 10%');
        // A caution is news, not an interruption, and the value it describes is legal.
        expect(screen.getByTestId('waste-warning').props.role).toBe('status');
        expect(screen.getByTestId('waste-input').props['aria-invalid']).toBe(false);
    });

    it('yields to an error on the same field, which states one problem at a time', async () => {
        await renderWithI18n(
            <TextInputField
                testID="waste"
                label="Waste"
                value="x"
                error="Enter a number"
                warning="Above 10%"
            />,
        );

        expect(screen.getByTestId('waste-error')).toBeTruthy();
        expect(screen.queryByTestId('waste-warning')).toBeNull();
    });

    it('gives the frame the warning border, and the invalid border still wins', () => {
        const base = { focused: false, disabled: false } as const;
        expect(inputFrameClassName({ ...base, invalid: false, caution: true })).toContain(
            'border-warning-border',
        );
        expect(inputFrameClassName({ ...base, invalid: true, caution: true })).toContain(
            'border-danger-border',
        );
        expect(inputFrameClassName({ ...base, invalid: true, caution: true })).not.toContain(
            'border-warning-border',
        );
    });
});

describe('FormIssueBanner', () => {
    it('names each field and takes the reader to it', async () => {
        const toName = jest.fn();
        await renderWithI18n(
            <FormIssueBanner
                testID="issues"
                tone="danger"
                summary="2 required"
                items={[
                    { key: 'name', label: 'Designation (EN)', onPress: toName },
                    { key: 'category', label: 'Category', onPress: jest.fn() },
                ]}
            />,
        );

        // The one that blocks is an alert: it appears because a save was refused.
        expect(screen.getByTestId('issues').props.role).toBe('alert');
        expect(screen.getByTestId('issues-summary')).toHaveTextContent('2 required');
        expect(screen.getByTestId('issues-name').props.accessibilityLabel).toBe('Designation (EN)');

        fireEvent.press(screen.getByTestId('issues-name'));
        expect(toName).toHaveBeenCalledTimes(1);
        assertSubtreeIsLogical(screen.getByTestId('issues'));
    });

    it('waits its turn when it only warns', async () => {
        await renderWithI18n(
            <FormIssueBanner testID="issues" tone="warning" summary="1 at zero" items={[]} />,
        );

        expect(screen.getByTestId('issues').props.role).toBe('status');
    });

    it('is a soft strip — the tone’s fill, no border', async () => {
        await renderWithI18n(
            <FormIssueBanner testID="issues" tone="danger" summary="1 required" items={[]} />,
        );

        const classes: string = screen.getByTestId('issues').props.className;
        expect(classes).toContain('bg-danger-subtle');
        expect(classes).not.toMatch(/(^|\s)border(\s|$)/);
    });

    it('takes the full width, so it never shares a line with a button or another strip', async () => {
        await renderWithI18n(
            <FormIssueBanner testID="issues" tone="danger" summary="1 required" items={[]} />,
        );

        const classes: string[] = screen.getByTestId('issues').props.className.split(' ');
        expect(classes).toContain('w-full');
        expect(classes).not.toContain('self-start');
        expect(classes).toContain('min-h-8');
    });
});

describe('FormIssueScope', () => {
    const priceField = (
        <TextInputField testID="price" id="price" label="Unit price" error="Required" />
    );
    const banner = (fieldId: string | undefined) => (
        <FormIssueBanner
            testID="issues"
            tone="danger"
            summary="1 required"
            items={[{ key: 'price', label: 'Unit price', fieldId, onPress: jest.fn() }]}
        />
    );

    /** The field's message as the reader sees it: drawn, and announced. */
    function expectShown(testID: string, text: string) {
        const message = screen.getByTestId(testID);
        expect(message).toHaveTextContent(text);
        expect(message.props.className).not.toContain('opacity-0');
        expect(message.props.className).not.toContain('absolute');
        expect(message.props.accessibilityRole).toBe('alert');
    }

    it('leaves the message under a field even when a banner chip names it', async () => {
        await renderWithI18n(
            <FormIssueScope>
                {banner('price')}
                {priceField}
            </FormIssueScope>,
        );

        // The banner counts and points; the field still says what is wrong with it.
        expect(screen.getByTestId('issues-price')).toBeTruthy();
        expectShown('price-error', 'Required');
        expect(screen.getByTestId('price-error').props.nativeID).toBe('price-error');
        expect(screen.getByTestId('price-input').props['aria-describedby']).toBe('price-error');
        expect(screen.getByTestId('price-input').props['aria-invalid']).toBe(true);
    });

    it('leaves a field no chip names saying what is wrong with it', async () => {
        await renderWithI18n(
            <FormIssueScope>
                {banner(undefined)}
                {priceField}
            </FormIssueScope>,
        );

        expectShown('price-error', 'Required');
    });

    it('shows a named field’s warning too', async () => {
        await renderWithI18n(
            <FormIssueScope>
                <FormIssueBanner
                    testID="cautions"
                    tone="warning"
                    summary="1 warning"
                    items={[{ key: 'waste', label: 'Waste', fieldId: 'waste', onPress: jest.fn() }]}
                />
                <TextInputField testID="waste" id="waste" label="Waste" warning="Above 10%" />
            </FormIssueScope>,
        );

        const message = screen.getByTestId('waste-warning');
        expect(message).toHaveTextContent('Above 10%');
        expect(message.props.className).not.toContain('opacity-0');
        expect(message.props.role).toBe('status');
    });

    it('changes nothing outside a scope, nor when the banner goes', async () => {
        const view = await renderWithI18n(
            <>
                {banner('price')}
                {priceField}
            </>,
        );
        expectShown('price-error', 'Required');

        await view.rerender(withI18n(<FormIssueScope>{priceField}</FormIssueScope>));
        expectShown('price-error', 'Required');
    });
});

describe('TextInputField', () => {
    it('reports changes and stays logically aligned', async () => {
        const onChangeText = jest.fn();
        await renderWithI18n(
            <TextInputField
                testID="email"
                id="email"
                label="Email address"
                onChangeText={onChangeText}
            />,
        );

        const input = screen.getByTestId('email-input');
        await fireEvent.changeText(input, 'layla@example.com');
        expect(onChangeText).toHaveBeenCalledWith('layla@example.com');
        // React Native's logical alignment: follows the writing direction rather than a side.
        expect(input.props.style).toMatchObject({ textAlign: 'auto' });
    });

    it('marks itself invalid and describes the error', async () => {
        await renderWithI18n(
            <TextInputField testID="email" id="email" label="Email" error="Required." />,
        );
        const input = screen.getByTestId('email-input');
        expect(input.props['aria-invalid']).toBe(true);
        expect(input.props['aria-describedby']).toBe('email-error');
    });

    it('is not editable when disabled', async () => {
        await renderWithI18n(<TextInputField testID="email" label="Email" disabled />);
        expect(screen.getByTestId('email-input').props.editable).toBe(false);
    });

    /*
     * A disabled field's *value* still has to be readable.
     *
     * This is the one that bit: the disabled frame carried `opacity-60`, which dimmed the value
     * along with the chrome and put the text at 3.97:1 against its own background — under the 4.5
     * floor, on a field somebody opened the record to read. React Native Web renders a disabled
     * `TextInput` as `readonly` rather than `disabled`, so the contrast exemption for inactive
     * controls never applied to it either.
     *
     * Asserted on the class string because that is what NativeWind compiles: Metro's CSS pipeline
     * does not run under Jest, so the utilities arrive at the node untouched and are the honest
     * thing to check. The token pairs are covered separately in `colour.test.ts` — and passed
     * throughout, which is exactly why a token test could not have caught this.
     */
    it('signals disabled with tokens rather than by dimming the value', async () => {
        await renderWithI18n(<TextInputField testID="email" label="Email" disabled />);

        const frame = inputFrameClassName({ invalid: false, focused: false, disabled: true });
        expect(frame).toContain('bg-surface-sunken');
        expect(frame).not.toMatch(/\bopacity-/);
    });

    it('renders Arabic labels without a physical utility', async () => {
        await renderWithI18n(
            <TextInputField testID="email" id="email" label="البريد الإلكتروني" />,
            'ar',
        );
        expect(screen.getByTestId('email-label')).toHaveTextContent('البريد الإلكتروني');
        assertSubtreeIsLogical(screen.getByTestId('email'));
    });
});

describe('PasswordInput', () => {
    it('masks the value and offers a reveal toggle named for its action', async () => {
        await renderWithI18n(<PasswordInput testID="password" id="password" label="Password" />);

        expect(screen.getByTestId('password-input').props.secureTextEntry).toBe(true);
        expect(screen.getByTestId('password-reveal').props.accessibilityLabel).toBe(
            'Show password',
        );
    });

    it('unmasks and renames the toggle when revealed', async () => {
        await renderWithI18n(<PasswordInput testID="password" id="password" label="Password" />);

        await fireEvent.press(screen.getByTestId('password-reveal'));

        expect(screen.getByTestId('password-input').props.secureTextEntry).toBe(false);
        expect(screen.getByTestId('password-reveal').props.accessibilityLabel).toBe(
            'Hide password',
        );
    });

    it('can be built without the toggle for shared-screen step-up prompts', async () => {
        await renderWithI18n(
            <PasswordInput testID="password" id="password" label="Password" revealable={false} />,
        );
        expect(screen.queryByTestId('password-reveal')).toBeNull();
    });

    it('names the toggle in Arabic', async () => {
        await renderWithI18n(
            <PasswordInput testID="password" id="password" label="كلمة المرور" />,
            'ar',
        );
        expect(screen.getByTestId('password-reveal').props.accessibilityLabel).toBe(
            'إظهار كلمة المرور',
        );
    });
});

describe('Checkbox', () => {
    it('exposes a checkbox role with its checked state', async () => {
        await renderWithI18n(
            <Checkbox
                testID="terms"
                id="terms"
                checked={false}
                onChange={jest.fn()}
                label="I accept the terms of service"
                required
            />,
        );
        const control = screen.getByTestId('terms-control');

        expect(control.props.accessibilityRole).toBe('checkbox');
        expect(control.props.accessibilityState).toMatchObject({ checked: false });
        expect(control.props.accessibilityLabel).toBe('I accept the terms of service');
    });

    it('toggles to the opposite value when pressed', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <Checkbox testID="terms" checked={false} onChange={onChange} label="Accept" />,
        );
        await fireEvent.press(screen.getByTestId('terms-control'));
        expect(onChange).toHaveBeenCalledWith(true);
    });

    it('does not toggle when disabled', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <Checkbox testID="terms" checked={false} onChange={onChange} label="Accept" disabled />,
        );
        await fireEvent.press(screen.getByTestId('terms-control'));
        expect(onChange).not.toHaveBeenCalled();
    });

    it('shows a check mark only when checked', async () => {
        await renderWithI18n(
            <Checkbox testID="terms" checked onChange={jest.fn()} label="Accept" />,
        );
        expect(screen.getByTestId('terms-box')).toHaveTextContent('✓');
    });

    it('surfaces its error as an alert and describes the control with it', async () => {
        await renderWithI18n(
            <Checkbox
                testID="terms"
                id="terms"
                checked={false}
                onChange={jest.fn()}
                label="Accept"
                error="You must accept the terms of service to continue."
            />,
        );
        expect(screen.getByTestId('terms-error').props.accessibilityRole).toBe('alert');
        expect(screen.getByTestId('terms-control').props['aria-describedby']).toBe('terms-error');
    });
});

describe('Select', () => {
    const options = [
        { value: 'cedar', label: 'Cedar Clinic' },
        { value: 'verdant', label: 'Verdant Kitchen', description: 'Al Quoz' },
        { value: 'closed', label: 'Closed organisation', disabled: true },
    ];

    it('presents the placeholder until something is chosen', async () => {
        await renderWithI18n(
            <Select
                testID="org"
                id="org"
                label="Organisation"
                options={options}
                value={null}
                onChange={jest.fn()}
            />,
        );
        expect(screen.getByTestId('org-value')).toHaveTextContent('Choose an option');
    });

    it('is a collapsed button that names its current value', async () => {
        await renderWithI18n(
            <Select
                testID="org"
                id="org"
                label="Organisation"
                options={options}
                value="cedar"
                onChange={jest.fn()}
            />,
        );
        const trigger = screen.getByTestId('org-trigger');

        expect(trigger.props.accessibilityRole).toBe('button');
        expect(trigger.props.accessibilityLabel).toBe('Organisation: Cedar Clinic');
        expect(trigger.props.accessibilityState).toMatchObject({ expanded: false });
    });

    it('opens a labelled dialog of radio options', async () => {
        await renderWithI18n(
            <Select
                testID="org"
                id="org"
                label="Organisation"
                options={options}
                value={null}
                onChange={jest.fn()}
            />,
        );

        await fireEvent.press(screen.getByTestId('org-trigger'));

        const list = screen.getByTestId('org-list');
        expect(list.props['aria-modal']).toBe(true);
        expect(list.props['aria-labelledby']).toBe('org-dialog-title');

        const option = screen.getByTestId('org-option-cedar');
        expect(option.props.accessibilityRole).toBe('radio');
        expect(option.props.accessibilityState).toMatchObject({ checked: false });
    });

    it('reports the chosen value and closes', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <Select
                testID="org"
                id="org"
                label="Organisation"
                options={options}
                value={null}
                onChange={onChange}
            />,
        );

        await fireEvent.press(screen.getByTestId('org-trigger'));
        await fireEvent.press(screen.getByTestId('org-option-verdant'));

        expect(onChange).toHaveBeenCalledWith('verdant');
        expect(screen.getByTestId('org-trigger').props.accessibilityState).toMatchObject({
            expanded: false,
        });
    });

    it('marks the selected option checked', async () => {
        await renderWithI18n(
            <Select
                testID="org"
                id="org"
                label="Organisation"
                options={options}
                value="verdant"
                onChange={jest.fn()}
            />,
        );
        await fireEvent.press(screen.getByTestId('org-trigger'));
        expect(screen.getByTestId('org-option-verdant').props.accessibilityState).toMatchObject({
            checked: true,
        });
    });

    it('does not choose a disabled option', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <Select
                testID="org"
                id="org"
                label="Organisation"
                options={options}
                value={null}
                onChange={onChange}
            />,
        );
        await fireEvent.press(screen.getByTestId('org-trigger'));
        await fireEvent.press(screen.getByTestId('org-option-closed'));
        expect(onChange).not.toHaveBeenCalled();
    });

    it('uses no physical direction utility anywhere in its tree', async () => {
        await renderWithI18n(
            <Select
                testID="org"
                id="org"
                label="المؤسسة"
                options={options}
                value="cedar"
                onChange={jest.fn()}
            />,
            'ar',
        );
        assertSubtreeIsLogical(screen.getByTestId('org'));
    });

    describe('searchable', () => {
        /** The prop is additive: without it the dialog is exactly the dialog it always was. */
        it('adds nothing at all unless asked for', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));

            expect(screen.queryByTestId('org-search')).toBeNull();
            expect(screen.queryByTestId('org-search-status')).toBeNull();
            expect(screen.queryByTestId('org-no-results')).toBeNull();
        });

        it('keeps the radio group rather than becoming a combobox', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));

            expect(screen.getByTestId('org-option-cedar').props.accessibilityRole).toBe('radio');
            // A real `<label for>` on the web, which is what axe resolves the name from.
            expect(screen.getByTestId('org-search-label')).toHaveTextContent('Filter the options');
        });

        it('narrows the list to a case-insensitive match on the label', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));
            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'VERD');

            expect(screen.getByTestId('org-option-verdant')).toBeTruthy();
            expect(screen.queryByTestId('org-option-cedar')).toBeNull();
            expect(screen.queryByTestId('org-no-results')).toBeNull();
        });

        it('matches the description as well, because that is text the reader can see', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));
            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'quoz');

            expect(screen.getByTestId('org-option-verdant')).toBeTruthy();
            expect(screen.queryByTestId('org-option-closed')).toBeNull();
        });

        it('matches keywords it never draws, so a code can be typed without being shown', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={[
                        { value: 'cedar', label: 'Cedar Clinic', keywords: 'ORG-0042' },
                        { value: 'verdant', label: 'Verdant Kitchen' },
                    ]}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));
            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'org-0042');

            expect(screen.getByTestId('org-option-cedar')).toBeTruthy();
            expect(screen.queryByTestId('org-option-verdant')).toBeNull();
            expect(screen.queryByText('ORG-0042')).toBeNull();
        });

        /** A list that silently shrinks is a list a screen reader user never learns about. */
        it('announces the remaining count in a polite live region', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));

            // Mounted *before* anything changes, which is the only way a live region announces.
            const status = screen.getByTestId('org-search-status');
            expect(status.props['aria-live']).toBe('polite');
            expect(status.props.role).toBe('status');

            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'cl');
            expect(screen.getByTestId('org-search-status')).toHaveTextContent('2 matching options');

            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'cedar');
            expect(screen.getByTestId('org-search-status')).toHaveTextContent('1 matching option');
        });

        it('shows a translated line instead of an empty box when nothing matches', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));
            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'zzzz');

            expect(screen.queryByTestId('org-option-cedar')).toBeNull();
            expect(screen.getByTestId('org-no-results')).toHaveTextContent(
                'No option matches your search.',
            );
            expect(screen.getByTestId('org-search-status')).toHaveTextContent(
                'No option matches your search.',
            );
        });

        it('reopens unfiltered, so a stale search cannot hide an option', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );

            await fireEvent.press(screen.getByTestId('org-trigger'));
            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'verdant');
            expect(screen.queryByTestId('org-option-cedar')).toBeNull();

            await fireEvent.press(screen.getByTestId('org-close'));
            await fireEvent.press(screen.getByTestId('org-trigger'));

            expect(screen.getByTestId('org-search-input').props.value).toBe('');
            expect(screen.getByTestId('org-option-cedar')).toBeTruthy();
        });

        it('still reports the chosen value from a filtered list', async () => {
            const onChange = jest.fn();
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={onChange}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));
            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'verd');
            await fireEvent.press(screen.getByTestId('org-option-verdant'));

            expect(onChange).toHaveBeenCalledWith('verdant');
        });

        it('translates the filter and its empty result', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="المؤسسة"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
                'ar',
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));
            expect(screen.getByTestId('org-search-label')).toHaveTextContent('تصفية الخيارات');

            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'zzzz');
            expect(screen.getByTestId('org-no-results')).toHaveTextContent(
                'لا يوجد خيار يطابق بحثك.',
            );
            assertSubtreeIsLogical(screen.getByTestId('org-list'));
        });

        it('offers its no-results action only when the typed search empties the list', async () => {
            const action = jest.fn((typed: string) => (
                <RNText testID="org-add">{`Add ${typed}`}</RNText>
            ));
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                    noResultsAction={action}
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));
            expect(screen.queryByTestId('org-add')).toBeNull();

            await fireEvent.changeText(screen.getByTestId('org-search-input'), 'verd');
            expect(screen.queryByTestId('org-add')).toBeNull();

            await fireEvent.changeText(screen.getByTestId('org-search-input'), '  zzzz ');
            expect(screen.getByTestId('org-add')).toHaveTextContent('Add zzzz');
        });
    });

    describe('sections', () => {
        const grouped = [
            { value: 'rice', label: 'Rice', section: 'Raw materials' },
            { value: 'oil', label: 'Olive oil', section: 'Raw materials' },
            { value: 'pesto', label: 'Pesto', section: 'Preparations' },
        ];

        it('draws a heading over each run of options that shares a section', async () => {
            await renderWithI18n(
                <Select
                    testID="line"
                    id="line"
                    label="Ingredient"
                    options={grouped}
                    value={null}
                    onChange={jest.fn()}
                />,
            );
            await fireEvent.press(screen.getByTestId('line-trigger'));

            expect(screen.getByTestId('line-section-0')).toHaveTextContent('Raw materials');
            expect(screen.getByTestId('line-section-1')).toHaveTextContent('Preparations');
            expect(screen.queryByTestId('line-section-2')).toBeNull();
            // A heading is not an option.
            expect(screen.getByTestId('line-section-0').props.accessibilityRole).toBe('header');
            expect(screen.getByTestId('line-option-pesto').props.accessibilityRole).toBe('radio');
        });

        it('draws no heading for options without a section', async () => {
            await renderWithI18n(
                <Select
                    testID="org"
                    id="org"
                    label="Organisation"
                    options={options}
                    value={null}
                    onChange={jest.fn()}
                />,
            );
            await fireEvent.press(screen.getByTestId('org-trigger'));

            expect(screen.queryByTestId('org-section-0')).toBeNull();
            expect(screen.getByTestId('org-option-cedar')).toBeTruthy();
            expect(screen.getByTestId('org-option-verdant')).toBeTruthy();
        });

        it('searches across sections and drops a heading whose options are all filtered out', async () => {
            const onChange = jest.fn();
            await renderWithI18n(
                <Select
                    testID="line"
                    id="line"
                    label="Ingredient"
                    options={grouped}
                    value={null}
                    onChange={onChange}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('line-trigger'));
            await fireEvent.changeText(screen.getByTestId('line-search-input'), 'pes');

            expect(screen.getByTestId('line-option-pesto')).toBeTruthy();
            expect(screen.queryByTestId('line-option-rice')).toBeNull();
            expect(screen.getByTestId('line-section-0')).toHaveTextContent('Preparations');
            expect(screen.queryByText('Raw materials')).toBeNull();
            expect(screen.getByTestId('line-search-status')).toHaveTextContent('1 matching option');

            await fireEvent.press(screen.getByTestId('line-option-pesto'));
            expect(onChange).toHaveBeenCalledWith('pesto');
        });

        it('does not match a heading as if it were an option’s text', async () => {
            await renderWithI18n(
                <Select
                    testID="line"
                    id="line"
                    label="Ingredient"
                    options={grouped}
                    value={null}
                    onChange={jest.fn()}
                    searchable
                />,
            );
            await fireEvent.press(screen.getByTestId('line-trigger'));
            await fireEvent.changeText(screen.getByTestId('line-search-input'), 'preparations');

            expect(screen.queryByTestId('line-option-pesto')).toBeNull();
        });
    });
});

describe('clampToStep', () => {
    it('snaps to the nearest step measured from the lower bound', () => {
        expect(clampToStep(37, { min: 0, max: 100, step: 5 })).toBe(35);
        expect(clampToStep(38, { min: 0, max: 100, step: 5 })).toBe(40);
        expect(clampToStep(37, { min: 1, max: 100, step: 5 })).toBe(36);
    });

    it('clamps to the bounds after snapping', () => {
        expect(clampToStep(-40, { min: 0, max: 100, step: 5 })).toBe(0);
        expect(clampToStep(400, { min: 0, max: 100, step: 5 })).toBe(100);
    });

    it('keeps a fractional step free of floating-point dust', () => {
        expect(clampToStep(0.30000000000000004, { min: 0, step: 0.1 })).toBe(0.3);
    });
});

describe('NumberStepper', () => {
    it('announces itself as a spinbutton carrying its own bounds', async () => {
        await renderWithI18n(
            <NumberStepper
                testID="portion"
                id="portion"
                label="Portion size"
                value={2}
                min={1}
                max={6}
                onChange={jest.fn()}
            />,
        );

        const input = screen.getByTestId('portion-input');
        expect(input.props.role).toBe('spinbutton');
        expect(input.props.accessibilityValue).toMatchObject({ now: 2, min: 1, max: 6 });
    });

    it('increments and decrements by the step', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <NumberStepper
                testID="calories"
                id="calories"
                label="Calories"
                value={500}
                step={50}
                onChange={onChange}
            />,
        );

        await fireEvent.press(screen.getByTestId('calories-increment'));
        expect(onChange).toHaveBeenLastCalledWith(550);

        await fireEvent.press(screen.getByTestId('calories-decrement'));
        expect(onChange).toHaveBeenLastCalledWith(450);
    });

    /** Both buttons are 44 dp, which is the reason this replaced a drag rail. */
    it('gives both controls a 44 dp target and a translated name', async () => {
        await renderWithI18n(
            <NumberStepper
                testID="portion"
                id="portion"
                label="Portion size"
                value={2}
                onChange={jest.fn()}
            />,
        );

        const increment = screen.getByTestId('portion-increment');
        expect(increment.props.className).toContain('min-h-touch');
        expect(increment.props.className).toContain('min-w-touch');
        expect(increment.props.accessibilityLabel).toBe('Increase Portion size');
        expect(screen.getByTestId('portion-decrement').props.accessibilityLabel).toBe(
            'Decrease Portion size',
        );
    });

    it('disables the control that would leave the range', async () => {
        await renderWithI18n(
            <NumberStepper
                testID="portion"
                id="portion"
                label="Portion size"
                value={1}
                min={1}
                max={6}
                onChange={jest.fn()}
            />,
        );

        expect(screen.getByTestId('portion-decrement').props.accessibilityState).toMatchObject({
            disabled: true,
        });
        expect(screen.getByTestId('portion-increment').props.accessibilityState).toMatchObject({
            disabled: false,
        });
    });

    it('accepts a typed number and reports an emptied field as unanswered', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <NumberStepper
                testID="calories"
                id="calories"
                label="Calories"
                value={500}
                onChange={onChange}
            />,
        );

        await fireEvent.changeText(screen.getByTestId('calories-input'), '640');
        expect(onChange).toHaveBeenLastCalledWith(640);

        await fireEvent.changeText(screen.getByTestId('calories-input'), '');
        expect(onChange).toHaveBeenLastCalledWith(null);
    });

    it('snaps a typed value back into the range when the field is left', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <NumberStepper
                testID="calories"
                id="calories"
                label="Calories"
                value={9999}
                min={200}
                max={1200}
                step={50}
                onChange={onChange}
            />,
        );

        await fireEvent(screen.getByTestId('calories-input'), 'blur');
        expect(onChange).toHaveBeenLastCalledWith(1200);
    });

    it('is keyboard-operable with the arrow keys on the web', async () => {
        jest.replaceProperty(Platform, 'OS', 'web');
        const onChange = jest.fn();
        await renderWithI18n(
            <NumberStepper
                testID="calories"
                id="calories"
                label="Calories"
                value={500}
                step={50}
                onChange={onChange}
            />,
        );

        const handler = screen.getByTestId('calories-input').props.onKeyDown as (event: {
            key: string;
            preventDefault: () => void;
        }) => void;
        handler({ key: 'ArrowUp', preventDefault: () => undefined });
        expect(onChange).toHaveBeenLastCalledWith(550);

        handler({ key: 'ArrowDown', preventDefault: () => undefined });
        expect(onChange).toHaveBeenLastCalledWith(450);
    });

    it('shows its unit without announcing it twice', async () => {
        await renderWithI18n(
            <NumberStepper
                testID="protein"
                id="protein"
                label="Protein"
                value={30}
                unit="g"
                onChange={jest.fn()}
            />,
        );

        expect(screen.getByTestId('protein-unit')).toHaveTextContent('g');
        expect(screen.getByTestId('protein-unit').props['aria-hidden']).toBe(true);
    });

    it('uses no physical direction utility anywhere in its tree', async () => {
        await renderWithI18n(
            <NumberStepper
                testID="portion"
                id="portion"
                label="حجم الحصة"
                value={2}
                onChange={jest.fn()}
            />,
            'ar',
        );
        assertSubtreeIsLogical(screen.getByTestId('portion'));
    });
});

describe('RangeFilter', () => {
    it('is a labelled group of two numeric fields, not a drag rail', async () => {
        await renderWithI18n(
            <RangeFilter
                testID="calories"
                id="calories"
                label="Calories per meal"
                value={{ min: 300, max: 700 }}
                onChange={jest.fn()}
            />,
        );

        expect(screen.getByTestId('calories').props.role).toBe('group');
        expect(screen.getByTestId('calories-label')).toHaveTextContent('Calories per meal');
        expect(screen.getByTestId('calories-min-input')).toBeTruthy();
        expect(screen.getByTestId('calories-max-input')).toBeTruthy();
    });

    it('reports each end independently', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <RangeFilter
                testID="calories"
                id="calories"
                label="Calories per meal"
                value={{ min: 300, max: 700 }}
                step={50}
                onChange={onChange}
            />,
        );

        await fireEvent.press(screen.getByTestId('calories-min-increment'));
        expect(onChange).toHaveBeenLastCalledWith({ min: 350, max: 700 });

        await fireEvent.press(screen.getByTestId('calories-max-decrement'));
        expect(onChange).toHaveBeenLastCalledWith({ min: 300, max: 650 });
    });

    /** Swapping the numbers behind the user loses the value they were part-way through typing. */
    it('reports a crossed range rather than silently correcting it', async () => {
        await renderWithI18n(
            <RangeFilter
                testID="calories"
                id="calories"
                label="Calories per meal"
                value={{ min: 900, max: 300 }}
                onChange={jest.fn()}
            />,
        );

        const error = screen.getByTestId('calories-error');
        expect(error.props.accessibilityRole).toBe('alert');
        expect(error).toHaveTextContent('The lower value cannot be greater than the upper value.');
    });

    it('treats a half-filled range as valid', () => {
        expect(isInvertedRange({ min: 900, max: null })).toBe(false);
        expect(isInvertedRange({ min: null, max: 300 })).toBe(false);
        expect(isInvertedRange({ min: 900, max: 300 })).toBe(true);
        expect(isInvertedRange({ min: 300, max: 300 })).toBe(false);
    });

    it('translates its default end labels', async () => {
        await renderWithI18n(
            <RangeFilter
                testID="calories"
                id="calories"
                label="السعرات"
                value={{ min: null, max: null }}
                onChange={jest.fn()}
            />,
            'ar',
        );

        expect(screen.getByTestId('calories-min-label')).toHaveTextContent('من');
        expect(screen.getByTestId('calories-max-label')).toHaveTextContent('إلى');
    });

    it('uses no physical direction utility anywhere in its tree', async () => {
        await renderWithI18n(
            <RangeFilter
                testID="calories"
                id="calories"
                label="السعرات"
                value={{ min: 300, max: 700 }}
                onChange={jest.fn()}
            />,
            'ar',
        );
        assertSubtreeIsLogical(screen.getByTestId('calories'));
    });
});

describe('DateField — shared arithmetic', () => {
    it('accepts only real calendar dates', () => {
        expect(isIsoDate('2026-02-28')).toBe(true);
        expect(isIsoDate('2024-02-29')).toBe(true);
        expect(isIsoDate('2026-02-29')).toBe(false);
        expect(isIsoDate('2026-13-01')).toBe(false);
        expect(isIsoDate('28-02-2026')).toBe(false);
    });

    it('applies the full leap-year rule, including the century exception', () => {
        expect(daysInMonth(2024, 2)).toBe(29);
        expect(daysInMonth(2100, 2)).toBe(28);
        expect(daysInMonth(2000, 2)).toBe(29);
        expect(daysInMonth(2026, 4)).toBe(30);
    });

    /** A silent roll-over is how a birth date ends up one day out. */
    it('refuses to roll a non-existent day over into the next month', () => {
        expect(isoFromParts({ year: 2026, month: 2, day: 31 })).toBeNull();
        expect(isoFromParts({ year: 2026, month: 2, day: 28 })).toBe('2026-02-28');
        expect(isoFromParts({ year: 2026, month: null, day: 3 })).toBeNull();
    });

    it('reads parts back out of an ISO date', () => {
        expect(partsFromIso('2026-08-03')).toEqual({ year: 2026, month: 8, day: 3 });
        expect(partsFromIso(null)).toEqual({ year: null, month: null, day: null });
        expect(partsFromIso('nonsense')).toEqual({ year: null, month: null, day: null });
    });

    it('derives the offered years from the bounds when it has them', () => {
        const years = yearRange('2020-01-01', '2024-12-31');
        expect(years[0]).toBe(2024);
        expect(years.at(-1)).toBe(2020);
        expect(years).toHaveLength(5);
    });

    it('falls back to month numbers when the engine has no locale data', () => {
        expect(monthNames('en')).toHaveLength(12);
        expect(monthNames('ar')).toHaveLength(12);
    });
});

describe('DateField — native (three selects)', () => {
    it('is a labelled group of day, month and year', async () => {
        await renderWithI18n(
            <DateField
                testID="start"
                id="start"
                label="Start date"
                value="2026-08-03"
                onChange={jest.fn()}
            />,
        );

        expect(screen.getByTestId('start').props.role).toBe('group');
        expect(screen.getByTestId('start-day-value')).toHaveTextContent('3');
        expect(screen.getByTestId('start-year-value')).toHaveTextContent('2026');
    });

    it('offers only the days that exist in the chosen month', async () => {
        await renderWithI18n(
            <DateField
                testID="start"
                id="start"
                label="Start date"
                value="2026-02-10"
                onChange={jest.fn()}
            />,
        );

        await fireEvent.press(screen.getByTestId('start-day-trigger'));
        expect(screen.getByTestId('start-day-option-28')).toBeTruthy();
        expect(screen.queryByTestId('start-day-option-29')).toBeNull();
    });

    it('emits an ISO date when every part is answered', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <DateField
                testID="start"
                id="start"
                label="Start date"
                value="2026-08-03"
                onChange={onChange}
            />,
        );

        await fireEvent.press(screen.getByTestId('start-day-trigger'));
        await fireEvent.press(screen.getByTestId('start-day-option-14'));
        expect(onChange).toHaveBeenLastCalledWith('2026-08-14');
    });

    it('clamps an out-of-bounds choice back into the permitted window', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <DateField
                testID="start"
                id="start"
                label="Start date"
                value="2026-08-20"
                min="2026-08-01"
                max="2026-08-15"
                onChange={onChange}
            />,
        );

        await fireEvent.press(screen.getByTestId('start-day-trigger'));
        await fireEvent.press(screen.getByTestId('start-day-option-25'));
        expect(onChange).toHaveBeenLastCalledWith('2026-08-15');
    });

    it('translates its part labels', async () => {
        await renderWithI18n(
            <DateField
                testID="start"
                id="start"
                label="تاريخ البدء"
                value={null}
                onChange={jest.fn()}
            />,
            'ar',
        );

        expect(screen.getByTestId('start-day-trigger').props.accessibilityLabel).toContain('اليوم');
        expect(screen.getByTestId('start-year-trigger').props.accessibilityLabel).toContain(
            'السنة',
        );
    });

    it('uses no physical direction utility anywhere in its tree', async () => {
        await renderWithI18n(
            <DateField
                testID="start"
                id="start"
                label="تاريخ البدء"
                value="2026-08-03"
                onChange={jest.fn()}
            />,
            'ar',
        );
        assertSubtreeIsLogical(screen.getByTestId('start'));
    });
});

/**
 * Walks the rendered tree for a host element of a given type. The web `DateField` renders a real
 * DOM `input`, which react-test-renderer records as a plain host node — there is no `testID` query
 * for it, and adding one would put a stray attribute on a real browser element.
 */
function findHostByType(node: unknown, type: string): { props: Record<string, unknown> } | null {
    if (node === null || typeof node !== 'object') return null;
    const candidate = node as {
        type?: unknown;
        props?: Record<string, unknown>;
        children?: readonly unknown[] | null;
    };
    if (candidate.type === type) return { props: candidate.props ?? {} };
    for (const child of candidate.children ?? []) {
        const found = findHostByType(child, type);
        if (found !== null) return found;
    }
    return null;
}

function dateInput(): Record<string, unknown> {
    const found = findHostByType(screen.toJSON(), 'input');
    expect(found).not.toBeNull();
    return found!.props;
}

describe('DateField — web (native date input)', () => {
    /**
     * The web half is imported explicitly: jest-expo resolves the platform files as iOS, so
     * `./date-field` would give us the three-select variant. This is the only way to hold the
     * browser implementation to the same props contract.
     */
    it('renders a real date input wired to the field label', async () => {
        await renderWithI18n(
            <WebDateField
                testID="start"
                id="start"
                label="Start date"
                value="2026-08-03"
                min="2026-08-01"
                max="2026-12-31"
                onChange={jest.fn()}
            />,
        );

        const input = dateInput();
        expect(input['type']).toBe('date');
        expect(input['id']).toBe('start');
        expect(input['aria-labelledby']).toBe('start-label');
        expect(input['value']).toBe('2026-08-03');
        expect(input['min']).toBe('2026-08-01');
        expect(input['max']).toBe('2026-12-31');
    });

    it('reports a cleared input as unanswered', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <WebDateField
                testID="start"
                id="start"
                label="Start date"
                value="2026-08-03"
                onChange={onChange}
            />,
        );

        const onDomChange = dateInput()['onChange'] as (event: {
            target: { value: string };
        }) => void;
        onDomChange({ target: { value: '' } });
        expect(onChange).toHaveBeenCalledWith(null);
    });

    it('clamps a value the browser allowed past the bounds', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <WebDateField
                testID="start"
                id="start"
                label="Start date"
                value="2026-08-03"
                min="2026-08-01"
                max="2026-08-15"
                onChange={onChange}
            />,
        );

        const onDomChange = dateInput()['onChange'] as (event: {
            target: { value: string };
        }) => void;
        onDomChange({ target: { value: '2026-09-30' } });
        expect(onChange).toHaveBeenCalledWith('2026-08-15');
    });
});

function rangeInput(): Record<string, unknown> {
    const found = findHostByType(screen.toJSON(), 'input');
    expect(found).not.toBeNull();
    return found!.props;
}

/**
 * The slider is platform-split on purpose, and the two halves are deliberately different controls:
 * a real `<input type="range">` on the web, a `NumberStepper` on native. Both are held to the same
 * props contract here, because a screen composes one component and must get a working control
 * either way. See `slider-field-shared.ts` for why the design system's no-slider rule is not
 * contradicted by this.
 */
describe('SliderField — web (native range input)', () => {
    it('is a range input carrying the readout as its announced value', async () => {
        await renderWithI18n(
            <WebSliderField
                testID="energy"
                id="energy"
                label="Energy per serving"
                direction="atMost"
                value={700}
                min={0}
                max={1200}
                step={50}
                unit="kcal"
                readout="Under 700 kcal"
                onChange={jest.fn()}
            />,
        );

        const input = rangeInput();
        expect(input['type']).toBe('range');
        expect(input['min']).toBe(0);
        expect(input['max']).toBe(1200);
        expect(input['step']).toBe(50);
        expect(input['value']).toBe(700);
        // A bare number would be announced with no sense of which side of it is being filtered.
        expect(input['aria-valuetext']).toBe('Under 700 kcal');
        expect(screen.getByTestId('energy-readout')).toHaveTextContent('Under 700 kcal');
    });

    it('rests at the floor when the filter is unset', async () => {
        await renderWithI18n(
            <WebSliderField
                testID="protein"
                id="protein"
                label="Protein per serving"
                direction="atLeast"
                value={null}
                min={0}
                max={100}
                step={5}
                unit="g"
                readout="Any"
                onChange={jest.fn()}
            />,
        );

        expect(rangeInput()['value']).toBe(0);
        expect(screen.getByTestId('protein-readout')).toHaveTextContent('Any');
    });

    it('reports null when the thumb returns to the floor, so the filter can be lifted', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <WebSliderField
                testID="energy"
                id="energy"
                label="Energy per serving"
                direction="atMost"
                value={700}
                min={0}
                max={1200}
                step={50}
                readout="Under 700 kcal"
                onChange={onChange}
            />,
        );

        const onDomChange = rangeInput()['onChange'] as (event: {
            target: { value: string };
        }) => void;

        onDomChange({ target: { value: '450' } });
        expect(onChange).toHaveBeenLastCalledWith(450);

        // The floor means "no limit" — without this the only way out is Clear all, which
        // discards every other choice too.
        onDomChange({ target: { value: '0' } });
        expect(onChange).toHaveBeenLastCalledWith(null);
    });
});

describe('SliderField — native (stepper, not a drag rail)', () => {
    it('renders the stepper the design system prescribes, with the readout as its hint', async () => {
        await renderWithI18n(
            <SliderField
                testID="energy"
                id="energy"
                label="Energy per serving"
                direction="atMost"
                value={700}
                min={0}
                max={1200}
                step={50}
                unit="kcal"
                readout="Under 700 kcal"
                onChange={jest.fn()}
            />,
        );

        // The stepper's own handles, which is what proves no drag rail reached native.
        expect(screen.getByTestId('energy-input')).toBeTruthy();
        expect(screen.getByTestId('energy-increment')).toBeTruthy();
        expect(screen.getByTestId('energy-decrement')).toBeTruthy();
    });

    it('steps by the same increment the web track uses', async () => {
        const onChange = jest.fn();
        await renderWithI18n(
            <SliderField
                testID="energy"
                id="energy"
                label="Energy per serving"
                direction="atMost"
                value={700}
                min={0}
                max={1200}
                step={50}
                readout="Under 700 kcal"
                onChange={onChange}
            />,
        );

        await fireEvent.press(screen.getByTestId('energy-increment'));
        expect(onChange).toHaveBeenLastCalledWith(750);
    });

    it('uses no physical direction utility anywhere in its tree', async () => {
        await renderWithI18n(
            <SliderField
                testID="energy"
                id="energy"
                label="Energy per serving"
                direction="atMost"
                value={700}
                min={0}
                max={1200}
                step={50}
                readout="Under 700 kcal"
                onChange={jest.fn()}
            />,
            'ar',
        );
        assertSubtreeIsLogical(screen.getByTestId('energy'));
    });
});

describe('number fields', () => {
    it("take a number's worth of characters, and a caller's own cap wins", async () => {
        await renderWithI18n(
            <>
                <QuantityInput testID="qty" label="Quantity" value="" onChangeText={jest.fn()} />
                <QuantityInput
                    testID="code"
                    label="Code"
                    value=""
                    onChangeText={jest.fn()}
                    maxLength={4}
                />
                <NumberStepper testID="portion" label="Portion" value={2} onChange={jest.fn()} />
                <TextInputField testID="yield" label="Yield" keyboardType="decimal-pad" />
                <TextInputField testID="pin" label="PIN" inputMode="numeric" maxLength={6} />
                <TextInputField testID="name" label="Name" />
                <TextInputField testID="phone" label="Phone" keyboardType="phone-pad" />
            </>,
        );

        expect(NUMBER_MAX_LENGTH).toBe(10);
        expect(screen.getByTestId('qty-input').props.maxLength).toBe(NUMBER_MAX_LENGTH);
        expect(screen.getByTestId('code-input').props.maxLength).toBe(4);
        expect(screen.getByTestId('portion-input').props.maxLength).toBe(NUMBER_MAX_LENGTH);
        expect(screen.getByTestId('yield-input').props.maxLength).toBe(NUMBER_MAX_LENGTH);
        expect(screen.getByTestId('pin-input').props.maxLength).toBe(6);
        // Not numbers: a name, and a telephone, which is a string of digits but not a figure.
        expect(screen.getByTestId('name-input').props.maxLength).toBeUndefined();
        expect(screen.getByTestId('phone-input').props.maxLength).toBeUndefined();
    });

    it('cap the box at a half track, never the label above it', async () => {
        await renderWithI18n(
            <TextInputField
                testID="credit"
                label="Credit limit you want"
                hint="In whole units."
                inputMode="numeric"
            />,
        );

        // Capped as a whole, a label longer than the box wrapped and dropped the box below its
        // neighbours. Only the box is held to the half track.
        expect(flatStyle(screen.getByTestId('credit-box')).maxWidth).toBe(NUMBER_FIELD_MAX_WIDTH);
        expect(flatStyle(screen.getByTestId('credit')).maxWidth).toBeUndefined();
    });
});

describe('FileUploadField', () => {
    it('drops its label under a heading that already names it, and keeps the name', async () => {
        await renderWithI18n(
            <>
                <FileUploadField testID="shown" label="Trade licence" onPick={jest.fn()} />
                <FileUploadField
                    testID="hidden"
                    label="Commercial registration"
                    labelHidden
                    required
                    onPick={jest.fn()}
                />
            </>,
        );

        expect(screen.getByTestId('shown-label')).toBeTruthy();
        expect(screen.queryByTestId('hidden-label')).toBeNull();
        // Still named for a screen reader, required mark and all.
        expect(screen.getByLabelText('Commercial registration *')).toBeTruthy();
    });
});

/** A node's style as one object, whichever array or registered form it was given in. */
function flatStyle(node: { props: { style?: unknown } }): { maxWidth?: unknown } {
    return (StyleSheet.flatten(node.props.style as never) ?? {}) as { maxWidth?: unknown };
}
