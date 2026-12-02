<?php

namespace App\Http\Controllers\DBSystem;

use App\Http\Controllers\Controller;
use App\Models\DBSystem\UserNotification;
use App\Services\PasswordExpiryService;
use Carbon\Carbon;
use Exception;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Log;

/**
 * In-app notifications for the header bell icon.
 */
class UserNotificationController extends Controller
{
    public function list(Request $request)
    {
        try {
            $user = Auth::user();
            if (!$user || $user->getTable() !== 'users') {
                return responseMsg(true, "Notifications", ["unread" => 0, "items" => [], "passwordPolicy" => null]);
            }
            $service = new PasswordExpiryService();
            $service->ensureReminder($user);   // today's reminder even if the daily job has not run

            $items = UserNotification::where('user_id', $user->id)
                ->orderByDesc('id')
                ->limit(20)
                ->get(['id', 'type', 'title', 'message', 'link', 'notify_date', 'read_at', 'created_at']);
            $unread = UserNotification::where('user_id', $user->id)->whereNull('read_at')->count();

            return responseMsg(true, "Notifications", [
                "unread" => $unread,
                "items" => camelCase($items),
                "passwordPolicy" => $service->status($user),
            ]);
        } catch (Exception $e) {
            Log::error("Notification list: " . $e->getMessage());
            return responseMsg(false, "Internal Server Error", "");
        }
    }

    /** Mark one notification (id) or all of them (all=true) as read. */
    public function markRead(Request $request)
    {
        try {
            $query = UserNotification::where('user_id', Auth::id())->whereNull('read_at');
            if (!$request->boolean('all')) {
                if (!$request->id) {
                    return responseMsg(false, "Notification id is required", "");
                }
                $query->where('id', $request->id);
            }
            $count = $query->update(['read_at' => Carbon::now()]);
            return responseMsg(true, "Notification marked as read", ["updated" => $count]);
        } catch (Exception $e) {
            Log::error("Notification read: " . $e->getMessage());
            return responseMsg(false, "Internal Server Error", "");
        }
    }
}
