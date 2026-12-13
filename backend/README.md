# Smart Customer Insight Hub — Backend (Part 1)

## Setup (Windows)
1. Install Python 3.11 and MySQL 8. In MySQL run: `source schema.sql` (creates `smart_crm`).
2. `cd backend`
3. `python -m venv venv` then `venv\Scripts\activate`
4. `pip install -r requirements.txt`
5. Copy `.env.example` to `.env`, set `DB_PASSWORD`, and optionally `GEMINI_API_KEY`
   (free at aistudio.google.com). Without a key, AI features use rule-based summaries.
6. `python seed.py`  (creates tables, demo data, trains ML models — takes ~1 min, needs internet once for NLTK VADER)
7. `python app.py`  -> API at http://localhost:5000/api

Login: admin@crm.com / Admin@123 (staff1@crm.com / Staff@123)

## Main endpoints (all JSON: {success, data, message}, JWT "Authorization: Bearer <token>")
Auth: POST /auth/login, POST /auth/register (admin), PUT /auth/password, GET /users
Customers: GET/POST /customers, GET/PUT/DELETE /customers/<id>, POST /customers/<id>/interactions
Revenue: GET /products, POST /sales, GET /revenue/summary, GET /payments/pending, PUT /payments/<id>/paid, GET /transactions
AI Customers: POST /ai-customers/retrain, GET /ai-customers/churn | /segments | /behaviour
Feedback: GET/POST /feedback, PUT /feedback/<id>/resolve, GET /feedback/insights
BI: GET /bi/report, GET /bi/history
New: GET /anomalies, GET /clv, POST /ask, GET /ask/history
Dashboard: GET /dashboard?months=6, GET /alerts, PUT /alerts/read, PUT /followups/<id>/done, GET /search?q=, GET /settings/ai

## ML summary (for viva)
- Churn: RandomForest; features computed as of a past cutoff, label = no purchase afterwards (no leakage).
- Segmentation: KMeans(k=4) on scaled RFM -> High Value / Regular / New / At Risk.
- CLV: GradientBoostingRegressor predicting next-12-month spend.
- Anomaly: IsolationForest on daily revenue + orders, explained vs 30-day rolling mean.
- Sentiment: NLTK VADER compound score.
- Ask Your Business Data: LLM only selects a predefined safe intent — never runs AI-generated SQL.
