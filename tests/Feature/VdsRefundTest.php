<?php

namespace Tests\Feature;

use App\Models\Ledger;
use App\Models\LedgerEntry;

class VdsRefundTest extends VatTestCase
{
    private function payWithVds(int $bill, float $paid, float $vds): int
    {
        $v = $this->postJson('/api/vouchers/payment', ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'narration' => 'Bill payment', 'lines' => [
            ['ledger_id' => $this->ids['supplier'], 'debit' => $paid + $vds, 'credit' => 0, 'against_id' => $bill],
            ['ledger_id' => Ledger::system('vds_payable')->id, 'debit' => 0, 'credit' => $vds],
            ['ledger_id' => Ledger::where('kind', 'cash')->value('id'), 'debit' => 0, 'credit' => $paid],
        ]])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/payment/{$v}/approve")->assertOk();

        return $v;
    }

    public function test_issued_vds_refund_after_deposit(): void
    {
        $bill = $this->purchase($this->ids['raw'], 10, 1000);     // 10,000 + VAT 1,500
        $pay = $this->payWithVds($bill, 10000, 1500);
        $src = fn () => $this->postJson('/api/vds-refunds', ['date' => $this->date(), 'direction' => 'issued', 'source_voucher_id' => $pay, 'amount' => 500, 'reason' => 'Rate was 10%']);

        $src()->assertJsonValidationErrors('source_voucher_id');           // not deposited yet
        $this->getJson('/api/vds-refunds/sources?direction=issued')->assertJsonCount(0);

        $tr = $this->postJson('/api/treasury-challans', ['purpose' => 'vds', 'date' => $this->date(), 'period_year' => (int) now()->year, 'period_month' => (int) now()->month,
            'branch_id' => $this->ids['branch'], 'account_code' => '1/1133/0010/0311', 'amount' => 1500, 'debit_ledger_id' => Ledger::system('vds_payable')->id,
            'bank_ledger_id' => Ledger::where('kind', 'cash')->value('id'), 'challan_no' => 'TR-1', 'voucher_ids' => [$pay]])->assertCreated()->json('id');
        $this->postJson("/api/treasury-challans/{$tr}/approve")->assertOk();
        $this->getJson('/api/vds-refunds/sources?direction=issued')->assertJsonPath('0.refundable', 1500);

        $this->postJson('/api/vds-refunds', ['date' => $this->date(), 'direction' => 'issued', 'source_voucher_id' => $pay, 'amount' => 1600, 'reason' => 'x'])->assertJsonValidationErrors('amount');
        $r = $src()->assertCreated()->assertJsonPath('number', fn ($n) => str_starts_with($n, 'VR#000001'))->json();
        $this->assertEquals(500, LedgerEntry::where('voucher_id', $r['voucher_id'])->where('ledger_id', Ledger::system('vds_payable')->id)->sum('debit'));
        $this->assertEquals(500, LedgerEntry::where('voucher_id', $r['voucher_id'])->where('ledger_id', $this->ids['supplier'])->sum('credit'));
        $this->getJson('/api/vds-refunds/sources?direction=issued')->assertJsonPath('0.refundable', 1000);

        $calc = fn () => collect($this->postJson('/api/vat-returns/calculate', ['return_type' => 'A', 'period_year' => (int) now()->year, 'period_month' => (int) now()->month, 'manual' => ['32' => 100]])
            ->assertOk()->json('notes'));
        $n = $calc();
        $this->assertEquals(1500, $n[24]['amount']);
        $this->assertEquals(600, $n[32]['amount']);       // 100 typed + 500 refund
        $this->assertEquals(500, $n[32]['auto']);

        // the journal and the payment are protected; cancelling the refund clears it
        $this->postJson("/api/vouchers/journal/{$r['voucher_id']}/cancel")->assertStatus(422);
        $this->postJson("/api/vouchers/payment/{$pay}/cancel")->assertStatus(422);
        $this->postJson("/api/vds-refunds/{$r['id']}/cancel")->assertOk()->assertJsonPath('status', 'cancelled');
        $this->assertEquals(100, $calc()[32]['amount']);
        $this->getJson('/api/vds-refunds/sources?direction=issued')->assertJsonPath('0.refundable', 1500);
    }

    public function test_received_vds_refund_goes_to_note_27(): void
    {
        $this->purchase($this->ids['fg'], 5, 600);
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();
        $rc = $this->postJson('/api/vouchers/receipt', ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'narration' => 'Collection', 'lines' => [
            ['ledger_id' => Ledger::where('kind', 'cash')->value('id'), 'debit' => 2000, 'credit' => 0],
            ['ledger_id' => Ledger::system('vds_receivable')->id, 'debit' => 300, 'credit' => 0],
            ['ledger_id' => $this->ids['customer'], 'debit' => 0, 'credit' => 2300, 'against_id' => $s],
        ]])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/receipt/{$rc}/approve")->assertOk();

        $this->postJson('/api/vds-refunds', ['date' => $this->date(), 'direction' => 'received', 'source_voucher_id' => $rc, 'amount' => 100, 'reason' => 'Customer returned excess'])->assertCreated();
        $n = collect($this->postJson('/api/vat-returns/calculate', ['return_type' => 'A', 'period_year' => (int) now()->year, 'period_month' => (int) now()->month])->json('notes'));
        $this->assertEquals(300, $n[29]['amount']);
        $this->assertEquals(100, $n[27]['amount']);
    }
}
