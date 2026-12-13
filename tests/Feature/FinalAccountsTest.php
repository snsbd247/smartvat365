<?php

namespace Tests\Feature;

use App\Models\Item;

class FinalAccountsTest extends VatTestCase
{
    public function test_profit_and_balance_sheet_agree(): void
    {
        $fg = Item::find($this->ids['fg']);
        $fg->opening_qty = 5;
        $fg->opening_rate = 500;
        $fg->save();

        $this->purchase($this->ids['fg'], 10, 500);
        $id = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 6, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))->json('id');
        $this->postJson("/api/vouchers/sales/{$id}/approve")->assertOk();

        $fy = $this->company->financialYears()->first() ?? \App\Models\FinancialYear::first();
        $p = $this->getJson('/api/reports/profit-loss?from='.$fy->start_date->toDateString().'&to='.$this->date())->assertOk()->json();
        // sales 6,000; opening 2,500 + purchase 5,000 - closing 9 x 500 = 4,500 → cost 3,000 → profit 3,000
        $this->assertEquals(2500, $p['opening_stock']);
        $this->assertEquals(4500, $p['closing_stock']);
        $this->assertEquals(3000, $p['gross']);
        $this->assertEquals(3000, $p['net']);

        $b = $this->getJson('/api/reports/balance-sheet?to='.$this->date())->assertOk()->json();
        $this->assertEquals($b['total_assets'], $b['total_liabilities']);
        $this->assertEquals(3000, $b['profit_year']);
        $this->assertEquals(2500, $b['opening_difference']);   // opening stock with no capital entered
    }
}
