const root = document.getElementById("root");
if (root) {
  const pathname = window.location.pathname;
  const isPair = pathname === "/p" || pathname === "/p.html";
  void (isPair ? import("./pair-entry") : import("./app-entry")).then(({ mount }) => mount(root));
}
