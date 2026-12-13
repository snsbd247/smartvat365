<?php

namespace Tests\Feature;

use App\Models\Ledger;
use App\Models\LedgerEntry;
use App\Models\Voucher;

class PosTest extends VatTestCase
{
    private function sale(array $extra, float $qty = 2): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/pos/sales', array_merge([
            'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'], 'payment_mode' => 'cash',
            'pay_ledger_id' => Ledger::where('kind', 'cash')->value('id'),
            'lines' => [['item_id' => $this->ids['fg'], 'qty' => $qty, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]],
        ], $extra));
    }

    public function test_pos_cash_sale_receipt_and_void(): void
    {
        $this->purchase($this->ids['fg'], 5, 600);
        $cash = Ledger::where('kind', 'cash')->value('id');

        $this->sale(['tendered' => 2000])->assertJsonValidationErrors('tendered');          // bill is 2,300
        $this->sale([], 99)->assertStatus(422);                                                // more than stock
        $this->sale(['payment_mode' => 'credit'])->assertJsonValidationErrors('party_id');   // walk-in cannot buy on credit

        $s = $this->sale(['tendered' => 2500, 'sdc_invoice_no' => 'SDC-0001', 'buyer_name' => 'Mr. Alam'])->assertCreated()
            ->assertJsonPath('status', 'approved')->assertJsonPath('is_pos', true)->assertJsonPath('change', 200)
            ->assertJsonPath('party.system_key', 'walk_in_customer')->assertJsonPath('party_name', 'Mr. Alam')->json();
        $this->assertEquals(2300, $s['receipts'][0]['amount']);
        $this->assertEquals(2300, LedgerEntry::where('ledger_id', $cash)->sum('debit') - LedgerEntry::where('ledger_id', $cash)->sum('credit'));
        $this->assertEquals(3, $this->stock($this->ids['fg']));
        $this->getJson('/api/pos/sales')->assertJsonCount(1)->assertJsonPath('0.sdc_invoice_no', 'SDC-0001');

        // the invoice cannot be cancelled while the POS receipt stands; void does both
        $this->postJson("/api/vouchers/sales/{$s['id']}/cancel")->assertStatus(422);
        $this->postJson("/api/pos/sales/{$s['id']}/void")->assertOk()->assertJsonPath('status', 'cancelled');
        $this->assertEquals(5, $this->stock($this->ids['fg']));
        $this->assertSame(0, Voucher::where('vtype', Voucher::RECEIPT)->where('status', '!=', 'cancelled')->count());
        $this->postJson("/api/pos/sales/{$s['id']}/void")->assertStatus(422);

        // credit sale to a named customer: no receipt
        $c = $this->sale(['payment_mode' => 'credit', 'party_id' => $this->ids['customer']], 1)->assertCreated()->json();
        $this->assertCount(0, $c['receipts']);
        $this->assertSame(0, Voucher::where('vtype', Voucher::RECEIPT)->where('status', '!=', 'cancelled')->count());
    }
}
