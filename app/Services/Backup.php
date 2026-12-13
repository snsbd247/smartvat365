<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

/**
 * Plain-PHP MySQL dump (no mysqldump needed, so it works on shared cPanel hosting).
 * Writes a gzip-compressed .sql file that phpMyAdmin or `mysql` can import.
 */
class Backup
{
    /** Tables whose rows are only temporary: structure is kept, data is not. */
    private const NO_DATA = ['sessions', 'cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs'];

    /** Write the dump to $path (.sql.gz); returns [tables, rows]. */
    public static function write(string $path): array
    {
        $pdo = DB::connection()->getPdo();
        $gz = gzopen($path, 'wb6');
        if (! $gz) throw new \RuntimeException("Cannot write $path");
        $out = fn (string $s) => gzwrite($gz, $s);

        $db = DB::connection()->getDatabaseName();
        $out("-- SmartVAT365 database backup\n-- Database: `$db`\n-- Made: ".now()->format('Y-m-d H:i:s')." (".config('app.timezone').")\n\n");
        $out("SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\nSET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';\n\n");

        $tables = collect(DB::select("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'"))->map(fn ($r) => array_values((array) $r)[0]);
        $rowsTotal = 0;
        foreach ($tables as $t) {
            $create = array_values((array) DB::selectOne("SHOW CREATE TABLE `$t`"))[1];
            $out("DROP TABLE IF EXISTS `$t`;\n$create;\n\n");
            if (in_array($t, self::NO_DATA, true)) continue;

            $batch = [];
            $cols = null;
            foreach (DB::cursor("SELECT * FROM `$t`") as $row) {
                $row = (array) $row;
                $cols ??= '(`'.implode('`, `', array_keys($row)).'`)';
                $batch[] = '('.implode(', ', array_map(fn ($v) => $v === null ? 'NULL' : (is_int($v) || is_float($v) ? (string) $v : $pdo->quote((string) $v)), $row)).')';
                $rowsTotal++;
                if (count($batch) >= 200) {
                    $out("INSERT INTO `$t` $cols VALUES\n".implode(",\n", $batch).";\n");
                    $batch = [];
                }
            }
            if ($batch) $out("INSERT INTO `$t` $cols VALUES\n".implode(",\n", $batch).";\n");
            $out("\n");
        }
        $out("SET FOREIGN_KEY_CHECKS=1;\n");
        gzclose($gz);

        return [$tables->count(), $rowsTotal];
    }

    public static function fileName(): string
    {
        return 'smartvat365-backup-'.now()->format('Y-m-d-His').'.sql.gz';
    }
}
