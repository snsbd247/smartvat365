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
}
