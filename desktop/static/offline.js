const reason = new URLSearchParams(location.search).get("reason");
if (reason) document.getElementById("reason").textContent = `Reason: ${reason}`;
document.getElementById("retry").addEventListener("click", () => window.vgrDesktop.retry());
setInterval(() => window.vgrDesktop.retry(), 10_000);
