// A small app that changes pages without reloading, as most routers do.
const main = document.querySelector("main");
const dialog = document.querySelector("dialog");
const chat = document.querySelector("#chat");

function render() {
  const rows = Array.from({ length: 24 }, (_, i) => `<tr><td>${1000 - i}</td><td>Customer ${i + 1}</td><td>${(i * 37) % 200} €</td></tr>`);
  main.innerHTML = `<h1></h1><table>${rows.join("")}</table>`;
  main.querySelector("h1").textContent = location.pathname;
}

document.addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (!link) return;
  event.preventDefault();
  history.pushState(null, "", link.href);
  render();
});
addEventListener("popstate", render);

let clicks = 0;
chat.addEventListener("click", () => (chat.textContent = `Clicked ${++clicks} times`));
document.querySelector("#open").addEventListener("click", () => dialog.showModal());
document.querySelector("#close").addEventListener("click", () => dialog.close());
render();
