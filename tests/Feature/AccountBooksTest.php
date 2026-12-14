<?php

namespace Tests\Feature;

class AccountBooksTest extends VatTestCase
{
    public function test_registers_day_book_cash_book_and_all_item_mushak_books(): void
    {
        $p = $this->postJson('/api/vouchers/purchase', [
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'party_id' => $this->ids['supplier'], 'account_ledger_id' => $this->ids['purchase_ledger'], 'supply_type' => 'local',
            'supplier_challan_no' => 'CH-9', 'supplier_challan_date' => $this->date(),
            'lines' => [['item_id' => $this->ids['fg'], 'qty' => 10, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15, 'rebatable' => true]],
        ])->assertCreated()->json('id');
        $this->postJson("/api/vouchers/purchase/{$p}/approve")->assertOk();
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1500, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertCreated()->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();

        $q = 'from='.$this->date().'&to='.$this->date();
        $this->getJson("/api/reports/register/sales?{$q}")->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.vat', 450);
        $this->getJson("/api/reports/register/purchase?{$q}")->assertJsonCount(1, 'rows')->assertJsonPath('rows.0.challan_no', 'CH-9')
            ->assertJsonPath('rows.0.value', 10000);
        $this->getJson("/api/reports/register/other?{$q}")->assertNotFound();

        $day = $this->getJson("/api/reports/day-book?{$q}")->assertOk()->json('rows');
        $this->assertCount(2, $day);
        foreach ($day as $v) {
            $this->assertEquals(collect($v['entries'])->sum('debit'), collect($v['entries'])->sum('credit'));
        }
        $this->getJson("/api/reports/day-book?{$q}&vtype=SALES")->assertJsonCount(1, 'rows');
        $this->getJson("/api/reports/cash-book/cash?{$q}")->assertOk()->assertJsonStructure(['books']);

        // Mushak-6.1 / 6.2 without an item: every item with book entries, with row-wise opening and values
        $all = $this->getJson("/api/reports/mushak/6.1?{$q}")->assertJsonPath('all', true)->json('books');
        $this->assertCount(1, $all);
        $row = $all[0]['rows'][0];
        $this->assertEquals(10000, $row['move_value']);
        $this->assertEquals($row['open_qty'] + 10, $row['balance']);
        $this->getJson("/api/reports/mushak/6.2?{$q}")->assertJsonPath('books.0.item.id', $this->ids['fg']);
    }
}
