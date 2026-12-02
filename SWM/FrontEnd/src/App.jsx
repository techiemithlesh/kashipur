import { useEffect, useState } from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import Login from "./pages/Login";
import ProtectedRoute from "./components/common/ProtectedRoute";
import { Toaster } from "react-hot-toast";
import { getBrowserInfo } from "./utils/browserInfo";
import "./index.scss";
import { LoadingProvider } from "./contexts/LoadingContext";
import LoadingOverlay from "./components/common/LoadingOverlay";
import UserRoutes from "./modules/user/userRoutes";
import SettingRoutes from "./modules/settings";
import MenuPermissionRoute from "./components/common/MenuPermissionRoute";
import { DASHBOARD_MENU_URLS, GRIEVANCE_MENU_URLS, PROFILE_PATH } from "./utils/permission";
import { MenuProvider } from "./components/common/MenuContext";
import AccountsRoute from "./modules/accounts/AccountsRoute";
import SWMRoute from "./modules/swm/index";
import TempPlates from "./pages/TempPlates";
import WasteDashboard from "./pages/WasteDashboard";
import TcInfo from "./pages/TcInfo";
import AboutSWM from "./pages/AboutSWM";
import SwmPaymentReceipt from "./modules/swm/pages/SwmPaymentReceipt";
import SwmDemandReceipt from "./modules/swm/pages/SwmDemandReceipt";
import Grievance from "./pages/Grievance";
import GrievanceManagement from "./pages/GrievanceManagement";
import UpdatePassword from "./pages/UpdatePassword";
import { UPDATE_PASSWORD_PATH } from "./utils/auth";

function App() {
  const [browserInfo, setBrowserInfo] = useState({
    latitude: null,
    longitude: null,
    machine: null,
    browser_name: null,
    ip: null,
  });

  useEffect(() => {
    (async () => {
      const info = await getBrowserInfo();
      setBrowserInfo(info);
      localStorage.setItem("browserInfo", JSON.stringify(info));
    })();
  }, []);

  return (
    <MenuProvider>
      {/* <ForceSingleTab />  */}
      <LoadingProvider>
        <Router>
          <LoadingOverlay />
          <Routes>
            <Route path="/" element={<Login />} />
            <Route path="/tc-list" element={<TcInfo />} />
            <Route path="/about-swm" element={<AboutSWM />} />
            <Route path="/grievance" element={<Grievance />} />
            <Route path="/grievance/manage" element={<MenuPermissionRoute urls={GRIEVANCE_MENU_URLS}><GrievanceManagement /></MenuPermissionRoute>} />
            <Route path="/login" element={<Login />} />
            <Route path={UPDATE_PASSWORD_PATH} element={<ProtectedRoute><UpdatePassword /></ProtectedRoute>} />
            <Route path="/user/*" element={<UserRoutes />} />
            <Route path="/settings/*" element={<SettingRoutes />} />
            <Route path="/accounts/*" element={<AccountsRoute />} />
            <Route path="/swm/*" element={<SWMRoute />} />
            <Route path="/template" element={<TempPlates />} />
            
            <Route
              path="/dashboard"
              element={
                <MenuPermissionRoute urls={DASHBOARD_MENU_URLS} fallback={PROFILE_PATH}>
                  <WasteDashboard />
                </MenuPermissionRoute>
              }
            />
            <Route
              path="/reporting/dashboard"
              element={
                <MenuPermissionRoute urls={DASHBOARD_MENU_URLS} fallback={PROFILE_PATH}>
                  <WasteDashboard />
                </MenuPermissionRoute>
              }
            />

            <Route
              path="/swm/payment-receipt/:id"
              element={<SwmPaymentReceipt />}
            />
            <Route
              path="/swm/demand-receipt/:id"
              element={<SwmDemandReceipt />}
            />
          </Routes>
        </Router>
        <Toaster />
      </LoadingProvider>
    </MenuProvider>
  );
}

export default App;
