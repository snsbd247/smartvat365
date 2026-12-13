<?php

namespace Tests\Feature;

use App\Models\VatReturn;
use Illuminate\Support\Carbon;

class ReturnApplicationTest extends VatTestCase
{
    private function submittedReturn(int $y, int $m): VatReturn
    {
        $v = new VatReturn(['period_year' => $y, 'period_month' => $m, 'revision' => 0, 'return_type' => 'A', 'any_activity' => true,
            'submission_date' => $this->date(), 'notes' => ['16' => ['amount' => 5000]], 'vat_payable' => 0, 'sd_payable' => 0]);
        $v->company_id = $this->company->id;
        $v->status = 'submitted';
        $v->save();

        return $v;
    }

    public function test_late_submission_needs_a_date_after_the_due_date_and_an_unsubmitted_month(): void
    {
        $p = Carbon::now()->subMonth();
        $due = Carbon::create($p->year, $p->month, 15)->addMonth();
        $body = ['form' => '9.3', 'period_year' => $p->year, 'period_month' => $p->month, 'date' => $this->date(), 'reason' => 'Staff on leave'];

        $this->postJson('/api/return-applications', $body + ['proposed_date' => $due->toDateString()])->assertStatus(422)->assertJsonValidationErrors('proposed_date');
        $id = $this->postJson('/api/return-applications', $body + ['proposed_date' => max($due->copy()->addDays(5), now())->toDateString()])
            ->assertCreated()->assertJsonPath('due_date', $due->toDateString())->json('id');

        $this->postJson("/api/return-applications/{$id}/decide", ['decision' => 'approved', 'approval_no' => 'A', 'approval_date' => $this->date()])->assertStatus(422);
        $this->postJson("/api/return-applications/{$id}/submit")->assertOk();
        $this->postJson("/api/return-applications/{$id}/decide", ['decision' => 'approved', 'approval_date' => $this->date()])->assertJsonValidationErrors('approval_no');
        $this->postJson("/api/return-applications/{$id}/decide", ['decision' => 'approved', 'approval_no' => 'A-1', 'approval_date' => $this->date()])->assertJsonPath('status', 'approved');
        $this->postJson("/api/return-applications/{$id}/cancel")->assertStatus(422);

        $this->submittedReturn($p->year, $p->month);
        $this->postJson('/api/return-applications', $body + ['proposed_date' => now()->addMonth()->toDateString()])->assertJsonValidationErrors('period_month');
    }

    public function test_correction_needs_a_submitted_return(): void
    {
        $p = Carbon::now()->subMonth();
        $body = ['form' => '9.4', 'period_year' => $p->year, 'period_month' => $p->month, 'date' => $this->date(), 'reason' => 'Missed invoice',
            'corrections' => [['nature' => 'Local purchase', 'note' => '16', 'existing' => '5,000.00', 'corrected' => '6,000.00']]];

        $this->postJson('/api/return-applications', $body)->assertStatus(422)->assertJsonValidationErrors('period_month');
        $v = $this->submittedReturn($p->year, $p->month);
        $this->getJson("/api/return-applications/return-data?period_year={$p->year}&period_month={$p->month}")->assertOk()->assertJsonPath('notes.0.amount', 5000);
        $this->postJson('/api/return-applications', array_merge($body, ['corrections' => []]))->assertJsonValidationErrors('corrections');
        $this->postJson('/api/return-applications', $body)->assertCreated()->assertJsonPath('vat_return_id', $v->id)->assertJsonPath('corrections.0.corrected', '6,000.00');
    }
}
