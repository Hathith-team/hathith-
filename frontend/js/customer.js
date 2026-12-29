
let menu = [], cart = {}, category = "الكل";

const money = n => `${Number(n).toFixed(2)} ر.س`;

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

async function loadMenu() {
    menu = await fetch("/api/menu").then(r => r.json());
    renderCategories();
    renderMenu();
}

function renderCategories() {
    let cats = ["الكل", ...new Set(menu.map(x => x.category))];

    document.getElementById("categories").innerHTML =
        cats.map(c =>
            `<button class="chip ${c === category ? 'active' : ''}"
                data-cat="${escapeHTML(c)}">${escapeHTML(c)}</button>`
        ).join("");

    document.querySelectorAll("[data-cat]").forEach(b => {
        b.onclick = () => {
            category = b.dataset.cat;
            renderCategories();
            renderMenu();
        };
    });
}

function renderMenu() {
    let list = category === "الكل"
        ? menu
        : menu.filter(x => x.category === category);

    document.getElementById("menuGrid").innerHTML = list.map(x =>
        `<article class="item">
            <span class="eyebrow">${escapeHTML(x.category)}</span>
            <h3>${escapeHTML(x.name)}</h3>
            <p>${escapeHTML(x.description || "")}</p>
            <small class="hint">حوالي ${x.calories ?? "—"} سعرة حرارية</small>
            <div class="item-foot">
                <b class="price">${money(x.price)}</b>
                <button class="add" data-add="${escapeHTML(x.id)}">+</button>
            </div>
        </article>`
    ).join("");

    document.querySelectorAll("[data-add]").forEach(b => {
        b.onclick = () => {
            cart[b.dataset.add] = (cart[b.dataset.add] || 0) + 1;
            renderCart();
        };
    });
}

function renderCart() {
    let lines = Object.entries(cart).filter(([, q]) => q > 0);
    let total = 0;

    document.getElementById("cartItems").innerHTML =
        lines.map(([id, q]) => {
            let x = menu.find(i => i.id === id);
            if (!x) return "";

            total += x.price * q;

            return `<div class="cart-line">
                <span>${escapeHTML(x.name)} × ${q}</span>
                <b>${money(x.price * q)}</b>
            </div>`;
        }).join("") || '<p class="hint">السلة فارغة حالياً.</p>';

    document.getElementById("cartCount").textContent =
        lines.reduce((s, [, q]) => s + q, 0);

    document.getElementById("cartTotal").textContent = money(total);
}

