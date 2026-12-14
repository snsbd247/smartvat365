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
        // Chak-Ka: the goods sent to the depot on Mushak-6.5
        $this->getJson("/api/reports/chak/ka?{$q}")->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.to_unit.name', 'Chattogram Depot')
            ->assertJsonPath('rows.0.qty', 4)->assertJsonPath('rows.0.value', 4000);
        // Chak-Kha: what each unit supplied, with VAT and SD
        $this->getJson("/api/reports/chak/kha?{$q}")->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.branch_id', $b2)
            ->assertJsonPath('rows.0.value', 3000)->assertJsonPath('rows.0.vat', 450)->assertJsonPath('rows.0.tax', 450);
        $this->getJson("/api/reports/chak/kha?{$q}&branch_id={$this->ids['branch']}")->assertJsonCount(0, 'rows');
        $this->getJson("/api/reports/chak/9?{$q}")->assertNotFound();

        // Mushak-7.1 takes the SD paid on imports only, not on this local purchase
        $this->getJson("/api/reports/mushak-7-1?{$q}")->assertOk()->assertJsonCount(0, 'imports')->assertJsonCount(0, 'exports');
        \App\Models\Voucher::whereKey($p)->update(['vtype' => 'IMPORT']);
        $this->getJson("/api/reports/mushak-7-1?{$q}")->assertJsonCount(1, 'imports')->assertJsonPath('imports.0.bill_no', 'SD-1')
            ->assertJsonPath('imports.0.sd', 2000)->assertJsonPath('imports.0.lines.0.qty', 10);
    }


    public function test_chak_1_inputs_and_chak_2_outputs(): void
    {
        $raw = $this->ids['raw']; $fg = $this->ids['fg'];
        $this->purchase($raw, 100, 50);
        \App\Models\Ledger::find($this->ids['supplier'])->update(['bin' => null, 'party_type' => 'unregistered']);
        $this->purchase($raw, 20, 50);
        $p = $this->postJson('/api/productions', ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'item_id' => $fg, 'qty' => 10, 'lines' => [['item_id' => $raw, 'qty' => 70, 'rate' => 50]]])->assertCreated()->json('id');
        $this->postJson("/api/productions/{$p}/approve")->assertOk();
        foreach (['local' => 3, 'export' => 2] as $type => $qty) {
            $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $fg, 'qty' => $qty, 'rate' => 900, 'sd_rate' => 0, 'vat_rate' => $type === 'export' ? 0 : 15]],
                ['supply_type' => $type]))->assertCreated()->json('id');
            $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();
        }
        $q = 'from='.$this->date().'&to='.$this->date();

        $c = $this->getJson("/api/reports/chak/1?{$q}")->assertOk()->assertJsonCount(1, 'rows')->json('rows.0.cols');
        $this->assertEquals(['qty' => 100, 'value' => 5000], $c['registered']);
        $this->assertEquals(['qty' => 20, 'value' => 1000], $c['unregistered']);
        $this->assertEquals(['qty' => 120, 'value' => 6000], $c['total']);
        $this->assertEquals(['qty' => 70, 'value' => 3500], $c['used']);
        $this->assertEquals(['qty' => 50, 'value' => 2500], $c['closing']);

        $this->getJson("/api/reports/mushak-7-1?{$q}")->assertOk()->assertJsonCount(1, 'exports')->assertJsonPath('exports.0.lines.0.qty', 2);

        $c = $this->getJson("/api/reports/chak/2?{$q}")->assertOk()->assertJsonCount(1, 'rows')->json('rows.0.cols');
        $this->assertEquals(['qty' => 10, 'value' => 3500], $c['production']);
        $this->assertEquals(['qty' => 3, 'value' => 2700], $c['local']);
        $this->assertEquals(['qty' => 2, 'value' => 1800], $c['export']);
        $this->assertEquals(['qty' => 5, 'value' => 4500], $c['supply']);
        $this->assertEquals(['qty' => 5, 'value' => 1750], $c['closing']);
    }
}
