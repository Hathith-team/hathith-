import os, sqlite3, hashlib, hmac, secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from .menu import MENU

BASE = Path(__file__).resolve().parents[2]
load_dotenv(BASE / ".env")
DB_PATH = os.getenv("DATABASE_PATH", str(BASE / "hathith.db"))
SECRET = os.getenv("APP_SECRET", "development-only-change-me")
app = FastAPI(title="HATHITH Café")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
FRONT = BASE / "frontend"
app.mount("/static", StaticFiles(directory=str(FRONT)), name="static")

STATUSES = ["استلام", "قيد التجهيز", "جاهز", "تم التقديم", "ملغي"]

def db():
    con = sqlite3.connect(DB_PATH)
    con.row_factory = sqlite3.Row
    return con

def pw_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 180000).hex()
    return salt + "$" + digest

def pw_ok(password, stored):
    try:
        salt, digest = stored.split("$", 1)
        return hmac.compare_digest(pw_hash(password, salt).split("$",1)[1], digest)
    except Exception:
        return False

def init_db():
    con = db()
    con.executescript("""
    CREATE TABLE IF NOT EXISTS users(username TEXT PRIMARY KEY, password_hash TEXT NOT NULL, role TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS menu(id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, price REAL NOT NULL, calories INTEGER, description TEXT);
    CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, table_no TEXT NOT NULL, customer_note TEXT DEFAULT '', status TEXT NOT NULL, total REAL NOT NULL, created_at TEXT NOT NULL, accepted_at TEXT);
    CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, item_id TEXT NOT NULL, name TEXT NOT NULL, price REAL NOT NULL, qty INTEGER NOT NULL);
    """)
    for username, password, role in [
        (os.getenv("MANAGER_USERNAME","manager"), os.getenv("MANAGER_PASSWORD","ChangeMe_Manager_123"), "manager"),
        (os.getenv("CASHIER_USERNAME","cashier"), os.getenv("CASHIER_PASSWORD","ChangeMe_Cashier_123"), "cashier")
    ]:
        con.execute("INSERT OR IGNORE INTO users VALUES(?,?,?)", (username, pw_hash(password), role))
    for item in MENU:
        con.execute("INSERT OR IGNORE INTO menu VALUES(?,?,?,?,?,?)",
                    (item["id"],item["name"],item["category"],item["price"],item["calories"],item["description"]))
    con.commit(); con.close()

@app.on_event("startup")
def startup():
    init_db()

def current_user(request: Request):
    token = request.cookies.get("hathith_session")
    if not token: return None
    # Session token is opaque and mapped to a signed username/role payload.
    try:
        raw, sig = token.rsplit(".",1)
        expected = hmac.new(SECRET.encode(), raw.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected): return None
        username, role, expiry = raw.split("|")
        if int(expiry) < int(datetime.now(timezone.utc).timestamp()): return None
        con=db(); user=con.execute("SELECT username,role FROM users WHERE username=?",(username,)).fetchone(); con.close()
        return dict(user) if user and user["role"] == role else None
    except Exception: return None

def require(request, roles):
    user=current_user(request)
    if not user or user["role"] not in roles: raise HTTPException(401, "يلزم تسجيل الدخول بالصلاحية المناسبة")
    return user

def page(name):
    return (FRONT / name).read_text(encoding="utf-8")

@app.get("/", response_class=HTMLResponse)
def customer_page(): return page("index.html")

@app.get("/staff", response_class=HTMLResponse)
def staff_page(): return page("staff.html")

@app.get("/manager", response_class=HTMLResponse)
def manager_page(): return page("manager.html")

@app.get("/api/menu")
def get_menu():
    con=db(); rows=con.execute("SELECT * FROM menu ORDER BY category,name").fetchall(); con.close()
    return [dict(r) for r in rows]

@app.post("/api/login")
async def login(request: Request):
    data=await request.json()
    con=db(); user=con.execute("SELECT * FROM users WHERE username=?",(str(data.get("username","")),)).fetchone(); con.close()
    if not user or not pw_ok(str(data.get("password","")), user["password_hash"]):
        raise HTTPException(401,"اسم المستخدم أو كلمة المرور غير صحيحة")
    expiry=int(datetime.now(timezone.utc).timestamp())+8*60*60
    raw=f'{user["username"]}|{user["role"]}|{expiry}'
    sig=hmac.new(SECRET.encode(),raw.encode(),hashlib.sha256).hexdigest()
    response=JSONResponse({"ok":True,"role":user["role"]})
    response.set_cookie("hathith_session",raw+"."+sig,httponly=True,samesite="lax",secure=False,max_age=8*60*60)
    return response

