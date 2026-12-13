<?php

namespace App\Console\Commands;

use App\Services\Backup;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;

/** php artisan smartvat:backup [--keep=14]  — for a daily cron job on cPanel / Task Scheduler on Windows. */
class BackupDatabase extends Command
{
    protected $signature = 'smartvat:backup {--keep=14 : how many backup files to keep}';
    protected $description = 'Write a compressed SQL backup of the whole database to storage/app/backups';

    public function handle(): int
    {
        $dir = storage_path('app/backups');
        File::ensureDirectoryExists($dir);
        $path = $dir.DIRECTORY_SEPARATOR.Backup::fileName();
        [$tables, $rows] = Backup::write($path);
        $this->info(sprintf('Backup written: %s (%d tables, %d rows, %s KB)', $path, $tables, $rows, number_format(filesize($path) / 1024, 1)));

        $keep = max(1, (int) $this->option('keep'));
        $files = collect(File::glob($dir.'/smartvat365-backup-*.sql.gz'))->sortDesc()->values();
        foreach ($files->slice($keep) as $old) {
            File::delete($old);
            $this->line('Removed old backup '.basename($old));
        }

        return self::SUCCESS;
    }
}
