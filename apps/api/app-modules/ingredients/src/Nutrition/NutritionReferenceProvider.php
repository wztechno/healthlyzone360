<?php

declare(strict_types=1);

namespace Healthy360\Ingredients\Nutrition;

interface NutritionReferenceProvider
{
    /** @return list<array{food: array<string, mixed>, retrieved_at: string}> */
    public function search(string $query): array;

    /**
     * The same search in one request, each food as the listing describes it — enough to choose from
     * and not to store: a choice is always read in full through {@see fetchMany()}.
     *
     * @return list<array{food: array<string, mixed>, retrieved_at: string}>
     */
    public function listing(string $query): array;

    /**
     * Several foods in full, twenty to a request.
     *
     * @param  list<string>  $ids
     * @return array<array-key, array{food: array<string, mixed>, retrieved_at: string}> by id; one the provider no longer has is absent
     */
    public function fetchMany(array $ids): array;

    /** @return array{food: array<string, mixed>, retrieved_at: string} */
    public function fetch(string $id, bool $fresh = false): array;
}
