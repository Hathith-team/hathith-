# HATHITH Café — Ordering & Operations System

A bilingual-ready, Arabic-first café ordering website and staff dashboard built with FastAPI, SQLite, and vanilla HTML/CSS/JavaScript.

## Features
- Customer menu with categories, cart, table number, and order submission.
- Optional "رفيق حثيث" guided drink-and-dessert recommender.
- Cashier dashboard with live order refresh and status updates.
- Manager dashboard with monthly sales summary, best-selling items, and editable menu prices.
- Role-based login (cashier / manager).
- SQLite database created automatically on first run.

## Requirements
- Python 3.10+
- A modern browser

## Setup (Windows)
1. Open Command Prompt in the `backend` folder.
2. Create a virtual environment:
   `python -m venv .venv`
3. Activate it:
   `.venv\Scripts\activate`
4. Install packages:
   `pip install -r requirements.txt`
5. Copy `.env.example` to `.env` and change every password and secret.
6. Start the server:
   `uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload`
7. Open `http://127.0.0.1:8000`.

## Default development accounts
The app reads credentials from `.env`. Change these before use:
- Manager: `manager` / `ChangeMe_Manager_123`
- Cashier: `cashier` / `ChangeMe_Cashier_123`

## Network access
For another device on the same Wi-Fi, open `http://YOUR-COMPUTER-LAN-IP:8000`.
Allow port 8000 through the computer firewall only on a trusted private network.

## Important before real café use
- Menu names, prices, and calories are sample data and must be checked against the café's approved menu.
- This is a starter project, not a production-hardened payment platform. It does not process online payments.
- Use HTTPS, strong unique passwords, backups, rate limiting, CSRF protection, and a production database such as PostgreSQL before public deployment.
- The 40-minute seating policy is displayed as customer information; staff should confirm the café's actual policy and how its start time is defined.
- Cashier and manager accounts are created from environment settings at startup. Never publish `.env`.
