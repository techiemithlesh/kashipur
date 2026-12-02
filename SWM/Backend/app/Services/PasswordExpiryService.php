<?php

namespace App\Services;

use App\Models\DBSystem\UserNotification;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Redis;

/**
 * Staff password expiry: daily reminders in the last days and reset on expiry.
 * Settings: config/password_policy.php
 */
class PasswordExpiryService
{
    public function expiryDays(): int
    {
        return max(1, (int) config('password_policy.expiry_days', 30));
    }

    public function noticeDays(): int
    {
        return max(0, (int) config('password_policy.notice_days', 5));
    }

    public function defaultPassword(): string
    {
        return (string) config('password_policy.default_password', 'Aditya#123');
    }

    public function expiresAt(User $user): Carbon
    {
        $changedAt = $user->password_changed_at ? Carbon::parse($user->password_changed_at) : Carbon::parse($user->created_at ?? now());
        return $changedAt->copy()->addDays($this->expiryDays());
    }

    /** Whole days left until expiry (0 = expires today or already expired). */
    public function daysLeft(User $user): int
    {
        $diff = Carbon::now()->startOfDay()->diffInDays($this->expiresAt($user)->startOfDay(), false);
        return max(0, (int) $diff);
    }

    public function isExpired(User $user): bool
    {
        return $this->expiresAt($user)->lte(Carbon::now());
    }

    /** Summary sent to the frontend at login. */
    public function status(User $user): array
    {
        return [
            'mustChangePassword' => (bool) $user->must_change_password,
            'passwordChangedAt' => $user->password_changed_at ? Carbon::parse($user->password_changed_at)->format('Y-m-d H:i:s') : null,
            'passwordExpiresAt' => $this->expiresAt($user)->format('Y-m-d H:i:s'),
            'daysLeft' => $this->daysLeft($user),
            'expiryDays' => $this->expiryDays(),
            'noticeDays' => $this->noticeDays(),
        ];
    }

    /**
     * Creates today's reminder for the user when the password expires within the
     * notice window. At most one reminder per user per day.
     */
    public function ensureReminder(User $user): void
    {
        if ($user->getTable() !== 'users' || $user->lock_status || $user->must_change_password || $this->isExpired($user)) {
            return;
        }
        $daysLeft = $this->daysLeft($user);
        if ($daysLeft > $this->noticeDays()) {
            return;
        }
        $today = Carbon::now()->toDateString();
        $expiresOn = $this->expiresAt($user)->format('d M Y');
        $when = $daysLeft === 0 ? 'today' : ($daysLeft === 1 ? 'in 1 day' : "in {$daysLeft} days");

        UserNotification::firstOrCreate(
            [
                'user_id' => $user->id,
                'type' => UserNotification::TYPE_PASSWORD_EXPIRY_REMINDER,
                'notify_date' => $today,
            ],
            [
                'title' => 'Password expiring soon',
                'message' => "Your password will expire {$when} ({$expiresOn}). Change it now, otherwise it will be reset and you will have to set a new one at your next login.",
                'link' => 'change-password',
            ]
        );
    }

    /**
     * Resets an expired password to the default one and forces a change at next login.
     * All active sessions of the user are ended.
     */
    public function expire(User $user): void
    {
        $user->password = Hash::make($this->defaultPassword());
        $user->must_change_password = true;
        $user->password_changed_at = Carbon::now();
        $user->save();

        foreach ($user->tokens as $token) {
            Redis::del("ulb_id:" . $user->getTable() . ":" . $user->id . ":" . $token->id);
            Redis::del("last_activity_" . $user->id . "_" . $token->id);
            $token->delete();
        }

        UserNotification::firstOrCreate(
            [
                'user_id' => $user->id,
                'type' => UserNotification::TYPE_PASSWORD_EXPIRED,
                'notify_date' => Carbon::now()->toDateString(),
            ],
            [
                'title' => 'Password expired',
                'message' => 'Your password expired and was reset. Please set a new password.',
                'link' => 'change-password',
            ]
        );
    }

    /** Daily job: reset expired passwords, then send today's reminders. */
    public function runDaily(): array
    {
        $expired = 0;
        $reminded = 0;
        $cutoff = Carbon::now()->subDays($this->expiryDays());

        User::where('lock_status', false)
            ->where('must_change_password', false)
            ->where(function ($q) use ($cutoff) {
                $q->where('password_changed_at', '<=', $cutoff)
                    ->orWhere(fn($q2) => $q2->whereNull('password_changed_at')->where('created_at', '<=', $cutoff));
            })
            ->orderBy('id')
            ->chunkById(200, function ($users) use (&$expired) {
                foreach ($users as $user) {
                    try {
                        $this->expire($user);
                        $expired++;
                    } catch (\Throwable $e) {
                        Log::error("Password expiry failed for user {$user->id}: " . $e->getMessage());
                    }
                }
            });

        // Candidates = not expired yet and inside the notice window (ensureReminder re-checks exactly).
        $noticeFrom = Carbon::now()->subDays($this->expiryDays());
        $noticeUpto = Carbon::now()->subDays(max(0, $this->expiryDays() - $this->noticeDays() - 1));
        User::where('lock_status', false)
            ->where('must_change_password', false)
            ->where('password_changed_at', '>', $noticeFrom)
            ->where('password_changed_at', '<=', $noticeUpto)
            ->orderBy('id')
            ->chunkById(200, function ($users) use (&$reminded) {
                foreach ($users as $user) {
                    $this->ensureReminder($user);
                    $reminded++;
                }
            });

        return ['expired' => $expired, 'reminderChecked' => $reminded];
    }
}
