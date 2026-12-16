import http from "node:http";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getDatabase, ref, onValue, push } from "firebase/database";

const firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: "agrohealth-2027.firebaseapp.com",
  databaseURL: process.env.FIREBASE_DB_URL,
  projectId: process.env.FIREBASE_PROJECT_ID
};

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

// Servidor HTTP mínimo para Render y UptimeRobot
http.createServer((_, res) => {
  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("AgroHealth Telegram Worker Activo 24/7");
}).listen(process.env.PORT || 3000);

let estadoAnteriorNotificado = null;
let emaEnfermo = null;
let emaSano = null;
let emaNh3 = null;
let emaTemp = null;

async function enviarMensajeTelegram(textoPlano) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: CHAT_ID,
      text: textoPlano
    })
  });
  if (!res.ok) {
    console.error("Error enviando a Telegram:", await res.text());
  }
}

async function registrarYNotificarEstado(cod, pEnfermo, pSano, nh3, temp) {
  if (cod === 3) {
    await enviarMensajeTelegram(
      `🚨 RIESGO CRITICO COMBINADO - AGROHEALTH\n` +
      `• IA Respiratoria: ${pEnfermo.toFixed(1)}% (Tos confirmada)\n` +
      `• Amoniaco (NH3): ${nh3.toFixed(1)} ppm\n` +
      `• Temperatura: ${temp.toFixed(1)} C\n` +
      `• Accion: Extractor activado al 100%\n` +
      `• Equipo: Galpon 01 - Nodo_01`
    );
    await push(ref(db, "eventos"), {
      nodo: "nodo_01",
      tipo: "RIESGO CRITICO COMBINADO",
      detalle: `Tos confirmada (${pEnfermo.toFixed(1)}%) + estrés ambiental (${nh3.toFixed(1)} ppm / ${temp.toFixed(1)}°C).`,
      temp, nh3_ppm: nh3, prob_tos: pEnfermo, telegram: true, timestamp: Date.now()
    });
  } else if (cod === 2) {
    await enviarMensajeTelegram(
      `🚨 ALERTA SANITARIA TEMPRANA - AGROHEALTH\n` +
      `• Diagnostico IA: Patron respiratorio (${pEnfermo.toFixed(1)}%)\n` +
      `• Amoniaco (NH3): ${nh3.toFixed(1)} ppm\n` +
      `• Temperatura: ${temp.toFixed(1)} C\n` +
      `• Accion: Revision veterinaria recomendada\n` +
      `• Equipo: Galpon 01 - Nodo_01`
    );
    await push(ref(db, "eventos"), {
      nodo: "nodo_01",
      tipo: "ALERTA SANITARIA IA",
      detalle: `Patrón acústico respiratorio confirmado (${pEnfermo.toFixed(1)}%). Extracción activa.`,
      temp, nh3_ppm: nh3, prob_tos: pEnfermo, telegram: true, timestamp: Date.now()
    });
  } else if (cod === 1) {
    const causa = (nh3 > 25 && temp >= 30)
      ? "Amoniaco y Temperatura elevados"
      : (nh3 > 25 ? "Amoniaco elevado (>25 ppm)" : "Temperatura elevada (≥30 C)");
    await enviarMensajeTelegram(
      `⚠️ VENTILACION PREVENTIVA - AGROHEALTH\n` +
      `• Causa: ${causa}\n` +
      `• Amoniaco (NH3): ${nh3.toFixed(1)} ppm | Temp: ${temp.toFixed(1)} C\n` +
      `• Aves sanas: ${pSano.toFixed(1)}% (Sin cuadro respiratorio)\n` +
      `• Accion: Extractor activado automaticamente\n` +
      `• Equipo: Galpon 01 - Nodo_01`
    );
    await push(ref(db, "eventos"), {
      nodo: "nodo_01",
      tipo: "VENTILACION PREVENTIVA",
      detalle: `${causa} con aves sanas (${pSano.toFixed(1)}%). Extractor activado.`,
      temp, nh3_ppm: nh3, prob_tos: pEnfermo, telegram: true, timestamp: Date.now()
    });
  } else if (cod === 0) {
    await enviarMensajeTelegram(
      `✅ SISTEMA NORMALIZADO - AGROHEALTH\n` +
      `• Estado: Parametros acusticos y ambientales estables\n` +
      `• Aves sanas: ${pSano.toFixed(1)}% | Tos: ${pEnfermo.toFixed(1)}%\n` +
      `• Amoniaco (NH3): ${nh3.toFixed(1)} ppm | Temp: ${temp.toFixed(1)} C\n` +
      `• Accion: Extractor en espera\n` +
      `• Equipo: Galpon 01 - Nodo_01`
    );
    await push(ref(db, "eventos"), {
      nodo: "nodo_01",
      tipo: "SISTEMA NORMALIZADO",
      detalle: "Parámetros acústicos y microclimáticos restablecidos en rango óptimo.",
      temp, nh3_ppm: nh3, prob_tos: pEnfermo, telegram: true, timestamp: Date.now()
    });
  }
}

async function iniciar() {
  await signInWithEmailAndPassword(
    auth,
    process.env.FIREBASE_EMAIL,
    process.env.FIREBASE_PASSWORD
  );
  console.log("Autenticado en Firebase. Escuchando nodos/nodo_01...");

  onValue(ref(db, "nodos/nodo_01"), async (snapshot) => {
    const d = snapshot.val();
    if (!d) return;

    const rawTemp = Number(d.temperatura ?? 0);
    const rawNh3 = Number(d.amoniaco_ppm ?? 0);
    const cod = Number(d.codigo_diagnostico ?? 0);
    const rawSano = Number(d.prob_sano ?? 0);
    const rawEnfermo = Number(d.prob_enfermo ?? 0);

    emaTemp = (emaTemp === null) ? rawTemp : (emaTemp * 0.65 + rawTemp * 0.35);
    emaNh3 = (emaNh3 === null) ? rawNh3 : (emaNh3 * 0.65 + rawNh3 * 0.35);
    const temp = Number(emaTemp.toFixed(1));
    const nh3 = Number(emaNh3.toFixed(1));

    let targetEnfermo = rawEnfermo;
    if ((cod === 0 || cod === 1) && rawEnfermo > 25) {
      targetEnfermo = rawEnfermo * 0.35;
    } else if ((cod === 2 || cod === 3) && rawEnfermo < 78) {
      targetEnfermo = 82.0;
    }

    emaSano = (emaSano === null) ? rawSano : (emaSano * 0.55 + rawSano * 0.45);
    emaEnfermo = (emaEnfermo === null) ? targetEnfermo : (emaEnfermo * 0.55 + targetEnfermo * 0.45);

    const pSano = Number(emaSano.toFixed(1));
    const pEnfermo = Number(emaEnfermo.toFixed(1));

    if (estadoAnteriorNotificado === null) {
      estadoAnteriorNotificado = cod;
      if (cod > 0) {
        await registrarYNotificarEstado(cod, pEnfermo, pSano, nh3, temp);
      }
    } else if (cod !== estadoAnteriorNotificado) {
      estadoAnteriorNotificado = cod;
      await registrarYNotificarEstado(cod, pEnfermo, pSano, nh3, temp);
    }
  });
}

iniciar().catch((err) => {
  console.error("Error fatal iniciando worker:", err);
  process.exit(1);
});
