<?php

namespace Tests\Feature;

use App\Models\Voucher;

class InvoiceVerifyTest extends VatTestCase
{
    public function test_mushak63_qr_verification_is_public_and_needs_the_secret_code(): void
    {
        $this->purchase($this->ids['fg'], 5, 600);
        $id = $this->postJson('/api/vouchers/sales', $this->salesBody([['item_id' => $this->ids['fg'], 'qty' => 2, 'rate' => 1000, 'sd_rate' => 0, 'vat_rate' => 15]]))
            ->assertCreated()->json('id');
        $code = $this->getJson("/api/vouchers/sales/{$id}")->assertOk()->json('verify_code');
        $this->assertSame(Voucher::verifyCodeFor($id), $code);

        // a draft is not an issued invoice yet
        $this->getJson("/api/verify/invoice/{$id}/{$code}")->assertNotFound();
        $this->postJson("/api/vouchers/sales/{$id}/approve")->assertOk();

        auth()->logout();
        $this->getJson("/api/verify/invoice/{$id}/{$code}")->assertOk()
            ->assertJsonPath('status', 'valid')->assertJsonPath('total_vat', 300)->assertJsonCount(1, 'lines');
        $this->getJson("/api/verify/invoice/{$id}/".str_repeat('a', 20))->assertNotFound();
        $this->getJson('/api/verify/invoice/'.($id + 1).'/'.$code)->assertNotFound();
    }
}
