
const $ = id => document.getElementById(id);

let poll = null;
let timer = null;

const STATUSES = [
    "استلام",
    "قيد التجهيز",
    "جاهز",
    "تم التقديم",
    "ملغي"
];

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatDate(value) {
    if (!value) return "غير متوفر";

    return new Date(value).toLocaleString("ar-SA");
}

function remainingTime(servedAt) {
    if (!servedAt) return null;

    const start = new Date(servedAt).getTime();
    const end = start + 40 * 60 * 1000;

    return Math.max(0, Math.floor((end - Date.now()) / 1000));
}

function countdownText(seconds) {
    if (seconds <= 0) return "جارٍ نقل الطلب إلى المكتملة...";

    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderOrder(order, completed = false) {
    const items = (order.items || []).map(item =>
        `<li>${escapeHTML(item.name)} × ${Number(item.qty)}</li>`
    ).join("");

    const options = STATUSES.map(status =>
        `<option value="${status}" ${status === order.status ? "selected" : ""}>
            ${status}
        </option>`
    ).join("");

    const seconds = remainingTime(order.served_at);

    let timerHTML = "";

    if (order.status === "تم التقديم" && seconds !== null) {
        timerHTML = `
            <div class="panel" style="margin:12px 0;text-align:center">
                <strong>الوقت المتبقي للإكمال</strong>
                <h2 data-timer="${escapeHTML(order.id)}"
                    style="font-size:30px;margin:8px 0">
                    ${countdownText(seconds)}
                </h2>
            </div>
        `;
    }

    return `
        <article class="order">
            <h3>طلب #${escapeHTML(order.id)}
                — الطاولة ${escapeHTML(order.table_no)}
            </h3>

            <ul>${items}</ul>

            <b>${Number(order.total).toFixed(2)} ر.س</b>

            <p class="hint">
                وقت الطلب: ${escapeHTML(formatDate(order.created_at))}
            </p>

            ${order.served_at ? `
                <p class="hint">
                    وقت التقديم: ${escapeHTML(formatDate(order.served_at))}
                </p>
            ` : ""}

            ${timerHTML}

            ${completed ? `
                <p><strong>تم إكمال الطلب</strong></p>
                <p class="hint">
                    ${escapeHTML(formatDate(order.completed_at))}
                </p>
            ` : `
                <label>
                    حالة الطلب
                    <select data-status="${escapeHTML(order.id)}">
                        ${options}
                    </select>
                </label>
            `}
        </article>
    `;
}

$("login").onclick = async () => {
    try {
        const response = await fetch("/api/login", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({
                username: $("username").value,
                password: $("password").value
            })
        });

        const data = await response.json();

        if (!response.ok) {
            $("loginMsg").textContent =
                data.detail || "تعذر الدخول";
            return;
        }

        if (data.role !== "cashier" && data.role !== "manager") {
            $("loginMsg").textContent = "هذه الصفحة للموظفين فقط";
            return;
        }

        $("loginPanel").classList.add("hidden");
        $("ordersPanel").classList.remove("hidden");

        refresh();

        clearInterval(poll);
        poll = setInterval(refresh, 5000);

        clearInterval(timer);
        timer = setInterval(updateTimers, 1000);

    } catch (error) {
        $("loginMsg").textContent = "تعذر الاتصال بالخادم";
    }
};

$("logout").onclick = async () => {
    clearInterval(poll);
    clearInterval(timer);

    await fetch("/api/logout", {method: "POST"});

    location.reload();
};

async function refresh() {
    try {
        const response = await fetch("/api/orders");

        if (!response.ok) return;

        const orders = await response.json();

        const active = orders.filter(order =>
            order.status !== "مكتمل"
        );

        const completed = orders.filter(order =>
            order.status === "مكتمل"
        );

        $("orders").innerHTML = active.length
            ? active.map(order => renderOrder(order)).join("")
            : "<p>لا توجد طلبات نشطة حالياً.</p>";

        $("completedOrders").innerHTML = completed.length
            ? completed.map(order => renderOrder(order, true)).join("")
            : "<p>لا توجد طلبات مكتملة حتى الآن.</p>";

        document.querySelectorAll("[data-status]").forEach(select => {
            select.onchange = async () => {
                select.disabled = true;

                try {
                    const result = await fetch(
                        `/api/orders/${select.dataset.status}/status`,
                        {
                            method: "PATCH",
                            headers: {"Content-Type": "application/json"},
                            body: JSON.stringify({
                                status: select.value
                            })
                        }
                    );

                    if (!result.ok) {
                        alert("تعذر تحديث حالة الطلب");
                    }

                    await refresh();

                } catch (error) {
                    alert("تعذر الاتصال بالخادم");
                    select.disabled = false;
                }
            };
        });

        updateTimers();

    } catch (error) {
        console.error("Orders refresh failed:", error);
    }
}

function updateTimers() {
    document.querySelectorAll("[data-timer]").forEach(element => {
        const id = element.dataset.timer;

        // لا نعتمد على ساعة المتصفح وحدها لإكمال الطلب.
        const orderElement = element.closest(".order");
        if (!orderElement) return;

        const text = element.textContent;

        // يتم تحديث القائمة من الخادم كل 5 ثوانٍ.
        // لذلك يعرض العداد انتهاء الوقت بانتظار تأكيد الخادم.
        if (text.includes("جارٍ نقل الطلب")) return;

        const orders = window.lastOrders || [];
        const order = orders.find(item => String(item.id) === id);

        if (!order || !order.served_at) return;

        const seconds = remainingTime(order.served_at);
        element.textContent = countdownText(seconds);
    });
}
window.lastOrders = orders;
