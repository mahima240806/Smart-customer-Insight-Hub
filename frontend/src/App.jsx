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
import GSTCalculator from "./pages/GSTCalculator";
import SalesGST from "./pages/SalesGST";
import PurchaseGST from "./pages/PurchaseGST";
import Integrations from "./pages/Integrations";
import WhatsAppSettings from "./pages/WhatsAppSettings";
import EmailSettings from "./pages/EmailSettings";
import Inventory from "./pages/Inventory";

const Private = ({ children }) => (useAuth().user ? children : <Navigate to="/login" />);
export default function App() {
  return <Routes>
    <Route path="/login" element={<Login />} />
    <Route element={<Private><Layout /></Private>}>
      <Route index element={<Dashboard />} />
      <Route path="customers" element={<Customers />} />
      <Route path="customers/:id" element={<CustomerProfile />} />
      <Route path="revenue" element={<Revenue />} />
      <Route path="inventory" element={<Inventory />} />
      <Route path="gst" element={<Navigate to="/gst/calculator" replace />} />
      <Route path="gst/calculator" element={<GSTCalculator />} />
      <Route path="gst/sales" element={<SalesGST />} />
      <Route path="gst/purchases" element={<PurchaseGST />} />
      <Route path="ai-customers" element={<AICustomers />} />
      <Route path="feedback" element={<Feedback />} />
      <Route path="bi" element={<BI />} />
      <Route path="anomalies" element={<Anomalies />} />
      <Route path="clv" element={<CLV />} />
      <Route path="ask" element={<Ask />} />
      <Route path="integrations" element={<Integrations />} />
      <Route path="integrations/whatsapp" element={<WhatsAppSettings />} />
      <Route path="integrations/email" element={<EmailSettings />} />
      <Route path="settings" element={<Settings />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Route>
  </Routes>;
}
