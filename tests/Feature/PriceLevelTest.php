<?php

namespace Tests\Feature;

use Illuminate\Support\Carbon;

class PriceLevelTest extends VatTestCase
{
    public function test_prices_in_force_follow_date_and_quantity_slabs(): void
    {
        $lv = $this->postJson('/api/masters/price-levels', ['name' => 'Dealer', 'is_active' => true])->assertCreated()->json('id');
        $today = Carbon::parse($this->date());
        $p = fn ($from, $min, $rate, $disc = 0) => $this->postJson('/api/sales-prices', ['price_level_id' => $lv, 'item_id' => $this->ids['fg'],
            'applicable_from' => $from, 'min_qty' => $min, 'rate' => $rate, 'discount_pct' => $disc]);
        $p($today->copy()->subDays(10)->toDateString(), 0, 900)->assertCreated();
        $p($today->copy()->subDays(10)->toDateString(), 50, 850, 5)->assertCreated();
        $p($today->copy()->subDays(10)->toDateString(), 0, 1)->assertStatus(422);       // same slab, same date
        $p($today->copy()->addDays(5)->toDateString(), 0, 950)->assertCreated();        // not yet in force

        $f = $this->getJson("/api/sales-prices/in-force?price_level_id={$lv}&date={$this->date()}")->assertOk()->json((string) $this->ids['fg']);
        $this->assertSame([50.0, 0.0], array_map('floatval', array_column($f, 'min_qty')));
        $this->assertEquals(900, $f[1]['rate']);
        $later = $this->getJson("/api/sales-prices/in-force?price_level_id={$lv}&date=".$today->copy()->addDays(6)->toDateString())->json((string) $this->ids['fg']);
        $this->assertEquals(950, $later[1]['rate']);

        // the invoice keeps the price level it was made with; a viewer cannot change prices
        $this->purchase($this->ids['fg'], 5, 600);
        $id = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 1, 'rate' => 900, 'sd_rate' => 0, 'vat_rate' => 15]], ['price_level_id' => $lv]))
            ->assertCreated()->json('id');
        $this->getJson("/api/vouchers/sales/{$id}")->assertJsonPath('price_level_id', $lv);
        $this->actingAs($this->userWithRole('operator'));
        $p($this->date(), 0, 1)->assertForbidden();
    }
}
