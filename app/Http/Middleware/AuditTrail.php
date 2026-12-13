<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;

/** Writes one audit_logs row for every API request that changes data (anything but GET), after it ran. */
class AuditTrail
{
    private const SECRET = ['password', 'password_confirmation', 'current_password', 'new_password', '_token'];
    private const VERBS = ['approve', 'cancel', 'submit', 'apply', 'dispose', 'decide', 'close', 'prepare', 'logout', 'year', 'password', 'backup'];

    public function handle(Request $r, Closure $next): Response
    {
        $before = $r->user();   // logout clears the user, so remember who it was
        $res = $next($r);
        if (in_array($r->method(), ['GET', 'HEAD', 'OPTIONS'], true)) return $res;
        try {
            $this->write($r, $res, $r->user() ?? $before);
        } catch (\Throwable $e) {
            Log::warning('audit log failed: '.$e->getMessage());   // never break the request because of the log
        }

        return $res;
    }

    private function write(Request $r, Response $res, $user): void
    {
        $parts = array_values(array_filter(explode('/', preg_replace('#^api/?#', '', $r->path()))));
        if (! $parts || $parts[0] === '{any}') return;
        $id = null;
        $entity = [];
        foreach ($parts as $p) {
            if (ctype_digit($p)) { $id ??= (int) $p; continue; }
            if (in_array($p, self::VERBS, true) && $entity) break;
            $entity[] = $p;
        }
        $last = end($parts);
        $status = $res->getStatusCode();
        $action = match (true) {
            $parts[0] === 'login' => $status < 300 ? 'login' : 'login failed',
            in_array($last, self::VERBS, true) => $last === 'year' ? 'change year' : ($last === 'password' ? 'change password' : $last),
            $r->isMethod('DELETE') => 'delete',
            $r->isMethod('PUT') || $r->isMethod('PATCH') => 'update',
            default => 'create',
        };

        $body = $res->headers->get('Content-Type') && str_contains($res->headers->get('Content-Type'), 'json') && strlen((string) $res->getContent()) < 500000
            ? json_decode((string) $res->getContent(), true) : null;
        $id ??= is_array($body) && isset($body['id']) && is_int($body['id']) ? $body['id'] : null;
        $no = is_array($body) ? ($body['number'] ?? $body['return']['number'] ?? null) : null;

        $payload = $parts[0] === 'login' ? ['login' => $r->input('login')] : $r->except(self::SECRET);
        $json = $payload ? mb_substr(json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 0, 4000) : null;

        DB::table('audit_logs')->insert([
            'company_id' => $user?->company_id, 'user_id' => $user?->id, 'user_name' => $user?->name ?? $r->input('login'),
            'action' => $action, 'entity' => implode('/', $entity) ?: null, 'record_id' => $id,
            'record_no' => is_string($no) ? mb_substr($no, 0, 60) : null,
            'method' => $r->method(), 'path' => mb_substr($r->path(), 0, 255), 'status' => $status,
            'ip' => $r->ip(), 'payload' => $json, 'created_at' => now(),
        ]);
    }
}
