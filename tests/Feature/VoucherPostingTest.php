<?php

namespace Tests\Feature;

use App\Models\LedgerEntry;
use App\Models\Voucher;

class VoucherPostingTest extends VatTestCase
{
    public function test_purchase_and_sale_post_balanced_entries_and_move_stock(): void
    {
        $this->purchase($this->ids['fg'], 10, 600);
        $this->assertEquals(10, $this->stock($this->ids['fg']));

        $id = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 4, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertCreated()->json('id');
        $this->postJson("/api/vouchers/sales/{$id}/approve")->assertOk();

        $v = Voucher::find($id);
        $this->assertEquals(4000, (float) $v->total_value);
        $this->assertEquals(600, (float) $v->total_vat);
        $this->assertEquals(4600, (float) $v->net_amount);
        $this->assertEquals(6, $this->stock($this->ids['fg']));

        foreach (Voucher::pluck('id') as $vid) {
            $e = LedgerEntry::where('voucher_id', $vid);
            $this->assertEqualsWithDelta((float) (clone $e)->sum('debit'), (float) (clone $e)->sum('credit'), 0.005, "voucher {$vid} is not balanced");
        }
    }

    public function test_cannot_sell_more_than_stock(): void
    {
        $this->purchase($this->ids['fg'], 2, 600);
        $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 3, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertStatus(422)->assertJsonValidationErrors('lines');
    }

    public function test_cancelled_sale_returns_stock(): void
    {
        $this->purchase($this->ids['fg'], 5, 600);
        $id = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 5, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))->json('id');
        $this->postJson("/api/vouchers/sales/{$id}/approve")->assertOk();
        $this->assertEquals(0, $this->stock($this->ids['fg']));
        $this->postJson("/api/vouchers/sales/{$id}/cancel")->assertOk();
        $this->assertEquals(5, $this->stock($this->ids['fg']));
        $this->assertSame(0, LedgerEntry::where('voucher_id', $id)->count());
    }

    public function test_other_company_cannot_see_voucher(): void
    {
        $this->purchase($this->ids['fg'], 1, 600);
        $vid = Voucher::value('id');
        $other = \App\Services\CompanySetup::create(['name' => 'Other Co', 'bin' => '000000002-0101', 'address' => 'Ctg']);
        $this->actingAs($this->userWithRole('admin', $other->id));
        $this->getJson("/api/vouchers/purchase/{$vid}")->assertNotFound();
    }

    public function test_viewer_cannot_create_voucher(): void
    {
        $this->actingAs($this->userWithRole('viewer'));
        $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 1, 'rate' => 1, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertForbidden();
    }
}
