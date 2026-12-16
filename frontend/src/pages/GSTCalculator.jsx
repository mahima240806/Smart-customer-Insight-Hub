import { useEffect, useRef, useState } from "react";
import { Row, Col, Form, Button, InputGroup } from "react-bootstrap";
import { FiRotateCcw, FiPlus, FiTrash2, FiCheckCircle, FiRepeat, FiLayers } from "react-icons/fi";
import { FaCalculator } from "react-icons/fa";
import { toast } from "react-toastify";
import api from "../api";
import { useAuth } from "../AuthContext";
import { PageHead, Kpi, Loader } from "../components/ui";
import GSTNav, { inrExact } from "../components/GSTNav";

const INITIAL_RESULT = {
  taxable_amount: 10000,
  gst_rate: 18,
  supply_type: "intra",
  tax_mode: "exclusive",
  cgst_amount: 900,
  sgst_amount: 900,
  igst_amount: 0,
  total_gst: 1800,
  total_amount: 11800,
};

export default function GSTCalculator() {
  const { isAdmin } = useAuth();
  const [rates, setRates] = useState([]);
  const [bizState, setBizState] = useState("Tamil Nadu");
  const [loading, setLoading] = useState(true);
  const [calculating, setCalculating] = useState(false);

  const [amount, setAmount] = useState("10000");
  const [rate, setRate] = useState(18);
  const [supplyType, setSupplyType] = useState("intra");
  const [taxMode, setTaxMode] = useState("exclusive");
  const [result, setResult] = useState(INITIAL_RESULT);
  const [error, setError] = useState("");

  const [customRate, setCustomRate] = useState("");
  const [customLabel, setCustomLabel] = useState("");
  const [savingRate, setSavingRate] = useState(false);
  const reqIdRef = useRef(0);

  const loadRates = async () => {
    try {
      const r = await api.get("/gst/rates");
      setRates(r.data?.rates || []);
      if (r.data?.business_state) setBizState(r.data.business_state);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRates();
  }, []);

  const runCalculate = async (amtVal = amount, rateVal = rate, sType = supplyType, tMode = taxMode, showToast = false) => {
    const numAmt = Number(amtVal);
    const numRate = Number(rateVal);
    if (amtVal === "" || Number.isNaN(numAmt) || numAmt < 0) {
      setError("Enter a valid non-negative amount.");
      return;
    }
    if (Number.isNaN(numRate) || numRate < 0 || numRate > 100) {
      setError("GST rate must be between 0% and 100%.");
      return;
    }
    setError("");
    const currentId = ++reqIdRef.current;
    setCalculating(true);
    try {
      const res = await api.post("/gst/calculate", {
        amount: numAmt,
        rate: numRate,
        supply_type: sType,
        tax_mode: tMode,
      });
      if (currentId === reqIdRef.current && res.data) {
        setResult(res.data);
        if (showToast) toast.success("GST calculated");
      }
    } catch (e) {
      if (currentId === reqIdRef.current) {
        setError(e.response?.data?.message || "Calculation failed.");
      }
    } finally {
      if (currentId === reqIdRef.current) setCalculating(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if (amount !== "" && Number(amount) >= 0) {
        runCalculate(amount, rate, supplyType, taxMode, false);
      }
    }, 120);
    return () => clearTimeout(t);
  }, [amount, rate, supplyType, taxMode]);

  const handleReset = () => {
    setAmount("10000");
    setRate(18);
    setSupplyType("intra");
    setTaxMode("exclusive");
    setError("");
    runCalculate("10000", 18, "intra", "exclusive", false);
  };

  const handleAddRate = async (e) => {
    e.preventDefault();
    const val = Number(customRate);
    if (customRate === "" || Number.isNaN(val) || val < 0 || val > 100) {
      return toast.warn("Enter a valid GST rate between 0 and 100.");
    }
    setSavingRate(true);
    try {
      await api.post("/gst/rates", { rate: val, label: customLabel.trim() || `${val}% Custom` });
      toast.success(`Added ${val}% GST rate`);
      setCustomRate("");
      setCustomLabel("");
      await loadRates();
      setRate(val);
    } finally {
      setSavingRate(false);
    }
  };

  const handleDeleteRate = async (rObj) => {
    await api.delete(`/gst/rates/${rObj.id}`);
    toast.success(`Removed ${rObj.rate}% rate`);
    if (Number(rate) === Number(rObj.rate)) setRate(18);
    loadRates();
  };

  if (loading) return <Loader />;

  const activeRates = rates.length
    ? rates
    : [0, 5, 12, 18, 28].map((r, i) => ({ id: i + 1, rate: r, label: `${r}% GST`, is_default: true }));

  const taxablePct = result.total_amount > 0 ? (result.taxable_amount / result.total_amount) * 100 : 100;
  const gstPct = 100 - taxablePct;

  return (
    <>
      <PageHead
        title="GST Management · Calculator"
        sub={`Instant CGST, SGST & IGST calculator for ${bizState} supplies`}
      />
      <GSTNav />

      <Row className="g-3 mb-3">
        <Col md={4}>
          <Kpi icon={<FiLayers size={18} />} label="Taxable Amount" value={inrExact(result.taxable_amount)} color="#1C1C21" />
        </Col>
        <Col md={4}>
          <Kpi
            icon={<FiRepeat size={18} />}
            label={`Total GST (${Number(result.gst_rate)}%)`}
            value={inrExact(result.total_gst)}
            color="#FF6B2B"
          />
        </Col>
        <Col md={4}>
          <Kpi icon={<FiCheckCircle size={18} />} label="Final Invoice Amount" value={inrExact(result.total_amount)} color="#D97706" />
        </Col>
      </Row>

      <Row className="g-3">
        <Col lg={6}>
          <div className="panel h-100">
            <div className="d-flex justify-content-between align-items-center mb-3">
              <h6 className="mb-0 d-flex align-items-center gap-2">
                <FaCalculator size={15} /> Input Parameters
              </h6>
              {calculating && <span className="small text-muted">Calculating...</span>}
            </div>

            {error && <div className="alert alert-danger py-2 small">{error}</div>}

            <Form.Group className="mb-3">
              <Form.Label className="fw-semibold">
                {taxMode === "inclusive" ? "Gross Invoice Amount (GST Inclusive)" : "Taxable Amount (GST Exclusive)"}
              </Form.Label>
              <InputGroup>
                <InputGroup.Text>₹</InputGroup.Text>
                <Form.Control
                  type="number"
                  min={0}
                  step="0.01"
                  aria-label="Amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Enter amount (e.g. 10000)"
                />
              </InputGroup>
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label className="fw-semibold">GST Rate Slab</Form.Label>
              <div className="d-flex flex-wrap gap-2">
                {activeRates.map((rObj) => {
                  const selected = Number(rate) === Number(rObj.rate);
                  return (
                    <div key={rObj.id} className="d-inline-flex align-items-center gap-1">
                      <Button
                        size="sm"
                        variant={selected ? "primary" : "light"}
                        onClick={() => setRate(Number(rObj.rate))}
                        style={{ borderRadius: 999, padding: "6px 14px", fontWeight: 600 }}
                      >
                        {Number(rObj.rate)}%
                      </Button>
                      {!rObj.is_default && isAdmin && (
                        <button
                          type="button"
                          className="btn btn-sm btn-link text-danger p-0"
                          title={`Delete ${rObj.rate}% slab`}
                          onClick={() => handleDeleteRate(rObj)}
                        >
                          <FiTrash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </Form.Group>

            <Row className="g-2 mb-3">
              <Col sm={6}>
                <Form.Label className="fw-semibold">Transaction Type</Form.Label>
                <div className="d-grid gap-2">
                  <Button
                    size="sm"
                    variant={supplyType === "intra" ? "primary" : "light"}
                    onClick={() => setSupplyType("intra")}
                    className="text-start"
                  >
                    Intra-state ({bizState} → {bizState})
                  </Button>
                  <Button
                    size="sm"
                    variant={supplyType === "inter" ? "primary" : "light"}
                    onClick={() => setSupplyType("inter")}
                    className="text-start"
                  >
                    Inter-state ({bizState} → Other State)
                  </Button>
                </div>
              </Col>
              <Col sm={6}>
                <Form.Label className="fw-semibold">Calculation Mode</Form.Label>
                <div className="d-grid gap-2">
                  <Button
                    size="sm"
                    variant={taxMode === "exclusive" ? "primary" : "light"}
                    onClick={() => setTaxMode("exclusive")}
                    className="text-start"
                  >
                    GST Exclusive (+ Tax added)
                  </Button>
                  <Button
                    size="sm"
                    variant={taxMode === "inclusive" ? "primary" : "light"}
                    onClick={() => setTaxMode("inclusive")}
                    className="text-start"
                  >
                    GST Inclusive (Tax extracted)
                  </Button>
                </div>
              </Col>
            </Row>

            <div className="d-flex gap-2 mb-4">
              <Button variant="primary" onClick={() => runCalculate(amount, rate, supplyType, taxMode, true)}>
                <FaCalculator size={14} className="me-1" /> Calculate
              </Button>
              <Button variant="light" onClick={handleReset}>
                <FiRotateCcw size={15} className="me-1" /> Reset
              </Button>
            </div>

            <hr className="my-3" />
            <Form onSubmit={handleAddRate}>
              <Form.Label className="small fw-semibold text-muted">Configure Custom GST Rate</Form.Label>
              <Row className="g-2">
                <Col xs={4}>
                  <Form.Control
                    size="sm"
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    placeholder="Rate %"
                    value={customRate}
                    onChange={(e) => setCustomRate(e.target.value)}
                  />
                </Col>
                <Col xs={5}>
                  <Form.Control
                    size="sm"
                    placeholder="Label (e.g. 3% Gold)"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                  />
                </Col>
                <Col xs={3}>
                  <Button size="sm" variant="outline-primary" type="submit" className="w-100" disabled={savingRate}>
                    <FiPlus size={14} /> Add
                  </Button>
                </Col>
              </Row>
            </Form>
          </div>
        </Col>

        <Col lg={6}>
          <div className="panel h-100 d-flex flex-column justify-content-between">
            <div>
              <h6 className="mb-3">GST Tax Breakdown</h6>
              <div className="p-3 rounded-4 mb-3" style={{ background: "rgba(255,255,255,0.55)", border: "1px solid rgba(24,24,27,0.08)" }}>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span className="text-muted">Supply Classification</span>
                  <span className="fw-semibold">
                    {result.supply_type === "intra" ? "Intra-State (CGST + SGST)" : "Inter-State (IGST)"}
                  </span>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span className="text-muted">Calculation Mode</span>
                  <span className="fw-semibold text-capitalize">{result.tax_mode}</span>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span className="text-muted">Taxable Value</span>
                  <span className="fw-semibold">{inrExact(result.taxable_amount)}</span>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span className="text-muted">
                    CGST ({result.supply_type === "intra" ? `${Number(result.gst_rate) / 2}%` : "0%"})
                  </span>
                  <span className="fw-semibold">{inrExact(result.cgst_amount)}</span>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span className="text-muted">
                    SGST ({result.supply_type === "intra" ? `${Number(result.gst_rate) / 2}%` : "0%"})
                  </span>
                  <span className="fw-semibold">{inrExact(result.sgst_amount)}</span>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span className="text-muted">
                    IGST ({result.supply_type === "inter" ? `${Number(result.gst_rate)}%` : "0%"})
                  </span>
                  <span className="fw-semibold">{inrExact(result.igst_amount)}</span>
                </div>
                <div className="d-flex justify-content-between py-2 border-bottom">
                  <span className="fw-semibold">Total GST Tax</span>
                  <span className="fw-bold" style={{ color: "#FF6B2B" }}>{inrExact(result.total_gst)}</span>
                </div>
                <div className="d-flex justify-content-between pt-3">
                  <span className="h6 mb-0">Final Invoice Amount</span>
                  <span className="h5 mb-0 fw-bold">{inrExact(result.total_amount)}</span>
                </div>
              </div>

              <div className="mb-2 small fw-semibold text-muted">Invoice Composition</div>
              <div className="d-flex rounded-pill overflow-hidden" style={{ height: 14, background: "rgba(24,24,27,0.08)" }}>
                <div style={{ width: `${taxablePct}%`, background: "#1C1C21" }} title={`Taxable: ${taxablePct.toFixed(1)}%`} />
                <div style={{ width: `${gstPct}%`, background: "#FF6B2B" }} title={`GST: ${gstPct.toFixed(1)}%`} />
              </div>
              <div className="d-flex justify-content-between small text-muted mt-2">
                <span>Taxable Share: {taxablePct.toFixed(1)}%</span>
                <span>GST Share: {gstPct.toFixed(1)}%</span>
              </div>
            </div>

            <div className="small text-muted mt-3">
              Formula: {result.tax_mode === "inclusive"
                ? "Taxable = Total × 100 / (100 + Rate); GST = Total − Taxable."
                : "GST = Taxable × Rate / 100; Total = Taxable + GST."}
            </div>
          </div>
        </Col>
      </Row>
    </>
  );
}
