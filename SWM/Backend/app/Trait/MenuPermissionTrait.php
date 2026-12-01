<?php

namespace App\Trait;

use App\Http\Controllers\DBSystem\MenuController;
use App\Models\DBSystem\UserWardPermission;
use Illuminate\Support\Facades\Auth;

/**
 * Menu (role) based permission helpers.
 *
 * A user "has access" to a menu URL when that menu is in the user's permitted
 * web menu list (role menus + user includes - user excludes) and at least one
 * of the read / write / update / delete flags is true.
 */
trait MenuPermissionTrait
{
    private static array $_menuPermissionCache = [];

    public const DASHBOARD_MENU_URLS = ["/reporting/dashboard", "/dashboard"];
    public const GRIEVANCE_MENU_URLS = ["/grievance/manage"];

    /**
     * Returns ["access"=>bool,"read"=>bool,"write"=>bool,"update"=>bool,"delete"=>bool]
     * merged (OR) across all given URLs.
     */
    protected function menuPermission(array $urls, $user = null): array
    {
        $user = $user ?? Auth::user();
        $result = ["access" => false, "read" => false, "write" => false, "update" => false, "delete" => false];
        if (!$user || $user->getTable() !== "users") {
            return $result;
        }

        if (!isset(self::$_menuPermissionCache[$user->id])) {
            $menus = [];
            $response = (new MenuController())->getWebUserMenu($user->id);
            if (($response->original["status"] ?? false)) {
                $menus = collect($response->original["data"]["permittedMenu"] ?? [])
                    ->map(fn($item) => collect($item)->toArray())
                    ->values()
                    ->toArray();
            }
            self::$_menuPermissionCache[$user->id] = $menus;
        }

        $normalize = fn($url) => "/" . trim(strtolower((string) $url), "/ ");
        $wanted = array_map($normalize, $urls);

        foreach (self::$_menuPermissionCache[$user->id] as $menu) {
            if (!in_array($normalize($menu["url"] ?? ""), $wanted, true)) {
                continue;
            }
            foreach (["read", "write", "update", "delete"] as $flag) {
                if (!empty($menu[$flag])) {
                    $result[$flag] = true;
                }
            }
        }
        $result["access"] = $result["read"] || $result["write"] || $result["update"] || $result["delete"];
        return $result;
    }

    protected function hasMenuAccess(array $urls, $user = null): bool
    {
        return $this->menuPermission($urls, $user)["access"];
    }

    /** True when the user may change data on the menu (write or update). */
    protected function canModifyMenu(array $urls, $user = null): bool
    {
        $perm = $this->menuPermission($urls, $user);
        return $perm["write"] || $perm["update"];
    }

    /** Super admin = role id 1 (same rule used by the query editor). */
    protected function isSuperAdmin($user = null): bool
    {
        $user = $user ?? Auth::user();
        if (!$user || $user->getTable() !== "users") {
            return false;
        }
        return $user->getRoleDetailsByUserId()->get()->contains(fn($role) => (int) $role->id === 1);
    }

    /**
     * Ward ids the user is allowed to see on the dashboard.
     * Returns null when the user may see every ward of the ULB
     * (super admin, or no ward mapping at all).
     */
    protected function allowedWardIds($user = null): ?array
    {
        $user = $user ?? Auth::user();
        if (!$user || $this->isSuperAdmin($user)) {
            return null;
        }
        $wardIds = UserWardPermission::where("user_id", $user->id)
            ->where("lock_status", false)
            ->pluck("ward_mstr_id")
            ->map(fn($id) => (int) $id)
            ->unique()
            ->values()
            ->toArray();
        return count($wardIds) ? $wardIds : null;
    }
}
