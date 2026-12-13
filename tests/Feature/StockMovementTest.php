<?php

namespace Tests\Feature;

use App\Models\Location;

class StockMovementTest extends VatTestCase
{
    public function test_transfer_moves_stock_between_locations_only_when_approved(): void
    {
        $this->purchase($this->ids['raw'], 100, 100);
        $l = new Location(['name' => 'Factory', 'branch_id' => $this->ids['branch']]);
        $l->company_id = $this->company->id;
        $l->save();

        $id = $this->postJson('/api/stock-transfers', [
            'date' => $this->date(), 'from_location_id' => $this->ids['store'], 'to_location_id' => $l->id,
            'lines' => [['item_id' => $this->ids['raw'], 'qty' => 30, 'rate' => 100]],
        ])->assertCreated()->json('id');
        $this->assertEquals(0, $this->stock($this->ids['raw'], $l->id));

        $this->postJson("/api/stock-transfers/{$id}/approve")->assertOk();
        $this->assertEquals(70, $this->stock($this->ids['raw'], $this->ids['store']));
        $this->assertEquals(30, $this->stock($this->ids['raw'], $l->id));
        $this->assertEquals(100, $this->stock($this->ids['raw']));

        // more than the sending location holds
        $big = $this->postJson('/api/stock-transfers', [
            'date' => $this->date(), 'from_location_id' => $l->id, 'to_location_id' => $this->ids['store'],
            'lines' => [['item_id' => $this->ids['raw'], 'qty' => 31, 'rate' => 100]],
        ])->json('id');
        $this->postJson("/api/stock-transfers/{$big}/approve")->assertStatus(422);
    }

    public function test_disposal_writes_off_stock_after_approval(): void
    {
        $buy = $this->purchase($this->ids['raw'], 40, 100);
        $id = $this->postJson('/api/disposals', [
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'], 'against_id' => $buy,
            'reason' => 'Damaged', 'lines' => [['item_id' => $this->ids['raw'], 'qty' => 10, 'rate' => 100]],
        ])->assertCreated()->assertJsonPath('total_vat', '150.00')->json('id');

        $this->postJson("/api/disposals/{$id}/dispose", ['approval_no' => 'A1', 'approval_date' => $this->date(), 'disposal_date' => $this->date()])->assertStatus(422);
        $this->postJson("/api/disposals/{$id}/apply")->assertOk();
        $this->assertEquals(40, $this->stock($this->ids['raw']));
        $this->postJson("/api/disposals/{$id}/dispose", ['approval_no' => 'A1', 'approval_date' => $this->date(), 'disposal_date' => $this->date()])->assertOk();
        $this->assertEquals(30, $this->stock($this->ids['raw']));

        $this->postJson('/api/disposals', [
            'date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'], 'against_id' => $buy,
            'reason' => 'Too many', 'lines' => [['item_id' => $this->ids['raw'], 'qty' => 41, 'rate' => 100]],
        ])->assertStatus(422);
    }

    public function test_finished_goods_damage_writes_off_but_wastage_settlement_does_not(): void
    {
        $this->purchase($this->ids['fg'], 10, 600);
        $done = ['approval_no' => 'A1', 'approval_date' => $this->date(), 'disposal_date' => $this->date()];
        $base = ['date' => $this->date(), 'branch_id' => $this->ids['branch'], 'location_id' => $this->ids['store'], 'reason' => 'Broken'];

        $fd = $this->postJson('/api/disposals', $base + ['form' => '4.5', 'source' => 'stock', 'lines' => [['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 600]]])
            ->assertCreated()->assertJsonPath('form', '4.5')->json();
        $this->assertStringStartsWith('FD#000001', $fd['number']);
        $this->postJson("/api/disposals/{$fd['id']}/apply")->assertOk();
        $this->postJson("/api/disposals/{$fd['id']}/dispose", $done)->assertOk();
        $this->assertEquals(8, $this->stock($this->ids['fg']));

        // 4.6 needs a sales invoice and is a register only
        $this->postJson('/api/disposals', $base + ['form' => '4.6', 'lines' => [['item_id' => $this->ids['fg'], 'qty' => 1, 'rate' => 1]]])
            ->assertStatus(422)->assertJsonValidationErrors('against_id');
        $si = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 3, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))->json('id');
        $this->postJson("/api/vouchers/sales/{$si}/approve")->assertOk();
        $ws = $this->postJson('/api/disposals', $base + ['form' => '4.6', 'against_id' => $si, 'lines' => [['item_id' => $this->ids['fg'], 'qty' => 3, 'rate' => 1000]]])
            ->assertCreated()->json();
        $this->assertStringStartsWith('WS#000001', $ws['number']);
        $this->postJson("/api/disposals/{$ws['id']}/apply")->assertOk();
        $this->postJson("/api/disposals/{$ws['id']}/dispose", $done)->assertOk();
        $this->assertEquals(5, $this->stock($this->ids['fg']));

        $this->getJson('/api/disposals?form=4.5')->assertJsonCount(1);
        $this->getJson('/api/disposals?form=4.4')->assertJsonCount(0);
    }
}
