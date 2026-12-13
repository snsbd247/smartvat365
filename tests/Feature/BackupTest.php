<?php

namespace Tests\Feature;

use App\Services\CompanySetup;

class BackupTest extends VatTestCase
{
    public function test_admin_downloads_a_gzip_sql_backup_only_on_a_single_company_install(): void
    {
        $this->actingAs($this->userWithRole('manager'));
        $this->post('/api/backup')->assertForbidden();

        $this->actingAs($this->admin);
        $res = $this->post('/api/backup')->assertOk()->assertHeader('Content-Type', 'application/gzip');
        $sql = gzdecode(file_get_contents($res->baseResponse->getFile()->getPathname()));
        $this->assertStringContainsString('CREATE TABLE `vouchers`', $sql);
        $this->assertStringContainsString('Test Co Ltd', $sql);

        CompanySetup::create(['name' => 'Second Co', 'bin' => '000000003-0101', 'address' => 'Khulna']);
        $this->postJson('/api/backup')->assertStatus(422);
    }
}
