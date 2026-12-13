import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "bootstrap/dist/css/bootstrap.min.css";
import "react-toastify/dist/ReactToastify.css";
import "chart.js/auto";
import { Chart } from "chart.js";
import "./styles.css";
import App from "./App";
import { AuthProvider } from "./AuthContext";

localStorage.removeItem("theme");
delete document.documentElement.dataset.theme;

Chart.defaults.color = "#52525B";
Chart.defaults.borderColor = "rgba(24, 24, 27, 0.08)";
Chart.defaults.plugins.legend.labels.color = "#18181B";
Chart.defaults.plugins.tooltip.backgroundColor = "#18181B";
Chart.defaults.plugins.tooltip.titleColor = "#FFFFFF";
Chart.defaults.plugins.tooltip.bodyColor = "#F4F4F5";
Chart.defaults.plugins.tooltip.borderColor = "rgba(255, 107, 43, 0.45)";
Chart.defaults.plugins.tooltip.borderWidth = 1;

ReactDOM.createRoot(document.getElementById("root")).render(
  <BrowserRouter><AuthProvider><App /><ToastContainer position="top-right" autoClose={2500} theme="light" /></AuthProvider></BrowserRouter>
);
