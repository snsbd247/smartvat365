<?php

namespace Tests\Feature;

class VatReturnPrepareTest extends VatTestCase
{
    /** A new return is prepared, filled and submitted through the screens' API (prepare used to fail on a new return). */
    public function test_prepare_update_and_submit_a_new_return(): void
    {
        $p = now()->subMonth();
        $v = $this->postJson('/api/vat-returns/prepare', ['period_year' => $p->year, 'period_month' => $p->month])->assertOk()->json();
        $id = $v['id'] ?? $v['return']['id'];
        $this->putJson("/api/vat-returns/{$id}", ['return_type' => 'A', 'any_activity' => false,
            'declaration' => ['name' => 'Md. Karim', 'designation' => 'Manager (VAT)']])->assertOk();
        $this->postJson("/api/vat-returns/{$id}/submit")->assertOk();
        // the month is locked now; preparing it again opens an amended return (B)
        $this->postJson('/api/vat-returns/prepare', ['period_year' => $p->year, 'period_month' => $p->month])->assertOk();
    }
}
