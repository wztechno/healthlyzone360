<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * `roles.hidden_pages` — the kitchen pages a role does not show, by page key.
 *
 * Several pages share one permission (nine read `inventory.view_organisation`),
 * so withdrawing the permission takes them all. This hides one of them and leaves
 * the permission, and the data behind it, where it was. It can only take away: a
 * page still needs its permissions to open.
 *
 * The keys are the app's (`entity-registry.ts`), which is where a page is a thing;
 * here they are an opaque list. Empty for every role that exists, so nothing is
 * hidden until somebody hides it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('roles', function (Blueprint $table): void {
            $table->jsonb('hidden_pages')->default('[]')->comment('kitchen page keys this role does not show; never a grant');
        });
    }

    public function down(): void
    {
        Schema::table('roles', function (Blueprint $table): void {
            $table->dropColumn('hidden_pages');
        });
    }
};
