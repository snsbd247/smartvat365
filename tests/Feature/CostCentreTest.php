<?php

namespace Tests\Feature;

use App\Models\AccountGroup;
use App\Models\LedgerEntry;

class CostCentreTest extends VatTestCase
{
    public function test_income_and_expense_go_to_cost_centres(): void
    {
        $a = $this->postJson('/api/masters/cost-centres', ['name' => 'Factory A', 'category' => 'Unit', 'is_active' => true])->assertCreated()->json('id');
        $b = $this->postJson('/api/masters/cost-centres', ['name' => 'Factory B', 'is_active' => true])->assertCreated()->json('id');
        $this->postJson('/api/masters/cost-centres', ['name' => 'Factory A'])->assertJsonValidationErrors('name');

        // a sale booked to A: only the sales ledger row carries the centre
        $this->purchase($this->ids['fg'], 5, 600);
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]], ['cost_centre_id' => $a]))->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();
        $this->assertSame([$a], LedgerEntry::where('voucher_id', $s)->whereNotNull('cost_centre_id')->pluck('cost_centre_id')->all());

        // a journal: rent split between A and B against a creditor
        $exp = $this->postJson('/api/masters/ledgers', ['name' => 'Rent', 'account_group_id' => AccountGroup::where('name', 'Indirect Expenses')->value('id'), 'kind' => 'general', 'is_active' => true])->json('id');
        $j = $this->postJson('/api/vouchers/journal', ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'narration' => 'Rent', 'lines' => [
            ['ledger_id' => $exp, 'debit' => 300, 'credit' => 0, 'cost_centre_id' => $a],
            ['ledger_id' => $exp, 'debit' => 200, 'credit' => 0, 'cost_centre_id' => $b],
            ['ledger_id' => $this->ids['supplier'], 'debit' => 0, 'credit' => 500],
        ]])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/journal/{$j}/approve")->assertOk();

        $r = collect($this->getJson('/api/reports/cost-centres?from='.$this->date().'&to='.$this->date())->assertOk()->json())->keyBy('name');
        $this->assertEquals(2000, $r['Factory A']['income']);
        $this->assertEquals(300, $r['Factory A']['expense']);
        $this->assertEquals(1700, $r['Factory A']['net']);
        $this->assertEquals(-200, $r['Factory B']['net']);
    }
}
