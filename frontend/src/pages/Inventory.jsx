import { useEffect, useState } from "react";
import { Row, Col, Form, Button, Table, Modal, Tabs, Tab } from "react-bootstrap";
import { Boxes, Plus, ArrowDownCircle, ArrowUpCircle, SlidersHorizontal, AlertTriangle, PackageCheck, IndianRupee, PackageX, Pencil, Trash2, Search } from "lucide-react";
import { toast } from "react-toastify";
import api from "../api";
import { PageHead, Kpi, Loader, Empty, Confirm } from "../components/ui";
import { inrExact } from "../components/GSTNav";

const UNITS = ["pcs", "unit", "box", "pack", "set", "kg", "ltr", "service"];

const emptyProductForm = () => ({
  name: "",
  sku: "",
  category: "CNC & Machined Parts",
  unit: "pcs",
  description: "",
  purchase_price: "",
  selling_price: "",
  stock_qty: "0",
  min_stock: "10",
  image_url: "",
});

const statusMeta = (st) => {
  if (st === "out_of_stock") return { cls: "b-overdue", label: "Out of Stock" };
  if (st === "low_stock") return { cls: "b-pending", label: "Low Stock" };
  return { cls: "b-paid", label: "In Stock" };
};

const movementLabel = (t) =>
  ({
    stock_in: "Stock In",
    stock_out: "Stock Out",
    adjustment: "Adjustment",
    sale_deduction: "Sale Order",
    sale_return: "Sale Return / Cancel",
    purchase_receipt: "Purchase Receipt",
    purchase_reversal: "Purchase Reversal",
  }[t] || t);

