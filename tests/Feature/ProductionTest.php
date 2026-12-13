<?php

namespace Tests\Feature;

class ProductionTest extends VatTestCase
{
    private function body(float $made, float $used): array
    {
        return ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'],
            'item_id' => $this->ids['fg'], 'qty' => $made, 'value_addition' => 500,
            'lines' => [['item_id' => $this->ids['raw'], 'qty' => $used, 'rate' => 100]]];
    }

    public function test_production_moves_stock_and_costs_the_goods_made(): void
    {
        $this->purchase($this->ids['raw'], 100, 100);
        $big = $this->postJson('/api/productions', $this->body(10, 101))->assertCreated()->json('id');
        $this->postJson("/api/productions/{$big}/approve")->assertStatus(422);

        $id = $this->postJson('/api/productions', $this->body(10, 30))->assertCreated()
            ->assertJsonPath('material_cost', '3000.00')->assertJsonPath('total_cost', '3500.00')->json('id');
        $this->assertEquals(0, $this->stock($this->ids['fg']));
        $this->postJson("/api/productions/{$id}/approve")->assertOk();
        $this->assertEquals(10, $this->stock($this->ids['fg']));
        $this->assertEquals(70, $this->stock($this->ids['raw']));

        // the goods made carry their production cost (350 a piece) into the item book
        $book = $this->getJson('/api/reports/mushak/6.2?item_id='.$this->ids['fg'].'&from='.$this->date().'&to='.$this->date())->json();
        $this->assertEquals(3500, $book['closing_value']);

        // once sold, the production cannot be cancelled
        $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 5, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))->json('id');
        $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();
        $this->postJson("/api/productions/{$id}/cancel")->assertStatus(422);
        $this->postJson("/api/vouchers/sales/{$s}/cancel")->assertOk();
        $this->postJson("/api/productions/{$id}/cancel")->assertOk();
        $this->assertEquals(100, $this->stock($this->ids['raw']));
        $this->assertEquals(0, $this->stock($this->ids['fg']));
    }

    public function test_finished_good_cannot_be_its_own_input_and_raw_material_cannot_be_made(): void
    {
        $b = $this->body(1, 1);
        $b['lines'][0]['item_id'] = $this->ids['fg'];
        $this->postJson('/api/productions', $b)->assertJsonValidationErrors('lines.0.item_id');
        $b = $this->body(1, 1);
        $b['item_id'] = $this->ids['raw'];
        $this->postJson('/api/productions', $b)->assertJsonValidationErrors('item_id');
    }
}
