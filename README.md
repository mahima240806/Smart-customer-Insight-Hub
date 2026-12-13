# Smart Customer Insight Hub

AI-powered CRM for SMEs — React + Bootstrap + Chart.js frontend, Flask + MySQL + scikit-learn backend.

## 1. Backend
See `backend/README.md` (create DB, `pip install -r requirements.txt`, set `.env`, `python seed.py`, `python app.py`).

## 2. Frontend (Windows)
1. Install Node.js 18+.
2. `cd frontend`
3. `copy .env.example .env`
4. `npm install`
5. `npm run dev` -> open http://localhost:5173
6. Log in with admin@crm.com / Admin@123

Keep the backend running (`python app.py`) in a second terminal.

## Pages in this build
Login, Dashboard, Customers (add/edit/delete, search, filters, CSV export), Customer profile
(purchase history, interaction timeline, feedback), Revenue management (record sale, monthly income,
pending payments, transactions). AI Customer Analysis, Feedback, AI BI, Anomaly, CLV, Ask Your Business
Data and Settings pages arrive in Part 3.