export default function Inventory() {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [tab, setTab] = useState("products");

  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [mvTypeFilter, setMvTypeFilter] = useState("");
  const [mvSearch, setMvSearch] = useState("");

  // Product Add/Edit Modal
  const [showProdModal, setShowProdModal] = useState(false);
  const [editProdId, setEditProdId] = useState(null);
  const [pForm, setPForm] = useState(emptyProductForm());
  const [pError, setPError] = useState("");
  const [savingProd, setSavingProd] = useState(false);
  const [delTarget, setDelTarget] = useState(null);

  // Stock Op Modal: kind = 'in' | 'out' | 'adjust'
  const [stockModal, setStockModal] = useState(null);
  const [stockError, setStockError] = useState("");
  const [savingStock, setSavingStock] = useState(false);

  const loadAll = async (overrides = {}) => {
    setLoading(true);
    try {
      const q = overrides.search !== undefined ? overrides.search : search;
      const cat = overrides.category !== undefined ? overrides.category : catFilter;
      const st = overrides.stock_status !== undefined ? overrides.stock_status : statusFilter;
      const mvT = overrides.mvType !== undefined ? overrides.mvType : mvTypeFilter;
      const mvQ = overrides.mvSearch !== undefined ? overrides.mvSearch : mvSearch;

      const [sumRes, prodRes, mvRes] = await Promise.all([
        api.get("/inventory/summary"),
        api.get("/inventory/products", {
          params: {
            search: q.trim() || undefined,
            category: cat || undefined,
            stock_status: st !== "all" ? st : undefined,
          },
        }),
        api.get("/inventory/movements", {
          params: {
            movement_type: mvT || undefined,
            search: mvQ.trim() || undefined,
            limit: 100,
          },
        }),
      ]);
      setSummary(sumRes.data);
      setProducts(prodRes.data || []);
      setMovements(mvRes.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openAddProduct = () => {
    setEditProdId(null);
    setPForm(emptyProductForm());
    setPError("");
    setShowProdModal(true);
  };

  const openEditProduct = (p) => {
    setEditProdId(p.id);
    setPForm({
      name: p.name || "",
      sku: p.sku || "",
      category: p.category || "General",
      unit: p.unit || "pcs",
      description: p.description || "",
      purchase_price: String(p.purchase_price ?? 0),
      selling_price: String(p.selling_price ?? p.price ?? 0),
      stock_qty: String(p.stock_qty ?? 0),
      min_stock: String(p.min_stock ?? 10),
      image_url: p.image_url || "",
    });
    setPError("");
    setShowProdModal(true);
  };

  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 350 * 1024) {
      return toast.warn("Please choose an image smaller than 350 KB (or paste an Image URL).");
    }
    const reader = new FileReader();
    reader.onload = () => setPForm((prev) => ({ ...prev, image_url: String(reader.result || "") }));
    reader.readAsDataURL(file);
  };

  const saveProduct = async (e) => {
    e.preventDefault();
    if (!pForm.name.trim()) return setPError("Product name is required.");
    if (!pForm.sku.trim()) return setPError("SKU is required.");
    if (Number(pForm.purchase_price) < 0 || Number(pForm.selling_price) < 0) {
      return setPError("Prices cannot be negative.");
    }
    if (pForm.selling_price === "" || Number(pForm.min_stock) < 0 || Number(pForm.stock_qty) < 0) {
      return setPError("Enter valid non-negative price and stock values.");
    }

    setPError("");
    setSavingProd(true);
    try {
      const payload = {
        ...pForm,
        name: pForm.name.trim(),
        sku: pForm.sku.trim().toUpperCase(),
        purchase_price: Number(pForm.purchase_price || 0),
        selling_price: Number(pForm.selling_price),
        stock_qty: Number(pForm.stock_qty || 0),
        min_stock: Number(pForm.min_stock || 0),
      };
      if (editProdId) {
        await api.put(`/inventory/products/${editProdId}`, payload);
        toast.success("Product updated");
      } else {
        await api.post("/inventory/products", payload);
        toast.success("Product added to inventory");
      }
      setShowProdModal(false);
      loadAll();
    } catch (err) {
      setPError(err.response?.data?.message || "Could not save product.");
    } finally {
      setSavingProd(false);
    }
  };

  const deleteProduct = async () => {
    if (!delTarget) return;
    const r = await api.delete(`/inventory/products/${delTarget.id}`);
    toast.success(r.message || "Product removed");
    setDelTarget(null);
    loadAll();
  };

  const openStockOp = (kind, product = null) => {
    const p = product || products[0] || summary?.low_stock_items?.[0] || null;
    setStockError("");
    setStockModal({
      kind,
      product_id: p ? String(p.id) : "",
      quantity: kind === "in" ? "10" : "1",
      new_qty: p ? String(p.stock_qty) : "0",
      unit_cost: p ? String(p.purchase_price ?? "") : "",
      reason: kind === "in" ? "Warehouse restock" : kind === "out" ? "Dispatch / Internal use" : "",
    });
  };

  const selectedStockProd =
    products.find((x) => String(x.id) === String(stockModal?.product_id)) ||
    summary?.low_stock_items?.find((x) => String(x.id) === String(stockModal?.product_id)) ||
    null;

  const submitStockOp = async (e) => {
    e.preventDefault();
    if (!stockModal?.product_id) return setStockError("Select a product.");
    const kind = stockModal.kind;
    if (kind === "adjust") {
      if (!stockModal.reason.trim()) return setStockError("Enter a reason for stock adjustment.");
      if (stockModal.new_qty === "" || Number(stockModal.new_qty) < 0) return setStockError("Target quantity cannot be negative.");
    } else {
      if (!stockModal.quantity || Number(stockModal.quantity) <= 0) return setStockError("Quantity must be greater than 0.");
      if (kind === "out" && selectedStockProd && Number(stockModal.quantity) > selectedStockProd.stock_qty) {
        return setStockError(`Insufficient stock: only ${selectedStockProd.stock_qty} ${selectedStockProd.unit} available.`);
      }
    }

    setStockError("");
    setSavingStock(true);
    try {
      const endpoint = kind === "in" ? "/inventory/stock-in" : kind === "out" ? "/inventory/stock-out" : "/inventory/adjust";
      const body =
        kind === "adjust"
          ? { product_id: Number(stockModal.product_id), new_qty: Number(stockModal.new_qty), reason: stockModal.reason.trim() }
          : {
              product_id: Number(stockModal.product_id),
              quantity: Number(stockModal.quantity),
              unit_cost: stockModal.unit_cost !== "" ? Number(stockModal.unit_cost) : undefined,
              reason: stockModal.reason.trim(),
            };
      await api.post(endpoint, body);
      toast.success("Inventory stock updated");
      setStockModal(null);
      loadAll();
    } catch (err) {
      setStockError(err.response?.data?.message || "Failed to update stock.");
    } finally {
      setSavingStock(false);
    }
  };

  if (loading && !summary) return <Loader />;

  const s = summary || {};
  const urgentItems = s.low_stock_items || [];
  const categories = s.categories || [];

  return (
    <>
      <PageHead
        title="Inventory Management"
        sub={`${s.total_products ?? 0} active SKUs · ${s.restock_needed_count ?? 0} items require restocking · Synced with Sales & Purchases`}
      >
        <Button size="sm" variant="primary" onClick={openAddProduct}>
          <Plus size={15} className="me-1" /> Add Product
        </Button>
        <Button size="sm" variant="outline-success" onClick={() => openStockOp("in")}>
          <ArrowDownCircle size={15} className="me-1" /> Stock In
        </Button>
        <Button size="sm" variant="outline-danger" onClick={() => openStockOp("out")}>
          <ArrowUpCircle size={15} className="me-1" /> Stock Out
        </Button>
        <Button size="sm" variant="light" onClick={() => openStockOp("adjust")}>
          <SlidersHorizontal size={14} className="me-1" /> Adjust
        </Button>
      </PageHead>

      {/* Inventory Dashboard KPIs */}
      <Row className="g-3 mb-3">
        <Col sm={6} lg={3}>
          <Kpi icon={<Boxes size={18} />} label="Total Products" value={s.total_products ?? 0} color="#1C1C21" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<PackageCheck size={18} />} label="Total Available Stock" value={(s.total_stock_qty ?? 0).toLocaleString("en-IN")} color="#FF6B2B" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi icon={<IndianRupee size={18} />} label="Total Inventory Value" value={inrExact(s.total_inventory_value)} color="#D97706" />
        </Col>
        <Col sm={6} lg={3}>
          <Kpi
            icon={<PackageX size={18} />}
            label={`Low / Out of Stock (${s.low_stock_count ?? 0} / ${s.out_of_stock_count ?? 0})`}
            value={s.restock_needed_count ?? 0}
            color="#FB7185"
          />
        </Col>
      </Row>

      {/* Low Stock & Out of Stock Alerts + Recent Movements Snapshot */}
      <Row className="g-3 mb-3">
        <Col lg={7}>
          <div className="panel h-100">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="mb-0 d-flex align-items-center gap-2">
                <AlertTriangle size={16} color="#FF6B2B" /> Low-Stock & Out-of-Stock Alerts
              </h6>
              <span className="small fw-semibold text-muted">{s.restock_needed_count ?? 0} products need restocking</span>
            </div>
            {!urgentItems.length ? (
              <Empty text="All products are comfortably stocked above minimum thresholds." />
            ) : (
              <div className="table-responsive" style={{ maxHeight: 220, overflowY: "auto" }}>
                <Table size="sm" hover className="align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Available</th>
                      <th>Min Stock</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {urgentItems.map((item) => {
                      const meta = statusMeta(item.stock_status);
                      return (
                        <tr key={item.id}>
                          <td>
                            <div className="fw-semibold">{item.name}</div>
                            <small className="text-muted">{item.sku}</small>
                          </td>
                          <td className="fw-bold">
                            {item.stock_qty} {item.unit}
                          </td>
                          <td>
                            {item.min_stock} {item.unit}
                          </td>
                          <td>
                            <span className={`badge-soft ${meta.cls}`}>{meta.label}</span>
                          </td>
                          <td className="text-end">
                            <Button size="sm" variant="primary" onClick={() => openStockOp("in", item)}>
                              Restock
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
        </Col>
        <Col lg={5}>
          <div className="panel h-100">
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h6 className="mb-0">Recent Stock Movements</h6>
              <Button size="sm" variant="link" className="p-0" onClick={() => setTab("movements")}>
                View full ledger
              </Button>
            </div>
            {!s.recent_movements?.length ? (
              <Empty text="No stock movements recorded yet." />
            ) : (
              <div className="table-responsive" style={{ maxHeight: 220, overflowY: "auto" }}>
                <Table size="sm" hover className="align-middle mb-0">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Type</th>
                      <th>Change</th>
                      <th>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.recent_movements.slice(0, 8).map((mv) => (
                      <tr key={mv.id}>
                        <td>
                          <div className="fw-medium text-truncate" style={{ maxWidth: 160 }}>{mv.product_name}</div>
                          <small className="text-muted">{mv.reason}</small>
                        </td>
                        <td><small className="fw-semibold">{movementLabel(mv.movement_type)}</small></td>
                        <td className={mv.quantity_change >= 0 ? "fw-bold text-success" : "fw-bold text-danger"}>
                          {mv.quantity_change >= 0 ? `+${mv.quantity_change}` : mv.quantity_change}
                        </td>
                        <td className="fw-semibold">{mv.new_qty} {mv.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </div>
        </Col>
      </Row>

      {/* Main Products & Movements Panel */}
      <div className="panel">
        <Tabs activeKey={tab} onSelect={(k) => setTab(k || "products")} className="mb-3">
          <Tab eventKey="products" title={`Product Catalog (${products.length})`}>
            <Row className="g-2 mb-3 align-items-end">
              <Col md={4}>
                <Form.Label className="small fw-semibold">Search Products</Form.Label>
                <div className="input-group input-group-sm">
                  <span className="input-group-text"><Search size={13} /></span>
                  <Form.Control
                    placeholder="Name, SKU or category..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && loadAll()}
                  />
                </div>
              </Col>
              <Col md={3}>
                <Form.Label className="small fw-semibold">Category</Form.Label>
                <Form.Select
                  size="sm"
                  value={catFilter}
                  onChange={(e) => {
                    setCatFilter(e.target.value);
                    loadAll({ category: e.target.value });
                  }}
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </Form.Select>
              </Col>
              <Col md={3}>
                <Form.Label className="small fw-semibold">Stock Status</Form.Label>
                <Form.Select
                  size="sm"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    loadAll({ stock_status: e.target.value });
                  }}
                >
                  <option value="all">All Stock Statuses</option>
                  <option value="in_stock">In Stock</option>
                  <option value="low_stock">Low Stock</option>
                  <option value="out_of_stock">Out of Stock</option>
                </Form.Select>
              </Col>
              <Col md={2} className="d-flex gap-2">
                <Button size="sm" variant="primary" className="w-100" onClick={() => loadAll()}>Filter</Button>
                <Button
                  size="sm"
                  variant="light"
                  onClick={() => {
                    setSearch("");
                    setCatFilter("");
                    setStatusFilter("all");
                    loadAll({ search: "", category: "", stock_status: "all" });
                  }}
                >
                  Reset
                </Button>
              </Col>
            </Row>

            {loading ? (
              <Loader />
            ) : !products.length ? (
              <Empty text="No products match the current filters." action={<Button size="sm" onClick={openAddProduct}>Add Product</Button>} />
            ) : (
              <div className="table-responsive">
                <Table hover size="sm" className="align-middle">
                  <thead>
                    <tr>
                      <th>Product Name</th>
                      <th>SKU</th>
                      <th>Category</th>
                      <th>Purchase Price</th>
                      <th>Selling Price</th>
                      <th>Available Quantity</th>
                      <th>Stock Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => {
                      const meta = statusMeta(p.stock_status);
                      return (
                        <tr key={p.id}>
                          <td>
                            <div className="d-flex align-items-center gap-2">
                              {p.image_url ? (
                                <img
                                  src={p.image_url}
                                  alt={p.name}
                                  style={{ width: 34, height: 34, objectFit: "cover", borderRadius: 8, border: "1px solid rgba(24,24,27,0.1)" }}
                                />
                              ) : (
                                <span
                                  className="d-inline-flex align-items-center justify-content-center rounded-3"
                                  style={{ width: 34, height: 34, background: "rgba(255,107,43,0.12)", color: "#FF6B2B", flexShrink: 0 }}
                                >
                                  <Boxes size={16} />
                                </span>
                              )}
                              <div>
                                <div className="fw-semibold">{p.name}</div>
                                <small className="text-muted">Unit: {p.unit}</small>
                              </div>
                            </div>
                          </td>
                          <td className="fw-medium">{p.sku}</td>
                          <td>{p.category}</td>
                          <td>{inrExact(p.purchase_price)}</td>
                          <td className="fw-semibold">{inrExact(p.selling_price)}</td>
                          <td>
                            <div className="fw-bold">{p.stock_qty} {p.unit}</div>
                            <small className="text-muted">Min: {p.min_stock}</small>
                          </td>
                          <td>
                            <span className={`badge-soft ${meta.cls}`}>{meta.label}</span>
                          </td>
                          <td className="text-nowrap">
                            <Button size="sm" variant="outline-success" className="me-1" title="Stock In" onClick={() => openStockOp("in", p)}>
                              +
                            </Button>
                            <Button size="sm" variant="outline-warning" className="me-1" title="Stock Out" onClick={() => openStockOp("out", p)}>
                              −
                            </Button>
                            <Button size="sm" variant="light" className="me-1" title="Adjust Stock" onClick={() => openStockOp("adjust", p)}>
                              <SlidersHorizontal size={13} />
                            </Button>
                            <Button size="sm" variant="light" className="me-1" title="Edit Product" onClick={() => openEditProduct(p)}>
                              <Pencil size={13} />
                            </Button>
                            <Button size="sm" variant="outline-danger" title="Delete Product" onClick={() => setDelTarget(p)}>
                              <Trash2 size={13} />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            )}
          </Tab>

          <Tab eventKey="movements" title={`Stock Movement History (${movements.length})`}>
            <Row className="g-2 mb-3 align-items-end">
              <Col md={5}>
                <Form.Label className="small fw-semibold">Search History</Form.Label>
                <Form.Control
                  size="sm"
                  placeholder="Product, SKU, or reason..."
                  value={mvSearch}
                  onChange={(e) => setMvSearch(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && loadAll()}
                />
              </Col>
              <Col md={4}>
                <Form.Label className="small fw-semibold">Movement Type</Form.Label>
                <Form.Select
                  size="sm"
                  value={mvTypeFilter}
                  onChange={(e) => {
                    setMvTypeFilter(e.target.value);
                    loadAll({ mvType: e.target.value });
                  }}
                >
                  <option value="">All Movements</option>
                  <option value="stock_in">Stock In</option>
                  <option value="stock_out">Stock Out</option>
                  <option value="adjustment">Manual Adjustment</option>
                  <option value="sale_deduction">Sales Deduction</option>
                  <option value="sale_return">Sale Return / Cancel</option>
                  <option value="purchase_receipt">Purchase Receipt</option>
                  <option value="purchase_reversal">Purchase Reversal</option>
                </Form.Select>
              </Col>
              <Col md={3} className="d-flex gap-2">
                <Button size="sm" variant="primary" className="w-100" onClick={() => loadAll()}>Filter History</Button>
                <Button
                  size="sm"
                  variant="light"
                  onClick={() => {
                    setMvSearch("");
                    setMvTypeFilter("");
                    loadAll({ mvSearch: "", mvType: "" });
                  }}
                >
                  Reset
                </Button>
              </Col>
            </Row>

            {!movements.length ? (
              <Empty text="No stock movements found." />
            ) : (
              <div className="table-responsive">
                <Table hover size="sm" className="align-middle">
                  <thead>
                    <tr>
                      <th>Date & Time</th>
                      <th>Product</th>
                      <th>Type</th>
                      <th>Qty Change</th>
                      <th>Prev → New</th>
                      <th>Reason</th>
                      <th>By</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((mv) => (
                      <tr key={mv.id}>
                        <td className="small text-muted text-nowrap">
                          {mv.created_at ? new Date(mv.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-"}
                        </td>
                        <td>
                          <div className="fw-semibold">{mv.product_name}</div>
                          <small className="text-muted">{mv.sku}</small>
                        </td>
                        <td><span className="badge-soft b-neutral">{movementLabel(mv.movement_type)}</span></td>
                        <td className={mv.quantity_change >= 0 ? "fw-bold text-success" : "fw-bold text-danger"}>
                          {mv.quantity_change >= 0 ? `+${mv.quantity_change}` : mv.quantity_change} {mv.unit}
                        </td>
                        <td className="fw-medium">
                          {mv.previous_qty} → <strong>{mv.new_qty}</strong>
                        </td>
                        <td>{mv.reason}</td>
                        <td className="small text-muted">{mv.created_by}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </Tab>
        </Tabs>
      </div>

      {/* Add / Edit Product Modal */}
      <Modal show={showProdModal} onHide={() => setShowProdModal(false)} size="lg" centered>
        <Form onSubmit={saveProduct}>
          <Modal.Header closeButton>
            <Modal.Title>{editProdId ? "Edit Inventory Product" : "Add New Inventory Product"}</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            {pError && <div className="alert alert-danger py-2 small">{pError}</div>}
            <Row className="g-3">
              <Col md={6}>
                <Form.Label className="fw-semibold">Product Name *</Form.Label>
                <Form.Control value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} placeholder="e.g. Carbide End Mill 12mm" required />
              </Col>
              <Col md={3}>
                <Form.Label className="fw-semibold">SKU *</Form.Label>
                <Form.Control value={pForm.sku} onChange={(e) => setPForm({ ...pForm, sku: e.target.value.toUpperCase() })} placeholder="CNC-0019" required />
              </Col>
              <Col md={3}>
                <Form.Label className="fw-semibold">Unit *</Form.Label>
                <Form.Select value={pForm.unit} onChange={(e) => setPForm({ ...pForm, unit: e.target.value })}>
                  {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </Form.Select>
              </Col>
              <Col md={6}>
                <Form.Label className="fw-semibold">Category *</Form.Label>
                <Form.Control value={pForm.category} onChange={(e) => setPForm({ ...pForm, category: e.target.value })} placeholder="CNC & Machined Parts" required />
              </Col>
              <Col md={3}>
                <Form.Label className="fw-semibold">Purchase Price (₹) *</Form.Label>
                <Form.Control type="number" min={0} step="0.01" value={pForm.purchase_price} onChange={(e) => setPForm({ ...pForm, purchase_price: e.target.value })} required />
              </Col>
              <Col md={3}>
                <Form.Label className="fw-semibold">Selling Price (₹) *</Form.Label>
                <Form.Control type="number" min={0} step="0.01" value={pForm.selling_price} onChange={(e) => setPForm({ ...pForm, selling_price: e.target.value })} required />
              </Col>
              <Col md={4}>
                <Form.Label className="fw-semibold">{editProdId ? "Stock Quantity" : "Initial Stock Quantity *"}</Form.Label>
                <Form.Control type="number" min={0} value={pForm.stock_qty} onChange={(e) => setPForm({ ...pForm, stock_qty: e.target.value })} />
              </Col>
              <Col md={4}>
                <Form.Label className="fw-semibold">Minimum Stock Alert Level *</Form.Label>
                <Form.Control type="number" min={0} value={pForm.min_stock} onChange={(e) => setPForm({ ...pForm, min_stock: e.target.value })} required />
              </Col>
              <Col md={4}>
                <Form.Label className="fw-semibold">Product Image (URL or Upload)</Form.Label>
                <Form.Control value={pForm.image_url} onChange={(e) => setPForm({ ...pForm, image_url: e.target.value })} placeholder="https://..." className="mb-1" />
                <Form.Control type="file" size="sm" accept="image/*" onChange={handleImageUpload} />
              </Col>
              <Col md={12}>
                <Form.Label className="fw-semibold">Description</Form.Label>
                <Form.Control as="textarea" rows={2} value={pForm.description} onChange={(e) => setPForm({ ...pForm, description: e.target.value })} placeholder="Technical specifications, grade, or storage bin notes" />
              </Col>
            </Row>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="light" onClick={() => setShowProdModal(false)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={savingProd}>
              {savingProd ? "Saving..." : editProdId ? "Update Product" : "Save Product"}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Stock In / Stock Out / Adjust Modal */}
      <Modal show={!!stockModal} onHide={() => setStockModal(null)} centered>
        <Form onSubmit={submitStockOp}>
          <Modal.Header closeButton>
            <Modal.Title>
              {stockModal?.kind === "in" ? "Stock In (Add Inventory)" : stockModal?.kind === "out" ? "Stock Out (Reduce Inventory)" : "Manual Stock Adjustment"}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body>
            {stockError && <div className="alert alert-danger py-2 small">{stockError}</div>}
            <Form.Group className="mb-2">
              <Form.Label className="fw-semibold">Product *</Form.Label>
              <Form.Select
                value={stockModal?.product_id || ""}
                onChange={(e) => {
                  const pid = e.target.value;
                  const found = products.find((x) => String(x.id) === pid);
                  setStockModal({
                    ...stockModal,
                    product_id: pid,
                    new_qty: found ? String(found.stock_qty) : "0",
                    unit_cost: found ? String(found.purchase_price ?? "") : "",
                  });
                }}
              >
                <option value="">Select product...</option>
                {(products.length ? products : urgentItems).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku} · Available: {p.stock_qty} {p.unit})
                  </option>
                ))}
              </Form.Select>
            </Form.Group>
            {selectedStockProd && (
              <div className="small text-muted mb-2">
                Current Available Stock: <strong className="text-dark">{selectedStockProd.stock_qty} {selectedStockProd.unit}</strong> · Min Alert: <strong>{selectedStockProd.min_stock}</strong>
              </div>
            )}
            {stockModal?.kind === "adjust" ? (
              <Form.Group className="mb-2">
                <Form.Label className="fw-semibold">New Verified Stock Quantity *</Form.Label>
                <Form.Control
                  type="number"
                  min={0}
                  value={stockModal.new_qty}
                  onChange={(e) => setStockModal({ ...stockModal, new_qty: e.target.value })}
                  required
                />
              </Form.Group>
            ) : (
              <Row className="g-2 mb-2">
                <Col>
                  <Form.Label className="fw-semibold">Quantity *</Form.Label>
                  <Form.Control
                    type="number"
                    min={1}
                    value={stockModal?.quantity || ""}
                    onChange={(e) => setStockModal({ ...stockModal, quantity: e.target.value })}
                    required
                  />
                </Col>
                {stockModal?.kind === "in" && (
                  <Col>
                    <Form.Label className="fw-semibold">Unit Cost (₹)</Form.Label>
                    <Form.Control
                      type="number"
                      min={0}
                      step="0.01"
                      value={stockModal?.unit_cost || ""}
                      onChange={(e) => setStockModal({ ...stockModal, unit_cost: e.target.value })}
                    />
                  </Col>
                )}
              </Row>
            )}
            <Form.Group>
              <Form.Label className="fw-semibold">
                Reason {stockModal?.kind === "adjust" ? "*" : "(Optional)"}
              </Form.Label>
              <Form.Control
                value={stockModal?.reason || ""}
                onChange={(e) => setStockModal({ ...stockModal, reason: e.target.value })}
                placeholder={stockModal?.kind === "adjust" ? "e.g. Physical cycle count audit" : "Notes or reference"}
                required={stockModal?.kind === "adjust"}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="light" onClick={() => setStockModal(null)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={savingStock}>
              {savingStock ? "Updating..." : "Confirm Update"}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <Confirm
        show={!!delTarget}
        title="Delete Product?"
        body={`Remove "${delTarget?.name}" (${delTarget?.sku}) from active inventory? If linked to past invoices, it will be archived safely.`}
        yes="Delete"
        onYes={deleteProduct}
        onNo={() => setDelTarget(null)}
      />
    </>
  );
}
