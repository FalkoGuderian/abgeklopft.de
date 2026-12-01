// arbeitsplatz.html (Auftrag A10): generische Seite aus api/ui/ui-katalog.json. Nur lesend (M27).
// Sicherheit (M15): Schlüssel und Profil-ID nur in sessionStorage dieses Tabs, nie in localStorage; Abmelden löscht beides.
// In localStorage liegen nur Spaltenwahl und Filter je Ansicht.
"use strict";
(function () {
  const R = window.APRenderer, el = R.el;
  const API = "https://abgeklopft-api.falko-guderian.workers.dev";
  const KATALOG = "api/ui/ui-katalog.json";
  const SS_SCHLUESSEL = "ap_schluessel", SS_PROFIL = "ap_profil", LS_ANSICHTEN = "ap_ansichten_v1";
  // GET auf /v1/l und /v1/p zählt Öffnungen (M20 F5). Gesperrt, bis es das Kopf-Feld X-Nur-Lesen gibt.
  const GESPERRT = /^\/v1\/(l|p)(\/|$)/;
  const ROLLEN = [
    { id: "einreicher", titel: "Einreicher/-in", lesen: true },
    { id: "abnehmer", titel: "Abnehmer/-in", lesen: false, hinweis: ["Als Abnehmer/-in öffnest du den persönlichen Link, den du bekommen hast: ", "bestaetigen.html", "Zur Bestätigungsseite"] },
    { id: "empfaenger", titel: "Empfänger/-in", lesen: false, hinweis: ["Empfangene Profile und Prüfberichte prüfst du auf der Seite ", "verify.html", "Zur Prüfseite (verify.html)"] },
  ];

  const $ = (id) => document.getElementById(id);
  let katalog = null, rolle = ROLLEN[0], aktuell = null;

  // ---------- Browser-Speicher ----------
  const ss = { get: (k) => { try { return sessionStorage.getItem(k) || ""; } catch { return ""; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignorieren */ } }, del: (k) => { try { sessionStorage.removeItem(k); } catch { /* ignorieren */ } } };
  const ladeAnsichten = () => { try { const o = JSON.parse(localStorage.getItem(LS_ANSICHTEN)); return o && typeof o === "object" ? o : {}; } catch { return {}; } };
  const merkeAnsicht = (id, z) => {
    try { const o = ladeAnsichten(); o[id] = { spalten: z.spalten, filter: z.filter }; localStorage.setItem(LS_ANSICHTEN, JSON.stringify(o)); } catch { /* ignorieren */ }
  };

  // ---------- Zugang ----------
  function zeigeZugangStatus() {
    const da = !!(ss.get(SS_SCHLUESSEL) && ss.get(SS_PROFIL));
    $("zugang_status").textContent = da ? "Angemeldet in diesem Tab (Profil " + ss.get(SS_PROFIL).slice(0, 4) + "…)." : "Nicht angemeldet. Lesende Ansichten der Einreicher/-innen brauchen Profil-ID und Schlüssel.";
    $("zugang_ab").disabled = !da;
  }
  function zugangSpeichern(ev) {
    ev.preventDefault();
    const p = $("zugang_profil").value.trim(), k = $("zugang_schluessel").value.trim();
    if (!p || !k) { $("zugang_status").textContent = "Bitte Profil-ID und Bearbeitungsschlüssel eintragen."; return; }
    ss.set(SS_PROFIL, p); ss.set(SS_SCHLUESSEL, k);
    $("zugang_schluessel").value = ""; $("zugang_profil").value = "";
    zeigeZugangStatus(); zeigeAnsicht();
  }
  function abmelden() {
    ss.del(SS_PROFIL); ss.del(SS_SCHLUESSEL);
    $("zugang_schluessel").value = ""; $("zugang_profil").value = "";
    zeigeZugangStatus(); zeigeAnsicht();
  }

  // ---------- Lesender Aufruf: das ist die einzige Stelle, die etwas sendet ----------
  function baueUrl(ansicht, werte) {
    let pfad = ansicht.pfad;
    for (const p of ansicht.parameter) {
      const v = (werte[p.name] || "").trim();
      if (!v) throw new Error("Bitte „" + ((p.schema.ui && p.schema.ui.beschriftung) || p.name) + "“ eintragen.");
      pfad = pfad.replace("{" + p.name + "}", encodeURIComponent(v));
    }
    if (GESPERRT.test(pfad)) throw new Error("Dieser Aufruf ist gesperrt: Er würde eine Öffnung zählen. Bitte verify.html benutzen.");
    return { pfad, url: API + pfad };
  }
  async function leseAufruf(ansicht, werte) {
    if (ansicht.methode !== "GET") throw new Error("Nur lesende Aufrufe sind freigeschaltet.");
    const { pfad, url } = baueUrl(ansicht, werte);
    const kopf = { Accept: "application/json" };
    if (ansicht.zugang === "bearbeitungsschluessel") {
      const k = ss.get(SS_SCHLUESSEL);
      if (!k) throw new Error("Bitte zuerst oben den Bearbeitungsschlüssel eintragen.");
      kopf.Authorization = "Bearer " + k;
    } else if (ansicht.zugang !== "keiner") throw new Error("Für diese Ansicht ist hier kein Zugang vorgesehen.");
    const r = await fetch(url, { method: "GET", headers: kopf, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) throw new Error("Die API antwortet mit Status " + r.status + (r.status === 401 || r.status === 403 ? " (Schlüssel oder Profil-ID passen nicht)." : "."));
    return { pfad, daten: await r.json() };
  }

  // ---------- Navigation ----------
  function baueRollen() {
    const nav = $("rollen");
    nav.replaceChildren();
    ROLLEN.forEach((r) => {
      const b = el("button", { type: "button", class: "ap-rolle", "aria-pressed": r.id === rolle.id ? "true" : "false", "data-rolle": r.id }, r.titel);
      b.addEventListener("click", () => { rolle = r; aktuell = null; baueRollen(); baueMenue(); zeigeAnsicht(); setzeHash(); });
      nav.append(b);
    });
  }
  const rollenKatalog = () => katalog.rollen[rolle.id] || { ansichten: [] };
  function baueMenue() {
    const rk = rollenKatalog(), wf = (katalog.workflows && katalog.workflows[rolle.id]) || [];
    const m = $("menue");
    m.replaceChildren();
    const h1 = el("h2", { class: "ap-menuetitel", id: "menue_ansichten" }, "Ansichten (" + rk.ansichten.length + ")");
    const ul = el("ul", { class: "ap-menueliste", "aria-labelledby": "menue_ansichten" });
    rk.ansichten.forEach((a) => {
      const li = el("li");
      const b = el("button", { type: "button", class: "ap-menuepunkt", "data-ansicht": a.operationId, "aria-current": aktuell && aktuell.art === "ansicht" && aktuell.id === a.operationId ? "true" : "false" });
      b.append(el("span", { class: "ap-methode m-" + a.methode.toLowerCase() }, a.methode), document.createTextNode(" " + a.titel));
      b.addEventListener("click", () => { aktuell = { art: "ansicht", id: a.operationId }; baueMenue(); zeigeAnsicht(); setzeHash(); });
      li.append(b); ul.append(li);
    });
    m.append(h1, ul);
    const h2 = el("h2", { class: "ap-menuetitel", id: "menue_abl" }, "Abläufe (" + wf.length + ")");
    const ul2 = el("ul", { class: "ap-menueliste", "aria-labelledby": "menue_abl" });
    wf.forEach((w) => {
      const li = el("li");
      const b = el("button", { type: "button", class: "ap-menuepunkt", "data-ablauf": w.workflowId, "aria-current": aktuell && aktuell.art === "ablauf" && aktuell.id === w.workflowId ? "true" : "false" }, w.titel);
      b.addEventListener("click", () => { aktuell = { art: "ablauf", id: w.workflowId }; baueMenue(); zeigeAnsicht(); setzeHash(); });
      li.append(b); ul2.append(li);
    });
    m.append(h2, ul2);
  }
  function setzeHash() {
    const h = "#" + rolle.id + (aktuell ? "/" + aktuell.art + "/" + aktuell.id : "");
    if (location.hash !== h) history.replaceState(null, "", h);
  }
  function leseHash() {
    const t = location.hash.replace(/^#/, "").split("/");
    const r = ROLLEN.find((x) => x.id === t[0]);
    if (r) rolle = r;
    if (r && t[1] && t[2] && (t[1] === "ansicht" || t[1] === "ablauf")) aktuell = { art: t[1], id: t[2] };
  }

  // ---------- Hauptfläche ----------
  function zeigeAnsicht() {
    const f = $("flaeche");
    f.replaceChildren();
    if (rolle.hinweis) {
      const p = el("p", { class: "ap-hinweis", role: "note" });
      p.append(document.createTextNode(rolle.hinweis[0]));
      p.append(el("a", { href: rolle.hinweis[1] }, rolle.hinweis[2]), document.createTextNode(". Die Ansichten unten zeigen, was es für diese Rolle gibt. Aufrufe an die API sendet diese Seite für diese Rolle nicht."));
      f.append(p);
    }
    if (!aktuell) { f.append(el("p", { class: "ap-leer" }, "Wähle links eine Ansicht oder einen Ablauf.")); return; }
    if (aktuell.art === "ablauf") {
      const w = ((katalog.workflows && katalog.workflows[rolle.id]) || []).find((x) => x.workflowId === aktuell.id);
      if (!w) { f.append(el("p", { class: "ap-leer" }, "Ablauf nicht gefunden.")); return; }
      const box = el("section", { class: "ap-box", "aria-label": w.titel });
      R.zeigeAblauf(box, w);
      f.append(box);
      return;
    }
    const a = rollenKatalog().ansichten.find((x) => x.operationId === aktuell.id);
    if (!a) { f.append(el("p", { class: "ap-leer" }, "Ansicht nicht gefunden.")); return; }
    const box = el("section", { class: "ap-box", "aria-labelledby": "ansicht_titel" });
    box.append(el("h2", { id: "ansicht_titel" }, a.titel));
    if (a.hilfe) box.append(el("p", { class: "ap-tipp" }, a.hilfe));
    if (a.ansicht === "formular" || a.ansicht === "aktion" || a.methode !== "GET") {
      box.append(el("p", { class: "ap-hinweis", role: "note" }, "Dieses Formular wird nur angezeigt und geprüft. Gesendet wird noch nichts."));
      const z = el("div"); box.append(z);
      R.zeigeFormular(z, a, { profil: ss.get(SS_PROFIL) });
    } else if (rolle.lesen) lesenAnsicht(box, a);
    else box.append(el("p", { class: "ap-hinweis", role: "note" }, "Für diese Rolle sendet diese Seite keine Abfrage. Folge dem Hinweis oben."));
    f.append(box);
  }

  function lesenAnsicht(box, a) {
    const form = el("form", { class: "ap-form", novalidate: true });
    const werte = {};
    for (const p of a.parameter) {
      const id = "ap_p_" + a.operationId + "_" + p.name;
      if (p.name === "profil") { werte.profil = ss.get(SS_PROFIL); continue; } // kommt aus dem Zugang
      const feld = el("div", { class: "ap-feld" });
      feld.append(el("label", { for: id }, (p.schema.ui && p.schema.ui.beschriftung) || p.name));
      const inp = el("input", { type: "text", id, name: p.name, autocomplete: "off" });
      inp.addEventListener("input", () => { werte[p.name] = inp.value; });
      feld.append(inp);
      form.append(feld);
    }
    const knoepfe = el("div", { class: "ap-knoepfe" });
    const laden = el("button", { type: "submit", class: "btn" }, "Laden");
    knoepfe.append(laden);
    form.append(knoepfe);
    const status = el("p", { class: "ap-status", role: "status", "aria-live": "polite" });
    const ergebnis = el("div", { class: "ap-ergebnis" });
    if (a.parameter.some((p) => p.name === "profil") && !ss.get(SS_PROFIL)) status.textContent = "Bitte oben Profil-ID und Schlüssel eintragen.";
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      werte.profil = ss.get(SS_PROFIL);
      status.textContent = "Lade …"; ergebnis.replaceChildren();
      try {
        const { daten } = await leseAufruf(a, werte);
        status.textContent = "Geladen.";
        if (a.ansicht === "liste") {
          const alle = ladeAnsichten();
          const zustand = alle[a.operationId] ? { ...alle[a.operationId] } : { spalten: null, filter: "" };
          R.zeigeListe(ergebnis, a, daten, zustand, (z) => merkeAnsicht(a.operationId, z));
        } else R.zeigeDetail(ergebnis, a, daten);
      } catch (e) { status.textContent = e.message; }
    });
    box.append(form, status, ergebnis);
  }

  // ---------- Start ----------
  async function start() {
    $("zugang_form").addEventListener("submit", zugangSpeichern);
    $("zugang_ab").addEventListener("click", abmelden);
    zeigeZugangStatus();
    try {
      const r = await fetch(KATALOG, { cache: "no-store", credentials: "omit" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      katalog = await r.json();
    } catch (e) {
      $("flaeche").replaceChildren(el("p", { class: "ap-hinweis", role: "alert" }, "Der Katalog konnte nicht geladen werden (" + e.message + ")."));
      return;
    }
    leseHash();
    baueRollen(); baueMenue(); zeigeAnsicht();
    document.body.setAttribute("data-bereit", "ja");
  }
  window.addEventListener("hashchange", () => { leseHash(); baueRollen(); baueMenue(); zeigeAnsicht(); });
  start();
})();
