import { Navigate } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";
import { getLandingPath, getMenuPermission } from "../../utils/permission";

/**
 * Logged-in route that additionally requires at least one permission
 * (read / write / update / delete) on one of the given menu URLs.
 * Users without it are sent to `fallback` (default: their landing page).
 */
const MenuPermissionRoute = ({ urls, fallback, children }) => {
  const permission = getMenuPermission(urls);
  if (!permission.access) {
    const target = fallback || getLandingPath();
    return (
      <ProtectedRoute>
        <Navigate to={target} replace />
      </ProtectedRoute>
    );
  }
  return <ProtectedRoute>{children}</ProtectedRoute>;
};

export default MenuPermissionRoute;
