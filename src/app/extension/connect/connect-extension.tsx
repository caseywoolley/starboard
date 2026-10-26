"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@/components/icons";

interface Device { id: string; name: string; createdAt: string; lastUsedAt: string | null }

const card = { background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" };
const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never");

export function ConnectExtension({ initialCode }: { initialCode: string }) {
  const [code, setCode] = useState(initialCode);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "ok" | "error"; message?: string }>({ kind: "idle" });
  const [devices, setDevices] = useState<Device[] | null>(null);

  const loadDevices = useCallback(async () => {
    const res = await fetch("/api/ext/devices");
    if (res.ok) setDevices((await res.json()).devices);
  }, []);

  useEffect(() => {
    fetch("/api/ext/devices")
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => body && setDevices(body.devices));
  }, []);

  const approve = async () => {
    setStatus({ kind: "busy" });
    const res = await fetch("/api/ext/pair/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userCode: code }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      setStatus({ kind: "ok", message: `${body.deviceName} is connected. You can close this tab.` });
      setTimeout(loadDevices, 3000);
    } else {
      setStatus({ kind: "error", message: body.error ?? "Couldn't approve that code" });
    }
  };

  const revoke = async (id: string) => {
    setDevices((d) => d?.filter((x) => x.id !== id) ?? null);
    await fetch(`/api/ext/devices/${id}`, { method: "DELETE" });
    void loadDevices();
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6" style={{ background: "var(--sb-bg-deep)" }}>
      <div className="w-full max-w-lg">
        <Link href="/" className="flex items-center gap-2 mb-6 text-sm" style={{ color: "rgba(255,255,255,0.5)" }}>
          <ArrowLeftIcon className="w-4 h-4" />
          Back to Dashboard
        </Link>
        <h1 className="text-2xl font-semibold mb-1" style={{ color: "var(--sb-text-primary)" }}>Connect the browser extension</h1>
        <p className="text-sm mb-6" style={{ color: "var(--sb-text-secondary)" }}>
          Check that this code matches the one shown in the Starboard extension popup, then approve. Only approve codes you started yourself.
        </p>

        <div className="rounded-2xl p-6 mb-8" style={card}>
          <label htmlFor="pair-code" className="block text-xs mb-2" style={{ color: "var(--sb-text-muted)" }}>Pairing code</label>
          <input
            id="pair-code"
            data-testid="pair-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXX-XXXX"
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-lg px-4 py-3 text-2xl tracking-[0.3em] font-mono text-center outline-none"
            style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.12)", color: "var(--sb-text-primary)" }}
          />
          <button
            type="button"
            data-testid="approve-pairing"
            onClick={approve}
            disabled={status.kind === "busy" || code.replace(/[^A-Z0-9]/gi, "").length !== 8}
            className="mt-4 w-full rounded-lg py-2.5 text-sm font-medium bg-indigo-500 text-white disabled:opacity-40 cursor-pointer disabled:cursor-default"
          >
            {status.kind === "busy" ? "Approving…" : "Approve this browser"}
          </button>
          {status.message && (
            <p role="status" className="mt-3 text-sm" style={{ color: status.kind === "ok" ? "#4ade80" : "#f87171" }}>{status.message}</p>
          )}
        </div>

        <h2 className="text-sm font-semibold mb-3" style={{ color: "var(--sb-text-primary)" }}>Connected browsers</h2>
        <div className="rounded-2xl divide-y divide-white/5" style={card} data-testid="device-list">
          {devices === null ? (
            <p className="p-4 text-sm" style={{ color: "var(--sb-text-muted)" }}>…</p>
          ) : devices.length === 0 ? (
            <p className="p-4 text-sm" style={{ color: "var(--sb-text-muted)" }}>No browsers connected yet.</p>
          ) : (
            devices.map((d) => (
              <div key={d.id} className="flex items-center justify-between p-4">
                <div>
                  <p className="text-sm" style={{ color: "var(--sb-text-primary)" }}>{d.name}</p>
                  <p className="text-xs" style={{ color: "var(--sb-text-muted)" }}>Connected {formatDate(d.createdAt)} · last seen {formatDate(d.lastUsedAt)}</p>
                </div>
                <button type="button" onClick={() => revoke(d.id)} className="text-xs px-3 py-1.5 rounded-md cursor-pointer text-red-300 hover:bg-red-500/10">
                  Revoke
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