// إنشاء نافذة الفاتورة
function showInvoice(invoice, paymentMethod) {
    let old = document.getElementById("invoiceModal");
    if (old) old.remove();

    const items = (invoice.items || []).map(item => `
        <tr>
            <td>${escapeHTML(item.name)}</td>
            <td>${Number(item.qty)}</td>
            <td>${money(item.price)}</td>
            <td>${money(item.price * item.qty)}</td>
        </tr>
    `).join("");

    const modal = document.createElement("div");
    modal.id = "invoiceModal";

    modal.style.cssText = `
        position:fixed;
        inset:0;
        z-index:9999;
        background:rgba(0,0,0,.75);
        display:flex;
        align-items:center;
        justify-content:center;
        padding:15px;
        overflow:auto;
    `;

    modal.innerHTML = `
        <div style="
            background:white;
            color:#222;
            width:100%;
            max-width:500px;
            padding:25px;
            border-radius:15px;
            font-family:Arial,sans-serif;
            max-height:95vh;
            overflow:auto;
        ">
            <div id="invoiceContent">
                <div style="text-align:center;border-bottom:1px solid #ddd;padding-bottom:15px">
                    <h1 style="margin:0;color:#222">حَثيث</h1>
                    <p>فاتورة طلب العميل</p>
                    <small>شكراً لاختياركم حثيث</small>
                </div>

                <div style="margin:20px 0;line-height:2">
                    <p><b>رقم الطلب:</b> #${escapeHTML(invoice.id)}</p>
                    <p><b>رقم الطاولة:</b> ${escapeHTML(invoice.table_no)}</p>
                    <p><b>تاريخ الطلب:</b> ${escapeHTML(
                        new Date(invoice.created_at).toLocaleString("ar-SA")
                    )}</p>
                    <p><b>طريقة الدفع:</b> ${escapeHTML(paymentMethod)}</p>
                </div>

                <table style="width:100%;border-collapse:collapse;text-align:right">
                    <thead>
                        <tr style="border-bottom:2px solid #333">
                            <th style="padding:8px 3px">الصنف</th>
                            <th>الكمية</th>
                            <th>السعر</th>
                            <th>الإجمالي</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items}
                    </tbody>
                </table>

                <div style="border-top:2px solid #333;margin-top:15px;padding-top:15px">
                    <h2 style="text-align:left">
                        الإجمالي: ${money(invoice.total)}
                    </h2>
                    <p style="text-align:center;margin-top:25px">
                        نتمنى لكم يوماً سعيداً
                    </p>
                </div>
            </div>

            <div style="display:flex;gap:10px;margin-top:20px">
                <button id="printInvoice" style="
                    flex:1;padding:13px;border:0;border-radius:8px;
                    background:#222;color:white;cursor:pointer
                ">طباعة الفاتورة</button>

                <button id="closeInvoice" style="
                    flex:1;padding:13px;border:0;border-radius:8px;
                    background:#ddd;color:#222;cursor:pointer
                ">إغلاق</button>
            </div>
        </div>
    `;

    document.body.appendChild(modal);

    document.getElementById("closeInvoice").onclick = () => modal.remove();

    document.getElementById("printInvoice").onclick = () => {
        const content = document.getElementById("invoiceContent").innerHTML;
        const printWindow = window.open("", "_blank");

        if (!printWindow) {
            alert("يرجى السماح بفتح النوافذ المنبثقة للطباعة.");
            return;
        }

        printWindow.document.write(`
            <!doctype html>
            <html lang="ar" dir="rtl">
            <head>
                <meta charset="utf-8">
                <title>فاتورة حثيث</title>
                <style>
                    body {
                        font-family: Arial, sans-serif;
                        padding: 25px;
                        color: #222;
                    }
                    table { width:100%; border-collapse:collapse; }
                    th, td {
                        padding:10px 5px;
                        border-bottom:1px solid #ddd;
                        text-align:right;
                    }
                    @media print {
                        body { padding:0; }
                    }
                </style>
            </head>
            <body>${content}</body>
            </html>
        `);

        printWindow.document.close();
        printWindow.focus();

        setTimeout(() => printWindow.print(), 300);
    };
};

// إرسال الطلب
document.getElementById("checkout").onclick = async () => {
    let items = Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([id, qty]) => ({id, qty}));

    let msg = document.getElementById("cartMessage");

    if (!items.length) {
        msg.textContent = "أضف صنفاً أولاً.";
        return;
    }

    try {
        const response = await fetch("/api/orders", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                table_no: document.getElementById("tableNo").value,
                note: document.getElementById("orderNote").value,
                items
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw Error(data.detail || "تعذر إرسال الطلب");
        }

        msg.textContent =
            `تم إرسال طلبك رقم ${data.order_id}. الدفع عند الاستلام.`;

        cart = {};
        renderCart();

        if (data.invoice) {
            showInvoice(data.invoice, data.payment_method);
        }

    } catch (error) {
        msg.textContent = error.message;
    }
};

// المساعد
const modal = document.getElementById("assistant");

document.getElementById("assistantOpen").onclick =
    () => modal.classList.remove("hidden");

document.getElementById("assistantClose").onclick =
    () => modal.classList.add("hidden");

document.getElementById("recommend").onclick = () => {
    let taste = document.getElementById("taste").value;
    let dessert = document.getElementById("dessert").value;

    let drink = menu.find(x =>
        taste === "cold" ? x.id === "iced-latte" :
        taste === "hot" ? x.id === "hot-latte" :
        taste === "sweet" ? x.id === "cold-spanish" :
        x.id === "iced-americano"
    );

    let sweet = dessert === "yes"
        ? menu.find(x => x.id === "cookie")
        : null;

    if (!drink) {
        document.getElementById("suggestion").textContent =
            "لم يتم العثور على اقتراح مناسب.";
        return;
    }

    document.getElementById("suggestion").innerHTML = `
        <div class="policy">
            <b>${escapeHTML(drink.name)}</b>
            <p>${escapeHTML(drink.description)}</p>
            ${sweet ? `<p>ومعه ${escapeHTML(sweet.name)}</p>` : ""}
            <button class="btn" id="addSuggestion">
                أضف الاقتراح للسلة
            </button>
        </div>
    `;

    document.getElementById("addSuggestion").onclick = () => {
        cart[drink.id] = (cart[drink.id] || 0) + 1;

        if (sweet) {
            cart[sweet.id] = (cart[sweet.id] || 0) + 1;
        }

        renderCart();
        modal.classList.add("hidden");
    };
};

loadMenu();
