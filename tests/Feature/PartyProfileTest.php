<?php

namespace Tests\Feature;

class PartyProfileTest extends VatTestCase
{
    public function test_customer_and_supplier_profiles_list_their_documents_and_balance(): void
    {
        $this->purchase($this->ids['fg'], 10, 1000);
        $this->purchase($this->ids['raw'], 10, 100);
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1500, 'sd_rate' => 0, 'vat_rate' => 15],
            ['item_id' => $this->ids['raw'], 'qty' => 1, 'rate' => 200, 'sd_rate' => 0, 'vat_rate' => 15]],
            ['vehicle_no' => 'DHA-11', 'delivery_date' => $this->date()]))->assertCreated()->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();

        $c = $this->getJson("/api/parties/{$this->ids['customer']}/profile")->assertOk()
            ->assertJsonPath('party.kind', 'customer')
            // one delivery challan per product of the invoice
            ->assertJsonCount(1, 'sales_invoices')->assertJsonCount(2, 'delivery_challans')
            ->assertJsonPath('delivery_challans.0.vehicle_no', 'DHA-11')
            ->assertJsonPath('delivery_challans.1.item.code', 'RM-1')
            ->assertJsonPath('sales_invoices.0.lines.0.item.code', 'FG-1')
            ->assertJsonPath('summary.invoices', 1)->json('summary');
        $this->assertEquals(3680, $c['invoiced']);
        $this->assertEquals(3680, $c['balance']);
        $dc = $this->getJson("/api/parties/{$this->ids['customer']}/profile")->json('delivery_challans');
        $this->assertStringEndsWith('-DC1', $dc[0]['challan_no']);
        $this->assertStringEndsWith('-DC2', $dc[1]['challan_no']);
        $this->assertSame('Receivable', $c['balance_label']);

        $sp = $this->getJson("/api/parties/{$this->ids['supplier']}/profile")->assertOk()
            ->assertJsonCount(2, 'purchase_invoices')->assertJsonCount(2, 'purchase_challans')->assertJsonCount(2, 'goods_receipts')
            ->assertJsonMissingPath('sales_invoices')->json();
        $this->assertStringStartsWith('CH-', $sp['purchase_challans'][0]['supplier_challan_no']);
        $this->assertEquals(12650, $sp['summary']['balance']);
        $this->assertSame('Payable', $sp['summary']['balance_label']);

        // the period filter hides documents outside it; non-party ledgers have no profile
        $this->getJson("/api/parties/{$this->ids['customer']}/profile?to=2000-01-01")->assertJsonCount(0, 'sales_invoices');
        $this->getJson("/api/parties/{$this->ids['sales_ledger']}/profile")->assertNotFound();
    }

    public function test_contract_challans_received_and_issued_with_statement(): void
    {
        $base = ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'party_id' => $this->ids['customer'], 'contract_no' => 'K-1'];

        // as contract manufacturer: inputs received from the owner need the owner's challan number
        $this->postJson('/api/contract-challans', $base + ['direction' => 'receive', 'lines' => [['item_id' => $this->ids['raw'], 'qty' => 100, 'rate' => 50]]])
            ->assertStatus(422)->assertJsonValidationErrors('party_challan_no');
        $in = $this->postJson('/api/contract-challans', $base + ['direction' => 'receive', 'party_challan_no' => 'OWN-7', 'party_challan_date' => $this->date(),
            'lines' => [['item_id' => $this->ids['raw'], 'qty' => 100, 'rate' => 50]]])->assertCreated()->json();
        $this->assertStringStartsWith('CR#', $in['number']);
        $this->assertSame('OWN-7', $in['party_challan_no']);
        $out = $this->postJson('/api/contract-challans', $base + ['direction' => 'return', 'party_challan_no' => 'ignored',
            'lines' => [['item_id' => $this->ids['fg'], 'qty' => 20, 'rate' => 300]]])->assertCreated()->json();
        $this->assertStringStartsWith('CM#', $out['number']);
        $this->assertNull($out['party_challan_no']);

        // only approved challans count in the statement
        $this->getJson('/api/contract-challans/statement')->assertJsonCount(0, 'rows');
        $this->postJson("/api/contract-challans/{$in['id']}/approve")->assertOk();
        $this->postJson("/api/contract-challans/{$out['id']}/approve")->assertOk();

        $row = $this->getJson('/api/contract-challans/statement?party_id='.$this->ids['customer'])->assertOk()
            ->assertJsonCount(1, 'rows')->json('rows.0');
        $this->assertSame('manufacturer', $row['role']);
        $this->assertSame('K-1', $row['contract_no']);
        $this->assertEquals(100, $row['input_qty']);
        $this->assertEquals(5000, $row['input_value']);
        $this->assertEquals(20, $row['output_qty']);
        $this->assertSame('FG-1', $row['outputs'][0]['code']);

        // the customer's profile shows its contract challans
        $this->getJson("/api/parties/{$this->ids['customer']}/profile")->assertJsonCount(2, 'contract_challans');
        $this->getJson('/api/contract-challans?q=OWN-7')->assertJsonCount(1);
    }
}
