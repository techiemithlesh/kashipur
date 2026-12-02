<?php

namespace App\Console\Commands;

use App\Services\PasswordExpiryService;
use Illuminate\Console\Command;

class PasswordExpiryCommand extends Command
{
    protected $signature = 'users:password-expiry';

    protected $description = 'Reset expired staff passwords to the default one and send daily in-app expiry reminders';

    public function handle(PasswordExpiryService $service): int
    {
        $result = $service->runDaily();
        $this->info("Passwords reset: {$result['expired']}, reminder candidates checked: {$result['reminderChecked']}");
        return self::SUCCESS;
    }
}
