import ReactDOM from "react-dom/client";
import "./index.scss";
import App from "./App";
import { NextUIProvider } from "@nextui-org/react";
import { Provider } from "react-redux";
import { persistor, store } from "./store";
import { PersistGate } from "redux-persist/integration/react";
import axios from "axios";
import { flagMustChangePassword, UPDATE_PASSWORD_PATH } from "./utils/auth";

// Password expiry: the API answers 403 + mustChangePassword while a new password is required.
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 403 && error?.response?.data?.mustChangePassword) {
      flagMustChangePassword();
      if (window.location.pathname !== UPDATE_PASSWORD_PATH) {
        window.location.assign(UPDATE_PASSWORD_PATH);
      }
    }
    return Promise.reject(error);
  }
);

ReactDOM.createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <PersistGate loading={null} persistor={persistor}>
      <NextUIProvider>
        <App />
      </NextUIProvider>
    </PersistGate>
  </Provider>
);
