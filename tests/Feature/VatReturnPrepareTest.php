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

    /** Sub-forms: one row per item, adding up to the notes of the return. */
    public function test_subforms_agree_with_the_return(): void
    {
        $this->purchase($this->ids['raw'], 100, 50);
        $this->purchase($this->ids['raw'], 20, 50);
        $this->purchase($this->ids['fg'], 10, 500);
        foreach ([2, 3] as $qty) {
            $s = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => $qty, 'rate' => 900, 'sd_rate' => 0, 'vat_rate' => 15]]))->assertCreated()->json('id');
            $this->postJson("/api/vouchers/sales/{$s}/approve")->assertOk();
        }
        $d = \Illuminate\Support\Carbon::parse($this->date());
        $id = $this->postJson('/api/vat-returns/prepare', ['period_year' => $d->year, 'period_month' => $d->month])->assertOk()->json('return.id');
        $this->putJson("/api/vat-returns/{$id}", ['return_type' => 'A', 'any_activity' => true, 'declaration' => ['name' => 'Md. Karim', 'designation' => 'Manager'],
            'challans' => [['note' => 58, 'challan_no' => 'T-1', 'date' => $this->date(), 'bank' => 'Sonali Bank', 'amount' => 100]]])->assertOk();

        $f = collect($this->getJson("/api/vat-returns/{$id}/subforms")->assertOk()->json('subforms'))->keyBy('note');
        $this->assertSame([4, 14, 58], $f->keys()->all());
        $this->assertCount(1, $f[4]['rows']);
        $this->assertEquals([5, 4500, 675], [$f[4]['rows'][0]['qty'], $f[4]['rows'][0]['value'], $f[4]['rows'][0]['vat']]);
        $this->assertCount(2, $f[14]['rows']);
        $this->assertTrue($f->every(fn ($x) => $x['matches']));

        // the same figures after submission
        $this->postJson("/api/vat-returns/{$id}/submit")->assertOk();
        $f = collect($this->getJson("/api/vat-returns/{$id}/subforms")->assertOk()->json('subforms'));
        $this->assertCount(3, $f);
        $this->assertTrue($f->every(fn ($x) => $x['matches']));
    }
}
