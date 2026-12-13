import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Customers from "./pages/Customers";
import CustomerProfile from "./pages/CustomerProfile";
import Revenue from "./pages/Revenue";
import AICustomers from "./pages/AICustomers";
import Feedback from "./pages/Feedback";
import BI from "./pages/BI";
import Anomalies from "./pages/Anomalies";
import CLV from "./pages/CLV";
import Ask from "./pages/Ask";
import Settings from "./pages/Settings";

const Private = ({ children }) => (useAuth().user ? children : <Navigate to="/login" />);
export default function App() {
  return <Routes>
    <Route path="/login" element={<Login />} />
    <Route element={<Private><Layout /></Private>}>
      <Route index element={<Dashboard />} />
      <Route path="customers" element={<Customers />} />
      <Route path="customers/:id" element={<CustomerProfile />} />
      <Route path="revenue" element={<Revenue />} />
      <Route path="ai-customers" element={<AICustomers />} />
      <Route path="feedback" element={<Feedback />} />
      <Route path="bi" element={<BI />} />
      <Route path="anomalies" element={<Anomalies />} />
      <Route path="clv" element={<CLV />} />
      <Route path="ask" element={<Ask />} />
      <Route path="settings" element={<Settings />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Route>
  </Routes>;
}
