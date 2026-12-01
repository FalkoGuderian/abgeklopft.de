// Renderer für arbeitsplatz.html (Auftrag A10). Baut Listen, Details, Formulare und Abläufe aus api/ui/ui-katalog.json.
// Ausgebaut aus api/a3_probe/generisch.js. Keine Bibliothek. Sicherheit: nur createElement/textContent, kein innerHTML, kein eval.
// Die Seite sendet nichts: Formulare werden angezeigt und gegen das Schema geprüft (M27, nur lesend).
"use strict";
(function (global) {
  const el = (tag, attrs, text) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : String(v));
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  };

  // ---------- Werte lesbar machen ----------
  const ISO_ZEIT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
  const ISO_DATUM = /^\d{4}-\d{2}-\d{2}$/;
  const fmtZeit = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" });
  const fmtDatum = new Intl.DateTimeFormat("de-DE", { dateStyle: "medium", timeZone: "UTC" });
  function formatWert(v) {
    if (v === null || v === undefined || v === "") return "–";
    if (typeof v === "boolean") return v ? "Ja" : "Nein";
    if (typeof v === "number") return new Intl.NumberFormat("de-DE").format(v);
    if (typeof v === "string") {
      if (ISO_ZEIT.test(v)) { const d = new Date(v); if (!isNaN(d)) return fmtZeit.format(d); }
      if (ISO_DATUM.test(v)) { const d = new Date(v + "T00:00:00Z"); if (!isNaN(d)) return fmtDatum.format(d); }
      return v;
    }
    if (Array.isArray(v)) return v.length ? v.map(formatWert).join(", ") : "–";
    const t = JSON.stringify(v);
    return t.length > 160 ? t.slice(0, 157) + "…" : t;
  }
  const holePfad = (o, pfad) => pfad.split(".").reduce((c, k) => (c === null || c === undefined ? undefined : c[k]), o);
  const suchtext = (v) => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)).toLowerCase();
  const nachKomma = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");

  // ---------- Spalten ----------
  // Ohne x-ui-spalten (z. B. prueferVorlagen): einfache Felder der Zeilen als Spalten (Titel aus dem Feldnamen).
  function spaltenFuer(ansicht, zeilen) {
    if (ansicht.spalten && ansicht.spalten.length) return ansicht.spalten.map((s) => ({ feld: s.feld, titel: s.titel || nachKomma(s.feld) }));
    const namen = [];
    for (const z of zeilen) if (z && typeof z === "object") for (const [k, v] of Object.entries(z)) if (!namen.includes(k) && (v === null || typeof v !== "object" || Array.isArray(v))) namen.push(k);
    return namen.map((k) => ({ feld: k, titel: nachKomma(k) }));
  }
  const zeilenAus = (ansicht, daten) => {
    if (Array.isArray(daten)) return daten;
    if (ansicht.zeilen && daten && Array.isArray(daten[ansicht.zeilen])) return daten[ansicht.zeilen];
    if (daten && typeof daten === "object") for (const v of Object.values(daten)) if (Array.isArray(v)) return v;
    return [];
  };

  // ---------- Detail ----------
  function detailBox(titel, obj, spalten) {
    const dl = el("dl", { class: "ap-detail" });
    const felder = spalten && spalten.length ? spalten : Object.keys(obj || {}).map((k) => ({ feld: k, titel: nachKomma(k) }));
    for (const s of felder) {
      dl.append(el("dt", {}, s.titel || nachKomma(s.feld)), el("dd", {}, formatWert(holePfad(obj, s.feld))));
    }
    const box = el("div", { class: "ap-detailbox" });
    if (titel) box.append(el("h3", {}, titel));
    box.append(dl);
    return box;
  }
  function zeigeDetail(ziel, ansicht, daten) {
    ziel.replaceChildren();
    if (!daten || typeof daten !== "object") { ziel.append(el("p", { class: "ap-leer" }, "Keine Daten.")); return; }
    ziel.append(detailBox("", daten, ansicht.spalten));
  }

  // ---------- Liste: Spaltenwahl + Filter; zustand = { spalten:[feld], filter:"" } ----------
  function zeigeListe(ziel, ansicht, daten, zustand, beiAenderung) {
    const zeilen = zeilenAus(ansicht, daten);
    const alle = spaltenFuer(ansicht, zeilen);
    ziel.replaceChildren();
    if (!alle.length) { ziel.append(el("p", { class: "ap-leer" }, "Keine Daten.")); return; }
    let gewaehlt = Array.isArray(zustand.spalten) ? zustand.spalten.filter((f) => alle.some((a) => a.feld === f)) : null;
    if (!gewaehlt || !gewaehlt.length) gewaehlt = alle.map((a) => a.feld);
    zustand.spalten = gewaehlt;
    zustand.filter = typeof zustand.filter === "string" ? zustand.filter : "";

    const wahl = el("fieldset", { class: "ap-spalten" });
    wahl.append(el("legend", {}, "Spalten wählen (wird in diesem Browser gemerkt)"));
    const filterId = "ap_filter_" + ansicht.operationId;
    const filterBox = el("div", { class: "ap-filter" });
    filterBox.append(el("label", { for: filterId }, "Filter"));
    const filter = el("input", { type: "search", id: filterId, value: zustand.filter, autocomplete: "off", placeholder: "Text in einer Zeile" });
    filter.value = zustand.filter;
    filterBox.append(filter);
    const zaehler = el("p", { class: "ap-zaehler", role: "status", "aria-live": "polite" });
    const huelle = el("div", { class: "ap-tabelle", tabindex: "0", role: "region", "aria-label": "Tabelle, seitlich scrollbar" });
    const detailZiel = el("div", { class: "ap-detailziel", "aria-live": "polite" });

    const male = () => {
      const q = zustand.filter.trim().toLowerCase();
      const sp = alle.filter((a) => zustand.spalten.includes(a.feld));
      const sichtbar = zeilen.filter((z) => !q || suchtext(z).includes(q));
      const tab = el("table", { class: "ap-liste" });
      const kopf = el("tr");
      sp.forEach((a) => kopf.append(el("th", { scope: "col" }, a.titel)));
      kopf.append(el("th", { scope: "col" }, "Details"));
      const thead = el("thead"); thead.append(kopf);
      const tbody = el("tbody");
      sichtbar.forEach((z, i) => {
        const tr = el("tr");
        sp.forEach((a) => tr.append(el("td", { "data-label": a.titel }, formatWert(holePfad(z, a.feld)))));
        const td = el("td", { "data-label": "Details" });
        const b = el("button", { type: "button", class: "btn ghost klein" }, "Ansehen");
        b.addEventListener("click", () => { detailZiel.replaceChildren(detailBox("Einzelheiten", z, null)); detailZiel.scrollIntoView({ block: "nearest" }); });
        td.append(b); tr.append(td); tbody.append(tr);
      });
      if (!sichtbar.length) { const tr = el("tr"); const td = el("td", { colspan: String(sp.length + 1) }, zeilen.length ? "Kein Treffer für diesen Filter." : "Keine Einträge."); tr.append(td); tbody.append(tr); }
      tab.append(thead, tbody);
      huelle.replaceChildren(tab);
      zaehler.textContent = sichtbar.length + " von " + zeilen.length + " Zeilen";
    };

    alle.forEach((a, i) => {
      const id = "ap_sp_" + ansicht.operationId + "_" + i;
      const cb = el("input", { type: "checkbox", id, checked: zustand.spalten.includes(a.feld) });
      cb.checked = zustand.spalten.includes(a.feld);
      cb.addEventListener("change", () => {
        const neu = alle.filter((x, j) => document.getElementById("ap_sp_" + ansicht.operationId + "_" + j).checked).map((x) => x.feld);
        if (!neu.length) { cb.checked = true; return; } // mindestens eine Spalte
        zustand.spalten = neu; male(); beiAenderung && beiAenderung(zustand);
      });
      const lab = el("label", { for: id, class: "ap-haken" }); lab.append(cb, document.createTextNode(" " + a.titel));
      wahl.append(lab);
    });
    filter.addEventListener("input", () => { zustand.filter = filter.value; male(); beiAenderung && beiAenderung(zustand); });
    ziel.append(wahl, filterBox, zaehler, huelle, detailZiel);
    male();
  }

  // ---------- Formular (nur anzeigen und prüfen) ----------
  const feldId = (op, pfad) => "ap_f_" + op + "_" + pfad.replace(/[^A-Za-z0-9_]/g, "_");
  function sammleFelder(schema, pfad, aus) {
    for (const [name, s] of Object.entries(schema.properties || {})) {
      const p = pfad ? pfad + "." + name : name;
      if (s.ui && s.ui.versteckt) continue;
      if (s.properties) { aus.push({ pfad: p, titel: (s.ui && s.ui.beschriftung) || name, gruppe: true, schema: s }); sammleFelder(s, p, aus); continue; }
      aus.push({ pfad: p, name, s, pflicht: (schema.required || []).includes(name) });
    }
    return aus;
  }
  function baueFeld(opId, f) {
    const s = f.s, ui = s.ui || {}, id = feldId(opId, f.pfad);
    const box = el("div", { class: "ap-feld" });
    const titel = (ui.beschriftung || f.name) + (f.pflicht ? " *" : "");
    let input;
    if (ui.widget === "ja-nein") {
      box.classList.add("haken");
      input = el("input", { type: "checkbox", id, name: f.pfad });
      box.append(input, el("label", { for: id }, titel));
    } else {
      box.append(el("label", { for: id }, titel));
      if (ui.widget === "select") {
        input = el("select", { id, name: f.pfad });
        input.append(el("option", { value: "" }, "– bitte wählen –"));
        for (const [wert, text] of Object.entries(ui.optionen || {})) input.append(el("option", { value: wert }, text));
      } else if (ui.widget === "textarea") {
        input = el("textarea", { id, name: f.pfad, rows: "4", maxlength: s.maxLength });
        if (s.liste) box.append(el("small", { class: "ap-tipp" }, "Ein Eintrag pro Zeile."));
      } else if (ui.widget === "geheim") {
        input = el("input", { type: "password", id, name: f.pfad, autocomplete: "off", maxlength: s.maxLength });
      } else if (ui.widget === "datum") {
        input = el("input", { type: "date", id, name: f.pfad });
      } else {
        const typ = s.type === "integer" || s.type === "number" ? "number" : s.format === "email" ? "email" : s.format === "uri" ? "url" : "text";
        input = el("input", { type: typ, id, name: f.pfad, maxlength: s.maxLength, min: s.minimum, max: s.maximum, step: s.type === "integer" ? "1" : undefined, placeholder: ui.platzhalter, autocomplete: "off" });
      }
      if (ui.platzhalter && input.tagName !== "INPUT") input.setAttribute("placeholder", ui.platzhalter);
      box.append(input);
    }
    if (s.nullable) box.append(el("small", { class: "ap-tipp" }, "Darf leer bleiben."));
    if (s.description) box.append(el("small", { class: "ap-tipp" }, s.description));
    const fehler = el("small", { class: "ap-fehler", id: id + "_fehler", role: "alert" });
    box.append(fehler);
    input.setAttribute("aria-describedby", id + "_fehler");
    return box;
  }

  // Wert aus dem Feld lesen; leer → undefined
  function lieseFeld(form, f) {
    const e = form.elements[f.pfad];
    const s = f.s, ui = s.ui || {};
    if (!e) return undefined;
    if (ui.widget === "ja-nein") return e.checked;
    const roh = e.value;
    if (roh === "") return undefined;
    if (s.type === "integer") return parseInt(roh, 10);
    if (s.type === "number") return Number(roh);
    if (s.liste) return roh.split("\n").map((x) => x.trim()).filter(Boolean);
    return roh.trim();
  }
  function setzeTief(o, pfad, wert) {
    const t = pfad.split("."); let c = o;
    for (let i = 0; i < t.length - 1; i++) c = c[t[i]] = c[t[i]] || {};
    c[t[t.length - 1]] = wert;
  }

  // Prüfung gegen das gekürzte Schema des Katalogs. Der Server prüft trotzdem selbst.
  function pruefeWert(f, v) {
    const s = f.s;
    if (v === undefined) return f.pflicht ? "Pflichtfeld" : null;
    if (s.const !== undefined && v !== s.const) return "muss bestätigt werden";
    if (s.type === "boolean" && f.pflicht && s.const === undefined && v === false) return null;
    if (typeof v === "string") {
      if (s.minLength && v.length < s.minLength) return "mindestens " + s.minLength + " Zeichen";
      if (s.maxLength && v.length > s.maxLength) return "höchstens " + s.maxLength + " Zeichen";
      if (s.enum && !s.enum.includes(v)) return "ungültige Auswahl";
      if (s.format === "email" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return "keine gültige E-Mail-Adresse";
      if (s.format === "uri" && !/^https:\/\/\S+$/.test(v)) return "nur Links mit https";
      if (s.format === "date" && !ISO_DATUM.test(v)) return "Datum im Format JJJJ-MM-TT";
    }
    if (typeof v === "number") {
      if (!Number.isFinite(v) || (s.type === "integer" && !Number.isInteger(v))) return "keine gültige Zahl";
      if (s.minimum !== undefined && v < s.minimum) return "mindestens " + s.minimum;
      if (s.maximum !== undefined && v > s.maximum) return "höchstens " + s.maximum;
    }
    if (Array.isArray(v)) {
      if (s.minItems && v.length < s.minItems) return "mindestens " + s.minItems + " Einträge";
      if (s.maxItems && v.length > s.maxItems) return "höchstens " + s.maxItems + " Einträge";
      if (s.items && s.items.maxLength && v.some((x) => x.length > s.items.maxLength)) return "ein Eintrag ist zu lang";
    }
    return null;
  }

  // zugang: { profil } = vorbelegte Profil-ID (nur anzeigen; wird nie gesendet)
  function zeigeFormular(ziel, ansicht, zugang) {
    ziel.replaceChildren();
    const form = el("form", { novalidate: true, class: "ap-form", autocomplete: "off" });
    form.addEventListener("submit", (ev) => ev.preventDefault()); // nie senden
    const felder = [];
    // Pfadparameter zuerst
    for (const p of ansicht.parameter || []) {
      const ui = p.schema.ui || {};
      felder.push({ pfad: p.name, name: p.name, s: { ...p.schema, ui: { ...ui, beschriftung: ui.beschriftung || p.name } }, pflicht: true, parameter: true });
    }
    if (ansicht.eingabe) sammleFelder(ansicht.eingabe, "", felder);
    let gruppeOffen = null;
    for (const f of felder) {
      if (f.gruppe) { const fs = el("fieldset", { class: "ap-gruppe" }); fs.append(el("legend", {}, f.titel)); form.append(fs); gruppeOffen = f.pfad; continue; }
      const box = baueFeld(ansicht.operationId, f);
      const gruppe = gruppeOffen && f.pfad.startsWith(gruppeOffen + ".") ? form.querySelector("fieldset.ap-gruppe:last-of-type") : null;
      (gruppe || form).append(box);
      if (f.parameter && zugang && zugang.profil && f.name === "profil") form.elements[f.pfad].value = zugang.profil;
    }
    let bestaetigung = null;
    if (ansicht.gefahr) {
      const id = feldId(ansicht.operationId, "gefahr_bestaetigung");
      const box = el("div", { class: "ap-feld ap-gefahr" });
      box.append(el("p", { class: "ap-gefahrtext" }, ansicht.gefahr.text));
      box.append(el("label", { for: id }, "Zur Bestätigung „" + ansicht.gefahr.bestaetigung + "“ eintippen"));
      bestaetigung = el("input", { type: "text", id, name: "gefahr_bestaetigung", autocomplete: "off" });
      box.append(bestaetigung, el("small", { class: "ap-fehler", id: id + "_fehler", role: "alert" }));
      bestaetigung.setAttribute("aria-describedby", id + "_fehler");
      form.append(box);
    }
    const ausgabe = el("pre", { class: "ap-ausgabe", role: "status", "aria-live": "polite", tabindex: "0" });
    const zeile = el("div", { class: "ap-knoepfe" });
    const pruefKnopf = el("button", { type: "button", class: "btn ghost" }, "Eingaben prüfen");
    const sendeKnopf = el("button", { type: "button", class: "btn", disabled: true, "aria-disabled": "true" }, "Senden (noch nicht freigeschaltet)");
    zeile.append(pruefKnopf, sendeKnopf);
    form.append(zeile);
    pruefKnopf.addEventListener("click", () => {
      const daten = {}, fehler = {}; let anzahl = 0;
      for (const f of felder) {
        if (f.gruppe) continue;
        const v = lieseFeld(form, f);
        const e = pruefeWert(f, v);
        const fe = document.getElementById(feldId(ansicht.operationId, f.pfad) + "_fehler");
        if (fe) fe.textContent = e || "";
        if (e) { fehler[f.pfad] = e; anzahl++; }
        if (v !== undefined && !f.parameter) setzeTief(daten, f.pfad, (f.s.ui && f.s.ui.widget === "geheim") ? "••••••" : v);
      }
      if (bestaetigung) {
        const ok = bestaetigung.value.trim() === ansicht.gefahr.bestaetigung;
        document.getElementById(bestaetigung.id + "_fehler").textContent = ok ? "" : "Bitte genau „" + ansicht.gefahr.bestaetigung + "“ eintippen.";
        if (!ok) anzahl++;
      }
      ausgabe.textContent = anzahl
        ? "Nicht in Ordnung: " + anzahl + " Angabe(n) prüfen. Es wurde nichts gesendet."
        : "Eingaben passen zum Schema. Es wurde nichts gesendet.\n" + ansicht.methode + " " + ansicht.pfad + "\n" + (Object.keys(daten).length ? JSON.stringify(daten, null, 2) : "(kein Körper)");
    });
    ziel.append(form, ausgabe);
  }

  // ---------- Ablauf (Arazzo-Workflow) ----------
  function zeigeAblauf(ziel, workflow) {
    ziel.replaceChildren();
    ziel.append(el("h3", {}, workflow.titel));
    if (workflow.beschreibung) ziel.append(el("p", { class: "ap-tipp" }, workflow.beschreibung));
    const ol = el("ol", { class: "ap-ablauf" });
    workflow.schritte.forEach((st) => {
      const li = el("li", { class: "ap-schritt" + (st.luecke ? " luecke" : st.ausgeblendet ? " ausgeblendet" : "") });
      const kopf = el("p", { class: "ap-schritttitel" }, st.titel);
      li.append(kopf);
      const meta = el("p", { class: "ap-schrittmeta" });
      if (st.luecke) {
        meta.append(el("span", { class: "ap-marke warn" }, "Noch nicht verfügbar"));
        if (st.gewuenscht) meta.append(document.createTextNode(" Geplanter Aufruf: " + st.gewuenscht));
      } else if (st.ausgeblendet) {
        meta.append(el("span", { class: "ap-marke" }, "Nicht auf dieser Seite"));
        meta.append(document.createTextNode(" Dieser Schritt läuft über eine andere Stelle."));
      } else {
        meta.append(el("span", { class: "ap-marke ok" }, "Verfügbar"));
        meta.append(document.createTextNode(" " + st.methode + " " + st.pfad));
      }
      li.append(meta);
      ol.append(li);
    });
    ziel.append(ol);
  }

  global.APRenderer = { el, formatWert, zeigeListe, zeigeDetail, zeigeFormular, zeigeAblauf, spaltenFuer, zeilenAus, pruefeWert };
})(window);
