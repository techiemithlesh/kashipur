import { Navigate } from "react-router-dom";
import { isAuthenticated, mustChangePassword, UPDATE_PASSWORD_PATH } from "../../utils/auth";

function MobileProtectedRoute({ children }) {
  if (!isAuthenticated()) {
    return <Navigate to="/login/mobile" />;
  }
  // Password expired / reset: send the user to set a new password first.
  if (mustChangePassword()) {
    return <Navigate to={UPDATE_PASSWORD_PATH} replace />;
  }

  return children;
}

export default MobileProtectedRoute;
