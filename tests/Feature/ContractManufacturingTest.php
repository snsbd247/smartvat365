<?php

namespace Tests\Feature;

/**
 * We manufacture for an owner: its raw materials come in under its Mushak-6.4, production uses them,
 * the finished goods go out on our Mushak-6.3 and the unused raw materials go back on our Mushak-6.4.
 */
class ContractManufacturingTest extends VatTestCase
{
    private function challan(array $body): array
    {
        return $this->postJson('/api/contract-challans', $body + ['date' => $this->date(), 'branch_id' => $this->ids['branch'],
            'location_id' => $this->ids['store'], 'party_id' => $this->ids['customer'], 'contract_no' => 'K-9'])->assertCreated()->json();
    }

    public function test_owner_inputs_used_in_production_delivered_on_6_3_and_unused_inputs_returned_on_6_4(): void
    {
        $raw = $this->ids['raw'];
        $in = $this->challan(['direction' => 'receive', 'party_challan_no' => 'OWN-1', 'lines' => [['item_id' => $raw, 'qty' => 100, 'rate' => 0]]]);
        $this->assertEquals(0, $this->stock($raw));          // a draft moves nothing
        $this->postJson("/api/contract-challans/{$in['id']}/approve")->assertOk();
        $this->assertEquals(100, $this->stock($raw, $this->ids['store']));

        // production for the owner uses 70 of its 100
        $p = $this->postJson('/api/productions', ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'item_id' => $this->ids['fg'], 'qty' => 10, 'contract_party_id' => $this->ids['customer'], 'contract_no' => 'K-9',
            'lines' => [['item_id' => $raw, 'qty' => 70, 'rate' => 0]]])->assertCreated()->assertJsonPath('contract_party.id', $this->ids['customer'])->json('id');
        $this->postJson("/api/productions/{$p}/approve")->assertOk();
        $this->assertEquals(30, $this->stock($raw));

        // finished goods delivered to the owner on Mushak-6.3
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 10, 'rate' => 200, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertCreated()->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();

        // the unused 30 are offered for return; more than that is refused
        $this->getJson('/api/contract-challans/balance?party_id='.$this->ids['customer'].'&contract_no=K-9')
            ->assertJsonPath('rows.0.received', 100)->assertJsonPath('rows.0.consumed', 70)->assertJsonPath('rows.0.balance', 30);
        $tooMuch = $this->challan(['direction' => 'return_inputs', 'lines' => [['item_id' => $raw, 'qty' => 31]]]);
        $this->postJson("/api/contract-challans/{$tooMuch['id']}/approve")->assertStatus(422);
        $this->postJson("/api/contract-challans/{$tooMuch['id']}/cancel")->assertOk();

        $back = $this->challan(['direction' => 'return_inputs', 'lines' => [['item_id' => $raw, 'qty' => 30]]]);
        $this->assertStringStartsWith('CM#', $back['number']);
        $this->postJson("/api/contract-challans/{$back['id']}/approve")->assertOk();
        $this->assertEquals(0, $this->stock($raw));

        $row = $this->getJson('/api/contract-challans/statement')->assertJsonCount(1, 'rows')->json('rows.0');
        $this->assertSame('manufacturer', $row['role']);
        $this->assertEquals(10, $row['produced_qty']);
        $this->assertEquals(0, $row['balance_qty']);
        $this->assertEquals(['received' => 100, 'consumed' => 70, 'returned' => 30, 'balance' => 0],
            array_intersect_key($row['materials'][0], array_flip(['received', 'consumed', 'returned', 'balance'])));

        // stock reports see the contract movements and still reconcile
        $q = 'from='.$this->date().'&to='.$this->date();
        $sum = collect($this->getJson("/api/reports/stock-summary?{$q}")->json())->firstWhere('id', $raw);
        $this->assertEquals(100, $sum['inward']);
        $this->assertEquals(100, $sum['outward']);
        $book = $this->getJson("/api/reports/mushak/6.1?{$q}&item_id={$raw}")->json();
        $this->assertEquals(0, $book['closing_qty']);
        $rec = collect($this->getJson("/api/mis/reconciliation?{$q}")->json('rows'))->firstWhere('id', $raw);
        $this->assertEquals(100, $rec['contract_in']);
        $this->assertEquals(30, $rec['contract_out']);
        $this->assertEquals(0, $rec['difference']);

        // received goods already used cannot be cancelled out of the books
        $this->postJson("/api/contract-challans/{$in['id']}/cancel")->assertStatus(422);
    }
}
