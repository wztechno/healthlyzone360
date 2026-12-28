<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Desserts become a kind of their own: the item type the CHECK allows, and the shelf they file under.
 *
 * The category is written here as well as in `ProductCategorySeeder` because a deploy runs no
 * seeders, and an item created on a database without it could not be filed. Idempotent: a code
 * already present is left alone.
 */
return new class extends Migration
{
    private const string CODE = 'dessert';

    public function up(): void
    {
        DB::statement('ALTER TABLE catalogue_items DROP CONSTRAINT catalogue_items_item_type_check');
        DB::statement("ALTER TABLE catalogue_items ADD CONSTRAINT catalogue_items_item_type_check CHECK (item_type IN ('product', 'meal', 'subscription_plan', 'sauce', 'dressing', 'frozen_meal', 'dessert'))");

        if (DB::table('product_categories')->whereNull('organisation_id')->where('code', self::CODE)->exists()) {
            return;
        }

        DB::table('product_categories')->insert([
            'id' => (string) Str::orderedUuid(),
            'organisation_id' => null,
            'code' => self::CODE,
            'name_en' => 'Desserts',
            'name_ar' => 'حلويات',
            'display_order' => 14,
            'is_active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /** Refuses while a dessert exists: the narrower CHECK would not accept it. */
    public function down(): void
    {
        DB::statement('ALTER TABLE catalogue_items DROP CONSTRAINT catalogue_items_item_type_check');
        DB::statement("ALTER TABLE catalogue_items ADD CONSTRAINT catalogue_items_item_type_check CHECK (item_type IN ('product', 'meal', 'subscription_plan', 'sauce', 'dressing', 'frozen_meal'))");

        DB::table('product_categories')
            ->whereNull('organisation_id')
            ->where('code', self::CODE)
            ->whereNotExists(static function ($query): void {
                $query->selectRaw('1')
                    ->from('catalogue_items')
                    ->whereColumn('catalogue_items.product_category_id', 'product_categories.id');
            })
            ->delete();
    }
};
