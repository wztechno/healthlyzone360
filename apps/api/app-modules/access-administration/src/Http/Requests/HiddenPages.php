<?php

declare(strict_types=1);

namespace Healthy360\AccessAdministration\Http\Requests;

use Illuminate\Validation\Rule;

/**
 * What a role write may say about the pages it hides.
 *
 * The keys are the app's, so only their shape is checked here: a page added to the
 * app tomorrow must not need a server release before it can be hidden, and a key
 * nobody knows hides nothing. `roles` is the exception, refused by name. Hiding the
 * roles page from an administrator's own role would take away the page that shows
 * it again.
 */
final class HiddenPages
{
    /**
     * @return array<string, mixed>
     */
    public static function rules(): array
    {
        return [
            'hidden_pages' => ['sometimes', 'array', 'max:200'],
            'hidden_pages.*' => ['string', 'distinct', 'max:64', 'regex:/^[A-Za-z][A-Za-z0-9-]*$/', Rule::notIn(['roles'])],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function messages(): array
    {
        return ['hidden_pages.*.not_in' => 'The roles page cannot be hidden. Remove the permission to view roles instead.'];
    }

    /**
     * Sorted, so two saves that changed nothing store the same list. Null when the
     * request did not mention them, which leaves an existing role's as they are.
     *
     * @param  array<string, mixed>  $data
     * @return list<string>|null
     */
    public static function from(array $data): ?array
    {
        if (! array_key_exists('hidden_pages', $data)) {
            return null;
        }

        $pages = array_map('strval', (array) $data['hidden_pages']);
        sort($pages);

        return $pages;
    }
}
