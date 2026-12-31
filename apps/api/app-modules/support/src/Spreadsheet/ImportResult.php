<?php

declare(strict_types=1);

namespace Healthy360\Support\Spreadsheet;

/**
 * What one spreadsheet import did, row by row, as the response body answers it.
 *
 * Unchanged rows are counted but never listed: a re-upload of an untouched
 * export would otherwise answer a thousand lines saying nothing happened.
 * Every other outcome names its sheet row and the record it touched, so the
 * person can find the line in the file they sent.
 */
final class ImportResult
{
    /** @var array{created: int, updated: int, unchanged: int, skipped: int, failed: int} */
    private array $counts = ['created' => 0, 'updated' => 0, 'unchanged' => 0, 'skipped' => 0, 'failed' => 0];

    /** @var list<array{row: int, outcome: 'created'|'updated'|'skipped'|'failed', reference: string|null, message: string|null, notes: list<array{code: string, detail: string|null}>}> */
    private array $rows = [];

    /** @var list<string> */
    private array $ignoredColumns = [];

    private int $incomplete = 0;

    private int $aiQueued = 0;

    /**
     * `$notes` is what the person should know about a row that did land — a field still missing, a
     * change worth a second look — as codes the client words, never as a sentence.
     *
     * @param  list<array{code: string, detail: string|null}>  $notes
     */
    public function created(int $row, ?string $reference, array $notes = []): void
    {
        $this->record($row, 'created', $reference, null, $notes);
    }

    /**
     * @param  list<array{code: string, detail: string|null}>  $notes
     */
    public function updated(int $row, ?string $reference, array $notes = []): void
    {
        $this->record($row, 'updated', $reference, null, $notes);
    }

    /** One more record that landed still owing something it cannot be used without. */
    public function incomplete(): void
    {
        $this->incomplete++;
    }

    /** How many records the assistant was asked to complete. */
    public function aiQueued(int $count): void
    {
        $this->aiQueued = $count;
    }

    public function unchanged(): void
    {
        $this->counts['unchanged']++;
    }

    public function skipped(int $row, ?string $reference, string $message): void
    {
        $this->record($row, 'skipped', $reference, $message);
    }

    public function failed(int $row, ?string $reference, string $message): void
    {
        $this->record($row, 'failed', $reference, $message);
    }

    /**
     * @param  list<string>  $columns
     */
    public function ignoredColumns(array $columns): void
    {
        $this->ignoredColumns = $columns;
    }

    /**
     * @param  'created'|'updated'|'unchanged'|'skipped'|'failed'  $outcome
     */
    public function count(string $outcome): int
    {
        return $this->counts[$outcome];
    }

    /**
     * @return array{created: int, updated: int, unchanged: int, skipped: int, failed: int, incomplete: int, ai_queued: int, ignored_columns: list<string>, rows: list<array{row: int, outcome: 'created'|'updated'|'skipped'|'failed', reference: string|null, message: string|null, notes: list<array{code: string, detail: string|null}>}>}
     */
    public function toArray(): array
    {
        return [
            ...$this->counts,
            'incomplete' => $this->incomplete,
            'ai_queued' => $this->aiQueued,
            'ignored_columns' => $this->ignoredColumns,
            'rows' => $this->rows,
        ];
    }

    /**
     * @param  'created'|'updated'|'skipped'|'failed'  $outcome
     * @param  list<array{code: string, detail: string|null}>  $notes
     */
    private function record(int $row, string $outcome, ?string $reference, ?string $message, array $notes = []): void
    {
        $this->counts[$outcome]++;
        $this->rows[] = ['row' => $row, 'outcome' => $outcome, 'reference' => $reference, 'message' => $message, 'notes' => $notes];
    }
}
