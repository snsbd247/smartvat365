<?php

namespace Tests\Feature;

use App\Models\Ledger;

class FinalReportsTest extends VatTestCase
{
    public function test_trial_balance_receipt_payment_cash_flow_and_stock_movement(): void
    {
        $this->purchase($this->ids['fg'], 5, 600);
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertCreated()->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();
        $cash = Ledger::where('kind', 'cash')->value('id');
        $rc = $this->postJson('/api/vouchers/receipt', ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'narration' => 'Collection', 'lines' => [
            ['ledger_id' => $cash, 'debit' => 2000, 'credit' => 0],
            ['ledger_id' => Ledger::system('vds_receivable')->id, 'debit' => 300, 'credit' => 0],
            ['ledger_id' => $this->ids['customer'], 'debit' => 0, 'credit' => 2300, 'against_id' => $s],
        ]])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/receipt/{$rc}/approve")->assertOk();
        $q = 'from='.$this->date().'&to='.$this->date();

        // trial balance: period debits equal credits, closing = opening + movement
        $tb = $this->getJson("/api/reports/trial-balance?{$q}")->assertOk()->json();
        $rows = collect($tb['rows']);
        $this->assertEqualsWithDelta($rows->sum('period_debit'), $rows->sum('period_credit'), 0.01);
        foreach ($rows as $r) {
            $this->assertEqualsWithDelta($r['opening'] + $r['period_debit'] - $r['period_credit'], $r['closing'], 0.01);
            $this->assertNotEmpty($r['root']);
        }

        // receipt & payment: only the cash actually received from the customer (VAT deducted at source left out)
        $rp = $this->getJson("/api/reports/receipt-payment?{$q}")->assertOk()->json();
        $cust = collect($rp['receipts'])->firstWhere('id', $this->ids['customer']);
        $this->assertEquals(2000, $cust['amount']);
        $this->assertEqualsWithDelta($rp['opening'] + collect($rp['receipts'])->sum('amount') - collect($rp['payments'])->sum('amount'), $rp['closing'], 0.01);

        $cf = $this->getJson("/api/reports/cash-flow?{$q}")->assertOk()->json();
        $this->assertEqualsWithDelta($cf['opening'] + $cf['operating']['net'] + $cf['investing']['net'] + $cf['financing']['net'], $cf['closing'], 0.01);
        $this->assertEquals(2000, $cf['operating']['net']);

        $mv = $this->getJson("/api/reports/stock-movement?{$q}")->assertOk()->json();
        $item = collect($mv)->flatMap(fn ($l) => $l['items'])->firstWhere('id', $this->ids['fg']);
        $this->assertEquals(2, $item['outward']);
    }

    public function test_mis_statements(): void
    {
        $this->purchase($this->ids['fg'], 5, 600);
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertCreated()->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();
        $q = 'from='.$this->date().'&to='.$this->date();

        $this->getJson("/api/mis/local-sales?{$q}")->assertOk()->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.vat', 300);
        $this->getJson("/api/mis/local-purchase?{$q}")->assertOk()->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.value', 3000);
        $this->getJson("/api/mis/comparative-sales?{$q}")->assertOk()->assertJsonPath('rows.0.p2_value', 2000)->assertJsonPath('rows.0.d_qty', 2);
        $this->getJson("/api/mis/sales-payable?{$q}")->assertOk()->assertJsonPath('rows.0.vat', 300);
        $rev = $this->getJson("/api/mis/revenue?{$q}")->assertOk()->json();
        $this->assertEquals(300, $rev['rows'][0]['payable']);
        $this->assertEquals(round($rev['opening'] - $rev['rows'][0]['net_payable'] + $rev['rows'][0]['deposit'], 2), $rev['rows'][0]['closing']);
        foreach ($this->getJson("/api/mis/reconciliation?{$q}")->assertOk()->json('rows') as $r) {
            $this->assertEquals(0, $r['difference']);
        }
        $fg = collect($this->getJson("/api/mis/reconciliation?{$q}")->json('rows'))->firstWhere('id', $this->ids['fg']);
        $this->assertEquals(5, $fg['purchase']);
        $this->assertEquals(2, $fg['sales']);
        foreach (['direct-export', 'deemed-export', 'import-purchase', 'lc-purchase', 'rebate-adjustment', 'comparative-purchase', 'group-reconciliation', 'deviation',
            'stock-transfer', 'location-stock', 'negative-stock', 'comparative-production', 'coefficient-history', 'comparative-coefficient', 'consumption-history',
            'local-service', 'import-service', 'lc-service', 'vds-payable', 'comparative-service'] as $k) {
            $this->getJson("/api/mis/{$k}?{$q}")->assertOk()->assertJsonStructure(['rows']);
        }
        $loc = collect($this->getJson("/api/mis/location-stock?{$q}")->json('rows'))->firstWhere('id', $this->ids['fg']);
        $this->assertEquals(5, $loc['inward']);
        $this->assertEquals(300, $loc['outward_vat']);
        $this->getJson("/api/mis/unknown?{$q}")->assertNotFound();
    }
}
