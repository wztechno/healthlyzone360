<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A live kitchen the platform has taken off the marketplace without suspending it.
 *
 * On `organisations` rather than `kitchen_service_settings`, because the anonymous
 * marketplace has to filter on it and the settings table is closed to that caller,
 * and because it is the platform's decision and not one of the kitchen's own settings.
 *
 * Null by default: every kitchen listed today stays listed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organisations', function (Blueprint $table): void {
            $table->timestamp('marketplace_hidden_at')->nullable()->comment('off the marketplace and closed to online orders; the desk and business sales carry on');
        });
    }

    public function down(): void
    {
        Schema::table('organisations', function (Blueprint $table): void {
            $table->dropColumn('marketplace_hidden_at');
        });
    }
};
