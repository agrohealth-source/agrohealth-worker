import http from "node:http";
import { initializeApp } from "firebase/app";
import { getDatabase, ref, onValue, get, set } from "firebase/database";

const firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  databaseURL: process.env.FIREBASE_DB_URL,
  projectId: process.env.FIREBASE_PROJECT_ID
};

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

http.createServer((_, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("AgroHealth Telegram Worker OK");
}).listen(process.env.PORT || 3000);

// Ajusta esta ruta y los nombres de campo si en tu Firebase se llaman distinto
const nodoRef = ref(db, "galpones/galpon_01/nodo_01");

onValue(nodoRef, async (snapshot) => {
  const d = snapshot.val();
  if (!d) return;

  const nh3 = Number(d.nh3 ?? 0);
  const temp = Number(d.temperatura ?? 0);
  const tos = Number(d.tos ?? d.prob_enfermo ?? 0);
  const sanas = Number(d.sanas ?? d.prob_sano ?? 0);

  let estadoActual = "NORMAL";
  if (tos > 75) {
    estadoActual = "SANITARIA";
  } else if (nh3 >= 20 || temp >= 30) {
    estadoActual = "PREVENTIVA";
  }

  const prevSnap = await get(ref(db, "estado_telegram/nodo_01"));
  const estadoPrevio = prevSnap.val() || "NORMAL";

  if (estadoActual === estadoPrevio) return;

  let mensaje = "";
  if (estadoActual === "SANITARIA") {
    mensaje =
      `🚨 ALERTA SANITARIA TEMPRANA - AGROHEALTH\n` +
      `• Diagnostico IA: Patron respiratorio (${tos.toFixed(1)}%)\n` +
      `• Amoniaco (NH3): ${nh3.toFixed(1)} ppm\n` +
      `• Temperatura: ${temp.toFixed(1)} C\n` +
      `• Accion: Revision veterinaria recomendada\n` +
      `• Equipo: Galpon 01 - Nodo_01`;
  } else if (estadoActual === "PREVENTIVA") {
    const causa = nh3 >= 20 ? `Amoniaco elevado (${nh3.toFixed(1)} ppm)` : `Temperatura elevada (≥30 C)`;
    mensaje =
      `⚠️ VENTILACION PREVENTIVA - AGROHEALTH\n` +
      `• Causa: ${causa}\n` +
      `• Amoniaco (NH3): ${nh3.toFixed(1)} ppm | Temp: ${temp.toFixed(1)} C\n` +
      `• Aves sanas: ${sanas.toFixed(1)}% (Sin cuadro respiratorio)\n` +
      `• Accion: Extractor activado automaticamente\n` +
      `• Equipo: Galpon 01 - Nodo_01`;
  } else {
    mensaje =
      `✅ SISTEMA NORMALIZADO - AGROHEALTH\n` +
      `• Estado: Parametros acusticos y ambientales estables\n` +
      `• Aves sanas: ${sanas.toFixed(1)}% | Tos: ${tos.toFixed(1)}%\n` +
      `• Amoniaco (NH3): ${nh3.toFixed(1)} ppm | Temp: ${temp.toFixed(1)} C\n` +
      `• Accion: Extractor en espera\n` +
      `• Equipo: Galpon 01 - Nodo_01`;
  }

  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT_ID, text: mensaje })
  });

  await set(ref(db, "estado_telegram/nodo_01"), estadoActual);
});
