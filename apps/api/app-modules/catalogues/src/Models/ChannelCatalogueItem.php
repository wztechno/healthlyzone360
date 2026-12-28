<?php

declare(strict_types=1);

namespace Healthy360\Catalogues\Models;

use Carbon\CarbonImmutable;
use Healthy360\Catalogues\Database\Factories\ChannelCatalogueItemFactory;
use Healthy360\Support\Attributes\Classified;
use Healthy360\Support\Enums\DataClassification;
use Healthy360\Support\Models\BaseModel;
use Healthy360\Tenancy\Concerns\BelongsToOrganisation;
use Healthy360\Tenancy\Contracts\OrganisationScoped;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Which items a channel offers, and when.
 *
 * A row says "this channel offers this, from here, until there". Its absence
 * says nothing at all: availability and publication are different questions,
 * and an item can be a complete, published, sellable article that no channel
 * offers yet.
 *
 * @property string $id
 * @property string $organisation_id
 * @property string $sales_channel_id
 * @property string $catalogue_item_id
 * @property string|null $catalogue_item_variant_id
 * @property bool $is_available
 * @property CarbonImmutable|null $available_from
 * @property CarbonImmutable|null $available_to
 * @property string|null $created_by
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 */
#[Classified(DataClassification::Internal, 'is_available', 'available_from', 'available_to')]
class ChannelCatalogueItem extends BaseModel implements OrganisationScoped
{
    use BelongsToOrganisation;

    /** @use HasFactory<ChannelCatalogueItemFactory> */
    use HasFactory;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_available' => 'boolean',
            'available_from' => 'immutable_date',
            'available_to' => 'immutable_date',
        ];
    }

    /**
     * The packs of these items that none of these channels sells today, though the item is on sale
     * there — a tray sold to businesses only, a bottle kept for the counter.
     *
     * An offer row naming a pack offers that pack alone, and a row naming none offers them all: the
     * rule checkout reads (`LineProbe::offeredOn`). A listing asks this before it shows a pack's
     * price, or it would show one the basket then refuses. An item with no open row at all is not
     * this method's question, and none of its packs is named.
     *
     * @param  list<string>  $itemIds
     * @param  list<string>  $channelIds
     * @return list<string> pack ids
     */
    public static function packsNotSoldOn(array $itemIds, array $channelIds, CarbonImmutable $on): array
    {
        if ($itemIds === [] || $channelIds === []) {
            return [];
        }

        $day = $on->toDateString();
        $offers = [];

        foreach (self::withoutTenancy()
            ->whereIn('catalogue_item_id', $itemIds)
            ->whereIn('sales_channel_id', $channelIds)
            ->where('is_available', true)
            ->where(static fn ($query) => $query->whereNull('available_from')->orWhere('available_from', '<=', $day))
            ->where(static fn ($query) => $query->whereNull('available_to')->orWhere('available_to', '>=', $day))
            ->get(['catalogue_item_id', 'catalogue_item_variant_id']) as $row) {
            $offers[$row->catalogue_item_id][] = $row->catalogue_item_variant_id;
        }

        $byPack = array_filter($offers, static fn (array $packs): bool => ! in_array(null, $packs, true));

        if ($byPack === []) {
            return [];
        }

        return array_values(CatalogueItemVariant::withoutTenancy()
            ->whereIn('catalogue_item_id', array_keys($byPack))
            ->whereNotIn('id', array_values(array_unique(array_merge(...array_values($byPack)))))
            ->pluck('id')
            ->map(static fn (mixed $id): string => (string) $id)
            ->all());
    }

    /**
     * @return BelongsTo<SalesChannel, $this>
     */
    public function channel(): BelongsTo
    {
        return $this->belongsTo(SalesChannel::class, 'sales_channel_id');
    }

    /**
     * @return BelongsTo<CatalogueItem, $this>
     */
    public function item(): BelongsTo
    {
        return $this->belongsTo(CatalogueItem::class, 'catalogue_item_id');
    }

    /**
     * @return BelongsTo<CatalogueItemVariant, $this>
     */
    public function variant(): BelongsTo
    {
        return $this->belongsTo(CatalogueItemVariant::class, 'catalogue_item_variant_id');
    }
}
