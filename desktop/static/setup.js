document.getElementById("f").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = await window.vgrDesktop.saveShopUrl(document.getElementById("url").value);
  document.getElementById("err").textContent = err ?? "";
});
