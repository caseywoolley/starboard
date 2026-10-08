const $ = (id) => document.getElementById(id);
const send = (type, extra = {}) => chrome.runtime.sendMessage({ type, ...extra });

const ago = (t) => {
  if (!t) return "never";
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : new Date(t).toLocaleString();
};

function render(res) {
  const st = res?.status;
  if (!st) return;
  $("disconnected").hidden = st.connected || !!st.pairing;
  $("pairing").hidden = st.connected || !st.pairing;
  $("connected").hidden = !st.connected;
  $("status-dot").className = `dot ${st.connected ? "on" : st.pairing ? "wait" : ""}`;
  if (st.pairing) $("user-code").textContent = st.pairing.userCode;
  if (st.connected) {
    $("device-name").textContent = st.deviceName ?? "this browser";
    for (const k of ["trackVisits", "sync", "mirror"]) $(k).checked = !!st.settings[k];
    $("mirror").disabled = !st.settings.sync;
    const s = st.stats ?? {};
    $("sync-line").textContent = `${st.syncing ? "Syncing…" : `Last sync ${ago(st.lastSyncAt)}`} · ${st.mapped} bookmarks linked · ${st.known} Starboard links${s.visits ? ` · ${s.visits} visit${s.visits === 1 ? "" : "s"} sent` : ""}${st.pending ? ` · ${st.pending} pending` : ""}`;
  }
  const err = res.error ?? st.lastError;
  $("error").hidden = !err;
  $("error").textContent = err ?? "";
  if (document.activeElement !== $("api-base")) $("api-base").value = st.apiBase;
}

const act = async (type, extra) => render(await send(type, extra));

$("connect").addEventListener("click", () => act("connect"));
$("cancel").addEventListener("click", (e) => { e.preventDefault(); act("cancelPairing"); });
$("reopen").addEventListener("click", async (e) => {
  e.preventDefault();
  const { status } = await send("status");
  if (status.pairing) chrome.tabs.create({ url: status.pairing.verificationUrl });
});
$("sync-now").addEventListener("click", () => act("syncNow"));
$("disconnect").addEventListener("click", () => act("disconnect"));
for (const k of ["trackVisits", "sync", "mirror"]) {
  $(k).addEventListener("change", (e) => act("setSettings", { settings: { [k]: e.target.checked } }));
}
$("api-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  let origin;
  try {
    origin = new URL($("api-base").value).origin;
  } catch {
    return render({ error: "Enter a full URL, e.g. http://localhost:3000", status: (await send("status")).status });
  }
  const granted = await chrome.permissions.request({ origins: [`${origin}/*`] }).catch(() => false);
  if (!granted) return render({ error: `Permission to reach ${origin} was not granted`, status: (await send("status")).status });
  act("setApiBase", { apiBase: origin });
});

act("status");
const timer = setInterval(() => act("status"), 1500);
addEventListener("unload", () => clearInterval(timer));
