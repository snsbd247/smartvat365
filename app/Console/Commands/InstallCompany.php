<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\CompanySetup;
use Illuminate\Console\Command;

/** First-time setup on a new server: creates the company (with default chart of accounts) and its admin user. */
class InstallCompany extends Command
{
    protected $signature = 'smartvat:install';
    protected $description = 'Create a company and its first admin user';

    public function handle(): int
    {
        $name = $this->ask('Company name');
        $bin = $this->ask('Company BIN', '');
        $address = $this->ask('Address', '');
        $adminName = $this->ask('Admin full name', 'Administrator');
        $username = $this->ask('Admin username', 'admin');
        $email = $this->ask('Admin email');
        $password = $this->secret('Admin password (min 8 characters)');

        if (! $name || ! $email || strlen((string) $password) < 8) {
            $this->error('Company name, email and a password of at least 8 characters are required.');

            return self::FAILURE;
        }
        if (User::where('username', $username)->orWhere('email', $email)->exists()) {
            $this->error('That username or email is already used.');

            return self::FAILURE;
        }

        $c = CompanySetup::create(['name' => $name, 'bin' => $bin ?: null, 'address' => $address ?: null]);
        User::create([
            'name' => $adminName, 'username' => $username, 'email' => $email, 'password' => $password,
            'company_id' => $c->id, 'branch_id' => $c->branches()->first()->id, 'role' => 'admin',
        ]);
        $this->info("Company '{$name}' and admin '{$username}' created. Log in and fill Settings > Company.");

        return self::SUCCESS;
    }
}
