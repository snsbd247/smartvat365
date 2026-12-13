<?php

namespace Tests\Feature;

class SalesOrderTest extends VatTestCase
{
    private function order(float $qty): int
    {
        $id = $this->postJson('/api/sales-orders', [
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'party_id' => $this->ids['customer'],
            'lines' => [['item_id' => $this->ids['fg'], 'qty' => $qty, 'rate' => 1000]],
        ])->assertCreated()->json('id');

        return $id;
    }

    public function test_invoice_cannot_exceed_pending_quantity(): void
    {
        $this->purchase($this->ids['fg'], 50, 600);
        $so = $this->order(10);
        $line = fn ($q) => [['item_id' => $this->ids['fg'], 'qty' => $q, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]];

        // a draft order cannot be invoiced
        $this->postJson('/api/vouchers/sales', $this->salesBody($line(1), ['sales_order_id' => $so]))->assertStatus(422);
        $this->postJson("/api/sales-orders/{$so}/approve")->assertOk();

        $this->postJson('/api/vouchers/sales', $this->salesBody($line(6), ['sales_order_id' => $so]))->assertCreated();
        $this->postJson('/api/vouchers/sales', $this->salesBody($line(5), ['sales_order_id' => $so]))->assertStatus(422);
        $this->postJson('/api/vouchers/sales', $this->salesBody($line(4), ['sales_order_id' => $so]))->assertCreated();

        $this->getJson("/api/sales-orders/{$so}")->assertOk()->assertJsonPath('pending_qty', 0)->assertJsonPath('lines.0.invoiced', 10);
        $this->postJson("/api/sales-orders/{$so}/cancel")->assertStatus(422);
    }
}
