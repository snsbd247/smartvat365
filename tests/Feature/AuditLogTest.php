<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;

class AuditLogTest extends VatTestCase
{
    public function test_changes_are_logged_without_passwords_and_only_admins_read_them(): void
    {
        $id = $this->purchase($this->ids['fg'], 1, 600);
        $rows = DB::table('audit_logs')->orderBy('id')->get();
        $this->assertSame(['create', 'approve'], $rows->pluck('action')->all());
        $this->assertSame('vouchers/purchase', $rows[1]->entity);
        $this->assertSame($id, (int) $rows[1]->record_id);
        $this->assertStringStartsWith('PL#', $rows[1]->record_no);

        $this->postJson('/api/password', ['current_password' => 'secret-pass', 'password' => 'new-secret-9', 'password_confirmation' => 'new-secret-9']);
        $last = DB::table('audit_logs')->orderByDesc('id')->first();
        $this->assertSame('change password', $last->action);
        $this->assertStringNotContainsString('secret', (string) $last->payload);

        $this->getJson('/api/audit-log')->assertOk()->assertJsonPath('total', 3);
        $this->actingAs($this->userWithRole('manager'));
        $this->getJson('/api/audit-log')->assertForbidden();
        $this->assertSame(3, DB::table('audit_logs')->count());   // reads are not logged
    }
}
