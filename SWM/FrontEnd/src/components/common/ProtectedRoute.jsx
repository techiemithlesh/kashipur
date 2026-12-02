import { Navigate, useLocation } from "react-router-dom";
import { clearAuth, isAuthenticated, mustChangePassword, UPDATE_PASSWORD_PATH } from "../../utils/auth";

const ProtectedRoute = ({ children }) => {
  const location = useLocation();
  if (!isAuthenticated()) {
    clearAuth();
    return <Navigate to="/login" />;
  }
  // Password expired / reset: nothing else is reachable until a new password is set.
  if (mustChangePassword() && location.pathname !== UPDATE_PASSWORD_PATH) {
    return <Navigate to={UPDATE_PASSWORD_PATH} replace />;
  }
  return children;
};

export default ProtectedRoute;
