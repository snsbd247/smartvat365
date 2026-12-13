<?php

namespace Tests\Feature;

class IoDeclarationTest extends VatTestCase
{
    public function test_price_below_cost_cannot_be_submitted(): void
    {
        $body = fn ($price) => [
            'date' => $this->date(), 'effective_date' => $this->date(), 'item_id' => $this->ids['fg'], 'output_qty' => 10, 'sale_price' => $price,
            'inputs' => [['item_id' => $this->ids['raw'], 'qty' => 20, 'wastage_pct' => 5, 'rate' => 100]],
            'value_additions' => [['head' => 'Labour', 'amount' => 900]],
        ];
        // cost = (20 x 1.05 x 100 + 900) / 10 = 300 per unit
        $low = $this->postJson('/api/io-declarations', $body(299))->assertCreated()->assertJsonPath('material_cost', '2100.00')->json('id');
        $this->postJson("/api/io-declarations/{$low}/submit")->assertStatus(422);

        $ok = $this->postJson('/api/io-declarations', $body(300))->json('id');
        $this->postJson("/api/io-declarations/{$ok}/submit")->assertOk()->assertJsonPath('status', 'submitted');
        $this->putJson("/api/io-declarations/{$ok}", $body(400))->assertStatus(422);
        $this->getJson('/api/io-declarations/current?date='.$this->date())->assertJsonPath($this->ids['fg'].'.sale_price', '300.00');
    }

    public function test_raw_material_cannot_be_declared_or_be_its_own_input(): void
    {
        $this->postJson('/api/io-declarations', [
            'date' => $this->date(), 'effective_date' => $this->date(), 'item_id' => $this->ids['raw'], 'output_qty' => 1, 'sale_price' => 1,
            'inputs' => [['item_id' => $this->ids['fg'], 'qty' => 1, 'rate' => 1]],
        ])->assertStatus(422)->assertJsonValidationErrors('item_id');
        $this->postJson('/api/io-declarations', [
            'date' => $this->date(), 'effective_date' => $this->date(), 'item_id' => $this->ids['fg'], 'output_qty' => 1, 'sale_price' => 1,
            'inputs' => [['item_id' => $this->ids['fg'], 'qty' => 1, 'rate' => 1]],
        ])->assertStatus(422);
    }
}
