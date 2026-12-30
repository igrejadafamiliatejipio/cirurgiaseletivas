// menu.js — Menu lateral único para todas as páginas
const MENU_ITEMS = [
  { id: "index.html", label: "Nova Extração", icon: "bi-file-earmark-medical", href: "./index.html" },
  { id: "pacientes.html", label: "Pacientes Salvos", icon: "bi-people", href: "./pacientes.html" },
  { id: "configuracoes.html", label: "Configurações", icon: "bi-gear", href: "./configuracoes.html" }
];

function renderSidebar() {
  const container = document.getElementById("sidebar-container");
  if (!container) return;

  const paginaAtual = window.location.pathname.split("/").pop() || "index.html";

  const linksHtml = MENU_ITEMS.map((item) => {
    const isActive = paginaAtual === item.id || (paginaAtual === "" && item.id === "index.html");
    return `<a href="${item.href}" class="nav-item ${isActive ? "active" : ""}">
      <i class="bi ${item.icon}"></i> ${item.label}
    </a>`;
  }).join("");

  container.innerHTML = `
    <aside class="sidebar">
      <div class="sidebar-brand">
        <i class="bi bi-heart-pulse-fill"></i>
        <span>Cirurgias Eletivas</span>
      </div>

      <nav class="nav-menu">
        ${linksHtml}
      </nav>

      <div class="user-footer">
        <div class="user-info">
          <span>Logado como:</span>
          <strong id="user-email">—</strong>
          <span id="user-uid" style="font-size: 0.65rem; color: #94a3b8;"></span>
        </div>
        <button id="btn-logout" class="btn-secondary" style="width:100%;">
          <i class="bi bi-box-arrow-left"></i> Sair
        </button>
      </div>
    </aside>
  `;
}

renderSidebar();