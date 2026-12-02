<?php

/**
 * Staff (users table) password expiry policy.
 *
 * - A password is valid for `expiry_days` after it was last changed.
 * - During the last `notice_days` before expiry the user gets one in-app
 *   notification per day (bell icon in the header).
 * - When it expires the password is reset to `default_password` and the user
 *   must set a new password right after the next login.
 */
return [
    'expiry_days' => (int) env('PASSWORD_EXPIRY_DAYS', 30),

    'notice_days' => (int) env('PASSWORD_EXPIRY_NOTICE_DAYS', 5),

    'default_password' => env('PASSWORD_EXPIRY_DEFAULT', 'Aditya#123'),
];
