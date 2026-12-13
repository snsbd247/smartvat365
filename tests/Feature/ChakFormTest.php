<?php

namespace Tests\Feature;

class ChakFormTest extends VatTestCase
{
    public function test_branch_statements_and_sd_inputs(): void
    {
        $b2 = $this->postJson('/api/masters/branches', ['name' => 'Chattogram Depot', 'is_head_office' => false])->assertCreated()->json('id');
        $l2 = $this->postJson('/api/masters/locations', ['name' => 'Depot Store', 'branch_id' => $b2])->assertCreated()->json('id');

        // head office buys with SD (feeds Mushak-7.1), transfers to the depot, the depot sells
        $p = $this->postJson('/api/vouchers/purchase', [
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'party_id' => $this->ids['supplier'], 'account_ledger_id' => $this->ids['purchase_ledger'], 'supply_type' => 'local',
            'supplier_challan_no' => 'SD-1', 'supplier_challan_date' => $this->date(),
            'lines' => [['item_id' => $this->ids['fg'], 'qty' => 10, 'rate' => 1000, 'sd_rate' => 20, 'vat_rate' => 15, 'rebatable' => true]],
        ])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/purchase/{$p}/approve")->assertOk();
        $t = $this->postJson('/api/stock-transfers', ['date' => $this->date(), 'from_location_id' => $this->ids['store'], 'to_location_id' => $l2,
            'lines' => [['item_id' => $this->ids['fg'], 'qty' => 4, 'rate' => 1000]]])->assertCreated()->json('id');
        $this->postJson("/api/stock-transfers/{$t}/approve")->assertOk();
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1500, 'sd_rate' => 0, 'vat_rate' => 15]],
            ['branch_id' => $b2, 'location_id' => $l2]))->assertCreated()->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();

        $q = 'from='.$this->date().'&to='.$this->date();
        $this->getJson("/api/reports/chak/ka?{$q}")->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.branch_id', $b2)->assertJsonPath('rows.0.vat', 450);
        $this->getJson("/api/reports/chak/ka?{$q}&branch_id={$this->ids['branch']}")->assertJsonCount(0, 'rows');
        $this->getJson("/api/reports/chak/kha?{$q}")->assertJsonPath('rows.0.invoice_no', 'SD-1')->assertJsonPath('rows.0.sd', 2000);

        $sum = collect($this->getJson("/api/reports/chak/1?{$q}")->json('rows'))->keyBy('branch_id');
        $this->assertEquals(450, $sum[$b2]['net_vat']);
        $this->assertEquals(-1800, $sum[$this->ids['branch']]['net_vat']);     // input 15% on (10000 + 2000 SD)

        $this->getJson("/api/reports/chak/2?{$q}&branch_id={$b2}")->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.direction', 'in');
        $this->getJson("/api/reports/chak/2?{$q}&branch_id={$this->ids['branch']}")->assertJsonPath('rows.0.direction', 'out');
        $this->getJson("/api/reports/chak/9?{$q}")->assertNotFound();

        $this->getJson('/api/reports/sd-inputs?from='.$this->date())->assertJsonCount(1)->assertJsonPath('0.id', $p);
    }
}
