<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What an ingredient imported with gaps still owes, and what the assistant filled in.
 *
 * `pending_allergens` is the allergen half of `pending_nutrition`: set while nobody has answered
 * for the row's allergens. The assistant's read waits here as a suggestion and never becomes a
 * mapping row by itself — the publish gate takes any mapping, checked or not, as an answer.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ingredients', function (Blueprint $table): void {
            $table->jsonb('pending_allergens')->nullable()->comment('{suggestion: {allergens, reason}|null} while an allergen answer is owed');
            $table->jsonb('ai_fill')->nullable()->comment('{status: queued|done|failed, fields: [names of fields the assistant filled and nobody has edited]}');
        });
    }

    public function down(): void
    {
        Schema::table('ingredients', fn (Blueprint $table) => $table->dropColumn(['pending_allergens', 'ai_fill']));
    }
};
