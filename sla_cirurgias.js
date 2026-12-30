// sla_cirurgias.js — Regras de prazo (21 dias úteis), timeline bifurcada e utilitários

export const PRAZO_DIAS_UTEIS = 21;

export const STATUS_TIMELINE = [
  "Em análise",
  "Orçada",
  "Autorizada",
  "Autorizada para outra empresa",
  "Realizada"
];

export const STATUS_META = {
  "Em análise": {
    bg: "#fef3c7",
    color: "#92400e",
    border: "#fde68a",
    stripe: "#f59e0b",
    curto: "Em análise"
  },
  "Orçada": {
    bg: "#f3e8ff",
    color: "#6b21a8",
    border: "#e9d5ff",
    stripe: "#9333ea",
    curto: "Orçada"
  },
  "Autorizada": {
    bg: "#e0f2fe",
    color: "#075985",
    border: "#bae6fd",
    stripe: "#0284c7",
    curto: "Autorizada"
  },
  "Autorizada para outra empresa": {
    bg: "#ffedd5",
    color: "#9a3412",
    border: "#fed7aa",
    stripe: "#ea580c",
    curto: "Outra empresa"
  },
  "Realizada": {
    bg: "#dcfce7",
    color: "#166534",
    border: "#bbf7d0",
    stripe: "#16a34a",
    curto: "Realizada"
  }
};

export function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

export function normalizarStatus(status) {
  const s = String(status || "").trim().toLowerCase();
  if (s === "em análise" || s === "em analise") return "Em análise";
  if (s === "orçada" || s === "orcada") return "Orçada";
  if (s === "autorizada" || s === "autorizado") return "Autorizada";
  if (s === "autorizada para outra empresa") return "Autorizada para outra empresa";
  if (s === "realizada" || s === "realizado") return "Realizada";
  return "Em análise";
}

export function inferirRamoAutorizacao(status, ramoSalvo) {
  if (ramoSalvo === "propria" || ramoSalvo === "outra_empresa") return ramoSalvo;
  const st = normalizarStatus(status);
  if (st === "Autorizada para outra empresa") return "outra_empresa";
  if (st === "Autorizada" || st === "Realizada") return "propria";
  return null;
}

// Garante exclusividade mútua entre "Autorizada" e "Autorizada para outra empresa"
export function construirEstadoTimeline(status, ramoSalvo) {
  const st = normalizarStatus(status);
  const ramo = inferirRamoAutorizacao(st, ramoSalvo);

  const states = {
    analise: "pending",
    orcada: "pending",
    autorizada: "pending",
    outra_empresa: "pending",
    realizada: "pending",
    ramo
  };

  if (st === "Em análise") {
    states.analise = "active";
  } else if (st === "Orçada") {
    states.analise = "done";
    states.orcada = "active";
  } else if (st === "Autorizada") {
    states.analise = "done";
    states.orcada = "done";
    states.autorizada = "active";
    states.outra_empresa = "blocked";
    states.ramo = "propria";
  } else if (st === "Autorizada para outra empresa") {
    states.analise = "done";
    states.orcada = "done";
    states.autorizada = "blocked";
    states.outra_empresa = "active";
    states.realizada = "blocked";
    states.ramo = "outra_empresa";
  } else if (st === "Realizada") {
    states.analise = "done";
    states.orcada = "done";
    if (ramo === "outra_empresa") {
      states.autorizada = "blocked";
      states.outra_empresa = "done";
    } else {
      states.autorizada = "done";
      states.outra_empresa = "blocked";
      states.ramo = "propria";
    }
    states.realizada = "active";
  }

  return states;
}

export function hojeISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function hojeBR() {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, "0");
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const y = now.getFullYear();
  return `${d}/${m}/${y}`;
}

export function formatarDataBR(valor) {
  if (!valor) return "—";
  const limpo = String(valor).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(limpo)) return limpo;
  const iso = limpo.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return limpo;
}

export function parseISO(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// Conta dias úteis (seg–sex) entre início (exclusivo) e fim (inclusivo)
export function contarDiasUteis(inicioISO, fimISO = hojeISO()) {
  const inicio = parseISO(inicioISO);
  const fim = parseISO(fimISO);
  if (!inicio || !fim || fim <= inicio) return 0;

  let uteis = 0;
  const cur = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 1);
  while (cur <= fim) {
    const dow = cur.getDay();
    if (dow !== 0 && dow !== 6) uteis++;
    cur.setDate(cur.getDate() + 1);
  }
  return uteis;
}

export function avaliarPrazo21Uteis(dataConfirmacaoEmailISO, dataReferenciaISO = hojeISO()) {
  if (!dataConfirmacaoEmailISO) {
    return {
      ativo: false,
      diasUteis: null,
      pct: 0,
      cor: "#cbd5e1",
      softBg: "#f1f5f9",
      ink: "#475569",
      completou21: false,
      nivel: "none",
      label: "Aguardando e-mail",
      detalheDias: "— / 21 dias úteis",
      detalheRestante: "Inicia ao confirmar recebimento"
    };
  }

  const diasUteis = contarDiasUteis(dataConfirmacaoEmailISO, dataReferenciaISO);
  const ratio = Math.min(1, diasUteis / PRAZO_DIAS_UTEIS);
  // Gradiente contínuo: 132° (verde) -> ~45° (âmbar) -> 0° (vermelho)
  const hue = Math.round((1 - ratio) * 132);
  const cor = `hsl(${hue}, 78%, 42%)`;
  const softBg = `hsl(${hue}, 85%, 94%)`;
  const ink = `hsl(${hue}, 74%, 28%)`;
  const completou21 = diasUteis >= PRAZO_DIAS_UTEIS;
  const restante = PRAZO_DIAS_UTEIS - diasUteis;

  let label = "No prazo";
  let nivel = "ok";
  if (diasUteis > PRAZO_DIAS_UTEIS) {
    label = "Prazo estourado";
    nivel = "danger";
  } else if (completou21) {
    label = "21 dias completos";
    nivel = "danger";
  } else if (restante <= 5) {
    label = "Prazo crítico";
    nivel = "warn";
  } else if (restante <= 10) {
    label = "Atenção";
    nivel = "warn";
  }

  return {
    ativo: true,
    diasUteis,
    pct: Math.min(100, (diasUteis / PRAZO_DIAS_UTEIS) * 100),
    cor,
    softBg,
    ink,
    completou21,
    nivel,
    label,
    detalheDias: `${diasUteis} de ${PRAZO_DIAS_UTEIS} dias úteis`,
    detalheRestante:
      restante > 0
        ? `Restam ${restante}d úteis`
        : restante === 0
          ? "Vence hoje"
          : `${Math.abs(restante)}d úteis em atraso`
  };
}

export function formatarMoedaBR(valor) {
  if (valor === "" || valor === null || valor === undefined) return "—";
  const num = Number(String(valor).replace(",", "."));
  if (!Number.isFinite(num)) return "—";
  return num.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function iniciaisNome(nome) {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return "P";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}