@app.post("/api/logout")
def logout():
    response=JSONResponse({"ok":True}); response.delete_cookie("hathith_session"); return response

@app.post("/api/orders")
async def create_order(request: Request):
    data=await request.json()
    table=str(data.get("table_no","")).strip()
    items=data.get("items",[])
    if not table or len(table)>20 or not isinstance(items,list) or not items: raise HTTPException(400,"أدخل رقم الطاولة وأضف صنفاً واحداً على الأقل")
    con=db(); total=0; clean=[]
    for line in items:
        item=con.execute("SELECT * FROM menu WHERE id=?",(str(line.get("id","")),)).fetchone()
        qty=int(line.get("qty",0))
        if not item or qty<1 or qty>30: con.close(); raise HTTPException(400,"يوجد صنف أو كمية غير صحيحة")
        total += float(item["price"])*qty
        clean.append((item["id"],item["name"],item["price"],qty))
    cur=con.execute("INSERT INTO orders(table_no,customer_note,status,total,created_at) VALUES(?,?,?,?,?)",
                    (table,str(data.get("note",""))[:300],"استلام",total,datetime.now(timezone.utc).isoformat()))
    oid=cur.lastrowid
    con.executemany("INSERT INTO order_items(order_id,item_id,name,price,qty) VALUES(?,?,?,?,?)",[(oid,*x) for x in clean])
    con.commit(); con.close()
    return {"ok":True,"order_id":oid,"total":round(total,2),"message":"تم إرسال طلبك. الدفع عند الاستلام."}

@app.get("/api/orders")
def list_orders(request: Request):
    require(request,["cashier","manager"])
    con=db(); orders=con.execute("SELECT * FROM orders ORDER BY id DESC LIMIT 150").fetchall()
    result=[]
    for o in orders:
        items=con.execute("SELECT name,price,qty FROM order_items WHERE order_id=?",(o["id"],)).fetchall()
        result.append({**dict(o),"items":[dict(i) for i in items]})
    con.close(); return result

@app.patch("/api/orders/{order_id}/status")
async def set_status(order_id:int, request:Request):
    require(request,["cashier","manager"])
    data=await request.json(); status=data.get("status")
    if status not in STATUSES: raise HTTPException(400,"حالة غير صحيحة")
    con=db()
    if status=="قيد التجهيز":
        con.execute("UPDATE orders SET status=?, accepted_at=COALESCE(accepted_at,?) WHERE id=?",(status,datetime.now(timezone.utc).isoformat(),order_id))
    else: con.execute("UPDATE orders SET status=? WHERE id=?",(status,order_id))
    con.commit(); changed=con.total_changes; con.close()
    if not changed: raise HTTPException(404,"الطلب غير موجود")
    return {"ok":True}

@app.get("/api/manager/summary")
def manager_summary(request:Request):
    require(request,["manager"])
    month=datetime.now().strftime("%Y-%m")
    con=db()
    orders=con.execute("SELECT * FROM orders WHERE substr(created_at,1,7)=? AND status!='ملغي'",(month,)).fetchall()
    sales=sum(float(o["total"]) for o in orders)
    best=con.execute("""SELECT oi.name,SUM(oi.qty) qty FROM order_items oi JOIN orders o ON o.id=oi.order_id
        WHERE substr(o.created_at,1,7)=? AND o.status!='ملغي' GROUP BY oi.name ORDER BY qty DESC LIMIT 5""",(month,)).fetchall()
    menu=con.execute("SELECT * FROM menu ORDER BY category,name").fetchall()
    con.close()
    return {"month":month,"orders":len(orders),"sales":round(sales,2),"average":round(sales/len(orders),2) if orders else 0,
            "best":[dict(x) for x in best],"menu":[dict(x) for x in menu]}

@app.patch("/api/manager/menu/{item_id}")
async def update_price(item_id:str, request:Request):
    require(request,["manager"])
    data=await request.json()
    try: price=float(data.get("price"))
    except: raise HTTPException(400,"السعر غير صحيح")
    if price<0 or price>10000: raise HTTPException(400,"السعر خارج النطاق")
    con=db(); cur=con.execute("UPDATE menu SET price=? WHERE id=?",(price,item_id)); con.commit(); count=cur.rowcount; con.close()
    if not count: raise HTTPException(404,"الصنف غير موجود")
    return {"ok":True}
