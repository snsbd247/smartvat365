<?php

namespace Tests\Feature;

use App\Models\Ledger;
use App\Models\LedgerEntry;
use App\Models\Voucher;
use Illuminate\Support\Carbon;

class FixedAssetTest extends VatTestCase
{
    public function test_depreciation_runs_post_journals_and_track_wdv(): void
    {
        $fy = \App\Models\FinancialYear::where('start_date', '<=', $this->date())->where('end_date', '>=', $this->date())->firstOrFail();
        $start = $fy->start_date->toDateString();
        // straight line 10% on (120,000 - 12,000) from the FY start; 30 days = 108000*10%*30/365
        $sl = $this->postJson('/api/fixed-assets', ['code' => 'FA-1', 'name' => 'Lathe', 'purchase_date' => $start, 'cost' => 120000, 'salvage_value' => 12000,
            'method' => 'straight_line', 'rate_pct' => 10])->assertCreated()->json('id');
        // reducing balance 20% with 10,000 charged before; WDV 40,000
        $rb = $this->postJson('/api/fixed-assets', ['code' => 'FA-2', 'name' => 'Van', 'purchase_date' => $start, 'cost' => 50000, 'method' => 'reducing_balance',
            'rate_pct' => 20, 'opening_depreciation' => 10000])->assertCreated()->json('id');
        $this->postJson('/api/fixed-assets', ['code' => 'FA-1', 'name' => 'x', 'purchase_date' => $start, 'cost' => 1, 'method' => 'straight_line', 'rate_pct' => 5])->assertJsonValidationErrors('code');

        $to = Carbon::parse($start)->addDays(29)->toDateString();
        $pre = $this->getJson("/api/depreciation-runs/preview?period_from={$start}&period_to={$to}")->assertOk()->json();
        $this->assertEquals(round(108000 * 0.10 * 30 / 365, 2), $pre['rows'][0]['amount']);
        $this->assertEquals(round(40000 * 0.20 * 30 / 365, 2), $pre['rows'][1]['amount']);

        $run = $this->postJson('/api/depreciation-runs', ['period_from' => $start, 'period_to' => $to])->assertCreated()->json();
        $this->assertEquals($pre['total'], $run['total']);
        $v = Voucher::find($run['voucher_id']);
        $this->assertSame('approved', $v->status);
        $this->assertEquals($pre['total'], LedgerEntry::where('voucher_id', $v->id)->where('ledger_id', Ledger::system('depreciation')->id)->sum('debit'));
        $this->assertEquals($pre['total'], LedgerEntry::where('voucher_id', $v->id)->where('ledger_id', Ledger::system('accum_depreciation')->id)->sum('credit'));

        // overlapping period refused; cost locked while posted; journal cannot be cancelled on its own
        $this->postJson('/api/depreciation-runs', ['period_from' => $start, 'period_to' => $to])->assertJsonValidationErrors('period_from');
        $this->putJson("/api/fixed-assets/{$sl}", ['code' => 'FA-1', 'name' => 'Lathe', 'purchase_date' => $start, 'cost' => 130000, 'salvage_value' => 12000, 'method' => 'straight_line', 'rate_pct' => 10])
            ->assertJsonValidationErrors('cost');
        $this->putJson("/api/fixed-assets/{$sl}", ['code' => 'FA-1', 'name' => 'Lathe CNC', 'purchase_date' => $start, 'cost' => 120000, 'salvage_value' => 12000, 'method' => 'straight_line', 'rate_pct' => 10])->assertOk();
        $this->postJson("/api/vouchers/journal/{$v->id}/cancel")->assertStatus(422);
        $this->deleteJson("/api/fixed-assets/{$sl}")->assertStatus(422);

        $reg = collect($this->getJson("/api/fixed-assets?as_on={$to}")->json())->keyBy('code');
        $this->assertEquals(round(50000 - 10000 - $pre['rows'][1]['amount'], 2), $reg['FA-2']['wdv']);

        // the next run starts from the new WDV; then cancel it, then the first
        $from2 = Carbon::parse($to)->addDay()->toDateString();
        $to2 = Carbon::parse($from2)->addDays(29)->toDateString();
        $wdv2 = 40000 - $pre['rows'][1]['amount'];
        $run2 = $this->postJson('/api/depreciation-runs', ['period_from' => $from2, 'period_to' => $to2])->assertCreated()->json();
        $this->assertEquals(round($wdv2 * 0.20 * 30 / 365, 2), collect($run2['lines'])->firstWhere('fixed_asset_id', $rb)['amount']);
        $this->postJson("/api/depreciation-runs/{$run['id']}/cancel")->assertStatus(422);
        $this->postJson("/api/depreciation-runs/{$run2['id']}/cancel")->assertOk()->assertJsonPath('status', 'cancelled');
        $this->assertSame(0, LedgerEntry::where('voucher_id', $run2['voucher_id'])->count());
        $this->postJson("/api/depreciation-runs/{$run['id']}/cancel")->assertOk();
        $this->assertEquals(10000, collect($this->getJson("/api/fixed-assets?as_on={$to2}")->json())->firstWhere('code', 'FA-2')['depreciation']);
    }
}
