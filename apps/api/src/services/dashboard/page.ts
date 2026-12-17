/**
 * Página do painel (/painel). HTML estático: os dados vêm de /api/painel e são montados com
 * textContent — títulos e links vêm de sites de terceiros, então nada entra como HTML.
 */
export const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Painel · Geek Promos</title>
<style>
  :root {
    --bg: #f6f7f9; --card: #ffffff; --text: #16181d; --muted: #667085; --line: #e4e7ec;
    --ok: #12805c; --ok-bg: #e6f4ee; --warn: #b54708; --warn-bg: #fef0e1; --bad: #c0362c; --bad-bg: #fdecea;
    --accent: #3b5bdb; --tg: #229ed9; --x: #16181d;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0f1115; --card: #171a21; --text: #e8eaf0; --muted: #98a2b3; --line: #262b36;
      --ok: #4ade80; --ok-bg: #12291d; --warn: #fbbf24; --warn-bg: #2d2410; --bad: #f87171; --bad-bg: #321515;
      --accent: #8da2fb; --x: #e8eaf0;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: var(--bg); color: var(--text); }
  main { max-width: 1180px; margin: 0 auto; padding: 24px 20px 48px; }
  header { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: center; justify-content: space-between; margin-bottom: 24px; }
  h1 { font-size: 20px; margin: 0; }
  h2 { font-size: 15px; margin: 32px 0 12px; display: flex; align-items: baseline; gap: 8px; }
  h2 small { color: var(--muted); font-weight: 400; font-size: 13px; }
  .status { display: flex; flex-wrap: wrap; gap: 8px; }
  .pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; background: var(--card); border: 1px solid var(--line); font-size: 13px; color: var(--muted); }
  .pill b { color: var(--text); font-weight: 600; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); }
  .dot.warn { background: var(--warn); } .dot.bad { background: var(--bad); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px; cursor: pointer; transition: border-color .15s; }
  .card:hover { border-color: var(--accent); }
  .card.selected { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
  .card.off { opacity: .55; }
  .card-top { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .net { font-size: 11px; font-weight: 700; padding: 2px 6px; border-radius: 4px; color: #fff; background: var(--tg); letter-spacing: .02em; }
  .net.X { background: var(--x); color: var(--bg); }
  .card-name { font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta { color: var(--muted); font-size: 12px; }
  .bar { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; margin: 10px 0 6px; }
  .bar span { display: block; height: 100%; background: var(--ok); }
  .bar span.full { background: var(--warn); }
  .card-foot { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--muted); }
  .tag { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: var(--warn-bg); color: var(--warn); font-weight: 600; }
  .tag.bad { background: var(--bad-bg); color: var(--bad); }
  .filter { display: inline-flex; gap: 6px; align-items: center; font-size: 13px; color: var(--muted); }
  .filter button { font: inherit; border: 1px solid var(--line); background: var(--card); color: var(--text); padding: 2px 10px; border-radius: 999px; cursor: pointer; }
  .list { background: var(--card); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .row { display: grid; grid-template-columns: 56px 1fr auto; gap: 12px; align-items: center; padding: 10px 14px; border-top: 1px solid var(--line); }
  .row:first-child { border-top: 0; }
  .thumb { width: 56px; height: 56px; border-radius: 8px; object-fit: contain; background: #fff; border: 1px solid var(--line); }
  .thumb.empty { display: grid; place-items: center; color: var(--muted); font-size: 20px; }
  .title { font-weight: 500; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .title a { color: inherit; text-decoration: none; } .title a:hover { text-decoration: underline; }
  .line2 { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 2px; font-size: 12px; color: var(--muted); }
  .price { color: var(--text); font-weight: 600; } .old { text-decoration: line-through; }
  .off-pct { color: var(--ok); font-weight: 600; }
  .when { text-align: right; font-size: 12px; color: var(--muted); white-space: nowrap; }
  .when b { display: block; color: var(--text); font-weight: 500; }
  .fail { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; padding: 10px 14px; border-top: 1px solid var(--line); }
  .fail:first-child { border-top: 0; }
  .fail .err { color: var(--bad); font-size: 13px; grid-column: 1 / -1; }
  .pager { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; margin-top: 12px; font-size: 13px; color: var(--muted); }
  .pager button { font: inherit; border: 1px solid var(--line); background: var(--card); color: var(--text); padding: 4px 12px; border-radius: 8px; cursor: pointer; }
  .pager button:disabled { opacity: .4; cursor: default; }
  .empty-state { padding: 28px; text-align: center; color: var(--muted); }
  footer { margin-top: 32px; color: var(--muted); font-size: 12px; text-align: center; }
  @media (max-width: 560px) { .row { grid-template-columns: 44px 1fr; } .thumb { width: 44px; height: 44px; } .when { grid-column: 2; text-align: left; } .when b { display: inline; margin-right: 6px; } }
</style>
</head>
<body>
<main>
  <header>
    <h1>📡 Painel do bot</h1>
    <div class="status" id="status"></div>
  </header>

  <h2>Canais <small>envios nas últimas 24h · clique para filtrar</small></h2>
  <div class="grid" id="channels"></div>

  <h2>Enviados <small id="sends-label"></small> <span class="filter" id="filter"></span></h2>
  <div class="list" id="sends"></div>
  <div class="pager" id="pager"></div>

  <h2>Falhas <small>erros de envio (rede recusou, bot sem admin…)</small></h2>
  <div class="list" id="failures"></div>

  <footer id="footer"></footer>
</main>
<script>
  const params = new URLSearchParams(location.search);
  const state = { channelId: params.get("canal") || "", page: Math.max(1, parseInt(params.get("pagina"), 10) || 1), data: null };
  const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const STORES = { AMAZON: "Amazon", MERCADO_LIVRE: "Mercado Livre", SHOPEE: "Shopee", ALIEXPRESS: "AliExpress" };

  function el(tag, props, children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "text") node.textContent = value;
      else if (key === "class") node.className = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value);
    }
    for (const child of [].concat(children || [])) if (child) node.append(child);
    return node;
  }

  function ago(iso) {
    if (!iso) return "nunca";
    const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return "agora";
    if (minutes < 60) return "há " + minutes + " min";
    const hours = Math.round(minutes / 60);
    if (hours < 24) return "há " + hours + " h";
    return "há " + Math.round(hours / 24) + " d";
  }
  const clock = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const netLabel = (platform) => (platform === "TELEGRAM" ? "TG" : platform === "WHATSAPP" ? "WA" : platform);

  function pill(dotClass, label, value) {
    return el("span", { class: "pill" }, [dotClass ? el("span", { class: "dot " + dotClass }) : null, label + " ", el("b", { text: value })]);
  }

  function renderStatus(data) {
    const box = document.getElementById("status");
    const run = data.lastRun;
    const stale = !run || Date.now() - new Date(run.startedAt).getTime() > 40 * 60000;
    const items = [
      data.running ? pill("", "Bot:", "rodando agora") : pill(stale ? "warn" : "", "Bot:", stale ? "sem rodada recente" : "ligado"),
    ];
    if (run) {
      items.push(pill(null, "Última rodada:", ago(run.startedAt) + (run.finishedAt ? " · " + run.offers + " ofertas, " + run.sent + " envios" : " · em andamento")));
    }
    if (!data.running) items.push(pill(null, "Próxima:", new Date(data.nextRunAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })));
    box.replaceChildren(...items);
  }

  function renderChannels(data) {
    const cards = data.channels.map((channel) => {
      const limit = channel.dailyLimit;
      const full = limit !== null && channel.sentLast24h >= limit;
      const pct = limit ? Math.min(100, (channel.sentLast24h / limit) * 100) : Math.min(100, channel.sentLast24h * 2);
      const rules = [channel.niches.join(", "), channel.minScore ? "nota ≥ " + channel.minScore : ""].filter(Boolean).join(" · ");
      return el("div", {
        class: "card" + (state.channelId === channel.id ? " selected" : "") + (channel.active ? "" : " off"),
        title: channel.target,
        onclick: () => select(state.channelId === channel.id ? "" : channel.id),
      }, [
        el("div", { class: "card-top" }, [
          el("span", { class: "net " + channel.platform, text: netLabel(channel.platform) }),
          el("span", { class: "card-name", text: channel.name }),
          !channel.active ? el("span", { class: "tag", text: "desligado" }) : full ? el("span", { class: "tag", text: "limite" }) : null,
        ]),
        el("div", { class: "meta", text: rules }),
        channel.queued !== null ? el("div", { class: "meta", text: "🕒 " + channel.queued + " na fila · próximo post às " + channel.nextSlot }) : null,
        el("div", { class: "bar" }, el("span", { class: full ? "full" : "", style: "width:" + pct + "%" })),
        el("div", { class: "card-foot" }, [
          el("span", { text: channel.sentLast24h + (limit ? " / " + limit : "") + " envios" }),
          channel.failuresLast24h ? el("span", { class: "tag bad", text: channel.failuresLast24h + " falha(s)" }) : el("span", { text: "último " + ago(channel.lastSentAt) }),
        ]),
      ]);
    });
    document.getElementById("channels").replaceChildren(...cards);
  }

  function renderSends(data) {
    const selected = data.channels.find((c) => c.id === state.channelId);
    document.getElementById("sends-label").textContent = selected ? "em " + selected.name : "em todos os canais";
    document.getElementById("filter").replaceChildren(selected ? el("button", { text: "✕ ver todos", onclick: () => select("") }) : "");

    const rows = data.sends.map((send) => {
      const thumb = send.imageUrl
        ? el("img", { class: "thumb", src: send.imageUrl, alt: "", loading: "lazy", referrerpolicy: "no-referrer" })
        : el("div", { class: "thumb empty", text: "🛒" });
      const hasOld = Number(send.originalPrice) > Number(send.price);
      return el("div", { class: "row" }, [
        thumb,
        el("div", {}, [
          el("div", { class: "title" }, el("a", { href: send.url, target: "_blank", rel: "noopener noreferrer", text: send.title })),
          el("div", { class: "line2" }, [
            el("span", {}, [el("span", { class: "price", text: BRL.format(Number(send.price)) }), hasOld ? " " : "", hasOld ? el("span", { class: "old", text: BRL.format(Number(send.originalPrice)) }) : ""]),
            send.discount > 0 ? el("span", { class: "off-pct", text: "-" + send.discount + "%" }) : null,
            el("span", { text: "nota " + send.score }),
            el("span", { text: STORES[send.store] || send.store }),
          ]),
        ]),
        el("div", { class: "when" }, [el("b", { text: send.channelName }), clock(send.sentAt)]),
      ]);
    });
    document.getElementById("sends").replaceChildren(...(rows.length ? rows : [el("div", { class: "empty-state", text: "Nada enviado ainda." })]));
    renderPager(data.sendsPage);
  }

  function renderPager(info) {
    const pager = document.getElementById("pager");
    if (info.pages <= 1) return pager.replaceChildren();
    const first = (info.page - 1) * info.pageSize + 1;
    const last = Math.min(info.page * info.pageSize, info.total);
    pager.replaceChildren(
      el("button", { text: "« primeira", disabled: info.page <= 1, onclick: () => goTo(1) }),
      el("button", { text: "‹ anterior", disabled: info.page <= 1, onclick: () => goTo(info.page - 1) }),
      el("span", { text: "Página " + info.page + " de " + info.pages + " · " + first + "–" + last + " de " + info.total }),
      el("button", { text: "próxima ›", disabled: info.page >= info.pages, onclick: () => goTo(info.page + 1) }),
      el("button", { text: "última »", disabled: info.page >= info.pages, onclick: () => goTo(info.pages) }),
    );
  }

  function renderFailures(data) {
    const rows = data.failures.map((failure) =>
      el("div", { class: "fail" }, [
        el("div", {}, [el("b", { text: failure.channelName }), failure.title ? el("span", { class: "meta", text: " · " + failure.title }) : null]),
        el("div", { class: "meta", text: clock(failure.createdAt) }),
        el("div", { class: "err", text: failure.error }),
      ]),
    );
    document.getElementById("failures").replaceChildren(...(rows.length ? rows : [el("div", { class: "empty-state", text: "✅ Nenhuma falha." })]));
  }

  function render() {
    const data = state.data;
    if (!data) return;
    renderStatus(data);
    renderChannels(data);
    renderSends(data);
    renderFailures(data);
    document.getElementById("footer").textContent = "Atualizado às " + new Date(data.now).toLocaleTimeString("pt-BR") + " · atualiza sozinho a cada minuto";
  }

  function syncUrl() {
    const url = new URL(location.href);
    if (state.channelId) url.searchParams.set("canal", state.channelId); else url.searchParams.delete("canal");
    if (state.page > 1) url.searchParams.set("pagina", String(state.page)); else url.searchParams.delete("pagina");
    history.replaceState(null, "", url);
  }

  function select(channelId) {
    state.channelId = channelId;
    state.page = 1;
    syncUrl();
    load();
  }

  async function goTo(page) {
    state.page = page;
    syncUrl();
    await load();
    document.getElementById("sends").scrollIntoView({ block: "start", behavior: "smooth" });
  }

  async function load() {
    try {
      const query = new URLSearchParams();
      if (state.channelId) query.set("canal", state.channelId);
      if (state.page > 1) query.set("pagina", String(state.page));
      const qs = query.toString();
      const response = await fetch("api/painel" + (qs ? "?" + qs : ""), { cache: "no-store" });
      if (!response.ok) throw new Error("HTTP " + response.status);
      state.data = await response.json();
      if (state.data.sendsPage.page !== state.page) {
        state.page = state.data.sendsPage.page;
        syncUrl();
      }
      render();
    } catch (error) {
      document.getElementById("status").replaceChildren(pill("bad", "Bot:", "sem resposta (" + error.message + ")"));
    }
  }

  load();
  setInterval(load, 60000);
</script>
</body>
</html>`;
