<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * A cooking step may carry a photo.
 *
 * The step names the photo rather than the photo naming the step, because a step row is deleted and
 * written again on every save and copied into every new version: several rows share one picture.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE record_photos DROP CONSTRAINT IF EXISTS record_photos_subject_type_check');
        DB::statement("ALTER TABLE record_photos ADD CONSTRAINT record_photos_subject_type_check CHECK (subject_type IN ('ingredient', 'recipe', 'catalogue_item', 'recipe_step'))");

        Schema::table('recipe_version_steps', function (Blueprint $table): void {
            $table->foreignUuid('photo_id')->nullable()->constrained('record_photos')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('recipe_version_steps', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('photo_id');
        });

        DB::table('record_photos')->where('subject_type', 'recipe_step')->delete();
        DB::statement('ALTER TABLE record_photos DROP CONSTRAINT IF EXISTS record_photos_subject_type_check');
        DB::statement("ALTER TABLE record_photos ADD CONSTRAINT record_photos_subject_type_check CHECK (subject_type IN ('ingredient', 'recipe', 'catalogue_item'))");
    }
};
