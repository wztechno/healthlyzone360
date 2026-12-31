<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A line whose cost is short of an ingredient nobody has priced, because the recipe that makes it
 * uses one. The figure still counts; the flag is what keeps the total from reading as whole.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('recipe_version_lines', function (Blueprint $table): void {
            $table->boolean('cost_is_partial')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('recipe_version_lines', function (Blueprint $table): void {
            $table->dropColumn('cost_is_partial');
        });
    }
};
