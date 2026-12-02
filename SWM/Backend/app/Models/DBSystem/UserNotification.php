<?php

namespace App\Models\DBSystem;

/**
 * In-app notifications shown under the header bell icon.
 */
class UserNotification extends ParamModel
{
    protected $table = 'user_notifications';

    public const TYPE_PASSWORD_EXPIRY_REMINDER = 'PASSWORD_EXPIRY_REMINDER';
    public const TYPE_PASSWORD_EXPIRED = 'PASSWORD_EXPIRED';

    protected $fillable = [
        'user_id', 'type', 'title', 'message', 'link', 'notify_date', 'read_at',
    ];
}
