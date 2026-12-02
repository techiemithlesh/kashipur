import { getUserDetails, mustChangePassword, UPDATE_PASSWORD_PATH } from "./auth";

// Menu URLs that grant the dashboard / grievance modules (must match web_menu_masters.url)
export const DASHBOARD_MENU_URLS = ["/reporting/dashboard", "/dashboard"];
export const GRIEVANCE_MENU_URLS = ["/grievance/manage"];
export const PROFILE_PATH = "/user/profile";
// Super Admin role (role_type_mstrs.id = 1) is created/assigned by the IT team only.
export const SUPER_ADMIN_ROLE_ID = 1;
export const DASHBOARD_PATH = "/dashboard";

const normalize = (url) => `/${String(url || "").trim().toLowerCase().replace(/^\/+|\/+$/g, "")}`;

/**
 * Merged permission flags for the given menu URLs from the logged-in user's permitted menus.
 * `access` is true when ANY of read / write / update / delete is granted.
 */
export function getMenuPermission(urls) {
  const wanted = (Array.isArray(urls) ? urls : [urls]).map(normalize);
  const permittedMenu = getUserDetails()?.permittedMenu || [];
  const result = { access: false, read: false, write: false, update: false, delete: false };

  permittedMenu
    .filter((menu) => wanted.includes(normalize(menu?.url)))
    .forEach((menu) => {
      ["read", "write", "update", "delete"].forEach((flag) => {
        if (menu?.[flag]) result[flag] = true;
      });
    });

  result.access = result.read || result.write || result.update || result.delete;
  return result;
}

export const hasDashboardAccess = () => getMenuPermission(DASHBOARD_MENU_URLS).access;
export const getGrievancePermission = () => getMenuPermission(GRIEVANCE_MENU_URLS);

/** Where a user should land after login. */
export const getLandingPath = () => {
  if (mustChangePassword()) return UPDATE_PASSWORD_PATH;
  return hasDashboardAccess() ? DASHBOARD_PATH : PROFILE_PATH;
};
