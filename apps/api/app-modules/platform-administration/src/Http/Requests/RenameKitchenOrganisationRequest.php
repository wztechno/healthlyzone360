<?php

declare(strict_types=1);

namespace Healthy360\PlatformAdministration\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class RenameKitchenOrganisationRequest extends FormRequest
{
    /** Authorisation is the route's `permission` and `platform.context` middleware. */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:160'],
        ];
    }

    public function name(): string
    {
        return $this->string('name')->trim()->toString();
    }
}
