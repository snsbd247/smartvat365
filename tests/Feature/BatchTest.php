<?php

namespace Tests\Feature;

use App\Models\Batch;
use App\Models\Item;
use Illuminate\Support\Carbon;

class BatchTest extends VatTestCase
{
    private function buy(array $line): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/vouchers/purchase', [
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'party_id' => $this->ids['supplier'], 'account_ledger_id' => $this->ids['purchase_ledger'], 'supply_type' => 'local',
            'supplier_challan_no' => 'CH-'.uniqid(), 'supplier_challan_date' => $this->date(),
            'lines' => [array_merge(['item_id' => $this->ids['fg'], 'qty' => 10, 'rate' => 500, 'sd_rate' => 0, 'vat_rate' => 15], $line)],
        ]);
    }

    private function sell(string $batch, float $qty): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => $qty, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15, 'batch_no' => $batch]]));
    }

    public function test_batches_are_required_created_on_purchase_and_checked_on_sale(): void
    {
        Item::whereKey($this->ids['fg'])->update(['maintain_batch' => true]);
        $this->buy([])->assertJsonValidationErrors('lines.0.batch_no');

        $exp = Carbon::parse($this->date())->addDays(30)->toDateString();
        $p = $this->buy(['batch_no' => 'B-100', 'expiry_date' => $exp])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/purchase/{$p}/approve")->assertOk();
        $b = Batch::where('batch_no', 'B-100')->firstOrFail();
        $this->assertSame($exp, $b->expiry_date->toDateString());
        $this->assertEquals(10, $b->stock());

        $this->sell('NOPE', 1)->assertJsonValidationErrors('lines.0.batch_no');
        $this->sell('B-100', 11)->assertStatus(422);
        $s = $this->sell('B-100', 4)->assertCreated()->json('id');
        $this->getJson("/api/vouchers/sales/{$s}")->assertJsonPath('lines.0.batch.batch_no', 'B-100');
        $this->assertEquals(6, $b->stock());
        $this->sell('B-100', 7)->assertStatus(422);     // 6 left

        $this->getJson('/api/reports/batches?show=expiring&days=60')->assertJsonPath('0.stock', 6)->assertJsonPath('0.days_left', 30);

        $b->update(['expiry_date' => Carbon::parse($this->date())->subDay()->toDateString()]);
        $this->sell('B-100', 1)->assertJsonValidationErrors('lines.0.batch_no');
        $this->getJson('/api/reports/batches?show=expired')->assertJsonCount(1);
        $b->update(['expiry_date' => null, 'status' => 'suspended']);
        $this->sell('B-100', 1)->assertJsonValidationErrors('lines.0.batch_no');
    }
}
