import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const PRAZO_DIAS_UTEIS = 21;

function exigirEnv(nome) {
  const val = (process.env[nome] || "").trim();
  if (!val) throw new Error(`Variável obrigatória ausente: ${nome}`);
  return val;
}

const serviceAccount = JSON.parse(exigirEnv("FIREBASE_SERVICE_ACCOUNT"));
const META_ACCESS_TOKEN = exigirEnv("META_ACCESS_TOKEN");
const META_PHONE_NUMBER_ID = exigirEnv("META_PHONE_NUMBER_ID");
const META_API_VERSION = exigirEnv("META_API_VERSION").toLowerCase();
const META_TO_NUMBERS = exigirEnv("META_TO_NUMBER")
  .split(",")
  .map((n) => n.replace(/\D/g, ""))
  .filter(Boolean);

if (META_TO_NUMBERS.length === 0) {
  throw new Error("Nenhum número válido encontrado em META_TO_NUMBER");
}

const META_TEMPLATE_NAME = (process.env.META_TEMPLATE_NAME || "alerta_prazo_cirurgia").trim();
const META_TEMPLATE_LANG = (process.env.META_TEMPLATE_LANG || "pt_BR").trim();

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

function hojeISO() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function parseISO(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatarDataBR(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "Não informada";
}

function contarDiasUteis(inicioISO, fimISO) {
  const inicio = parseISO(inicioISO);
  const fim = parseISO(fimISO);
  if (!inicio || !fim || fim <= inicio) return 0;

  let uteis = 0;
  const cur = new Date(inicio.getTime());
  cur.setUTCDate(cur.getUTCDate() + 1);
  while (cur <= fim) {
    const dow = cur.getUTCDay();
    if (dow !== 0 && dow !== 6) uteis++;
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return uteis;
}

function limparParam(valor, fallback = "Não informado") {
  const limpo = String(valor ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return (limpo || fallback).slice(0, 120);
}

async function enviarTemplateParaNumero(toNumber, { diasUteis, paciente, cirurgiao, cirurgia, dataConfirmacaoBR }) {
  const url = `https://graph.facebook.com/${META_API_VERSION}/${META_PHONE_NUMBER_ID}/messages`;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${META_ACCESS_TOKEN}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: toNumber,
      type: "template",
      template: {
        name: META_TEMPLATE_NAME,
        language: { code: META_TEMPLATE_LANG },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: limparParam(diasUteis, "21") },
              { type: "text", text: limparParam(paciente, "Sem nome") },
              { type: "text", text: limparParam(cirurgiao, "Não informado") },
              { type: "text", text: limparParam(cirurgia, "Não informada") },
              { type: "text", text: limparParam(dataConfirmacaoBR, "Não informada") }
            ]
          }
        ]
      }
    })
  });

  if (!res.ok) {
    const texto = await res.text();
    let detalhe = texto;
    try {
      const json = JSON.parse(texto);
      detalhe = `código ${json?.error?.code ?? "?"} — ${json?.error?.message ?? texto}`;
    } catch {
      // mantém texto bruto
    }
    throw new Error(`HTTP ${res.status}: ${detalhe}`);
  }
}

async function main() {
  const hoje = hojeISO();
  const snap = await db
    .collection("cirurgias_eletivas")
    .where("emailRecebidoConfirmado", "==", true)
    .get();

  let avaliados = 0;
  let enviados = 0;
  let falhas = 0;

  for (const docSnap of snap.docs) {
    const reg = docSnap.data() || {};
    const status = String(reg.status || "").trim().toLowerCase();

    if (!reg.dataConfirmacaoEmail) continue;
    if (reg.realizado === true) continue;
    if (status === "realizada" || status === "autorizada para outra empresa") continue;
    if (reg.abriuNip === true) continue;
    if (reg.alerta21Enviado === true) continue;

    avaliados++;
    const diasUteis = contarDiasUteis(reg.dataConfirmacaoEmail, hoje);
    if (diasUteis < PRAZO_DIAS_UTEIS) continue;

    const dados = reg.dados || {};
    const payload = {
      diasUteis,
      paciente: dados.nome_paciente,
      cirurgiao: dados.cirurgiao,
      cirurgia: dados.cirurgia,
      dataConfirmacaoBR: formatarDataBR(reg.dataConfirmacaoEmail)
    };

    let houveEnvioOk = false;

    for (const numero of META_TO_NUMBERS) {
      try {
        await enviarTemplateParaNumero(numero, payload);
        houveEnvioOk = true;
        enviados++;
        console.log(`Alerta enviado (doc ${docSnap.id}, destino final ${numero.slice(-4)}, ${diasUteis}d úteis).`);
      } catch (err) {
        falhas++;
        console.error(`Falha no envio (doc ${docSnap.id}, destino final ${numero.slice(-4)}): ${err.message}`);
      }
    }

    if (houveEnvioOk) {
      await docSnap.ref.update({
        alerta21Enviado: true,
        alerta21EnviadoEm: FieldValue.serverTimestamp(),
        alerta21DiasUteis: diasUteis
      });
    }
  }

  console.log(`Resumo ${hoje}: ${snap.size} confirmados | ${avaliados} pendentes | ${enviados} envios ok | ${falhas} falhas.`);
  if (falhas > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Erro fatal:", err.message);
  process.exit(1);
});