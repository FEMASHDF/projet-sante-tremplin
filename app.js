/* =====================================================================
   Accompagnement à la rédaction du projet de santé — logique
   Données stockées localement (localStorage) · export / import JSON
   ===================================================================== */
(function () {
  "use strict";

  const LS_KEY = "tremplin_pds_v1";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nl2br = (s) => esc(s).replace(/\n/g, "<br>");
  const filled = (v) => v != null && String(v).trim() !== "";
  const SEQ = Object.fromEntries(SEANCES.map((s) => [s.id, s]));

  /* ---------------- STORE ---------------- */
  function blankDossier(nom) {
    return {
      id: "msp_" + Date.now().toString(36),
      created: new Date().toISOString(),
      m: { msp: nom || "", commune: "", adresse: "", coord: "", email: "", porteuse: "", coanim: "", profil: "", q: {}, dates: {}, statut: "En cours" },
      f: {}, c: {}, o: {}, r: {},
      fiches: [],
      pros: [],
      docs: [],
      conf: {}
    };
  }
  let store;
  try { store = JSON.parse(localStorage.getItem(LS_KEY)) || null; } catch (e) { store = null; }
  if (!store || !store.dossiers || !Object.keys(store.dossiers).length) {
    const d = blankDossier("");
    store = { current: d.id, dossiers: { [d.id]: d } };
  }
  if (!store.dossiers[store.current]) store.current = Object.keys(store.dossiers)[0];
  let st = store.dossiers[store.current];

  let saveT = null, saveErr = false;
  function save(now, nav) {
    if (!nav && st) st.updated = new Date().toISOString();
    const pill = $("#savepill");
    pill.textContent = "Enregistrement…"; pill.classList.add("wait");
    const sb = $("#sb-auto"); if (sb) sb.innerHTML = "<b>⏳ Enregistrement en cours…</b>";
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      try { localStorage.setItem(LS_KEY, JSON.stringify(store)); pill.textContent = "✓ Enregistré"; saveErr = false; }
      catch (e) { pill.textContent = "Non enregistré !"; saveErr = true; }
      pill.classList.remove("wait");
      renderSaveBar();
    }, now ? 0 : 400);
  }
  /* ---------------- BARRE DE SAUVEGARDE ---------------- */
  function hhmm(iso) { if (!iso) return ""; const d = new Date(iso), t = new Date(); const h = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); return d.toDateString() === t.toDateString() ? "aujourd'hui à " + h : d.toLocaleDateString("fr-FR") + " à " + h; }
  function renderSaveBar() {
    const bar = $("#savebar"); if (!bar || !st) return;
    const pend = pendingImports();
    const notSent = !st.exported || (st.updated && st.updated > st.exported);
    bar.className = "noprint" + (notSent ? " todo" : "");
    bar.innerHTML = `<div class="wrap">
      <div class="sb-auto" id="sb-auto">${saveErr ? `<b style="color:var(--err)">⚠ Saisie NON enregistrée</b><small>Exportez le fichier tout de suite (bouton rose)</small>` : `<b>✓ Saisie enregistrée automatiquement</b><small>sur cet ordinateur${st.updated ? " · " + esc(hhmm(st.updated)) : ""}</small>`}</div>
      ${pend.length ? `<button class="btn sb-imp" data-goimport="${pend[0].id}">⚠ Importer la réponse de Claude<small>${esc(pend[0].id === "s0" ? "Préparation" : "Atelier " + pend[0].num)} · onglet « Avec Claude »</small></button>` : ""}
      <div class="sb-sp"><button class="btn rose sb-btn" data-save-sp>📁 Enregistrer dans SharePoint</button>
        <small class="${notSent ? "warn" : "ok"}">${!st.exported ? "⚠ Jamais déposé dans SharePoint" : notSent ? "⚠ Modifications pas encore déposées (dernier dépôt " + esc(hhmm(st.exported)) + ")" : "✓ À jour dans SharePoint (" + esc(hhmm(st.exported)) + ")"}</small></div>
    </div>`;
  }
  /* ---------------- DOSSIER SHAREPOINT ---------------- */
  function spUrl(d) { const u = ((d || st).m.sp || "").trim(); return /^https:\/\/[a-z0-9-]+\.sharepoint\.com\//i.test(u) ? u : ""; }
  function spBtn(d, cls) { const u = spUrl(d); return u ? `<a class="btn ${cls || "sm ghost"}" href="${esc(u)}" target="_blank" rel="noopener">📁 Dossier SharePoint</a>` : ""; }
  function fileSlug(d) { return ((d || st).m.msp || "msp").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "msp"; }
  function fmtStamp(iso) { return iso ? new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" }) : "date inconnue"; }
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); setTimeout(() => t.classList.remove("on"), 2200); }

  /* ---------------- PROFIL ---------------- */
  function computeProfil(q) {
    const answered = QUESTIONS.filter((x) => q[x.id] != null);
    if (answered.length < QUESTIONS.length) return null;
    let score = 0, forceC = false;
    QUESTIONS.forEach((x) => { const v = +q[x.id]; score += v; if (x.force != null && v >= x.force) forceC = true; });
    if (forceC || score >= 7) return "C";
    if (score >= 4) return "B";
    return "A";
  }
  const profil = () => st.m.profil || computeProfil(st.m.q || {}) || "";

  /* ---------------- PROGRESSION ---------------- */
  function ficheFilledCount(fi) { return FICHE_CHAMPS.filter(([k]) => filled(fi[k])).length; }
  function progress(sid) {
    const s = SEQ[sid]; let tot = 0, ok = 0;
    s.fields.forEach((f) => { tot++; if (filled(st.f[f.k])) ok++; });
    s.recup.forEach((_, i) => { tot++; if (st.c[sid + "_r" + i]) ok++; });
    if (s.fiches) { const n = Math.max(st.fiches.length, 2); tot += n * FICHE_CHAMPS.length; st.fiches.forEach((fi) => ok += ficheFilledCount(fi)); }
    if (s.pros) { tot += 2; if (st.pros.length) ok++; if (st.pros.length && st.pros.every((p) => filled(p.rpps))) ok++; }
    if (s.signatures) { tot += 1; if (st.pros.length && st.pros.every((p) => p.signe)) ok++; }
    if (sid === "s0") { tot += 2; if (st.m.dates && st.m.dates.s1) ok++; if (profil()) ok++; }
    return tot ? Math.round((ok / tot) * 100) : 0;
  }

  /* ---------------- NAV ---------------- */
  const VIEWS = [["accueil", "⌂", ""], ["dossier", "Dossier", ""]]
    .concat(SEANCES.map((s) => [s.id, s.id === "s0" ? "Prépa" : s.titre, s.num, s.couleur]))
    .concat([["projet", "📄 Projet", ""], ["conformite", "✓ ARS", ""], ["outils", "Outils", ""]]);

  function renderNav() {
    renderFrise();
    const cur = (location.hash || "#accueil").slice(1).split("/")[0];
    $("#navsteps").innerHTML = VIEWS.map(([id, label, num, col]) => {
      const p = num !== "" ? progress(id) : 0;
      return `<a href="#${id}" class="${cur === id ? "on" : ""}" style="--c:${col || "var(--bleu)"}">${num !== "" ? `<span class="n ${p >= 100 ? "done" : ""}">${p >= 100 ? "✓" : num}</span>` : ""}${esc(label)}</a>`;
    }).join("");
    const sel = $("#dossierSel");
    sel.innerHTML = Object.values(store.dossiers).map((d) => `<option value="${d.id}" ${d.id === store.current ? "selected" : ""}>${esc(d.m.msp || "MSP sans nom")}</option>`).join("");
  }

  /* ---------------- FRISE CHRONOLOGIQUE ----------------
     Une couleur fixe par étape ; l'état (fait / en cours / à venir) se lit à la forme :
     pastille pleine = fait, pastille cerclée = en cours, pastille pâle en pointillés = à venir.
     Une étape est « faite » à partir de 80 % de complétude (même seuil que « Prochaine étape »). */
  function stages() {
    const dates = st.m.dates || {};
    const arr = SEANCES.map((s) => ({ id: s.id, lbl: s.id === "s0" ? "Préparation" : "Atelier " + s.num, titre: s.id === "s0" ? "Diagnostic" : s.titre, col: s.couleur, num: s.num, p: progress(s.id), date: dates[s.id] }));
    arr.push({ id: "conformite", lbl: "Après", titre: "Dépôt ARS", col: "var(--c6)", num: "→", p: confScore().pct, date: "" });
    let found = false;
    arr.forEach((x) => { if (!found && x.p < 80) { x.state = "cur"; found = true; } else x.state = found ? "todo" : "done"; });
    return arr;
  }
  function renderFrise() {
    const box = $("#frise"); if (!box) return;
    const cur = (location.hash || "#accueil").slice(1).split("/")[0];
    const lab = { done: "✓ Fait", cur: "En cours", todo: "À venir" };
    box.innerHTML = `<div class="frise"><div class="ft"><b>Progression${st.m.msp ? " · " + esc(st.m.msp) : ""}</b><div class="lg"><span><i></i>Fait</span><span><i class="cur"></i>En cours</span><span><i class="todo"></i>À venir</span></div></div>
      <div class="fl">${stages().map((x) => `<a class="fz ${x.state} ${cur === x.id ? "on" : ""}" href="#${x.id}" style="--c:${x.col}" title="${esc(x.lbl)} · ${x.p} %"><div class="d">${x.state === "done" ? "✓" : esc(x.num)}</div><b>${esc(x.lbl)}</b><span>${esc(x.titre)}</span><span>${x.date ? new Date(x.date + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "&nbsp;"}</span><em>${lab[x.state]}${x.state !== "done" ? " · " + x.p + " %" : ""}</em></a>`).join("")}</div></div>`;
  }

  /* ---------------- HELPERS RENDU ---------------- */
  function fieldHTML(f) {
    const v = st.f[f.k] || "";
    const input = f.type === "text" ? `<input type="text" data-k="${f.k}" value="${esc(v)}">`
      : f.type === "date" ? `<input type="date" data-k="${f.k}" value="${esc(v)}">`
      : `<textarea data-k="${f.k}" rows="3">${esc(v)}</textarea>`;
    return `<div class="f ${filled(v) ? "filled" : ""}"><label>${f.sec ? `<span class="sec">${esc(f.sec)}</span>` : ""}${esc(f.label)}</label>${f.help ? `<span class="help">${esc(f.help)}</span>` : ""}${input}</div>`;
  }
  function checklist(sid, items, prefix) {
    return `<ul class="chk">${items.map((it, i) => { const k = sid + "_" + prefix + i; return `<li class="${st.c[k] ? "done" : ""}"><input type="checkbox" data-c="${k}" ${st.c[k] ? "checked" : ""}><span>${esc(it)}</span></li>`; }).join("")}</ul>`;
  }
  function stephead(s) {
    const p = progress(s.id);
    return `<div class="stephead" style="--c:${s.couleur}"><div class="num">${s.num}</div><div><div style="opacity:.85;font-size:13px;font-weight:600">${esc(s.trame)}</div><h2>${esc(s.long)}</h2><p>${esc(s.objectif)}</p></div>
      <div class="prog"><b id="prog-${s.id}">${p} %</b><div class="bar"><i id="progbar-${s.id}" style="width:${p}%"></i></div><small>${st.m.dates && st.m.dates[s.id] ? "📅 " + fmtDate(st.m.dates[s.id]) : ""}</small></div></div>`;
  }
  function fmtDate(d) { if (!d) return ""; try { return new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }); } catch (e) { return d; } }
  function profilPill(p) { return p ? `<span class="pill ${p}">Parcours ${esc(PROFILS[p].court)}</span>` : `<span class="pill">Parcours non défini</span>`; }

  /* ---------------- VUES ---------------- */
  function viewAccueil() {
    const p = profil();
    return `
    <div class="hero">
      <div>
        <div class="eyebrow">Territoire Tremplin · FEMAS Hauts-de-France</div>
        <h1>Le projet de santé, séance après séance.</h1>
        <p>Un seul outil pour préparer, animer et capter chaque réunion d'accompagnement : la trame se remplit au fil des 5 ateliers, Claude rédige à partir de la captation Upmeet, et le dossier part à l'ARS conforme.</p>
        <div class="cta">
          <a class="btn rose huge" href="#dossier">${st.m.msp ? "Reprendre « " + esc(st.m.msp) + " »" : "Démarrer un accompagnement"}</a>
          <a class="btn ghost huge" href="#projet">Voir le projet de santé</a>
        </div>
      </div>
      <div class="logo"><img src="logo-tremplin.png" alt="Territoire Tremplin"></div>
    </div>
    <div class="grid g2">
      <div class="card">
        <div class="eyebrow">MSP en cours</div>
        <h3>${esc(st.m.msp || "Aucune MSP renseignée")}</h3>
        <p class="muted">${esc(st.m.commune || "")}</p>
        <p>${profilPill(p)} ${spBtn()}</p>
        ${p ? `<p><b>${esc(PROFILS[p].format)}</b> — ${esc(PROFILS[p].resume)}</p>` : `<p class="muted">Répondez aux 5 questions d'orientation dans le dossier pour adapter le parcours.</p>`}
        <p><b>Prochaine étape :</b> ${nextStep()}</p>
      </div>
      <div class="card">
        <div class="eyebrow">Le principe</div>
        <h3>1 atelier = 1 partie du projet écrite</h3>
        <ul class="plain">
          <li><b>Avant</b> : fiche animateur, briefing du binôme, outils d'animation choisis selon le parcours de l'équipe.</li>
          <li><b>Pendant</b> : chrono du déroulé, check-list « à récupérer », saisie directe dans la trame.</li>
          <li><b>Après</b> : transcription Upmeet → Claude → réponse importée en 1 clic ; relevé de décisions et note d'inter-séance générés automatiquement.</li>
          <li><b>À la fin</b> : projet de santé exporté en Word et grille de conformité ARS calculée.</li>
        </ul>
      </div>
    </div>
    <h2 style="margin-top:28px">Pourquoi un outil en ligne ?</h2>
    <div class="why">
      <div><b>Zéro ressaisie.</b>Ce qui est capté en séance alimente directement la trame, la note d'inter-séance et la grille ARS.</div>
      <div><b>Le temps humain préservé.</b>On anime en séance, on rédige entre les séances avec Claude.</div>
      <div><b>Adapté à chaque équipe.</b>3 parcours (standard, accéléré, équipe autonome), un même cap : un projet conforme et fidèle à l'équipe.</div>
      <div><b>Rien ne se perd.</b>Continuité entre salariées : tout le dossier est exportable et réimportable.</div>
    </div>`;
  }

  function nextStep() {
    if (!st.m.msp) return `<a href="#dossier">renseigner la MSP</a>`;
    if (!profil()) return `<a href="#dossier">identifier le profil d'équipe</a>`;
    for (const s of SEANCES) { if (progress(s.id) < 80) return `<a href="#${s.id}">${esc(s.long)}</a> (${progress(s.id)} %)`; }
    return `<a href="#conformite">vérifier la conformité et transmettre à l'ARS</a>`;
  }

  function viewDossier() {
    const m = st.m, p = computeProfil(m.q || {});
    const eff = profil();
    const qs = QUESTIONS.map((q) => `<div class="q"><b>${esc(q.label)}</b><div class="opts">${q.opts.map((o, i) => `<label><input type="radio" name="${q.id}" data-q="${q.id}" value="${i}" ${String(m.q[q.id]) === String(i) ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div></div>`).join("");
    const pr = eff ? PROFILS[eff] : null;
    return `
    <div class="stephead" style="--c:var(--violet)"><div class="num">✎</div><div><h2>Dossier de la MSP</h2><p>Identité, binôme d'animation, calendrier et parcours d'accompagnement.</p></div></div>
    <div class="grid g2">
      <div class="card">
        <h3>Votre maison de santé</h3>
        <div class="f"><label>Nom de la MSP</label><input type="text" data-m="msp" value="${esc(m.msp)}"></div>
        <div class="cols2">
          <div class="f"><label>Commune</label><input type="text" data-m="commune" value="${esc(m.commune)}"></div>
          <div class="f"><label>Statut</label><select data-m="statut">${["En cours", "En pause", "Projet déposé", "Terminé"].map((x) => `<option ${m.statut === x ? "selected" : ""}>${x}</option>`).join("")}</select></div>
          <div class="f"><label>Coordinateur·rice MSP</label><input type="text" data-m="coord" value="${esc(m.coord)}"></div>
          <div class="f"><label>E-mail de contact</label><input type="email" data-m="email" value="${esc(m.email)}"></div>
          <div class="f"><label>Salariée FEMAS porteuse</label><input type="text" data-m="porteuse" value="${esc(m.porteuse)}"></div>
          <div class="f"><label>Professionnel·le co-animateur</label><input type="text" data-m="coanim" value="${esc(m.coanim)}"></div>
        </div>
        <div class="f"><label>Lien du dossier SharePoint de la MSP</label><input type="url" data-m="sp" value="${esc(m.sp || "")}" placeholder="https://….sharepoint.com/…"><small class="muted">${m.sp && !spUrl() ? "⚠ Lien non reconnu : copiez l'adresse du dossier depuis SharePoint (https://….sharepoint.com/…)." : "Copiez l'adresse du dossier TREMPLIN de cette MSP. Le fichier .json exporté se dépose dans son sous-dossier « Données outil »."}</small></div>
        ${spBtn()}
        <h3 style="margin-top:8px">Calendrier des séances</h3>
        <div class="cols2">${SEANCES.map((s) => `<div class="f"><label>${esc(s.id === "s0" ? "Lancement / prépa" : "Atelier " + s.num + " — " + s.titre)}</label><input type="date" data-date="${s.id}" value="${esc(m.dates[s.id] || "")}"></div>`).join("")}</div>
      </div>
      <div class="card">
        <h3>Quel accompagnement pour cette équipe ?</h3>
        <p class="muted">5 questions · 2 minutes. Le parcours proposé adapte les conseils d'animation, les outils recommandés et la note d'inter-séance.</p>
        ${qs}
        <div class="profil-res ${eff || "none"}">
          ${pr ? `<div style="font-size:12px;opacity:.85;font-weight:600;text-transform:uppercase">Parcours${m.profil ? " choisi manuellement" : " proposé"}</div><h3 style="margin:.2em 0">${esc(pr.nom)}</h3><b>${esc(pr.format)}</b><ul class="plain">${pr.principes.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<b>Répondez aux 5 questions pour obtenir le profil.</b>`}
        </div>
        <div class="f" style="margin-top:12px"><label>Choisir un autre parcours (facultatif)</label>
          <select data-m="profil"><option value="">— Parcours proposé${p ? " : " + PROFILS[p].court : ""} —</option>${Object.entries(PROFILS).map(([k, v]) => `<option value="${k}" ${m.profil === k ? "selected" : ""}>${esc(v.nom)} — ${esc(v.format)}</option>`).join("")}</select></div>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <h3>Tableau de bord multi-MSP</h3>
      ${dashboard()}
    </div>`;
  }

  function dashboard() {
    const rows = Object.values(store.dossiers).map((d) => {
      const keep = st; st = d;
      const pr = profil();
      const cells = SEANCES.map((s) => { const p = progress(s.id); return `<td><span class="mini"><i style="width:${p}%"></i></span>${p}%</td>`; }).join("");
      const next = SEANCES.slice(1).find((s) => d.m.dates[s.id] && d.m.dates[s.id] >= new Date().toISOString().slice(0, 10));
      const conf = confScore().pct;
      st = keep;
      return `<tr><td><a href="#dossier" data-open="${d.id}"><b>${esc(d.m.msp || "MSP sans nom")}</b></a><br><small class="muted">${esc(d.m.commune || "")}</small>${spUrl(d) ? ` · <a href="${esc(spUrl(d))}" target="_blank" rel="noopener" title="Dossier SharePoint">📁</a>` : ""}</td><td>${pr ? `<span class="pill ${pr}">${pr}</span>` : "—"}</td><td>${esc(d.m.statut || "")}</td>${cells}<td>${conf}%</td><td>${next ? new Date(d.m.dates[next.id] + "T12:00").toLocaleDateString("fr-FR") + " (S" + next.num + ")" : "—"}</td><td><small>${esc(d.updated ? new Date(d.updated).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—")}</small></td></tr>`;
    }).join("");
    return `<div class="tblwrap"><table class="t dash"><thead><tr><th>MSP</th><th>Parcours</th><th>Statut</th>${SEANCES.map((s) => `<th>${s.id === "s0" ? "Prépa" : "S" + s.num}</th>`).join("")}<th>ARS</th><th>Prochain RDV</th><th>Mis à jour</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted" style="font-size:13px">Les dossiers sont stockés dans ce navigateur. Pour les partager entre salariées : <a href="#outils">exporter / importer</a>.</p>`;
  }

  /* --- Séance --- */
  function viewSeance(sid, tab) {
    const s = SEQ[sid];
    const tabs = sid === "s0"
      ? [["prep", "Préparer"], ["saisie", "Diagnostic"], ["claude", "Avec Claude"]]
      : [["prep", "① Préparer"], ["seance", "② En séance"], ["releve", "③ Relevé de décisions"], ["claude", "④ Avec Claude"], ["note", "⑤ Note d'inter-séance"]];
    tab = tab && tabs.some((t) => t[0] === tab) ? tab : tabs[0][0];
    return `${stephead(s)}
    <div class="tabs" style="--c:${s.couleur}">${tabs.map(([id, l]) => `<button class="tab ${tab === id ? "on" : ""}" data-tab="${sid}/${id}">${l}${id === "claude" && filled(st.f["_claudeResp_" + sid]) ? ` <span class="pendbadge" title="Réponse de Claude non importée">⚠</span>` : ""}</button>`).join("")}</div>
    <div style="--c:${s.couleur}">${{ prep: panePrep, seance: paneSeance, saisie: paneSaisie, releve: paneReleve, claude: paneClaude, note: paneNote }[tab](s)}</div>`;
  }

  function panePrep(s) {
    const p = profil();
    const tools = Object.entries(OUTILS).filter(([, t]) => t.s === s.id);
    const chosen = st.o[s.id] || [];
    const briefing = ["Fiche animateur transmise au co-animateur", "Rappel de l'objectif de remplissage et de l'encadré « À récupérer »", "Répartition des prises de parole et des temps d'animation", "Points de vigilance spécifiques à l'équipe", "Logistique vérifiée (salle, matériel, Upmeet, imprimés)"];
    return `${equipeCard(s)}
    <div class="grid g2">
      <div>
        <div class="box bleu"><h4>Objectif de la séance</h4>${esc(s.objectif)}<br><br><b>Livrable :</b> ${esc(s.livrable)}</div>
        ${p ? `<div class="box rose"><h4>Conseil parcours ${esc(PROFILS[p].court)}</h4>${esc(s.profilTips[p])}</div>` : `<div class="box rose"><h4>Parcours</h4>Non défini — <a href="#dossier">répondre aux 5 questions</a> pour des conseils adaptés.</div>`}
        <div class="card"><h4>Préparation & matériel</h4>${checklist(s.id, s.materiel, "m")}</div>
      </div>
      <div>
        ${s.id !== "s0" ? `<div class="card" style="margin-bottom:16px"><h4>Briefing du binôme (15-20 min avant)</h4>${checklist(s.id, briefing, "b")}<p class="muted" style="font-size:13px;margin-bottom:0">Binôme : ${esc(st.m.porteuse || "salariée porteuse")} + ${esc(st.m.coanim || "co-animateur")} · Captation : ${esc(st.m.coord || "coordinateur MSP")}</p></div>` : ""}
        <div class="box jaune"><h4>Points de vigilance</h4><ul class="plain">${s.vigilance.map((v) => `<li>${esc(v)}</li>`).join("")}</ul></div>
      </div>
    </div>
    ${tools.length ? `<h3 style="margin-top:20px">Boîte à outils d'animation <span class="muted" style="font-size:14px;font-weight:400">— cliquez pour composer votre séance (★ = recommandé pour le parcours ${p ? esc(PROFILS[p].court) : "?"})</span></h3>
    <div class="tools">${tools.map(([id, t]) => `<div class="tool ${chosen.includes(id) ? "sel" : ""}" data-tool="${s.id}:${id}">${p && t.reco.includes(p) ? `<span class="reco">★ ${esc(PROFILS[p].court)}</span>` : ""}<h5>${esc(t.nom)}</h5><div class="meta">⏱ ${esc(t.duree)} · profils ${t.reco.split("").join(" / ")}</div><p>${esc(t.desc)}</p>${chosen.includes(id) ? `<span class="tick">✓ retenu</span>` : ""}</div>`).join("")}</div>` : ""}${typeof DOCS !== "undefined" && DOCS.some((d) => d.s.includes(s.id)) ? `<div class="card" style="margin-top:20px"><h4>📎 Documents à télécharger pour cet atelier</h4><p class="muted" style="font-size:13px;margin-top:0">Les mêmes documents sont proposés à l'équipe dans sa fiche de préparation en ligne.</p>${docsHTML(DOCS.filter((d) => d.s.includes(s.id)))}</div>` : ""}`;
  }

  /* ---------------- IMPORT DU DIAGNOSTIC TERRITORIAL (PDF FEMAS) ---------------- */
  const DIAG_HEADS = ["CLASSIFICATION DE LA COMMUNE", "LOCALISATION DE LA COMMUNE", "POPULATION DU TERRITOIRE", "EN UN COUP D'ŒIL", "À RETENIR", "EMPLOI ET CHÔMAGE", "VULNÉRABILITÉ SOCIALE", "CATÉGORIES SOCIOPROFESSIONNELLES", "ÉLÉMENTS DE CONTEXTE TERRITORIAL", "TAUX DE CHÔMAGE", "DÉMOGRAPHIE DES PROFESSIONNELS", "STRUCTURES SUR LA COMMUNE", "STRUCTURES PRÉSENTES", "ZONAGES CONVENTIONNELS", "TEMPS D'ACCÈS", "OFFRE DE PROXIMITÉ", "MAISONS DE SANTÉ (MSP)", "ÉTABLISSEMENT HOSPITALIER", "ÉTABLISSEMENTS HOSPITALIERS", "LECTURE DE LA CARTE", "PATIENTS SANS MÉDECIN TRAITANT", "RECOURS À L'HÔPITAL", "TOP 5 PATHOLOGIES", "PRÉVENTION (POPULATION", "SANTÉ MENTALE (ÉCHELLE", "ACCOMPAGNEMENT FINANCIER"];
  function parseDiag(raw) {
    const T = raw.replace(/\u0002/g, "-").replace(/[ \t\r\n]+/g, " ").replace(/F E M A S H a u t s - d e - F r a n c e|FFEE MM AA SS.*?FF rr aa nn cc ee/g, " ");
    const pos = [];
    DIAG_HEADS.forEach((h) => { let i = -1; while ((i = T.indexOf(h, i + 1)) >= 0) pos.push([i, h]); });
    pos.sort((a, b) => a[0] - b[0]);
    const sec = {};
    pos.forEach(([i, h], n) => { const end = n + 1 < pos.length ? pos[n + 1][0] : T.length; let t = T.slice(i + h.length, end).replace(/FEMAS HDF www\.femas-hdf\.fr.*$/, ""); sec[h] = ((sec[h] || "") + " " + t).trim(); });
    const g = (h) => sec[h] || "";
    const clean = (s) => s.replace(/\s*Source\s*:.*$/, "").replace(/\s+([,.;:])/g, "$1").trim();
    const resumes = (h) => [...g(h).matchAll(/En résumé\s*:\s*(.+?)(?=\s*(?:Source\s*:|En résumé|Diagnostic territorial complet|$))/g)].map((m) => clean(m[1])).map((x) => x.charAt(0).toUpperCase() + x.slice(1));
    const sentences = (s) => (s.match(/[^.!?]+[.!?]+/g) || []).map((x) => x.trim());
    const out = {};
    const m = /Diagnostic territorial complet\s+(.+?)\s*\((\d{2,3})\)/.exec(T);
    const cap = (w) => w.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (x, a, c) => a + c.toUpperCase()).replace(/-(Les|Le|La|De|Du|Des|Sur|En|Sous|Lès)-/g, (x) => x.toLowerCase());
    const commune = m ? cap(m[1].replace(/^.*Diagnostic territorial complet\s*/, "").trim().replace(/\s+/g, " ")) : "";
    // 2.1 Territoire
    const cls = g("CLASSIFICATION DE LA COMMUNE");
    const ident = ((/(\S[^.]*?\(\d{5}\) est identifiée.*?\.)(?=\s+(?:Au titre|[A-ZÉ])|$)/.exec(cls) || [])[1] || "").replace(/\s+\./g, ".");
    const zon = (/(Au titre du zonage.*?\.)(?= [A-ZÉ]|$)/.exec(cls) || [])[1] || "";
    const qpv = (/\(QPV\)\s+(Aucun|\d+\s*QPV|\d+)\b/.exec(g("LOCALISATION DE LA COMMUNE")) || [])[1] || "";
    const ctx = g("ÉLÉMENTS DE CONTEXTE TERRITORIAL");
    const loc = g("LOCALISATION DE LA COMMUNE").replace(/\s*Source\s*:.*$/, "");
    const near = sentences(loc).filter((s) => /proximité|frontali|Communes proches|Hôpital le plus proche|limite/.test(s)).map((s) => s.replace(/^.*?(?=\b(?:Commune (?:rurale|urbaine|frontalière|périurbaine)|Communes proches|Ville|Hôpital le plus proche)\b)/, "")).join(" ");
    const cleanEnd = (x) => x.replace(/[^\p{L}\p{N}.»)]+$/u, "").trim();
    out.s0_perimetre = [ident.replace(/\s+/g, " "), ident.includes("Au titre du zonage") ? "" : zon, qpv && !/QPV/.test(ctx) ? "Quartiers prioritaires (QPV) : " + qpv + "." : "", near, ctx ? cleanEnd(clean(ctx)) : ""].filter(Boolean).join("\n");
    // 2.1 Démographie
    const pop = g("POPULATION DU TERRITOIRE");
    const hab = (/^([\d  ]+)\s*habitants/.exec(pop) || [])[1];
    out.s0_demo = [hab ? hab.trim() + " habitants (INSEE)." : "", ...resumes("POPULATION DU TERRITOIRE"), ...(g("À RETENIR") ? [clean(g("À RETENIR"))] : [])].filter(Boolean).join("\n");
    // 2.2 Santé & socio-économie
    const top = g("TOP 5 PATHOLOGIES").replace(/^\(ALD\)\s*/, "").replace(/^DANS LA POPULATION\s*/, "").replace(/En résumé.*$/, "");
    const top5 = [...top.matchAll(/(.+?)\s+(\d+,\d+)\s*%\s*\(([\d  ]+)\s*pat\.\)\s*/g)].slice(0, 5).map((x) => [x[1].trim(), x[2] + " %", x[3].replace(/\s/g, " ").trim()]);
    const emploi = (/(Le taux de chômage.+?)(?=Source|$)/.exec(g("EMPLOI ET CHÔMAGE")) || [])[1];
    out.s0_sante = [
      emploi ? "Emploi : " + clean(emploi) : "",
      ...resumes("VULNÉRABILITÉ SOCIALE").map((x) => "ALD : " + x),
      top5.length ? "Top 5 des ALD : " + top5.map((x) => `${x[0]} ${x[1]} (${x[2]} pat.)`).join(" ; ") + "." : "",
      ...resumes("TOP 5 PATHOLOGIES"),
      ...resumes("PATIENTS SANS MÉDECIN TRAITANT").map((x) => "Médecin traitant : " + x),
      ...resumes("RECOURS À L'HÔPITAL").map((x) => "Recours à l'hôpital : " + x),
      ...resumes("PRÉVENTION (POPULATION").map((x) => "Prévention : " + x),
      ...resumes("SANTÉ MENTALE (ÉCHELLE").map((x) => "Santé mentale (Nord) : " + x)
    ].filter(Boolean).join("\n");
    // 2.4 Offre de soins
    const struct = g("STRUCTURES SUR LA COMMUNE").replace(/\s*Source\s*:.*$/, "");
    const structs = [...struct.matchAll(/([A-ZÉ][^\d]+?)\s+(\d+)(?=\s|$)/g)].map((x) => x[1].trim() + " : " + x[2]);
    out.s0_offre = [
      ...resumes("DÉMOGRAPHIE DES PROFESSIONNELS"),
      structs.length ? "Structures sur la commune : " + structs.join(", ") + "." : "",
      clean(g("LECTURE DE LA CARTE"))
    ].filter(Boolean).join("\n");
    const cles = { commune, hab: hab ? hab.trim() : "", top5, retenir: clean(g("À RETENIR")) };
    Object.keys(out).forEach((k) => { if (!out[k]) delete out[k]; });
    return { fields: out, cles };
  }
  let pdfjsReady = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfjsReady) pdfjsReady = new Promise((res, rej) => {
      const sc = document.createElement("script"); sc.src = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js";
      sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js"; res(window.pdfjsLib); };
      sc.onerror = () => { pdfjsReady = null; rej(new Error("pdf.js")); }; document.head.appendChild(sc);
    });
    return pdfjsReady;
  }
  async function pdfText(buf) {
    const lib = await loadPdfJs();
    const pdf = await lib.getDocument({ data: buf }).promise;
    let out = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const c = await (await pdf.getPage(i)).getTextContent();
      out += c.items.map((it) => it.str + (it.hasEOL ? "\n" : " ")).join("") + "\n";
    }
    return out;
  }
  async function importDiag(file) {
    toast("Lecture du diagnostic…");
    let r;
    try { r = parseDiag(await pdfText(await file.arrayBuffer())); }
    catch (e) { return toast("Lecture impossible : vérifiez qu'il s'agit bien du PDF du diagnostic FEMAS (et la connexion internet)."); }
    const ks = Object.keys(r.fields);
    if (!ks.length) return toast("Aucune rubrique reconnue dans ce PDF : utilisez l'onglet « Avec Claude ».");
    if (r.cles.commune && filled(st.m.commune) && !st.m.commune.toLowerCase().includes(r.cles.commune.toLowerCase().split(" ")[0]) && !confirm("Ce diagnostic concerne " + r.cles.commune + ", alors que le dossier ouvert est « " + (st.m.msp || st.m.commune) + " ». L'importer quand même ?")) return;
    const deja = ks.filter((k) => filled(st.f[k]));
    const over = deja.length ? confirm(deja.length + " rubrique(s) sont déjà remplies.\n\nOK : les remplacer par le diagnostic.\nAnnuler : ne remplir que les rubriques vides.") : false;
    let n = 0;
    ks.forEach((k) => { if (over || !filled(st.f[k])) { st.f[k] = r.fields[k]; n++; } });
    st.diag = Object.assign({}, r.cles, { fichier: file.name, date: new Date().toISOString() });
    if (!filled(st.m.commune) && r.cles.commune) st.m.commune = r.cles.commune;
    save(true); rerender(true); updateProgress(); renderNav();
    toast("✓ Diagnostic importé : " + n + " rubrique(s) remplie(s). Relisez et ajustez.");
  }
  function paneSaisie(s) {
    return `<div class="grid g2"><div class="card">${s.fields.map(fieldHTML).join("")}</div><div><div class="box bleu"><h4>À réaliser / vérifier</h4>${checklist(s.id, s.recup, "r")}</div>
      ${s.id === "s3" || s.id === "s4" ? `<div class="box vert"><h4>📥 Un document déjà rédigé par l'équipe ?</h4>${s.id === "s3" ? "Une fiche action de santé publique" : "Un protocole pluriprofessionnel"} rédigé par l'équipe en Word peut être intégré directement : glissez-le dans l'onglet <a href="#projet/docs">Projet</a>, rubrique « Intégrer un document de l'équipe ».${(st.docs || []).length ? `<br><small>${st.docs.length} document(s) déjà déposé(s).</small>` : ""}</div>` : ""}
      ${s.id === "s0" ? `<div class="card" style="margin-top:16px;border:2px solid var(--c,var(--bleu))"><h4>📄 Importer le diagnostic territorial</h4><p class="muted" style="font-size:13.5px;margin-top:0">Choisissez le PDF du diagnostic FEMAS : l'outil le lit et range chaque encadré dans les rubriques ci-contre (territoire, démographie, santé, offre de soins). Relisez ensuite et ajustez. Les chiffres clés s'affichent aussi dans les fiches de préparation des ateliers 1 et 2 envoyées à l'équipe.</p>
      ${st.diag ? `<p style="font-size:13px;margin:0 0 8px"><span class="pill A">✓ Importé le ${new Date(st.diag.date).toLocaleDateString("fr-FR")}</span> ${esc(st.diag.fichier || "")}</p>` : ""}
      <label class="btn sm vert" style="cursor:pointer">⬆ Choisir le PDF du diagnostic<input type="file" accept="application/pdf,.pdf" data-diag-import="1" style="display:none"></label></div>
      <div class="box vert"><h4>Autre diagnostic ?</h4>Si le PDF ne suit pas la trame FEMAS, collez son texte dans l'onglet « Avec Claude » : il le résume dans les bonnes rubriques.</div>` : `<div class="box vert"><h4>Astuce</h4>Collez les extraits du diagnostic PDF dans l'onglet « Avec Claude » : il les résume dans les bonnes rubriques.</div>`}</div></div>`;
  }

  function paneSeance(s) {
    const tl = timer.sid === s.id;
    return `
    <div class="timer noprint">
      <div class="clock" id="clock">${fmtClock(tl ? elapsed() : 0)}</div>
      <div class="now" id="clocknow"><small>Séquence en cours</small>${tl && timer.running ? "" : "Chrono à l'arrêt"}</div>
      <button class="btn sm ${tl && timer.running ? "ghost" : "vert"}" data-timer="${s.id}">${tl && timer.running ? "⏸ Pause" : "▶ Démarrer"}</button>
      <button class="btn sm ghost" data-timer-reset="${s.id}">↺</button>
      <a class="btn sm ghost" href="${esc(UPMEET_URL)}" target="_blank" rel="noopener" title="Lancer l'enregistrement dans Upmeet">🎙 Ouvrir Upmeet</a>
    </div>
    <div class="tblwrap card" style="padding:8px;margin-bottom:16px"><table class="t" id="deroule"><thead><tr><th>Temps</th><th>Séquence</th><th>Méthode</th></tr></thead><tbody>
      ${s.deroule.map(([a, b, seq, met], i) => `<tr data-row="${i}" data-a="${a}" data-b="${b}"><td><b>${a}–${b}</b></td><td><b>${esc(seq)}</b></td><td>${esc(met)}</td></tr>`).join("")}
    </tbody></table>${(st.o[s.id] || []).length ? `<p style="margin:8px"><b>Outils retenus :</b> ${(st.o[s.id]).map((id) => esc(OUTILS[id].nom)).join(" · ")}</p>` : ""}</div>
    <div class="grid seancegrid">
      <div>
        ${s.fiches ? fichesHTML() : ""}
        ${s.pros ? prosHTML() : ""}
        ${s.signatures ? signaturesHTML() : ""}
        <div class="card"><h4>Zone à compléter <span class="muted" style="font-weight:400">— trame ${esc(s.trame)}</span></h4>${s.fields.map(fieldHTML).join("")}</div>
      </div>
      <div class="side">
        ${emargHTML(s.id)}
        <div class="box bleu"><h4>À récupérer en séance</h4>${checklist(s.id, s.recup, "r")}</div>
        <div class="box jaune"><h4>Vigilance</h4><ul class="plain" style="font-size:13.5px">${s.vigilance.map((v) => `<li>${esc(v)}</li>`).join("")}</ul></div>
      </div>
    </div>`;
  }

  function fichesHTML() {
    if (!st.fiches.length) seedFiches();
    return `<div class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h4 style="margin:0">Fiches-actions (une par axe)</h4><button class="btn sm" data-add-fiche>+ Ajouter une fiche</button></div><p class="muted" style="font-size:13px">Les intitulés d'axes sont repris de la séance 2.</p>
    ${st.fiches.map((fi, i) => `<div class="fiche"><div class="fh"><h4>Fiche-action n° ${i + 1} ${fi.axe ? "— " + esc(fi.axe) : ""}</h4><span class="pill">${ficheFilledCount(fi)}/${FICHE_CHAMPS.length}</span><button class="btn sm ghost" data-del-fiche="${i}" title="Supprimer">✕</button></div>
      <div class="cols2">${FICHE_CHAMPS.map(([k, l, t]) => `<div class="f ${filled(fi[k]) ? "filled" : ""}"><label>${esc(l)}</label>${t === "text" ? `<input type="text" data-fiche="${i}.${k}" value="${esc(fi[k] || "")}">` : `<textarea rows="2" data-fiche="${i}.${k}">${esc(fi[k] || "")}</textarea>`}</div>`).join("")}</div></div>`).join("")}</div>`;
  }
  function seedFiches() {
    ["s2_axe1", "s2_axe2", "s2_axe3"].forEach((k) => { if (filled(st.f[k])) st.fiches.push({ axe: st.f[k] }); });
    if (!st.fiches.length) st.fiches.push({}, {});
  }
  function prosHTML() {
    return `<div class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between"><h4 style="margin:0">Professionnels de la MSP</h4><button class="btn sm" data-add-pro>+ Ajouter</button></div>
      <p class="muted" style="font-size:13px;margin:6px 0 10px">Nom, prénom, fonction, RPPS / ADELI, adresse d'exercice, jours et horaires, spécialités / MSU, secteur et tarif de consultation.</p>
      ${st.pros.map((p, i) => proFormHTML(p, i, esc, "data-del-pro")).join("") || `<p class="muted">Aucun professionnel saisi.</p>`}</div>`;
  }
  function signaturesHTML() {
    return `<div class="card" style="margin-bottom:16px"><h4>Signatures des professionnels engagés</h4>
      <div class="tblwrap"><table class="t"><thead><tr><th>Nom et prénom</th><th>Profession</th><th>Signé</th></tr></thead><tbody>
      ${st.pros.map((p, i) => `<tr><td>${esc(proNom(p))}</td><td>${esc(p.profession)}</td><td><input type="checkbox" data-pro-sign="${i}" ${p.signe ? "checked" : ""}></td></tr>`).join("") || `<tr><td colspan="3" class="muted">Renseignez les professionnels en <a href="#s4/seance">séance 4</a>.</td></tr>`}
      </tbody></table></div>
      <h4 style="margin-top:14px">Plan d'action consolidé (généré depuis les fiches-actions)</h4>${planTable()}</div>`;
  }
  function planTable() {
    if (!st.fiches.length) return `<p class="muted">Aucune fiche-action.</p>`;
    return `<div class="tblwrap"><table class="t"><thead><tr><th>Action</th><th>Référent</th><th>Calendrier</th><th>Indicateurs</th></tr></thead><tbody>${st.fiches.map((fi) => `<tr><td><b>${esc(fi.axe || "")}</b>${fi.intitule ? "<br>" + esc(fi.intitule) : ""}</td><td>${esc(fi.referents || "")}</td><td>${nl2br(fi.calendrier || "")}</td><td>${nl2br(fi.indicateurs || "")}</td></tr>`).join("")}</tbody></table></div>`;
  }

  function paneReleve(s) {
    const r = relev(s.id);
    return `<div class="card">
      <div class="cols2">
        <div class="f"><label>Date</label><input type="date" data-r="${s.id}.date" value="${esc(r.date || st.m.dates[s.id] || "")}"></div>
        <div class="f"><label>Animateur·rices</label><input type="text" data-r="${s.id}.animateur" value="${esc(r.animateur || [st.m.porteuse, st.m.coanim].filter(Boolean).join(" + "))}"></div>
        <div class="f"><label>Présents</label><textarea rows="2" data-r="${s.id}.presents">${esc(r.presents || "")}</textarea></div>
        <div class="f"><label>Excusés</label><textarea rows="2" data-r="${s.id}.excuses">${esc(r.excuses || "")}</textarea></div>
      </div>
      <div class="f"><label>Décisions prises</label><span class="help">Une décision par ligne.</span><textarea rows="5" data-r="${s.id}.decisions">${esc(r.decisions || "")}</textarea></div>
      <div class="row" style="justify-content:space-between"><h4 style="margin:0">Actions à mener</h4><button class="btn sm" data-add-act="${s.id}">+ Action</button></div>
      <div class="tblwrap"><table class="t"><thead><tr><th>Priorité</th><th>Quoi</th><th>Qui</th><th>Pour quand</th><th>Fait</th><th></th></tr></thead><tbody>
      ${(r.actions || []).map((a, i) => `<tr><td style="width:90px"><select data-act="${s.id}.${i}.prio">${[1, 2, 3].map((n) => `<option ${String(a.prio || 1) === String(n) ? "selected" : ""}>${n}</option>`).join("")}</select></td><td><input type="text" data-act="${s.id}.${i}.quoi" value="${esc(a.quoi || "")}"></td><td><input type="text" data-act="${s.id}.${i}.qui" value="${esc(a.qui || "")}"></td><td><input type="text" data-act="${s.id}.${i}.quand" value="${esc(a.quand || "")}"></td><td><input type="checkbox" data-act-done="${s.id}.${i}" ${a.fait ? "checked" : ""}></td><td><button class="btn sm ghost" data-del-act="${s.id}.${i}">✕</button></td></tr>`).join("") || `<tr><td colspan="6" class="muted">Aucune action.</td></tr>`}
      </tbody></table></div>
      <div class="cols2" style="margin-top:12px">
        <div class="f"><label>Points en suspens</label><textarea rows="3" data-r="${s.id}.suspens">${esc(r.suspens || "")}</textarea></div>
        <div class="f"><label>Prochaine séance (date)</label><input type="date" data-r="${s.id}.prochaine" value="${esc(r.prochaine || nextDate(s.id))}"></div>
      </div>
      <div class="row"><button class="btn" data-export-releve="${s.id}">⬇ Relevé en Word</button><a class="btn ghost" href="#${s.id}/note">Générer la note d'inter-séance →</a></div>
    </div>`;
  }
  function relev(sid) { if (!st.r[sid]) st.r[sid] = { actions: [] }; if (!st.r[sid].actions) st.r[sid].actions = []; return st.r[sid]; }
  function nextDate(sid) { const i = SEANCES.findIndex((s) => s.id === sid); const n = SEANCES[i + 1]; return n && st.m.dates[n.id] ? st.m.dates[n.id] : ""; }

  /* --- Claude --- */
  function claudeKeys(s) {
    const o = {};
    s.fields.forEach((f) => { o[f.k] = f.label + (f.help ? " (" + f.help + ")" : ""); });
    return o;
  }
  function buildPrompt(s) {
    const p = profil();
    const keys = claudeKeys(s);
    const current = {};
    s.fields.forEach((f) => { if (filled(st.f[f.k])) current[f.k] = st.f[f.k]; });
    const schema = { ...Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, "texte — " + v])) };
    if (s.fiches) schema.fiches = [Object.fromEntries(FICHE_CHAMPS.map(([k, l]) => [k, l]))];
    if (s.pros) schema.pros = [Object.fromEntries(PRO_CHAMPS.map(([k, l]) => [k, l + " (vide si non cité)"]))];
    if (s.id !== "s0") schema.releve = { decisions: "une décision par ligne", actions: [{ prio: "1, 2 ou 3", quoi: "action", qui: "responsable", quand: "échéance" }], suspens: "points en suspens" };
    const ctx = [];
    if (st.f.s1_objectifs) ctx.push("Objectifs de la MSP : " + st.f.s1_objectifs);
    ["s2_axe1", "s2_axe2", "s2_axe3"].forEach((k, i) => { if (st.f[k]) ctx.push("Axe " + (i + 1) + " : " + st.f[k]); });
    if (s.fiches && st.fiches.length) current.fiches = st.fiches;
    if (s.pros && st.pros.length) current.pros = st.pros;
    return `Tu es l'assistant de rédaction du projet de santé de la MSP « ${st.m.msp || "[nom de la MSP]"} »${st.m.commune ? " (" + st.m.commune + ")" : ""}, accompagnée par la FEMAS Hauts-de-France dans le cadre de la démarche Territoire Tremplin.

CONTEXTE
- Étape : ${s.long}
- Objectif de l'étape : ${s.objectif}
- Sections de la trame concernées : ${s.trame}
- Parcours d'accompagnement de l'équipe : ${p ? PROFILS[p].nom + " (" + PROFILS[p].format + ")" : "non défini"}
${ctx.length ? ctx.map((c) => "- " + c).join("\n") + "\n" : ""}- Informations à récupérer : ${s.recup.join(" ; ")}.

TA MISSION
1. Lis la transcription / les notes ci-dessous (captation Upmeet de la séance${s.id === "s0" ? " ou extraits du diagnostic territorial" : ""}).
2. Rédige chaque rubrique en français, dans un style clair et professionnel adapté à un projet de santé déposé à l'ARS : phrases complètes, fidèles à ce qui a été dit, sans rien inventer. Si une information manque, écris « À compléter : … » en précisant ce qui manque.
3. Conserve et enrichis le contenu déjà saisi (fourni plus bas) plutôt que de l'écraser.
4. Ne mentionne aucune donnée identifiant un patient.

FORMAT DE RÉPONSE OBLIGATOIRE
Réponds UNIQUEMENT avec un objet JSON valide (sans texte autour), avec exactement ces clés :
${JSON.stringify(schema, null, 2)}

CONTENU DÉJÀ SAISI
${Object.keys(current).length ? JSON.stringify(current, null, 2) : "(rien pour l'instant)"}

TRANSCRIPTION / NOTES DE LA SÉANCE
"""
${st.f["_transcript_" + s.id] || "[colle ici la transcription Upmeet ou tes notes]"}
"""`;
  }
  function paneClaude(s) {
    return `<div class="grid g2">
      <div class="card">
        <h4>1 · Collez la captation Upmeet (ou vos notes)</h4>
        <textarea rows="10" data-k="_transcript_${s.id}" placeholder="Transcription ou synthèse Upmeet de la séance…">${esc(st.f["_transcript_" + s.id] || "")}</textarea>
        <h4 style="margin-top:14px">2 · Copiez le prompt et envoyez-le à Claude</h4>
        <div class="row" style="margin-bottom:8px"><button class="btn" data-copy-prompt="${s.id}">📋 Copier le prompt</button><a class="btn ghost" href="https://claude.ai/new" target="_blank" rel="noopener">Ouvrir Claude ↗</a></div>
        <details><summary class="muted" style="cursor:pointer">Voir le prompt généré</summary><pre class="prompt" id="promptbox">${esc(buildPrompt(s))}</pre></details>
        <p class="muted" style="font-size:13px">Astuce : dans le projet Claude « Accompagnement TREMPLIN », la trame et les exemples sont déjà disponibles comme contexte.</p>
      </div>
      <div class="card">
        <h4>3 · Collez la réponse JSON de Claude</h4>
        ${filled(st.f["_claudeResp_" + s.id]) ? `<div class="pendwarn">⚠ Cette réponse n'est pas encore importée : cliquez sur « Importer dans la trame » pour la ranger dans les onglets de l'atelier.</div>` : ""}
        <textarea rows="12" id="claudeResp" data-k="_claudeResp_${s.id}" placeholder='{ "${s.fields[0] ? s.fields[0].k : "cle"}": "…" }'>${esc(st.f["_claudeResp_" + s.id] || "")}</textarea>
        <label class="row" style="margin:10px 0;font-size:14px"><input type="checkbox" id="claudeOverwrite"> Remplacer le contenu déjà saisi (sinon, seules les rubriques vides sont remplies)</label>
        <button class="btn vert big" data-import-claude="${s.id}">⬇ Importer dans la trame</button>
        <div id="importRes" class="muted" style="margin-top:10px;font-size:13.5px"></div>
      </div>
    </div>`;
  }
  function importClaude(sid) {
    const s = SEQ[sid];
    const raw = $("#claudeResp").value;
    const over = $("#claudeOverwrite").checked;
    let data;
    try {
      const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
      data = JSON.parse(raw.slice(a, b + 1));
    } catch (e) { $("#importRes").innerHTML = `<span style="color:var(--err)">JSON illisible : vérifiez que vous avez copié toute la réponse de Claude.</span>`; return; }
    // Fichier .json d'une fiche de préparation remplie par l'équipe (reçu via Jotform) : pas besoin de captation Upmeet
    if (data && data.type === "tremplin-equipe") {
      delete st.f["_claudeResp_" + sid]; save(true);
      const n = applyEquipe(data, sid);
      if (n === null) return;
      location.hash = sid + "/" + (sid === "s0" ? "saisie" : "seance");
      return;
    }
    // À quel atelier appartient cette réponse ? (les rubriques sont préfixées s0_, s1_…)
    const votes = {};
    Object.keys(data).forEach((k) => { const m = /^(s\d)_/.exec(k); if (m && SEQ[m[1]]) votes[m[1]] = (votes[m[1]] || 0) + 1; });
    if (Array.isArray(data.fiches) && data.fiches.length) votes.s3 = (votes.s3 || 0) + 2;
    if (Array.isArray(data.pros) && data.pros.length) votes.s4 = (votes.s4 || 0) + 2;
    const best = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0];
    const nomAt = (x) => x === "s0" ? "Préparation (diagnostic)" : "Atelier " + SEQ[x].num + " — " + SEQ[x].titre;
    if (best && best !== sid && (votes[sid] || 0) < votes[best]) {
      $("#importRes").innerHTML = `<div class="pendwarn" style="margin:0"><b>Cette réponse concerne l'${esc(nomAt(best))}</b>, pas l'atelier ouvert. Rien n'a été importé ici.<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap"><button class="btn vert" data-import-move="${best}" data-import-from="${sid}">⬇ L'importer dans l'${esc(nomAt(best))}</button></div></div>`;
      return;
    }
    if (!best && !data.releve) { $("#importRes").innerHTML = `<span style="color:var(--err)">Aucune rubrique reconnue : vérifiez qu'il s'agit bien de la réponse au prompt de cet atelier.</span>`; return; }
    let n = 0;
    s.fields.forEach((f) => { const v = data[f.k]; if (filled(v) && (over || !filled(st.f[f.k]))) { st.f[f.k] = Array.isArray(v) ? v.join("\n") : String(v); n++; } });
    if (s.fiches && Array.isArray(data.fiches)) {
      data.fiches.forEach((fi, i) => {
        if (!st.fiches[i]) st.fiches[i] = {};
        FICHE_CHAMPS.forEach(([k]) => { const v = fi[k]; if (filled(v) && (over || !filled(st.fiches[i][k]))) { st.fiches[i][k] = Array.isArray(v) ? v.join("\n") : String(v); n++; } });
      });
    }
    if (s.pros && Array.isArray(data.pros)) {
      data.pros.forEach((p) => {
        if (!filled(p.nom)) return;
        const ex = st.pros.find((x) => proNom(x).toLowerCase().trim() === proNom(p).toLowerCase().trim());
        if (ex) { PRO_CHAMPS.forEach(([k]) => { if (filled(p[k]) && (over || !filled(ex[k]))) ex[k] = p[k]; }); }
        else st.pros.push(Object.fromEntries(PRO_CHAMPS.map(([k]) => [k, p[k] || ""])));
        n++;
      });
    }
    if (data.releve && sid !== "s0") {
      const r = relev(sid), d = data.releve;
      if (filled(d.decisions) && (over || !filled(r.decisions))) { r.decisions = Array.isArray(d.decisions) ? d.decisions.join("\n") : d.decisions; n++; }
      if (filled(d.suspens) && (over || !filled(r.suspens))) { r.suspens = Array.isArray(d.suspens) ? d.suspens.join("\n") : d.suspens; n++; }
      if (Array.isArray(d.actions)) { d.actions.forEach((a) => { if (filled(a.quoi)) { r.actions.push({ prio: a.prio || 1, quoi: a.quoi, qui: a.qui || "", quand: a.quand || "" }); n++; } }); }
    }
    delete st.f["_claudeResp_" + sid];
    $("#claudeResp").value = "";
    const pw = document.querySelector(".pendwarn"); if (pw) pw.remove();
    document.querySelectorAll(".pendbadge").forEach((x) => x.remove());
    save(true);
    $("#importRes").innerHTML = `<span style="color:var(--ok);font-weight:600">✓ ${n} élément(s) importé(s).</span> <a href="#${sid}/${sid === "s0" ? "saisie" : "seance"}">Relire dans la trame →</a>`;
    renderNav(); updateProgress();
  }

  /* --- Note d'inter-séance --- */
  function noteHTML(s) {
    const r = relev(s.id);
    const i = SEANCES.findIndex((x) => x.id === s.id), next = SEANCES[i + 1];
    const p = profil();
    const decisions = (r.decisions || "").split("\n").map((x) => x.trim()).filter(Boolean);
    const acts = (r.actions || []).filter((a) => filled(a.quoi) && !a.fait);
    const byPrio = [1, 2, 3].map((n) => acts.filter((a) => String(a.prio || 1) === String(n)));
    const prioLbl = ["Priorité 1 — ce qui débloque le dossier", "Priorité 2 — à formaliser", "Priorité 3 — à anticiper"];
    const nextLabel = next ? (next.id === "s5" ? "Séance 5 — Restitution" : "Atelier " + next.num + " — " + next.titre) : "Dépôt du projet de santé";
    const dateNext = r.prochaine || (next && st.m.dates[next.id]);
    return `
      <p style="color:#646a82;font-size:12px;margin:0">FEMAS Hauts-de-France · Territoire Tremplin</p>
      <h2 style="color:#2150b5;margin:.2em 0">NOTE D'INTER-SESSION</h2>
      <h3 style="margin:0 0 .6em">${s.id === "s5" ? "Après la restitution" : "Atelier " + s.num + " → " + (next ? "Atelier " + next.num : "suite")} — ${esc(st.m.msp || "MSP")}</h3>
      <p>Bonjour à tous, merci pour cet atelier ${esc(s.num)}. Vous trouverez ci-dessous ce qui a été acté, ce qu'il reste à faire d'ici ${next ? "l'atelier " + next.num : "la suite"}, et les documents joints. Rien n'est un point de blocage : ce sont les jalons normaux de la création, et nous restons en appui.</p>
      <h3 style="color:#2150b5">1. Décisions actées en atelier ${esc(s.num)}</h3>
      ${decisions.length ? `<ul>${decisions.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : `<p><i>À compléter dans l'onglet « Relevé de décisions ».</i></p>`}
      <h3 style="color:#2150b5">2. À faire d'ici ${next ? "l'atelier " + next.num : "la suite"}</h3>
      ${byPrio.map((list, k) => list.length ? `<p><b>${prioLbl[k]} :</b></p><ul>${list.map((a) => `<li>☐ <b>${esc(a.quoi)}</b>${a.qui ? " — " + esc(a.qui) : ""}${a.quand ? " (pour le " + esc(a.quand) + ")" : ""}</li>`).join("")}</ul>` : "").join("")}
      <p><b>Pour maintenir la dynamique :</b></p><ul>${s.interseance.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      ${p === "C" ? `<p><i>Nous proposons un court point téléphonique avec le pilote d'ici une quinzaine de jours pour faire le point ensemble.</i></p>` : p === "B" ? `<p><i>Nous vous transmettrons la trame pré-remplie avant la prochaine séance.</i></p>` : ""}
      ${r.suspens ? `<p><b>Points en suspens :</b><br>${nl2br(r.suspens)}</p>` : ""}
      <h3 style="color:#2150b5">3. Pièces jointes</h3>
      <ul>${(s.pj || []).map((x) => `<li>${esc(x)}</li>`).join("")}<li>Relevé de décisions de l'atelier ${esc(s.num)}</li>${(st.em || {})[s.id] ? `<li>Feuille d'émargement de l'atelier ${esc(s.num)}</li>` : ""}</ul>
      <h3 style="color:#2150b5">4. Prochain rendez-vous</h3>
      <p><b>${esc(nextLabel)}</b>${dateNext ? " : " + esc(fmtDate(dateNext)) : " : date à confirmer"}.${next ? " " + esc(next.objectif) : ""}</p>
      <p><i>Comme d'habitude, nous reprenons tout ce qui a été dit pour alimenter et mettre en forme le projet de santé : vous n'avez qu'à nous transmettre les éléments ci-dessus. N'hésitez pas à revenir vers nous entre-temps. Belle continuation à l'équipe !</i></p>
      <p>${esc(st.m.porteuse || "")}${st.m.porteuse ? " — " : ""}FEMAS Hauts-de-France</p>`;
  }
  function paneNote(s) {
    return `<div class="row noprint" style="margin-bottom:12px">
        <button class="btn" data-export-note="${s.id}">⬇ Note en Word</button>
        <button class="btn ghost" data-copy-note="${s.id}">📋 Copier (pour un e-mail)</button>
        <a class="btn ghost" href="mailto:${esc(st.m.email || "")}?subject=${encodeURIComponent("Note d'inter-session — atelier " + s.num + " — MSP " + (st.m.msp || ""))}">✉ Préparer l'e-mail</a>
        <a class="btn ghost" href="#${s.id}/releve">← Compléter le relevé</a>
      </div>
      <div class="note-preview" id="notebox">${noteHTML(s)}</div>`;
  }

  /* --- Projet de santé compilé --- */
  function T(k, fallback) { return filled(st.f[k]) ? `<p>${nl2br(st.f[k])}</p>` : `<p style="color:#b45309"><i>${esc(fallback || "À compléter")}</i></p>`; }
  function projetHTML(forWord) {
    const m = st.m;
    const logo = new URL("logo-tremplin.png", location.href).href;
    const fiches = st.fiches.map((fi, i) => `<h3>Fiche-action n° ${i + 1}${fi.axe ? " — " + esc(fi.axe) : ""}</h3>
      <table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%">${FICHE_CHAMPS.map(([k, l]) => `<tr><td style="width:32%;background:#eef1f8"><b>${esc(l)}</b></td><td>${nl2br(fi[k] || "")}</td></tr>`).join("")}</table>`).join("");
    const pros = st.pros.length ? `<table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%"><tr style="background:#eef1f8"><th>Nom et prénom</th><th>Fonction</th><th>RPPS / ADELI</th><th>Adresse, jours et horaires</th><th>Spécialités / MSU</th><th>Secteur / tarif</th></tr>${st.pros.map((p) => `<tr><td>${esc(proNom(p))}</td><td>${esc(p.profession)}</td><td>${esc(p.rpps)}</td><td>${esc([p.adresse, p.horaires].filter(Boolean).join(" — "))}</td><td>${esc(p.specialites)}</td><td>${esc([p.secteur, p.tarif ? p.tarif + " €" : ""].filter(Boolean).join(" · "))}</td></tr>`).join("")}</table>` : `<p style="color:#b45309"><i>Liste des professionnels à compléter</i></p>`;
    const sign = `<table border="1" cellspacing="0" cellpadding="10" style="border-collapse:collapse;width:100%"><tr style="background:#eef1f8"><th>Nom et prénom</th><th>Profession</th><th style="width:35%">Signature</th></tr>${(st.pros.length ? st.pros : [{}, {}, {}, {}]).map((p) => `<tr><td>${esc(proNom(p))}</td><td>${esc(p.profession || "")}</td><td>&nbsp;<br>&nbsp;</td></tr>`).join("")}</table>`;
    const axes = ["s2_axe1", "s2_axe2", "s2_axe3"].filter((k) => filled(st.f[k])).map((k) => `<li>${esc(st.f[k])}</li>`).join("");
    return `
      <div style="text-align:center">
        <img src="${logo}" width="120" height="120" alt="" style="width:120px">
        <p style="color:#646a82;letter-spacing:.1em">MAISON DE SANTÉ PLURIPROFESSIONNELLE</p>
        <h1 style="color:#2150b5;font-size:28pt;margin:.2em 0">${esc(m.msp || "[Nom de la MSP]")}</h1>
        <p style="font-size:14pt">${esc(m.commune || "")}</p>
        <h2 style="color:#e61a7c">PROJET DE SANTÉ</h2>
        <p>${new Date().toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</p>
        <p style="color:#646a82"><i>Démarche accompagnée par la FEMAS Hauts-de-France — Territoire Tremplin</i></p>
      </div>
      ${forWord ? '<br clear="all" style="page-break-before:always">' : "<hr>"}
      <h1>1. Préambule</h1>
      <h2>1.1 Contexte, émergence et objectifs du projet</h2>
      <h3>Histoire et genèse du regroupement</h3>${T("s1_histoire")}
      <h3>Attentes et motivations</h3>${T("s1_motivations")}
      <h3>Objectifs du projet de santé</h3>${T("s1_objectifs")}
      <h3>Ambitions et projets</h3>${T("s1_ambitions")}
      <h2>1.2 Gouvernance et pilotage du projet</h2>
      <p><b>Pilote :</b> ${esc(st.f.s1_pilote || "à compléter")}<br><b>Coordination :</b> ${esc(st.f.s1_coordinateur || m.coord || "à compléter")}</p>${T("s1_roles")}
      <h1>2. Diagnostic du territoire et besoins de santé</h1>
      <p><i>Le diagnostic territorial a été réalisé par la FEMAS Hauts-de-France (INSEE, CartoSanté, Rezone CPTS) puis confronté au vécu de l'équipe et à la voix des usagers.</i></p>
      <h2>2.1 Territoire de rayonnement de la MSP</h2>${T("s0_perimetre")}${T("s0_demo", "Données démographiques à compléter")}<h3>Regard de l'équipe</h3>${T("s2_territoire")}
      <h2>2.2 Caractéristiques de la patientèle et besoins de santé</h2>${T("s0_sante", "Données de santé à compléter")}<h3>Constats partagés</h3>${T("s2_constats")}<h3>Besoins de santé prioritaires</h3>${T("s2_besoins")}
      <h2>2.3 La voix de l'usager</h2>${filled(st.f.s1_usagers_mode) ? `<p><b>Modalités du recueil :</b> ${nl2br(st.f.s1_usagers_mode)}</p>` : ""}${T("s2_usagers")}<h3>Pistes d'amélioration suggérées</h3>${T("s2_usagers_pistes")}<h3>Implication des usagers</h3>${T("s2_usagers_implication")}
      <h2>2.4 Offre de soins du territoire</h2>${T("s0_offre", "Données d'offre de soins à compléter")}${T("s2_offre")}<h3>Partenaires et ressources mobilisables</h3>${T("s2_partenaires")}
      <h1>3. Objectifs et axes prioritaires</h1>
      <h2>3.1 Objectifs généraux et axes retenus</h2>${axes ? `<ol>${axes}</ol>` : `<p style="color:#b45309"><i>Axes à compléter</i></p>`}<h3>Méthode de priorisation</h3>${T("s2_priorisation")}<h3>Justification du choix des axes</h3>${T("s2_justif")}
      <h2>3.2 Fiches-actions par axe</h2>${fiches || `<p style="color:#b45309"><i>Fiches-actions à compléter</i></p>`}<h3>Partenaires à mobiliser</h3>${T("s3_carto")}
      <h1>4. Projet professionnel</h1>
      <h2>4.1 Référents et offre de services</h2>${pros}${T("s4_adresses")}
      <h2>4.2 Coordination et management de la structure</h2>${T("s4_coordination")}${filled(st.f.s4_temps_coord) ? `<p><b>Temps de coordination :</b> ${esc(st.f.s4_temps_coord)}</p>` : ""}
      <h2>4.3 Structure juridique et financements ACI</h2><h3>Association loi 1901</h3>${T("s1_juridique")}<h3>SISA</h3>${T("s4_sisa")}<h3>Financements ACI</h3>${T("s4_aci")}<h3>Calendrier de constitution</h3>${T("s4_sisa_ec")}
      <h2>4.4 Organisation de la pluriprofessionnalité</h2><h3>Réunions de concertation pluriprofessionnelle</h3>${T("s4_rcp")}<h3>Protocoles pluriprofessionnels</h3>${T("s4_protocoles")}<h3>Système d'information partagé</h3>${T("s4_si")}<h3>Partage des données et information du patient</h3>${T("s4_partage")}
      <h2>4.5 Développement professionnel continu et démarche qualité</h2>${T("s4_dpc")}${T("s4_qualite")}
      <h1>5. Projet d'organisation de la prise en charge</h1>
      <h2>5.1 Accès aux soins</h2><h3>Horaires, rendez-vous, visites à domicile</h3>${T("s4_horaires")}<h3>Soins non programmés, continuité et permanence des soins</h3>${T("s4_snp")}<h3>Accessibilité</h3>${T("s4_accessibilite")}
      <h2>5.2 Qualité de la prise en charge et réponse aux crises</h2><h3>Actions de santé publique</h3>${T("s4_santepub")}<h3>Réponse aux crises sanitaires graves</h3>${T("s4_crises")}
      <h1>6. Signature des professionnels de santé</h1>${sign}
      <h1>7. Annexes</h1>
      <h2>7.1 Calendrier prévisionnel de montée en charge</h2>${planTable().replace(/class="tblwrap"/g, "").replace(/class="t"/g, 'border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;width:100%"')}
      <p><b>Transmission à l'ARS :</b> ${esc(st.f.s5_date_ars ? fmtDate(st.f.s5_date_ars) : "date à fixer")}</p>${T("s5_suivi")}`;
  }
  function viewProjet() {
    const sc = confScore();
    return `<div class="stephead" style="--c:var(--bleu)"><div class="num">📄</div><div><h2>Projet de santé — ${esc(st.m.msp || "MSP")}</h2><p>Compilé automatiquement à partir de toutes les séances, dans la structure de la trame FEMAS. Les zones orange restent à compléter.</p></div><div class="prog"><b>${sc.pct} %</b><div class="bar"><i style="width:${sc.pct}%"></i></div><small>conformité ARS</small></div></div>
    ${redacCard()}
    ${docsCard()}
    <div class="row noprint" style="margin-bottom:12px"><button class="btn" data-export-projet>⬇ Télécharger en Word</button><button class="btn ghost" onclick="window.print()">🖨 Imprimer / PDF</button><a class="btn ghost" href="#conformite">Vérifier la conformité →</a></div>
    <div class="card note-preview" style="max-height:none;margin-top:16px">${projetHTML(false)}</div>`;
  }

  /* --- Version ARS : reformuler et étoffer le projet de santé, chapitre par chapitre, avec Claude --- */
  const REDAC = [
    { id: "c1", t: "1. Préambule", d: "Contexte, genèse, objectifs, ambitions, gouvernance", k: ["s1_histoire", "s1_motivations", "s1_objectifs", "s1_ambitions", "s1_roles"] },
    { id: "c2", t: "2. Diagnostic du territoire et besoins de santé", d: "Territoire, population, besoins, voix des usagers, offre de soins, partenaires", k: ["s0_perimetre", "s0_demo", "s2_territoire", "s0_sante", "s2_constats", "s2_besoins", "s1_usagers_mode", "s2_usagers", "s2_usagers_pistes", "s2_usagers_implication", "s0_offre", "s2_offre", "s2_partenaires"] },
    { id: "c3", t: "3. Axes prioritaires et fiches-actions", d: "Axes, méthode de priorisation, justification, fiches-actions", k: ["s2_axe1", "s2_axe2", "s2_axe3", "s2_priorisation", "s2_justif", "s3_carto"], fiches: true },
    { id: "c4", t: "4. Projet professionnel", d: "Coordination, juridique et ACI, concertation, protocoles, SI, qualité", k: ["s4_adresses", "s4_coordination", "s1_juridique", "s4_sisa", "s4_aci", "s4_sisa_ec", "s4_rcp", "s4_protocoles", "s4_si", "s4_partage", "s4_dpc", "s4_qualite"] },
    { id: "c5", t: "5. Organisation de la prise en charge", d: "Accès aux soins, soins non programmés, accessibilité, santé publique, crises, suivi", k: ["s4_horaires", "s4_snp", "s4_accessibilite", "s4_santepub", "s4_crises", "s5_suivi"] }
  ];
  const FIELD_LABEL = {}; SEANCES.forEach((s) => s.fields.forEach((f) => { FIELD_LABEL[f.k] = f.label + (f.help ? " (" + f.help + ")" : ""); }));
  function redacState() { st.redac = st.redac || {}; st.brut = st.brut || {}; return st.redac; }
  function redacCard() {
    const R = redacState(), done = REDAC.filter((c) => R[c.id]).length;
    return `<div class="card noprint" id="redac" style="margin-bottom:16px;border:2px solid var(--rose,#e61a7c)">
      <h3 style="margin-top:0">✍️ Vers la version ARS : reformuler et étoffer le projet</h3>
      <p class="muted" style="margin-top:0;font-size:14px">Les réponses de l'équipe sont souvent courtes ou en style oral. Chapitre par chapitre, Claude les reformule en texte rédigé, les étoffe en s'appuyant sur le cahier des charges ARS et sur tout ce que l'équipe a dit, <b>sans inventer de faits ni de chiffres</b> : ce qui manque est signalé « À compléter », ce qu'il propose de lui-même est marqué « À valider par l'équipe ». Le texte rédigé remplace celui de la trame (modifiable ensuite) ; les réponses d'origine de l'équipe sont conservées et peuvent être restaurées à tout moment.</p>
      <p style="font-size:13.5px;margin:0 0 10px"><span class="pill ${done === REDAC.length ? "A" : done ? "B" : "C"}">${done} / ${REDAC.length} chapitres rédigés</span></p>
      ${REDAC.map((c) => redacRow(c)).join("")}
    </div>`;
  }
  function redacRow(c) {
    const R = redacState(), r = R[c.id];
    const nRemplies = c.k.filter((k) => filled(st.f[k])).length + (c.fiches ? st.fiches.length : 0), nTot = c.k.length + (c.fiches ? Math.max(st.fiches.length, 1) : 0);
    return `<details class="doc-row"><summary><b>${esc(c.t)}</b><span class="pill ${r ? "A" : "C"}">${r ? "✓ Rédigé le " + new Date(r.date).toLocaleDateString("fr-FR") + " · " + r.n + " rubrique(s)" : "Réponses brutes de l'équipe"}</span><small class="muted">${esc(c.d)} · ${nRemplies} rubrique(s) renseignée(s)</small></summary>
      <div class="grid g2" style="margin-top:10px">
        <div><h4>1 · Copiez la demande et envoyez-la à Claude</h4>
          <div class="row" style="margin-bottom:8px"><button class="btn" data-redac-copy="${c.id}">📋 Copier le prompt</button><a class="btn ghost" href="https://claude.ai/new" target="_blank" rel="noopener">Ouvrir Claude ↗</a></div>
          <p class="muted" style="font-size:13px;margin:0">Le prompt contient tout le contenu du chapitre et le contexte de la MSP (diagnostic, axes, équipe).${nRemplies ? "" : " <b>Ce chapitre est encore vide : remplissez d'abord la trame.</b>"}</p>
          ${r ? `<div class="row" style="margin-top:10px"><button class="btn sm ghost" data-redac-restore="${c.id}">↩ Revenir aux réponses de l'équipe</button></div>` : ""}</div>
        <div><h4>2 · Collez la réponse JSON de Claude</h4>
          <textarea rows="7" data-redac-resp="${c.id}" placeholder='{ … }'>${esc((st.redacResp || {})[c.id] || "")}</textarea>
          <button class="btn vert" style="margin-top:8px" data-redac-integrer="${c.id}">⬇ Remplacer par la version rédigée</button><div class="muted" id="redacRes_${c.id}" style="margin-top:8px;font-size:13.5px"></div></div>
      </div></details>`;
  }
  function redacPrompt(c) {
    const actuel = {};
    c.k.forEach((k) => { actuel[k] = st.f[k] || ""; });
    if (c.fiches) actuel.fiches = st.fiches.map((fi) => Object.fromEntries(FICHE_CHAMPS.map(([k]) => [k, fi[k] || ""])));
    const schema = Object.fromEntries(c.k.map((k) => [k, "texte rédigé — " + (FIELD_LABEL[k] || k)]));
    if (c.fiches) schema.fiches = ["une entrée par fiche-action, DANS LE MÊME ORDRE, avec les clés : " + FICHE_CHAMPS.map(([k, l]) => k + " (" + l + ")").join(", ")];
    const ctx = [];
    if (st.m.commune) ctx.push("Commune : " + st.m.commune);
    if (st.m.profil && PROFILS[st.m.profil]) ctx.push("Parcours d'accompagnement : " + PROFILS[st.m.profil].nom);
    ["s1_objectifs", "s2_axe1", "s2_axe2", "s2_axe3", "s2_besoins"].forEach((k) => { if (!c.k.includes(k) && filled(st.f[k])) ctx.push((FIELD_LABEL[k] || k) + " : " + st.f[k]); });
    if (st.pros.length) ctx.push("Équipe : " + st.pros.map((p) => [proNom(p), p.profession].filter(Boolean).join(", ")).join(" ; "));
    if (!c.fiches && st.fiches.length) ctx.push("Fiches-actions : " + st.fiches.map((fi) => fi.intitule || fi.axe).filter(Boolean).join(" ; "));
    return `Tu es rédacteur ou rédactrice de projets de santé de maisons de santé pluriprofessionnelles (MSP) pour la FEMAS Hauts-de-France. Tu aides la MSP « ${st.m.msp || "[nom de la MSP]"} » à transformer ses réponses de travail en un projet de santé abouti, prêt à être transmis à l'ARS Hauts-de-France.

CHAPITRE À RÉDIGER : ${c.t} (${c.d})

CONTEXTE DE LA MSP
${ctx.length ? ctx.map((x) => "- " + x).join("\n") : "- (peu d'éléments de contexte)"}

TA MISSION
1. Reformule chaque rubrique en texte rédigé : phrases complètes, style professionnel, clair et structuré (paragraphes, listes si utile), à la première personne du pluriel (« l'équipe », « nous »).
2. Étoffe le contenu pour s'approcher d'une version définitive : explicite ce que l'équipe sous-entend, relie les rubriques entre elles (diagnostic → besoins → axes → actions), fais apparaître ce qu'attend le cahier des charges des MSP et de l'ACI (coordination, pluriprofessionnalité, implication des usagers, accès aux soins, qualité).
3. N'invente AUCUN fait, chiffre, nom, date ou engagement. Si une information attendue par l'ARS manque, écris « À compléter : » suivi de ce qu'il faut préciser. Si tu proposes une formulation ou une piste qui ne vient pas de l'équipe, encadre-la ainsi : [À valider par l'équipe : …].
4. Conserve tous les éléments factuels fournis par l'équipe (chiffres, partenaires, noms d'outils, horaires…).
5. Ne mentionne aucune donnée identifiant un patient.${c.fiches ? "\n6. Pour les fiches-actions : garde le même nombre de fiches et le même ordre ; rends les objectifs opérationnels SMART lorsque les éléments le permettent, sinon signale « À compléter »." : ""}

FORMAT DE RÉPONSE OBLIGATOIRE
Réponds UNIQUEMENT avec un objet JSON valide (sans texte autour), avec exactement ces clés (laisse "" une rubrique pour laquelle l'équipe n'a rien dit et que tu ne peux pas rédiger) :
${JSON.stringify(schema, null, 2)}

CONTENU ACTUEL DU CHAPITRE (réponses de l'équipe)
${JSON.stringify(actuel, null, 2)}`;
  }
  function redacIntegrer(id) {
    const c = REDAC.find((x) => x.id === id), R = redacState(), res = $("#redacRes_" + id);
    const raw = (document.querySelector(`[data-redac-resp="${id}"]`) || {}).value || "";
    let data;
    try { const a = raw.indexOf("{"), b = raw.lastIndexOf("}"); data = JSON.parse(raw.slice(a, b + 1)); }
    catch (e) { res.innerHTML = `<span style="color:var(--err)">JSON illisible : vérifiez que vous avez copié toute la réponse de Claude.</span>`; return; }
    const val = (v) => Array.isArray(v) ? v.join("\n") : String(v);
    if (!c.k.some((k) => filled(data[k])) && !(c.fiches && Array.isArray(data.fiches) && data.fiches.length)) { res.innerHTML = `<span style="color:var(--err)">Aucune rubrique de ce chapitre dans la réponse : vérifiez qu'il s'agit bien du prompt « ${esc(c.t)} ».</span>`; return; }
    let n = 0;
    c.k.forEach((k) => { if (filled(data[k])) { if (!(k in st.brut)) st.brut[k] = st.f[k] || ""; st.f[k] = val(data[k]); n++; } });
    if (c.fiches && Array.isArray(data.fiches)) {
      if (!st.brutFiches) st.brutFiches = JSON.parse(JSON.stringify(st.fiches));
      data.fiches.forEach((fi, i) => { if (!fi || typeof fi !== "object") return; if (!st.fiches[i]) st.fiches[i] = {}; FICHE_CHAMPS.forEach(([k]) => { if (filled(fi[k])) { st.fiches[i][k] = val(fi[k]); } }); n++; });
    }
    R[id] = { date: new Date().toISOString(), n };
    if (st.redacResp) delete st.redacResp[id];
    save(true); updateProgress(); renderNav(); rerender(true);
    toast("✓ Chapitre rédigé : " + n + " rubrique(s) remplacée(s). Relisez l'aperçu ci-dessous.");
  }
  function redacRestore(id) {
    const c = REDAC.find((x) => x.id === id), R = redacState();
    if (!confirm("Remettre les réponses d'origine de l'équipe pour « " + c.t + " » ? Le texte rédigé par Claude sera remplacé.")) return;
    c.k.forEach((k) => { if (k in st.brut) { st.f[k] = st.brut[k]; delete st.brut[k]; } });
    if (c.fiches && st.brutFiches) { st.fiches = st.brutFiches; delete st.brutFiches; }
    delete R[id]; save(true); updateProgress(); rerender(true); toast("Réponses d'origine de l'équipe restaurées");
  }

  /* --- Documents de l'équipe (Word) : projet de santé, protocole, fiche action --- */
  const DOC_TYPES = {
    projet: { nom: "Projet de santé (version de l'équipe)", court: "Projet de santé", ic: "📘", aide: "Une première version rédigée par l'équipe : chaque passage est rangé dans la bonne rubrique de la trame FEMAS." },
    protocole: { nom: "Protocole pluriprofessionnel", court: "Protocole", ic: "🩺", aide: "Ajouté à la rubrique 4.4 « Protocoles pluriprofessionnels » du projet de santé (atelier 4)." },
    fiche: { nom: "Fiche action de santé publique", court: "Fiche action", ic: "🎯", aide: "Ajoutée aux fiches-actions du projet de santé (atelier 3), avec ses objectifs et indicateurs." }
  };
  let docType = "projet";
  function docsCard() {
    const L = st.docs || [];
    return `<div class="card noprint" id="docs" style="margin-bottom:16px;border:2px solid var(--bleu)">
      <h3 style="margin-top:0">📥 Intégrer un document de l'équipe (Word)</h3>
      <p class="muted" style="margin-top:0;font-size:14px">L'équipe a déjà rédigé un document ? Choisissez de quoi il s'agit, puis glissez le fichier Word ci-dessous. L'outil le lit, prépare la demande à Claude qui range son contenu dans la trame, puis vous l'intégrez en un clic. Les rubriques déjà remplies ne sont pas modifiées, sauf si vous le demandez.</p>
      <div class="doc-types">${Object.entries(DOC_TYPES).map(([k, t]) => `<button type="button" class="doc-type${docType === k ? " on" : ""}" data-doc-type="${k}"><span>${t.ic}</span><b>${esc(t.nom)}</b><small>${esc(t.aide)}</small></button>`).join("")}</div>
      <label class="dropzone" data-dropzone="1"><input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-doc-import="1" style="display:none">
        <span style="font-size:30px">📄</span><b>Glissez ici le document Word de l'équipe</b><span class="muted">ou cliquez pour le choisir · format .docx · ${esc(DOC_TYPES[docType].nom.toLowerCase())}</span></label>
      ${L.length ? `<h4 style="margin:18px 0 8px">Documents de l'équipe</h4>${L.map((doc, i) => docRow(doc, i)).join("")}` : ""}
    </div>`;
  }
  function docRow(doc, i) {
    const t = DOC_TYPES[doc.type] || DOC_TYPES.projet, ok = doc.statut === "integre";
    return `<details class="doc-row" ${!ok && i === (st.docs.length - 1) ? "open" : ""}><summary><span>${t.ic}</span><b>${esc(doc.nom)}</b><span class="pill ${ok ? "A" : "C"}">${ok ? "✓ Intégré le " + new Date(doc.integre).toLocaleDateString("fr-FR") + (doc.n ? " · " + doc.n + " élément(s)" : "") : "À intégrer"}</span><small class="muted">${esc(t.court)} · déposé le ${new Date(doc.date).toLocaleDateString("fr-FR")}</small></summary>
      <div class="grid g2" style="margin-top:10px">
        <div><h4>1 · Copiez la demande et envoyez-la à Claude</h4>
          <div class="row" style="margin-bottom:8px"><button class="btn" data-doc-copy="${i}">📋 Copier le prompt</button><a class="btn ghost" href="https://claude.ai/new" target="_blank" rel="noopener">Ouvrir Claude ↗</a></div>
          <p class="muted" style="font-size:13px;margin:0">Le texte du document (${Math.round((doc.texte || "").length / 1000)} 000 caractères environ) est déjà inclus dans le prompt.</p>
          <div class="row" style="margin-top:10px"><button class="btn sm ghost" data-doc-del="${i}">🗑 Retirer ce document</button></div></div>
        <div><h4>2 · Collez la réponse JSON de Claude</h4>
          <textarea rows="7" data-doc-resp="${i}" placeholder='{ … }'>${esc(doc.resp || "")}</textarea>
          <label class="row" style="margin:8px 0;font-size:14px"><input type="checkbox" data-doc-over="${i}"> Remplacer le contenu déjà saisi (sinon, seules les rubriques vides sont remplies)</label>
          <button class="btn vert" data-doc-integrer="${i}">⬇ Intégrer dans l'outil</button><div class="muted" id="docRes${i}" style="margin-top:8px;font-size:13.5px"></div></div>
      </div></details>`;
  }
  let mammothReady = null;
  function loadMammoth() {
    if (window.mammoth) return Promise.resolve(window.mammoth);
    if (!mammothReady) mammothReady = new Promise((res, rej) => {
      const sc = document.createElement("script"); sc.src = "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js";
      sc.onload = () => res(window.mammoth); sc.onerror = () => { mammothReady = null; rej(new Error("mammoth")); }; document.head.appendChild(sc);
    });
    return mammothReady;
  }
  async function importDoc(file) {
    if (!/\.docx$/i.test(file.name)) return toast("Format non reconnu : enregistrez le document au format Word .docx (Fichier > Enregistrer sous).");
    toast("Lecture du document…");
    let texte;
    try { const m = await loadMammoth(); texte = (await m.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value.replace(/\n{3,}/g, "\n\n").trim(); }
    catch (e) { return toast("Lecture impossible : vérifiez qu'il s'agit d'un fichier Word .docx (et la connexion internet)."); }
    if (!texte) return toast("Le document semble vide.");
    st.docs = st.docs || [];
    st.docs.push({ id: "doc_" + Date.now().toString(36), type: docType, nom: file.name, date: new Date().toISOString(), texte, statut: "a_integrer" });
    save(true); rerender(true);
    toast("✓ Document lu : copiez maintenant le prompt pour Claude");
    const el = document.querySelectorAll(".doc-row"); if (el.length) el[el.length - 1].scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function docPrompt(doc) {
    const tete = `Tu es l'assistant de rédaction du projet de santé de la MSP « ${st.m.msp || "[nom de la MSP]"} »${st.m.commune ? " (" + st.m.commune + ")" : ""}, accompagnée par la FEMAS Hauts-de-France dans le cadre de la démarche Territoire Tremplin.

L'équipe nous a transmis un document Word qu'elle a rédigé elle-même : ${DOC_TYPES[doc.type].nom.toLowerCase()} (fichier « ${doc.nom} »).`;
    const regles = `RÈGLES
- Reprends fidèlement le contenu du document, sans rien inventer, en français clair et professionnel (projet de santé déposé à l'ARS).
- Si une information n'est pas dans le document, laisse la valeur vide ("").
- Ne mentionne aucune donnée identifiant un patient.
- Réponds UNIQUEMENT avec un objet JSON valide (sans texte autour).`;
    let mission, schema;
    if (doc.type === "projet") {
      schema = {};
      SEANCES.forEach((s) => s.fields.forEach((f) => { schema[f.k] = "texte — " + f.label + (f.help ? " (" + f.help + ")" : ""); }));
      schema.fiches = [Object.fromEntries(FICHE_CHAMPS.map(([k, l]) => [k, l]))];
      schema.pros = [Object.fromEntries(PRO_CHAMPS.map(([k, l]) => [k, l + " (vide si non cité)"]))];
      mission = "TA MISSION\nRange chaque passage du document dans la rubrique correspondante de la trame FEMAS du projet de santé ci-dessous. Une fiche-action par action décrite dans le document ; un professionnel par personne citée avec sa profession.";
    } else if (doc.type === "protocole") {
      schema = { protocole: { titre: "intitulé du protocole", theme: "thème / problème de santé", objectifs: "objectifs du protocole", population: "patients concernés (critères d'inclusion)", professionnels: "professionnels impliqués et rôle de chacun", deroule: "qui fait quoi, quand (étapes du parcours)", outils: "outils, supports, système d'information", indicateurs: "indicateurs de suivi et d'évaluation", validation: "date ou modalités de validation, révision" } };
      mission = "TA MISSION\nRésume ce protocole pluriprofessionnel dans les rubriques ci-dessous, pour l'intégrer à la partie 4.4 « Protocoles pluriprofessionnels » du projet de santé.";
    } else {
      schema = { fiches: [Object.fromEntries(FICHE_CHAMPS.map(([k, l]) => [k, l]))] };
      mission = "TA MISSION\nTranscris cette ou ces fiches action de santé publique dans la trame de fiche-action FEMAS ci-dessous (une entrée par action). Les objectifs opérationnels doivent être SMART si le document le permet ; sinon, recopie ce qui est écrit.";
    }
    return `${tete}

${mission}

${regles}

FORMAT DE RÉPONSE (clés exactes)
${JSON.stringify(schema, null, 2)}

TEXTE DU DOCUMENT DE L'ÉQUIPE
"""
${doc.texte}
"""`;
  }
  function docIntegrer(i) {
    const doc = st.docs[i], res = $("#docRes" + i);
    const box = document.querySelector(`[data-doc-resp="${i}"]`), raw = box ? box.value : doc.resp || "";
    const over = !!(document.querySelector(`[data-doc-over="${i}"]`) || {}).checked;
    let data;
    try { const a = raw.indexOf("{"), b = raw.lastIndexOf("}"); data = JSON.parse(raw.slice(a, b + 1)); }
    catch (e) { res.innerHTML = `<span style="color:var(--err)">JSON illisible : vérifiez que vous avez copié toute la réponse de Claude.</span>`; return; }
    const val = (v) => Array.isArray(v) ? v.join("\n") : String(v);
    let n = 0;
    const addFiches = (L) => (Array.isArray(L) ? L : []).forEach((fi) => {
      if (!FICHE_CHAMPS.some(([k]) => filled(fi[k]))) return;
      const ex = filled(fi.intitule) && st.fiches.find((x) => (x.intitule || "").toLowerCase().trim() === String(fi.intitule).toLowerCase().trim());
      if (ex) FICHE_CHAMPS.forEach(([k]) => { if (filled(fi[k]) && (over || !filled(ex[k]))) ex[k] = val(fi[k]); });
      else st.fiches.push(Object.fromEntries(FICHE_CHAMPS.map(([k]) => [k, filled(fi[k]) ? val(fi[k]) : ""])));
      n++;
    });
    if (doc.type === "projet") {
      SEANCES.forEach((s) => s.fields.forEach((f) => { const v = data[f.k]; if (filled(v) && (over || !filled(st.f[f.k]))) { st.f[f.k] = val(v); n++; } }));
      addFiches(data.fiches);
      (Array.isArray(data.pros) ? data.pros : []).forEach((p) => {
        if (!filled(p.nom)) return;
        const ex = st.pros.find((x) => proNom(x).toLowerCase().trim() === proNom(p).toLowerCase().trim());
        if (ex) PRO_CHAMPS.forEach(([k]) => { if (filled(p[k]) && (over || !filled(ex[k]))) ex[k] = p[k]; });
        else st.pros.push(Object.fromEntries(PRO_CHAMPS.map(([k]) => [k, p[k] || ""])));
        n++;
      });
    } else if (doc.type === "protocole") {
      const p = data.protocole || data;
      if (!filled(p.titre) && !filled(p.objectifs) && !filled(p.deroule)) { res.innerHTML = `<span style="color:var(--err)">Aucun protocole reconnu dans cette réponse.</span>`; return; }
      const lignes = [["Thème", p.theme], ["Objectifs", p.objectifs], ["Patients concernés", p.population], ["Professionnels impliqués", p.professionnels], ["Déroulé (qui fait quoi, quand)", p.deroule], ["Outils", p.outils], ["Indicateurs", p.indicateurs], ["Validation / révision", p.validation]].filter(([, v]) => filled(v)).map(([l, v]) => l + " : " + val(v));
      const bloc = "Protocole « " + (filled(p.titre) ? val(p.titre) : doc.nom.replace(/\.docx$/i, "")) + " »\n" + lignes.join("\n");
      const cur = st.f.s4_protocoles || "";
      if (!cur.includes(bloc.split("\n")[0])) { st.f.s4_protocoles = (cur.trim() ? cur.trim() + "\n\n" : "") + bloc; n = lignes.length + 1; }
      doc.protocole = p;
    } else {
      addFiches(data.fiches || (data.intitule ? [data] : []));
    }
    if (!n) { res.innerHTML = `<span style="color:var(--err)">Rien à intégrer : la réponse ne correspond pas au type de document, ou toutes les rubriques sont déjà remplies (cochez « Remplacer » si besoin).</span>`; return; }
    doc.statut = "integre"; doc.integre = new Date().toISOString(); doc.n = n; delete doc.resp;
    save(true); updateProgress(); renderNav(); rerender(true);
    const lien = doc.type === "protocole" ? "#s4/saisie" : doc.type === "fiche" ? "#s3/saisie" : "#projet";
    toast("✓ " + n + " élément(s) intégré(s) : relisez dans la trame");
    const r2 = $("#docRes" + i); if (r2) r2.innerHTML = `<span style="color:var(--ok);font-weight:600">✓ ${n} élément(s) intégré(s).</span> <a href="${lien}">Relire dans la trame →</a>`;
  }
  (function stylesDocs() {
    const css = `.doc-types{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:6px 0 12px}
.doc-type{display:flex;flex-direction:column;gap:3px;text-align:left;background:#fff;border:2px solid var(--line);border-radius:14px;padding:10px 12px;cursor:pointer;font:inherit;color:var(--ink)}
.doc-type span{font-size:22px}.doc-type small{color:var(--muted);font-size:12.5px;line-height:1.35}
.doc-type.on{border-color:var(--bleu);background:#eef3ff;box-shadow:0 0 0 3px rgba(33,80,181,.12)}
.dropzone{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;border:2.5px dashed var(--bleu);border-radius:16px;padding:22px 16px;background:#f6f8fe;cursor:pointer;transition:background .15s}
.dropzone:hover,.dropzone.over{background:#e6edfb}
.doc-row{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:#fff}
.doc-row summary{display:flex;align-items:center;gap:8px;flex-wrap:wrap;cursor:pointer;list-style:none}.doc-row summary::-webkit-details-marker{display:none}
.doc-row h4{margin:0 0 8px;font-size:14px}
@media print{.dropzone,.doc-types,.doc-row{display:none}}`;
    const el = document.createElement("style"); el.textContent = css; document.head.appendChild(el);
  })();

  /* --- Conformité ARS --- */
  const allF = (...ks) => ks.every((k) => filled(st.f[k]));
  const fichesOk = (fn) => st.fiches.length > 0 && st.fiches.every(fn);
  const CONF = [
    ["1. Préambule et objectifs", [
      ["Contexte, genèse du regroupement et objectifs de la MSP", () => allF("s1_histoire", "s1_objectifs"), "s1"],
      ["Périmètre et ambitions du projet", () => allF("s1_ambitions"), "s1"]]],
    ["2. Diagnostic et axes prioritaires", [
      ["Diagnostic territorial (démographie, besoins, offre de soins)", () => (filled(st.f.s0_demo) || filled(st.f.s2_territoire)) && filled(st.f.s2_besoins) && (filled(st.f.s0_offre) || filled(st.f.s2_offre)), "s2"],
      ["Voix de l'usager prise en compte", () => allF("s2_usagers"), "s2"],
      ["2 à 3 axes prioritaires retenus ET justifiés", () => allF("s2_axe1", "s2_axe2", "s2_justif"), "s2"]]],
    ["3. Fiches-actions (qualité)", [
      ["Objectif général et objectifs opérationnels (SMART)", () => fichesOk((f) => filled(f.objGen) && filled(f.objOp)), "s3"],
      ["Public cible et implication des usagers précisés", () => fichesOk((f) => filled(f.public) && filled(f.usagers)), "s3"],
      ["Professionnels concernés et partenaires identifiés", () => fichesOk((f) => filled(f.pros) && filled(f.partenaires)), "s3"],
      ["Au moins un indicateur de suivi par action", () => fichesOk((f) => filled(f.indicateurs)), "s3"],
      ["Un porteur et un calendrier pour chaque action", () => fichesOk((f) => filled(f.referents) && filled(f.calendrier)), "s3"]]],
    ["4. Projet professionnel", [
      ["Liste des professionnels avec RPPS / ADELI et référents", () => st.pros.length > 0 && st.pros.every((p) => filled(p.rpps)), "s4"],
      ["Adresse d'exercice, jours et horaires, secteur de chaque professionnel", () => st.pros.length > 0 && st.pros.every((p) => filled(p.adresse) && filled(p.horaires) && filled(p.secteur)), "s4"],
      ["Coordination et fonction de coordination décrites", () => allF("s4_coordination"), "s4"],
      ["Réunions de concertation pluripro et protocoles", () => allF("s4_rcp", "s4_protocoles"), "s4"],
      ["Système d'information partagé labellisé ANS", () => allF("s4_si"), "s4"],
      ["Structure juridique (association loi 1901 préalable, SISA) et financements ACI", () => allF("s1_juridique", "s4_sisa", "s4_aci"), "s4"],
      ["Développement professionnel continu et accueil d'étudiants", () => allF("s4_dpc"), "s4"]]],
    ["5. Organisation de la prise en charge", [
      ["Horaires, prise de RDV, visites à domicile", () => allF("s4_horaires"), "s4"],
      ["Soins non programmés, continuité et permanence des soins", () => allF("s4_snp"), "s4"],
      ["Accessibilité physique et financière", () => allF("s4_accessibilite"), "s4"],
      ["Réponse aux crises sanitaires graves", () => allF("s4_crises"), "s4"]]],
    ["6. Usagers, qualité et finalisation", [
      ["Démarche qualité et implication des usagers formalisées", () => allF("s4_qualite") && (filled(st.f.s2_usagers_implication) || fichesOk((f) => filled(f.usagers))), "s4"],
      ["Signatures de l'ensemble des professionnels", () => st.pros.length > 0 && st.pros.every((p) => p.signe), "s5"],
      ["Calendrier prévisionnel de montée en charge", () => fichesOk((f) => filled(f.calendrier)) && allF("s5_date_ars"), "s5"]]]
  ];
  function confScore() {
    let tot = 0, pres = 0, conf = 0;
    CONF.forEach(([, items]) => items.forEach(([l, fn], j) => { tot++; const ok = fn(); if (ok) pres++; if (ok && st.conf[l]) conf++; }));
    return { tot, pres, conf, pct: tot ? Math.round((pres / tot) * 100) : 0 };
  }
  function viewConformite() {
    const sc = confScore();
    const green = sc.conf === sc.tot;
    return `<div class="stephead" style="--c:var(--vert)"><div class="num">✓</div><div><h2>Grille de conformité ARS</h2><p>« Présent » est calculé automatiquement à partir de la trame. Cochez « Conforme » lorsque la qualité est suffisante.</p></div><div class="prog"><b>${sc.pres}/${sc.tot} présents</b><div class="bar"><i style="width:${sc.pct}%"></i></div><small>${sc.conf}/${sc.tot} conformes</small></div></div>
    ${CONF.map(([titre, items]) => `<div class="card" style="margin-bottom:14px"><h4>${esc(titre)}</h4><div class="tblwrap"><table class="t conf"><thead><tr><th>Élément attendu</th><th>Statut</th><th>Conforme</th><th></th></tr></thead><tbody>
      ${items.map(([l, fn, sid]) => { const ok = fn(); return `<tr><td>${esc(l)}</td><td class="st"><span class="dot ${ok ? "ok" : "ko"}"></span>${ok ? "Présent" : "À compléter"}</td><td><input type="checkbox" data-conf="${esc(l)}" ${st.conf[l] ? "checked" : ""} ${ok ? "" : "disabled"}></td><td><a href="#${sid}/${sid === "s0" ? "saisie" : "seance"}">Compléter →</a></td></tr>`; }).join("")}
    </tbody></table></div></div>`).join("")}
    <div class="card" style="border:2px solid ${green ? "var(--vert)" : "var(--line)"}">
      <h3>${green ? "🟢 Feu vert pour la transmission" : "Feu vert pour la transmission"}</h3>
      <p>${green ? "Toutes les rubriques sont conformes : le projet est prêt à être transmis à l'ARS." : `Encore ${sc.tot - sc.conf} rubrique(s) à rendre conforme(s) avant transmission.`}</p>
      <div class="cols2"><div class="f"><label>Date de transmission visée</label><input type="date" data-k="s5_date_ars" value="${esc(st.f.s5_date_ars || "")}"></div><div class="f"><label>Vérifié par</label><input type="text" data-k="_verif" value="${esc(st.f._verif || "")}"></div></div>
      <div class="row"><a class="btn" href="#projet">Voir / exporter le projet de santé</a><button class="btn ghost" data-export-conf>⬇ Grille en Word</button></div>
    </div>
    <div class="box vert" style="margin-top:16px"><h4>Après la démarche — faire vivre le projet</h4><ul class="plain">${SEQ.s5.interseance.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
  }

  /* --- Outils --- */
  function viewOutils() {
    const bySeance = SEANCES.filter((s) => s.id !== "s0").map((s) => `<div class="card"><h4 style="color:${s.couleur}">Atelier ${s.num} — ${esc(s.titre)}</h4><ul class="plain">${Object.values(OUTILS).filter((t) => t.s === s.id).map((t) => `<li><b>${esc(t.nom)}</b> <span class="muted">(${esc(t.duree)} · ${t.reco.split("").join("/")})</span> — ${esc(t.desc)}</li>`).join("")}</ul></div>`).join("");
    return `<div class="stephead" style="--c:var(--ink)"><div class="num">🧰</div><div><h2>Outils, sauvegarde & partage</h2><p>Exportez un dossier pour le transmettre à une collègue (continuité, doublon de salariée) ou le sauvegarder.</p></div></div>
    <div class="grid g3">
      <div class="card"><h4>Sauvegarder / partager</h4>
        <p class="muted" style="font-size:13.5px">Les données sont enregistrées automatiquement dans ce navigateur. La version de référence est le fichier .json déposé dans le dossier SharePoint de la MSP.</p>
        <ol class="muted" style="font-size:13px;padding-left:18px;margin:6px 0 10px"><li>Dans SharePoint, <b>Extraire</b> le fichier .json puis l'importer ici.</li><li>Travailler, puis exporter « Cette MSP » : le nom du fichier ne change pas.</li><li>Le redéposer au même endroit (« Remplacer ») puis <b>Archiver</b>.</li></ol>
        <button class="btn rose" data-save-sp style="margin-bottom:8px">📁 Enregistrer dans SharePoint</button>
        <p class="muted" style="font-size:12.5px;margin-top:0">Exporte le fichier .json de cette MSP et ouvre son dossier SharePoint : déposez-le dans « 00 - Données outil » en remplaçant l'ancien.</p>
        <p class="muted" style="font-size:12.5px">Dernière modification : ${esc(fmtStamp(st.updated))}${st.exported ? " · dernier export : " + esc(fmtStamp(st.exported)) : ""}</p>
        <div class="row"><button class="btn" data-export-json="one">⬇ Cette MSP (.json)</button><button class="btn ghost" data-export-json="all">⬇ Toutes les MSP</button></div>
        <h4 style="margin-top:14px">Importer</h4><button class="btn" data-sync-open style="margin-bottom:8px">🔄 Mettre à jour depuis SharePoint (guidé)</button><input type="file" id="importFile" accept=".json,application/json" multiple><p class="muted" style="font-size:13px">Un dossier importé s'ajoute à la liste ou remplace celui qui porte le même identifiant. Si la version de ce navigateur est plus récente, une confirmation est demandée.</p>
      </div>
      <div class="card"><h4>Les ${KIT.reduce((n, [, l]) => n + l.length, 0)} outils du kit FEMAS</h4>${KIT.map(([g, l]) => `<p style="margin:.4em 0"><b>${esc(g)}</b><br><span class="muted" style="font-size:13.5px">${l.map(esc).join(" · ")}</span></p>`).join("")}</div>
      <div class="card"><h4>Gérer le dossier</h4>
        <p><b>${esc(st.m.msp || "MSP sans nom")}</b></p>
        <div class="row"><button class="btn ghost" data-dup>Dupliquer</button><button class="btn ghost" data-del-dossier style="color:var(--err)">Supprimer ce dossier</button></div>
        <h4 style="margin-top:14px">Confidentialité</h4><p class="muted" style="font-size:13.5px">Les données sont enregistrées dans ce navigateur et sauvegardées dans le dossier SharePoint de la MSP (accès réservé à l'équipe FEMAS). Ne saisissez aucune donnée identifiant un patient (verbatims anonymisés).</p>
      </div>
    </div>
    ${typeof DOCS !== "undefined" ? `<h3 style="margin-top:22px">Documents à télécharger</h3><div class="card">${docsHTML(DOCS)}</div>` : ""}
    <h3 style="margin-top:22px">Catalogue des outils d'animation</h3><div class="grid g2">${bySeance}</div>`;
  }


  /* ---------------- ENVOI À LA FEMAS (Jotform) ---------------- */
  function sendCard(defaultEtape) {
    const last = (st.m.envois || []).slice(-1)[0];
    const opts = [["complet", "Dossier complet"]].concat(SEANCES.map((s) => [s.id, s.id === "s0" ? "Préparation" : "Atelier " + s.num + " — " + s.titre]));
    return `<div class="card sendcard noprint" style="border:2px solid var(--rose);margin-top:16px">
      <div class="eyebrow">Envoyer à la FEMAS Hauts-de-France</div>
      <h3 style="margin:.2em 0 .6em">Transmettre le dossier en un clic</h3>
      <div class="cols2">
        <div class="f"><label>Votre nom et fonction</label><input type="text" data-m="expediteur" value="${esc(st.m.expediteur || "")}" placeholder="ex. Marie D., coordinatrice"></div>
        <div class="f"><label>E-mail de contact</label><input type="email" data-m="email" value="${esc(st.m.email || "")}"></div>
        <div class="f"><label>Ce que vous envoyez</label><select id="sendEtape">${opts.map(([v, l]) => `<option value="${v}" ${v === (defaultEtape || "complet") ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
        <div class="f"><label>&nbsp;</label><button class="btn rose huge" data-send>📨 Envoyer à la FEMAS</button></div>
      </div>
      <p class="muted" style="font-size:12.5px;margin:0">Sont transmis : le nom de la MSP, l'expéditeur, l'avancement, un résumé de l'étape, le dossier complet (.json) et le projet de santé (Word). Les feuilles d'émargement sont transmises séparément, dès leur dépôt. Les données sont hébergées dans l'Union européenne et utilisées par la FEMAS HDF pour l'accompagnement. <b>Aucune donnée patient.</b></p>
      <div id="sendRes" style="margin-top:8px;font-weight:600">${last ? `<span style="color:var(--ok)">Dernier envoi : ${esc(new Date(last.date).toLocaleString("fr-FR"))} (${esc(last.etape)})</span>` : ""}</div>
    </div>`;
  }
  function resumeText(etape) {
    const L = [];
    const ids = etape === "complet" ? SEANCES.map((s) => s.id) : [etape];
    ids.forEach((sid) => {
      const s = SEQ[sid], r = st.r[sid] || {};
      const dec = (r.decisions || "").trim(), acts = (r.actions || []).filter((a) => filled(a.quoi));
      if (!dec && !acts.length && etape === "complet") return;
      L.push("== " + s.long + " (" + progress(sid) + " %) ==");
      if (dec) L.push("Décisions :\n" + dec);
      if (acts.length) L.push("Actions :\n" + acts.map((a) => "- [P" + (a.prio || 1) + "] " + a.quoi + (a.qui ? " — " + a.qui : "") + (a.quand ? " (" + a.quand + ")" : "") + (a.fait ? " ✓" : "")).join("\n"));
      if (r.suspens) L.push("En suspens : " + r.suspens);
    });
    const axes = ["s2_axe1", "s2_axe2", "s2_axe3"].map((k) => st.f[k]).filter(filled);
    if (axes.length) L.push("Axes prioritaires : " + axes.join(" | "));
    return L.join("\n\n") || "(pas encore de relevé de décisions)";
  }
  async function sendFemas() {
    const res = $("#sendRes"), btn = $("[data-send]");
    if (!filled(st.m.msp)) { res.innerHTML = `<span style="color:var(--err)">Renseignez d'abord le nom de la MSP (onglet Dossier).</span>`; return; }
    if (!filled(st.m.expediteur)) { res.innerHTML = `<span style="color:var(--err)">Indiquez votre nom.</span>`; return; }
    const etape = $("#sendEtape").value;
    const etapeLbl = $("#sendEtape").selectedOptions[0].textContent;
    btn.disabled = true; res.innerHTML = "Envoi en cours…";
    const sc = confScore();
    const slug = (st.m.msp || "msp").replace(/[^\w-]+/g, "-");
    const pj = await projetBlob();
    const fd = new FormData();
    const id = JOTFORM.id;
    fd.append("formID", id); fd.append("simple_spc", id + "-" + id); fd.append("submitSource", "form"); fd.append("buildDate", String(Date.now()));
    const put = (q, v) => fd.append(q, v == null ? "" : String(v));
    put("q2_msp", st.m.msp); put("q3_commune", st.m.commune); put("q4_expediteur", st.m.expediteur); put("q5_email", st.m.email);
    put("q6_etape", etapeLbl); put("q7_profil", profil() ? profil() + " — " + PROFILS[profil()].nom : "non défini"); put("q8_statut", st.m.statut);
    put("q9_avancement", SEANCES.map((s) => (s.id === "s0" ? "Prépa" : "S" + s.num) + " " + progress(s.id) + "%").join(" · "));
    put("q10_conformite", sc.pres + "/" + sc.tot + " présents · " + sc.conf + "/" + sc.tot + " conformes");
    put("q11_dossierId", st.id); put("q12_resume", resumeText(etape));
    fd.append("q13_fichiers[]", new Blob([JSON.stringify({ version: 1, dossiers: { [st.id]: st } }, null, 2)], { type: "application/json" }), "dossier-" + slug + ".json");
    fd.append("q13_fichiers[]", pj.blob, "projet-de-sante-" + slug + pj.ext);
    try {
      await fetch(JOTFORM.submit, { method: "POST", body: fd, mode: "no-cors" });
      (st.m.envois = st.m.envois || []).push({ date: new Date().toISOString(), etape: etapeLbl });
      save(true);
      res.innerHTML = `<span style="color:var(--ok)">✓ Envoyé à la FEMAS (${esc(etapeLbl)}). Merci !</span>`;
    } catch (e) {
      res.innerHTML = `<span style="color:var(--err)">Échec de l'envoi (connexion ?). Réessayez ou exportez le dossier depuis l'onglet Outils.</span>`;
    }
    btn.disabled = false;
  }


  async function projetBlob() {
    if (window.buildProjetDocx && window.docx) {
      try { return { blob: await window.buildProjetDocx({ st, FICHE_CHAMPS, fmtDate }), ext: ".docx" }; } catch (e) { console.error(e); }
    }
    const html = `<html><head><meta charset="utf-8"></head><body>${projetHTML(true)}</body></html>`;
    return { blob: new Blob(["\ufeff", html], { type: "application/msword" }), ext: ".doc" };
  }
  async function exportProjetDocx(btn) {
    const lbl = btn.textContent; btn.disabled = true; btn.textContent = "Génération…";
    const { blob, ext } = await projetBlob();
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = ("Projet de sante - " + (st.m.msp || "MSP")).replace(/[\\/:*?"<>|]/g, "-") + ext;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    btn.disabled = false; btn.textContent = lbl;
  }

  /* ---------------- ÉMARGEMENT (photos / PDF, stockés dans le navigateur) ---------------- */
  const IDB = { db: null };
  function idb() {
    if (IDB.db) return Promise.resolve(IDB.db);
    return new Promise((ok, ko) => {
      const rq = indexedDB.open("tremplin_pds_files", 1);
      rq.onupgradeneeded = () => { const s = rq.result.createObjectStore("files", { keyPath: "id" }); s.createIndex("ds", ["dossier", "sid"]); };
      rq.onsuccess = () => { IDB.db = rq.result; ok(IDB.db); };
      rq.onerror = () => ko(rq.error);
    });
  }
  async function emargList(sid, dossier) {
    const db = await idb();
    return new Promise((ok) => { const r = db.transaction("files").objectStore("files").index("ds").getAll([dossier || st.id, sid]); r.onsuccess = () => ok(r.result || []); r.onerror = () => ok([]); });
  }
  async function emargPut(rec) { const db = await idb(); return new Promise((ok, ko) => { const t = db.transaction("files", "readwrite"); t.objectStore("files").put(rec); t.oncomplete = ok; t.onerror = () => ko(t.error); }); }
  async function emargDel(id) { const db = await idb(); return new Promise((ok) => { const t = db.transaction("files", "readwrite"); t.objectStore("files").delete(id); t.oncomplete = ok; }); }
  async function emargGet(id) { const db = await idb(); return new Promise((ok) => { const r = db.transaction("files").objectStore("files").get(id); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); }); }
  async function compressImage(file) {
    if (!/^image\//.test(file.type) || file.size < 700000) return file;
    try {
      const bm = await createImageBitmap(file); const k = Math.min(1, 2000 / Math.max(bm.width, bm.height));
      const c = document.createElement("canvas"); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
      c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
      return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
    } catch (e) { return file; }
  }
  function emargHTML(sid) {
    if (sid === "s0") return "";
    const n = (st.em || {})[sid] || 0;
    return `<div class="box rose emarg"><h4>Émargement de l'atelier</h4>
      <p style="font-size:13px;margin:0 0 8px"><b>Par QR code :</b> projetez ou imprimez le QR code ; chaque professionnel le scanne avec son téléphone, renseigne nom, prénom, profession et signe. Les émargements arrivent directement à la FEMAS.</p>
      <button class="btn sm" data-qr-emarg="${sid}" style="margin-bottom:10px">📱 Afficher le QR code d'émargement</button>
      <p style="font-size:13px;margin:0 0 8px"><b>Sur papier :</b> photographiez ou scannez la feuille, puis ajoutez-la ici (image ou PDF). Elle est transmise automatiquement à la FEMAS.</p>
      <label class="btn sm rose" style="cursor:pointer">📷 Ajouter une photo / un PDF<input type="file" accept="image/*,application/pdf" multiple data-emarg-upload="${sid}" style="display:none"></label>
      <div class="emarg-list" data-emarg-list="${sid}" style="margin-top:10px">${n ? "Chargement…" : `<span class="muted" style="font-size:13px">Aucune feuille d'émargement pour l'instant.</span>`}</div></div>`;
  }
  /* ---------------- ÉMARGEMENT PAR QR CODE ---------------- */
  function presenceUrl(sid) {
    const s = SEANCES.find((x) => x.id === sid) || {};
    const d = (st.m.dates || {})[sid];
    const date = d ? new Date(d + "T12:00:00").toLocaleDateString("fr-FR") : new Date().toLocaleDateString("fr-FR");
    const q = new URLSearchParams({ msp: st.m.msp || "MSP", seance: "Atelier " + s.num + " — " + (s.titre || ""), date, dossierId: st.id });
    return JOTFORM_PRESENCE.url + "?" + q.toString();
  }
  function qrSvg(text, cell) {
    if (typeof qrcode !== "function") return "";
    const qr = qrcode(0, "M"); qr.addData(text, "Byte"); qr.make();
    return qr.createSvgTag({ cellSize: cell || 8, margin: 2, scalable: true });
  }
  function showQrEmarg(sid) {
    const s = SEANCES.find((x) => x.id === sid) || {};
    const url = presenceUrl(sid), svg = qrSvg(url);
    if (!svg) return toast("Générateur de QR code indisponible : rechargez la page");
    const titre = `Atelier ${s.num} — ${s.titre || ""}`;
    const ov = document.createElement("div");
    ov.id = "qrOverlay";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,20,40,.75);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px";
    ov.innerHTML = `<div style="background:#fff;border-radius:16px;padding:22px;max-width:520px;width:100%;text-align:center;max-height:100%;overflow:auto">
      <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#888">Émargement</div>
      <h2 style="margin:4px 0 2px">${esc(st.m.msp || "MSP")}</h2><p style="margin:0 0 12px;color:#555">${esc(titre)}</p>
      <div style="width:min(78vw,340px);margin:0 auto">${svg}</div>
      <p style="font-size:14px;margin:12px 0 4px"><b>Scannez avec l'appareil photo de votre téléphone</b><br>puis renseignez nom, prénom, profession et signez.</p>
      <p style="font-size:11.5px;color:#888;word-break:break-all;margin:6px 0 14px">${esc(url)}</p>
      <div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap"><button class="btn sm" data-qr-print>🖨 Imprimer</button><button class="btn sm ghost" data-qr-copy>📋 Copier le lien</button><button class="btn sm ghost" data-qr-close>Fermer</button></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click", (e) => {
      if (e.target === ov || e.target.closest("[data-qr-close]")) return ov.remove();
      if (e.target.closest("[data-qr-copy]")) return navigator.clipboard.writeText(url).then(() => toast("Lien d'émargement copié"), () => toast("Copie impossible"));
      if (e.target.closest("[data-qr-print]")) {
        const w = window.open("", "_blank");
        if (!w) return toast("Autorisez les fenêtres pour imprimer");
        w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Émargement ${esc(st.m.msp || "")} · ${esc(titre)}</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:40px}h1{font-size:28px;margin:0 0 6px}h2{font-weight:normal;color:#444;margin:0 0 28px}.qr{width:12cm;margin:0 auto}p{font-size:18px}small{color:#888;word-break:break-all}</style></head><body><h1>${esc(st.m.msp || "")}</h1><h2>${esc(titre)}${(st.m.dates || {})[sid] ? " · " + esc(fmtDate(st.m.dates[sid])) : ""}</h2><div class="qr">${svg}</div><p><b>Émargement : scannez ce QR code avec votre téléphone</b><br>renseignez nom, prénom, profession et signez.</p><small>${esc(url)}</small><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>`);
        w.document.close();
      }
    });
  }
  async function refreshEmarg(sid) {
    const nodes = $$(`[data-emarg-list="${sid}"]`); if (!nodes.length) return;
    let files = []; try { files = await emargList(sid); } catch (e) { nodes.forEach((n) => n.innerHTML = `<span style="color:var(--err)">Stockage indisponible dans ce navigateur.</span>`); return; }
    st.em = st.em || {}; if (st.em[sid] !== files.length) { st.em[sid] = files.length; save(); }
    const html = files.length ? files.map((f) => {
      const url = URL.createObjectURL(f.blob);
      const thumb = /^image\//.test(f.type) ? `<img src="${url}" alt="" style="width:46px;height:46px;object-fit:cover;border-radius:8px;border:1px solid var(--line)">` : `<span style="display:inline-grid;place-items:center;width:46px;height:46px;border-radius:8px;background:#fff;border:1px solid var(--line);font-weight:700;font-size:11px;color:var(--rose)">PDF</span>`;
      return `<div class="row" style="gap:8px;margin-bottom:6px;flex-wrap:nowrap">${thumb}<div style="flex:1;min-width:0;font-size:12.5px"><a href="${url}" target="_blank" rel="noopener" style="word-break:break-all">${esc(f.name)}</a><br><span class="muted">${new Date(f.date).toLocaleDateString("fr-FR")} · ${Math.round(f.size / 1024)} Ko</span><br>${f.sent ? `<span style="color:var(--ok);font-weight:600">✓ transmise à la FEMAS</span>` : `<button class="btn sm rose" style="padding:3px 8px;font-size:12px" data-emarg-resend="${f.id}" data-emarg-sid="${sid}">↻ Renvoyer à la FEMAS</button>`}</div><button class="btn sm ghost" data-emarg-del="${f.id}" data-emarg-sid="${sid}" title="Supprimer">✕</button></div>`;
    }).join("") : `<span class="muted" style="font-size:13px">Aucune feuille d'émargement pour l'instant.</span>`;
    nodes.forEach((n) => n.innerHTML = html);
  }
  async function emargSend(rec) {
    if (typeof JOTFORM_EMARG === "undefined") return false;
    const s = SEQ[rec.sid], id = JOTFORM_EMARG.id, fd = new FormData();
    fd.append("formID", id); fd.append("simple_spc", id + "-" + id); fd.append("submitSource", "form"); fd.append("buildDate", String(Date.now()));
    fd.append("q2_msp", st.m.msp || "MSP sans nom"); fd.append("q3_commune", st.m.commune || "");
    fd.append("q4_seance", s ? s.long : rec.sid); fd.append("q5_dateSeance", (st.r[rec.sid] && st.r[rec.sid].date) || st.m.dates[rec.sid] || "");
    fd.append("q6_expediteur", st.m.expediteur || st.m.coord || st.m.porteuse || ""); fd.append("q7_dossierId", st.id); fd.append("q8_fichierId", rec.id);
    const ext = /pdf/.test(rec.type) ? ".pdf" : /png/.test(rec.type) ? ".png" : /heic/.test(rec.type) ? ".heic" : /webp/.test(rec.type) ? ".webp" : ".jpg";
    const slug = (st.m.msp || "msp").replace(/[^\w-]+/g, "-");
    fd.append("q9_feuille[]", rec.blob, "emargement-" + (s ? "S" + s.num : rec.sid) + "-" + slug + ext);
    try { await fetch(JOTFORM_EMARG.submit, { method: "POST", body: fd, mode: "no-cors" }); rec.sent = new Date().toISOString(); await emargPut(rec); return true; }
    catch (e) { return false; }
  }
  async function emargUpload(sid, fileList) {
    const files = Array.from(fileList || []); let ok = 0;
    for (const f0 of files) {
      if (!/^image\/|application\/pdf/.test(f0.type)) { toast("Format non accepté : " + f0.name); continue; }
      const f = await compressImage(f0);
      if (f.size > 9.5 * 1024 * 1024) { toast("Fichier trop lourd (max 10 Mo) : " + f0.name); continue; }
      const rec = { id: st.id + ":" + sid + ":" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dossier: st.id, sid, name: f.name || f0.name, type: f.type, size: f.size, date: new Date().toISOString(), blob: f };
      await emargPut(rec);
      if (await emargSend(rec)) ok++; else toast("Envoi impossible pour " + rec.name + " — réessayez avec « Renvoyer »");
    }
    if (ok) toast(ok + " feuille(s) d'émargement transmise(s) à la FEMAS");
    refreshEmarg(sid);
  }

  /* ---------------- FICHE DE PRÉPARATION POUR L'ÉQUIPE ---------------- */
  function equipeLink(sid) {
    const u = new URL("equipe.html", location.href); u.search = "";
    const q = u.searchParams; q.set("s", sid); q.set("d", st.id);
    if (st.m.msp) q.set("msp", st.m.msp); if (st.m.commune) q.set("c", st.m.commune);
    if (st.m.dates && st.m.dates[sid]) q.set("date", st.m.dates[sid]);
    if ((sid === "s1" || sid === "s2") && st.diag && st.diag.top5) q.set("k", JSON.stringify({ c: st.diag.commune || "", h: st.diag.hab || "", t: st.diag.top5.slice(0, 5), r: (st.diag.retenir || "").slice(0, 600) }));
    if (sid === "s3") { const ax = ["s2_axe1", "s2_axe2", "s2_axe3"].map((k) => st.f[k]).filter(filled); if (ax.length) q.set("axes", ax.join("|")); }
    return u.toString();
  }
  function equipeCard(s) {
    if (typeof EQUIPE === "undefined" || !EQUIPE[s.id]) return "";
    const url = equipeLink(s.id), imp = (st.eq || {})[s.id];
    const date = st.m.dates && st.m.dates[s.id] ? " du " + new Date(st.m.dates[s.id] + "T12:00").toLocaleDateString("fr-FR") : "";
    const body = "Bonjour,\n\nAfin de préparer notre prochaine séance d'accompagnement" + date + " (" + s.long + "), nous vous proposons de remplir en équipe cette fiche en ligne :\n" + url + "\n\nRemplissez ce que vous pouvez, même partiellement : ce qui manque sera travaillé ensemble en séance. Vos réponses sont enregistrées au fur et à mesure ; cliquez sur « Envoyer à la FEMAS » une fois terminé.\n\nMerci et à bientôt,\n" + (st.m.porteuse || "") + "\nFEMAS Hauts-de-France";
    return `<div class="card" style="margin-bottom:16px;border:2px solid var(--c,var(--bleu))">
      <div class="row" style="justify-content:space-between;align-items:flex-start"><div><div class="eyebrow">À envoyer à l'équipe avant la séance</div><h3 style="margin:.2em 0">Fiche de préparation en ligne</h3>
      <p class="muted" style="margin:0;font-size:13.5px">L'équipe répond en amont à des questions simples. Ses réponses pré-remplissent la trame : ce qui manque sera travaillé en séance.</p></div>
      ${imp ? `<span class="pill A">✓ Réponses importées le ${new Date(imp).toLocaleDateString("fr-FR")}</span>` : ""}</div>
      <div class="row" style="margin-top:12px">
        <button class="btn sm" data-copy-eq="${esc(url)}">📋 Copier le lien</button>
        <a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener">👁 Voir la fiche</a>
        <a class="btn sm ghost" href="mailto:${esc(st.m.email || "")}?subject=${encodeURIComponent("Préparation de la " + s.long.split(" — ")[0].toLowerCase() + " — projet de santé " + (st.m.msp || ""))}&body=${encodeURIComponent(body)}">✉ Préparer l'e-mail</a>
        <label class="btn sm vert" style="cursor:pointer">⬇ Importer les réponses de l'équipe (.json)<input type="file" accept=".json,application/json" data-eq-import="${s.id}" style="display:none"></label>
      </div>
      <p class="muted" style="font-size:12.5px;margin:8px 0 0">Les réponses arrivent dans Jotform (formulaire « Préparation des séances — équipes MSP »). Téléchargez le fichier .json joint à la réponse, puis importez-le ici : seules les rubriques encore vides sont remplies.</p>
    </div>`;
  }
  function importEquipe(file, expectedSid) {
    const rd = new FileReader();
    rd.onload = () => {
      let d; try { d = JSON.parse(rd.result); } catch (e) { return toast("Fichier illisible"); }
      if (d.type !== "tremplin-equipe") return toast("Ce fichier n'est pas une fiche de préparation d'équipe");
      applyEquipe(d, expectedSid);
    };
    rd.readAsText(file);
  }
  /* Range les réponses d'une fiche équipe (fichier importé ou JSON collé). Renvoie le nombre d'éléments, ou null si annulé. */
  function applyEquipe(d, expectedSid) {
      if (d.dossierId && d.dossierId !== st.id && !confirm("Ces réponses viennent de « " + (d.msp || "?") + " », un autre dossier que celui ouvert (« " + (st.m.msp || "MSP sans nom") + " »). Les importer quand même ?")) return null;
      if (expectedSid && d.seance && d.seance !== expectedSid && !confirm("Ces réponses concernent la " + (SEQ[d.seance] ? SEQ[d.seance].long : d.seance) + ". Les importer quand même ?")) return null;
      let n = 0;
      Object.entries(d.f || {}).forEach(([k, v]) => { if (filled(v) && !filled(st.f[k])) { st.f[k] = v; n++; } });
      (d.fiches || []).forEach((fi) => {
        let ex = filled(fi.axe) ? st.fiches.find((x) => (x.axe || "").trim().toLowerCase() === fi.axe.trim().toLowerCase()) : null;
        if (!ex) ex = st.fiches.find((x) => !Object.values(x).some(filled));
        if (!ex) { ex = {}; st.fiches.push(ex); }
        Object.entries(fi).forEach(([k, v]) => { if (filled(v) && !filled(ex[k])) { ex[k] = v; n++; } });
      });
      (d.pros || []).forEach((p) => {
        if (!filled(p.nom)) return;
        const ex = st.pros.find((x) => proNom(x).trim().toLowerCase() === proNom(p).trim().toLowerCase());
        if (ex) PRO_CHAMPS.forEach(([k]) => { if (filled(p[k]) && !filled(ex[k])) { ex[k] = p[k]; n++; } });
        else { st.pros.push(Object.fromEntries(PRO_CHAMPS.map(([k]) => [k, p[k] || ""]))); n++; }
      });
      if (!filled(st.m.msp) && filled(d.msp)) st.m.msp = d.msp;
      if (!filled(st.m.commune) && filled(d.commune)) st.m.commune = d.commune;
      if (d.seance) { st.eq = st.eq || {}; st.eq[d.seance] = new Date().toISOString(); }
      save(true); rerender(true);
      toast(n + " réponse(s) de l'équipe importée(s)" + (d.expediteur ? " (" + d.expediteur + ")" : ""));
      return n;
  }
  /* ---------------- EXPORTS ---------------- */
  function downloadDoc(name, body) {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${esc(name)}</title>
    <!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
    <style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.4}h1{color:#2150b5;font-size:18pt;border-bottom:2px solid #2150b5;padding-bottom:4pt;margin-top:18pt}h2{color:#e61a7c;font-size:14pt;margin-top:14pt}h3{color:#23273a;font-size:12pt;margin-top:10pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #9aa3bd;padding:5pt;vertical-align:top;font-size:10.5pt}th{background:#eef1f8}</style></head><body>${body}</body></html>`;
    const blob = new Blob(["﻿", html], { type: "application/msword" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name.replace(/[\\/:*?"<>|]/g, "-") + ".doc"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function downloadJSON(name, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name + ".json"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function releveHTML(sid) {
    const s = SEQ[sid], r = relev(sid);
    return `<h1>Relevé de décisions</h1><h2>${esc(s.long)} — MSP ${esc(st.m.msp || "")}</h2>
      <table><tr><td><b>Date</b></td><td>${esc(fmtDate(r.date || st.m.dates[sid]))}</td></tr><tr><td><b>Animateur</b></td><td>${esc(r.animateur || "")}</td></tr><tr><td><b>Présents</b></td><td>${nl2br(r.presents || "")}</td></tr><tr><td><b>Excusés</b></td><td>${nl2br(r.excuses || "")}</td></tr></table>
      <h3>Décisions prises</h3><ul>${(r.decisions || "").split("\n").filter((x) => x.trim()).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
      <h3>Actions à mener</h3><table><tr><th>Priorité</th><th>Quoi</th><th>Qui</th><th>Pour quand</th></tr>${(r.actions || []).map((a) => `<tr><td>${esc(a.prio || 1)}</td><td>${esc(a.quoi)}</td><td>${esc(a.qui)}</td><td>${esc(a.quand)}</td></tr>`).join("")}</table>
      <h3>Points en suspens</h3><p>${nl2br(r.suspens || "")}</p><p><b>Prochaine séance :</b> ${esc(fmtDate(r.prochaine || nextDate(sid)))}</p>`;
  }
  async function copyRich(html, text) {
    try {
      if (window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]); }
      else await navigator.clipboard.writeText(text);
      toast("Copié dans le presse-papiers");
    } catch (e) { toast("Copie impossible — utilisez l'export Word"); }
  }

  /* ---------------- TIMER ---------------- */
  const timer = { sid: null, running: false, start: 0, acc: 0, iv: null };
  const elapsed = () => timer.acc + (timer.running ? Date.now() - timer.start : 0);
  const fmtClock = (ms) => { const t = Math.floor(ms / 1000); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };
  function tick() {
    const c = $("#clock"); if (!c || timer.sid !== currentSid()) return;
    const ms = elapsed(); c.textContent = fmtClock(ms);
    const min = ms / 60000; let cur = null;
    $$("#deroule tr[data-row]").forEach((tr) => { const a = +tr.dataset.a, b = +tr.dataset.b; tr.classList.toggle("now", min >= a && min < b); tr.classList.toggle("past", min >= b); if (min >= a && min < b) cur = tr; });
    const n = $("#clocknow");
    if (n) n.innerHTML = cur ? `<small>Séquence en cours · reste ${Math.max(0, Math.ceil(+cur.dataset.b - min))} min</small><b>${esc(cur.children[1].textContent)}</b>` : min >= 90 ? "<small>Séance terminée</small><b>Clôture !</b>" : `<small>Séquence en cours</small>${timer.running ? "" : "Chrono à l'arrêt"}`;
  }
  const currentSid = () => (location.hash || "").slice(1).split("/")[0];

  /* ---------------- ROUTER ---------------- */
  function render() {
    const [view, tab] = (location.hash || "#accueil").slice(1).split("/");
    let html;
    if (view === "dossier") html = viewDossier();
    else if (SEQ[view]) html = viewSeance(view, tab);
    else if (view === "projet") html = viewProjet();
    else if (view === "conformite") html = viewConformite();
    else if (view === "outils") html = viewOutils();
    else html = viewAccueil();
    $("#app").innerHTML = html;
    renderNav(); renderSaveBar();
    if (SEQ[view]) { tick(); refreshEmarg(view); }
    if (view === "projet" && tab === "docs") setTimeout(() => { const el = $("#docs"); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 110); }, 60);
  }
  function rerender(keepScroll) { const y = window.scrollY; render(); if (keepScroll) window.scrollTo(0, y); }
  function updateProgress() {
    renderFrise();
    SEANCES.forEach((s) => { const p = progress(s.id); const a = $("#prog-" + s.id), b = $("#progbar-" + s.id); if (a) a.textContent = p + " %"; if (b) b.style.width = p + "%"; });
  }
  function pendingImports() { return SEANCES.filter((s) => filled(st.f["_claudeResp_" + s.id])); }
  function pendingMsg() { const p = pendingImports(); return p.length ? "Réponse de Claude non importée : " + p.map((s) => s.id === "s0" ? "Préparation" : "Atelier " + s.num).join(", ") : ""; }
  let lastHash = location.hash;
  window.addEventListener("hashchange", () => {
    const prev = lastHash.replace("#", ""), sid = prev.split("/")[0];
    lastHash = location.hash;
    render(); window.scrollTo(0, 0);
    if (prev.endsWith("/claude") && filled(st.f["_claudeResp_" + sid])) toast("⚠ Réponse de Claude non importée : revenez sur « Avec Claude » et cliquez sur « Importer dans la trame »");
  });
  window.addEventListener("beforeunload", (e) => { if (pendingImports().length) { e.preventDefault(); e.returnValue = pendingMsg(); return e.returnValue; } });

  /* ---------------- ÉVÉNEMENTS ---------------- */
  const app = $("#app");
  app.addEventListener("input", (e) => {
    const t = e.target, d = t.dataset;
    if (d.k) { st.f[d.k] = t.value; const box = t.closest(".f"); if (box) box.classList.toggle("filled", filled(t.value)); if (d.k.startsWith("_transcript_")) { const pb = $("#promptbox"); if (pb) pb.textContent = buildPrompt(SEQ[d.k.replace("_transcript_", "")]); } }
    else if (d.m) { st.m[d.m] = t.value; if (d.m === "msp") renderNav(); if (d.m === "profil") return rerender(true); }
    else if (d.date) { st.m.dates[d.date] = t.value; }
    else if (d.r) { const [sid, prop] = d.r.split("."); relev(sid)[prop] = t.value; }
    else if (d.fiche) { const [i, k] = d.fiche.split("."); st.fiches[+i][k] = t.value; const box = t.closest(".f"); if (box) box.classList.toggle("filled", filled(t.value)); }
    else if (d.pro) { const [i, k] = d.pro.split("."); st.pros[+i][k] = t.value; }
    else if (d.act) { const [sid, i, k] = d.act.split("."); relev(sid).actions[+i][k] = t.value; }
    else if (d.docResp != null) { if (st.docs[+d.docResp]) st.docs[+d.docResp].resp = t.value; }
    else if (d.redacResp) { st.redacResp = st.redacResp || {}; st.redacResp[d.redacResp] = t.value; }
    else return;
    save(); updateProgress();
  });
  app.addEventListener("change", (e) => {
    const t = e.target, d = t.dataset;
    if (d.c) { st.c[d.c] = t.checked; t.closest("li").classList.toggle("done", t.checked); }
    else if (d.q) { st.m.q[d.q] = t.value; save(); return rerender(true); }
    else if (d.proSign != null) { st.pros[+d.proSign].signe = t.checked; }
    else if (d.actDone) { const [sid, i] = d.actDone.split("."); relev(sid).actions[+i].fait = t.checked; }
    else if (d.conf) { st.conf[d.conf] = t.checked; save(); return rerender(true); }
    else if (t.id === "importFile") { const fs = [...t.files]; t.value = ""; if (fs.length === 1) return importFile(fs[0]); return importMany(fs).then(showSyncGuide); }
    else if (d.diagImport) { const f = t.files[0]; t.value = ""; if (f) importDiag(f); return; }
    else if (d.docImport) { const f = t.files[0]; t.value = ""; if (f) importDoc(f); return; }
    else if (d.docOver != null) { return; }
    else if (d.eqImport) { if (t.files[0]) importEquipe(t.files[0], d.eqImport); t.value = ""; return; }
    else if (d.emargUpload) { emargUpload(d.emargUpload, t.files).then(() => { t.value = ""; }); return; }
    else if (d.m || d.date || d.r || d.act) { save(); if (d.m === "statut") rerender(true); return; }
    else return;
    save(); updateProgress(); renderNav();
  });
  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab],[data-tool],[data-add-fiche],[data-del-fiche],[data-add-pro],[data-del-pro],[data-add-act],[data-del-act],[data-timer],[data-timer-reset],[data-copy-prompt],[data-import-claude],[data-export-note],[data-copy-note],[data-export-releve],[data-export-projet],[data-export-conf],[data-export-json],[data-del-dossier],[data-dup],[data-open],[data-send],[data-emarg-del],[data-emarg-resend],[data-copy-eq],[data-qr-emarg],[data-save-sp],[data-sync-open]");
    if (!b) return;
    const d = b.dataset;
    if (d.tab) { location.hash = d.tab; return; }
    if (d.open) { switchTo(d.open); return; }
    if (d.send != null) { sendFemas(); return; }
    if (d.saveSp != null) return saveSp();
    if (d.syncOpen != null) return showSyncGuide();
  });
  function saveSp() {
    const u = spUrl();
    if (!u) { toast("Renseignez d'abord le lien du dossier SharePoint dans l'onglet Dossier"); location.hash = "dossier"; return; }
    if (pendingImports().length && !confirm(pendingMsg() + ".\n\nCliquez sur « Annuler » pour aller l'importer d'abord, ou sur « OK » pour enregistrer quand même.")) { const p = pendingImports()[0]; location.hash = p.id + "/claude"; return; }
    const fname = "projet-sante-" + fileSlug();
    downloadJSON(fname, { version: 1, dossiers: { [st.id]: st } });
    showSpGuide(u, fname + ".json");
  }
  function showSpGuide(u, fname) {
    const old = $("#spOverlay"); if (old) old.remove();
    const ov = document.createElement("div");
    ov.id = "spOverlay";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,20,40,.7);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px";
    ov.innerHTML = `<div class="spg">
      <div class="spg-k">Enregistrer dans SharePoint</div>
      <h2>Plus que 3 étapes pour sauvegarder <span>${esc(st.m.msp || "la MSP")}</span></h2>
      <ol>
        <li class="done"><b>Le fichier de sauvegarde vient d'être téléchargé ✓</b><br>Il s'appelle <code>${esc(fname)}</code> et se trouve dans vos <b>Téléchargements</b>. <span class="muted">(Si un numéro a été ajouté, par exemple « (1) », retirez-le en renommant le fichier.)</span></li>
        <li><b>Ouvrez le dossier SharePoint de la MSP</b><br><button class="btn rose" data-sp-open>📁 Ouvrir le dossier SharePoint</button></li>
        <li><b>Faites glisser le fichier dans le sous-dossier « 00 - Données outil »</b><br>Si SharePoint indique qu'un fichier du même nom existe déjà, choisissez <b>« Remplacer »</b>.</li>
      </ol>
      <p class="spg-tip">💡 Pour reprendre le travail sur un autre ordinateur : téléchargez ce fichier depuis SharePoint, puis dans l'outil, page <b>Outils</b> → <b>Importer</b>.</p>
      <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="btn ghost" data-sp-again>⬇ Retélécharger le fichier</button><button class="btn vert" data-sp-close>J'ai déposé le fichier ✓</button></div>
    </div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click", (e) => {
      if (e.target.closest("[data-sp-open]")) { const w = window.open(u, "_blank"); if (w) w.opener = null; else toast("Autorisez les fenêtres pour ce site, puis réessayez"); return; }
      if (e.target.closest("[data-sp-again]")) { downloadJSON(fname.replace(/\.json$/, ""), { version: 1, dossiers: { [st.id]: st } }); return; }
      if (e.target === ov || e.target.closest("[data-sp-close]")) { ov.remove(); if (e.target.closest("[data-sp-close]")) { st.exported = new Date().toISOString(); save(true, true); rerender(true); toast("Merci ! Le dossier est sauvegardé dans SharePoint"); } }
    });
  }
  $("#savebar").addEventListener("click", (e) => {
    const b = e.target.closest("[data-save-sp],[data-goimport]"); if (!b) return;
    if (b.dataset.goimport) { location.hash = b.dataset.goimport + "/claude"; setTimeout(() => { const t = $("#claudeResp"); if (t) { t.scrollIntoView({ block: "center" }); t.focus(); } }, 50); return; }
    saveSp();
  });
  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab],[data-tool],[data-add-fiche],[data-del-fiche],[data-add-pro],[data-del-pro],[data-add-act],[data-del-act],[data-timer],[data-timer-reset],[data-copy-prompt],[data-import-claude],[data-export-note],[data-copy-note],[data-export-releve],[data-export-projet],[data-export-conf],[data-export-json],[data-del-dossier],[data-dup],[data-open],[data-send],[data-emarg-del],[data-emarg-resend],[data-copy-eq],[data-qr-emarg],[data-save-sp],[data-import-move]");
    if (!b) return;
    const d = b.dataset;
    if (d.qrEmarg) { showQrEmarg(d.qrEmarg); return; }
    if (d.copyEq) { navigator.clipboard.writeText(d.copyEq).then(() => toast("Lien copié : collez-le dans votre message à l'équipe"), () => toast("Copie impossible")); return; }
    if (d.emargResend) { b.disabled = true; emargGet(d.emargResend).then((rec) => rec && emargSend(rec)).then((ok) => { toast(ok ? "Feuille transmise à la FEMAS" : "Envoi impossible, vérifiez la connexion"); refreshEmarg(d.emargSid); }); return; }
    if (d.emargDel) { if (confirm("Retirer cette feuille de l'outil ? (La copie déjà transmise à la FEMAS est conservée.)")) emargDel(d.emargDel).then(() => refreshEmarg(d.emargSid)); return; }
    if (d.tool) { const [sid, id] = d.tool.split(":"); const a = st.o[sid] = st.o[sid] || []; const i = a.indexOf(id); i >= 0 ? a.splice(i, 1) : a.push(id); save(); return rerender(true); }
    if (d.addFiche != null) { st.fiches.push({}); save(); return rerender(true); }
    if (d.delFiche != null) { if (confirm("Supprimer cette fiche-action ?")) { st.fiches.splice(+d.delFiche, 1); save(); rerender(true); } return; }
    if (d.addPro != null) { st.pros.push(Object.fromEntries(PRO_CHAMPS.map(([k]) => [k, ""]))); save(); return rerender(true); }
    if (d.delPro != null) { st.pros.splice(+d.delPro, 1); save(); return rerender(true); }
    if (d.addAct) { relev(d.addAct).actions.push({ prio: 1, quoi: "", qui: "", quand: "" }); save(); return rerender(true); }
    if (d.delAct) { const [sid, i] = d.delAct.split("."); relev(sid).actions.splice(+i, 1); save(); return rerender(true); }
    if (d.timer) {
      if (timer.sid !== d.timer) { timer.sid = d.timer; timer.acc = 0; timer.running = false; }
      if (!timer.running && timer.acc === 0 && !confirm("Avez-vous lancé l'enregistrement Upmeet et informé l'équipe que la séance est enregistrée ?\n\nOK : démarrer le chronomètre.\nAnnuler : ouvrir Upmeet d'abord.")) { window.open(UPMEET_URL, "_blank", "noopener"); return; }
      if (timer.running) { timer.acc += Date.now() - timer.start; timer.running = false; } else { timer.start = Date.now(); timer.running = true; }
      clearInterval(timer.iv); if (timer.running) timer.iv = setInterval(tick, 1000);
      b.textContent = timer.running ? "⏸ Pause" : "▶ Reprendre"; b.classList.toggle("vert", !timer.running); b.classList.toggle("ghost", timer.running); tick(); return;
    }
    if (d.timerReset) { clearInterval(timer.iv); timer.sid = d.timerReset; timer.acc = 0; timer.running = false; return rerender(true); }
    if (d.copyPrompt) { const txt = buildPrompt(SEQ[d.copyPrompt]); navigator.clipboard.writeText(txt).then(() => toast("Prompt copié — collez-le dans Claude"), () => toast("Copie impossible")); return; }
    if (d.importClaude) { importClaude(d.importClaude); return; }
    if (d.importMove) {
      const to = d.importMove, from = d.importFrom, raw = $("#claudeResp").value, over = $("#claudeOverwrite").checked;
      st.f["_claudeResp_" + to] = raw; delete st.f["_claudeResp_" + from]; save(true);
      location.hash = to + "/claude";
      setTimeout(() => { const t = $("#claudeResp"); if (!t) return; t.value = raw; const o = $("#claudeOverwrite"); if (o) o.checked = over; importClaude(to); const r = $("#importRes"); if (r) r.scrollIntoView({ block: "center" }); }, 150);
      return;
    }
    if (d.exportNote) { downloadDoc("Note inter-session atelier " + SEQ[d.exportNote].num + " - " + (st.m.msp || "MSP"), noteHTML(SEQ[d.exportNote])); return; }
    if (d.copyNote) { const box = $("#notebox"); copyRich(box.innerHTML, box.innerText); return; }
    if (d.exportReleve) { downloadDoc("Releve de decisions S" + SEQ[d.exportReleve].num + " - " + (st.m.msp || "MSP"), releveHTML(d.exportReleve)); return; }
    if (d.exportProjet != null) { exportProjetDocx(b); return; }
    if (d.exportConf != null) { downloadDoc("Grille conformite ARS - " + (st.m.msp || "MSP"), confWord()); return; }
    if (d.exportJson) { const slug = (st.m.msp || "msp").replace(/\s+/g, "-"); if (d.exportJson === "one") { st.exported = new Date().toISOString(); save(true, true); downloadJSON("projet-sante-" + fileSlug(), { version: 1, dossiers: { [st.id]: st } }); toast("Déposez ce fichier dans SharePoint sous le même nom (« Remplacer »)"); } else downloadJSON("projets-sante-toutes-MSP-" + new Date().toISOString().slice(0, 10), { version: 1, dossiers: store.dossiers }); return; }
    if (d.dup != null) { const c = JSON.parse(JSON.stringify(st)); c.id = "msp_" + Date.now().toString(36); c.m.msp = (c.m.msp || "MSP") + " (copie)"; store.dossiers[c.id] = c; switchTo(c.id); return; }
    if (d.delDossier != null) {
      if (!confirm("Supprimer définitivement le dossier « " + (st.m.msp || "MSP sans nom") + " » ? Pensez à l'exporter avant.")) return;
      delete store.dossiers[st.id];
      if (!Object.keys(store.dossiers).length) { const n = blankDossier(""); store.dossiers[n.id] = n; }
      switchTo(Object.keys(store.dossiers)[0]); return;
    }
  });
  function confWord() {
    return `<h1>Grille de conformité ARS</h1><h2>MSP ${esc(st.m.msp || "")}</h2>${CONF.map(([t, items]) => `<h3>${esc(t)}</h3><table><tr><th>Élément attendu</th><th>Présent</th><th>Conforme</th></tr>${items.map(([l, fn]) => `<tr><td>${esc(l)}</td><td>${fn() ? "☑" : "☐ à compléter"}</td><td>${fn() && st.conf[l] ? "☑" : "☐"}</td></tr>`).join("")}</table>`).join("")}<p><b>Date de transmission visée :</b> ${esc(fmtDate(st.f.s5_date_ars))} — <b>Vérifié par :</b> ${esc(st.f._verif || "")}</p>`;
  }
  function importFile(file) {
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const data = JSON.parse(rd.result);
        if (data.type === "tremplin-equipe") return importEquipe(file, null);
        const ds = data.dossiers || (data.m ? { [data.id || "msp_" + Date.now().toString(36)]: data } : null);
        if (!ds) throw new Error();
        const conflicts = Object.values(ds).filter((d) => d.id && store.dossiers[d.id] && (store.dossiers[d.id].updated || "") > (d.updated || ""));
        if (conflicts.length && !confirm("Attention : la version de ce navigateur est plus récente que le fichier importé pour :\n\n" + conflicts.map((d) => "• " + (d.m.msp || "MSP sans nom") + " — ici : " + fmtStamp(store.dossiers[d.id].updated) + " / fichier : " + fmtStamp(d.updated)).join("\n") + "\n\nImporter quand même et remplacer la version de ce navigateur ?")) return toast("Import annulé");
        let last; Object.values(ds).forEach((d) => { if (!d.id) d.id = "msp_" + Math.random().toString(36).slice(2); ["f", "c", "o", "r", "conf"].forEach((k) => d[k] = d[k] || {}); d.fiches = d.fiches || []; d.pros = d.pros || []; d.docs = d.docs || []; d.m.q = d.m.q || {}; d.m.dates = d.m.dates || {}; if (d.updated) d.exported = d.updated; store.dossiers[d.id] = d; last = d.id; });
        switchTo(last); toast(Object.keys(ds).length + " dossier(s) importé(s)");
      } catch (e) { toast("Fichier non reconnu"); }
    };
    rd.readAsText(file);
  }
  /* ---------------- MISE À JOUR DEPUIS SHAREPOINT ---------------- */
  function normDossier(d) { if (!d.id) d.id = "msp_" + Math.random().toString(36).slice(2); ["f", "c", "o", "r", "conf"].forEach((k) => d[k] = d[k] || {}); d.fiches = d.fiches || []; d.pros = d.pros || []; d.m = d.m || {}; d.m.q = d.m.q || {}; d.m.dates = d.m.dates || {}; return d; }
  function readJSON(file) { return new Promise((ok) => { const rd = new FileReader(); rd.onload = () => { try { ok(JSON.parse(rd.result)); } catch (e) { ok(null); } }; rd.onerror = () => ok(null); rd.readAsText(file); }); }
  const syncPending = {};
  async function importMany(files) {
    const res = [];
    for (const f of files) {
      const data = await readJSON(f);
      const ds = data && data.type !== "tremplin-equipe" && (data.dossiers || (data.m ? { [data.id || "x"]: data } : null));
      if (!ds) { res.push({ nom: f.name, st: "err" }); continue; }
      Object.values(ds).forEach((d) => {
        normDossier(d);
        const cur = store.dossiers[d.id], nom = d.m.msp || "MSP sans nom";
        if (cur && (cur.updated || "") > (d.updated || "")) { syncPending[d.id] = d; res.push({ id: d.id, nom, st: "newer", here: cur.updated, file: d.updated }); return; }
        if (cur && (cur.updated || "") === (d.updated || "")) { res.push({ id: d.id, nom, st: "same", file: d.updated }); return; }
        if (d.updated) d.exported = d.updated;
        store.dossiers[d.id] = d; res.push({ id: d.id, nom, st: cur ? "upd" : "new", file: d.updated });
      });
    }
    if (!store.dossiers[store.current]) store.current = Object.keys(store.dossiers)[0];
    st = store.dossiers[store.current]; save(true, true); rerender(true);
    return res;
  }
  function syncRows(res) {
    const lab = { upd: ["✓", "mise à jour", "ok"], new: ["✓", "ajoutée", "ok"], same: ["=", "déjà à jour", "same"], newer: ["⚠", "non remplacée : la version de cet ordinateur est plus récente", "warn"], err: ["✕", "fichier non reconnu", "err"] };
    return res.map((r) => { const [i, l, c] = lab[r.st]; return `<li class="${c}"><b>${i} ${esc(r.nom)}</b> : ${l}${r.st === "newer" ? ` <span class="muted">(ici : ${esc(fmtStamp(r.here))} · fichier : ${esc(fmtStamp(r.file))})</span> <button class="btn sm ghost" data-sync-force="${esc(r.id)}">Remplacer quand même</button>` : r.st !== "err" ? ` <span class="muted">(version du ${esc(fmtStamp(r.file))})</span>` : ""}</li>`; }).join("");
  }
  function showSyncGuide(res) {
    const old = $("#spOverlay"); if (old) old.remove();
    const list = Object.values(store.dossiers).filter((d) => d.m && d.m.msp).sort((a, b) => (a.m.msp || "").localeCompare(b.m.msp || ""));
    const rows = list.map((d) => `<li><span><b>${esc(d.m.msp)}</b><small>Sur cet ordinateur : ${esc(fmtStamp(d.updated))}</small></span>${spUrl(d) ? `<a class="btn sm rose" href="${esc(spUrl(d))}" target="_blank" rel="noopener">📁 Ouvrir son dossier</a>` : `<small class="muted">pas de lien SharePoint</small>`}</li>`).join("");
    const ov = document.createElement("div");
    ov.id = "spOverlay";
    ov.style.cssText = "position:fixed;inset:0;background:rgba(15,20,40,.7);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px";
    ov.innerHTML = `<div class="spg">
      <div class="spg-k">Mettre à jour depuis SharePoint</div>
      <h2>Récupérer le travail de vos collègues</h2>
      <ol>
        <li><b>Ouvrez le dossier SharePoint de la MSP</b>, puis le sous-dossier <b>« 00 - Données outil »</b>.${rows ? `<ul class="sync-list">${rows}</ul>` : ""}<span class="muted">Une MSP n'est pas dans la liste ? Passez par le site SharePoint TREMPLIN.</span></li>
        <li><b>Téléchargez le fichier .json</b><br>Cliquez sur les <b>⋯</b> à côté de « projet-sante-….json », puis sur <b>Télécharger</b>. Faites-le pour chaque MSP à mettre à jour.</li>
        <li><b>Choisissez le ou les fichiers téléchargés</b><br>Ils sont dans vos Téléchargements. Vous pouvez en sélectionner plusieurs d'un coup.<br><label class="btn vert" style="margin-top:8px;cursor:pointer">📂 Choisir les fichiers .json<input type="file" accept=".json,application/json" multiple data-sync-file hidden></label></li>
      </ol>
      <div class="sync-res" ${res ? "" : "hidden"}><h3>Résultat</h3><ul>${res ? syncRows(res) : ""}</ul></div>
      <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="btn ghost" data-sync-dash>📊 Voir le tableau de bord</button><button class="btn" data-sync-close>Fermer</button></div>
    </div>`;
    document.body.appendChild(ov);
    const resBox = ov.querySelector(".sync-res");
    ov.addEventListener("change", async (e) => {
      if (!e.target.matches("[data-sync-file]")) return;
      const fs = [...e.target.files]; e.target.value = ""; if (!fs.length) return;
      const r = await importMany(fs);
      resBox.hidden = false; resBox.querySelector("ul").innerHTML = syncRows(r);
      const n = r.filter((x) => x.st === "upd" || x.st === "new").length;
      toast(n ? n + " MSP mise(s) à jour" : "Aucune MSP modifiée");
    });
    ov.addEventListener("click", (e) => {
      const f = e.target.closest("[data-sync-force]");
      if (f) { const d = syncPending[f.dataset.syncForce]; if (d) { if (d.updated) d.exported = d.updated; store.dossiers[d.id] = d; delete syncPending[d.id]; if (store.current === d.id) st = d; save(true, true); rerender(true); const li = f.closest("li"); li.className = "ok"; li.innerHTML = `<b>✓ ${esc(d.m.msp || "MSP")}</b> : remplacée par la version de SharePoint`; } return; }
      if (e.target.closest("[data-sync-dash]")) { ov.remove(); location.hash = "dossier"; setTimeout(() => { const t = document.querySelector(".dash"); if (t) t.scrollIntoView({ block: "center" }); }, 80); return; }
      if (e.target === ov || e.target.closest("[data-sync-close]")) ov.remove();
    });
  }
  function switchTo(id) { store.current = id; st = store.dossiers[id]; save(true, true); rerender(); }

  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-redac-copy],[data-redac-integrer],[data-redac-restore]"); if (!b) return;
    const d = b.dataset;
    if (d.redacCopy) { const c = REDAC.find((x) => x.id === d.redacCopy); navigator.clipboard.writeText(redacPrompt(c)).then(() => toast("Prompt copié — collez-le dans Claude"), () => toast("Copie impossible")); return; }
    if (d.redacIntegrer) { redacIntegrer(d.redacIntegrer); return; }
    if (d.redacRestore) { redacRestore(d.redacRestore); return; }
  });
  /* Documents de l'équipe : choix du type, copie du prompt, intégration, glisser-déposer */
  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-doc-type],[data-doc-copy],[data-doc-integrer],[data-doc-del]"); if (!b) return;
    const d = b.dataset;
    if (d.docType) { docType = d.docType; return rerender(true); }
    if (d.docCopy != null) { const doc = st.docs[+d.docCopy]; navigator.clipboard.writeText(docPrompt(doc)).then(() => toast("Prompt copié — collez-le dans Claude"), () => toast("Copie impossible")); return; }
    if (d.docIntegrer != null) { docIntegrer(+d.docIntegrer); return; }
    if (d.docDel != null) { if (confirm("Retirer ce document de l'outil ? Ce qui a déjà été intégré dans la trame est conservé.")) { st.docs.splice(+d.docDel, 1); save(true); rerender(true); } return; }
  });
  app.addEventListener("dragover", (e) => { const z = e.target.closest("[data-dropzone]"); if (!z) return; e.preventDefault(); z.classList.add("over"); });
  app.addEventListener("dragleave", (e) => { const z = e.target.closest("[data-dropzone]"); if (z) z.classList.remove("over"); });
  app.addEventListener("drop", (e) => { const z = e.target.closest("[data-dropzone]"); if (!z) return; e.preventDefault(); z.classList.remove("over"); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) importDoc(f); });
  $("#dossierSel").addEventListener("change", (e) => switchTo(e.target.value));
  $("#syncSp").addEventListener("click", () => showSyncGuide());
  $("#newDossier").addEventListener("click", () => {
    const nom = prompt("Nom de la nouvelle MSP accompagnée :"); if (nom == null) return;
    const d = blankDossier(nom.trim()); store.dossiers[d.id] = d; switchTo(d.id); location.hash = "dossier";
  });

  render();
})();
