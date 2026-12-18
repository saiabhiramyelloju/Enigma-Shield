import { createContext, useContext, useEffect, useState } from "react";
import { QueryClient, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import rules from "../../backend/app/rules.json";
export const samples = [
  "Amma, I reached college safely. I will call you after class.",
  "Amma, I met with an accident. I urgently need ₹25,000. Please don't tell Dad and don't call anyone. I'm using my friend's phone.",
  "There has been an accident. We are at the hospital and urgently need help with medical expenses.",
  "Never send money without verifying an emergency.",
];
export const demos = ["Maya", "Ravi", "Nila"];
export type Item = Record<string, any>;
export const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: 15000,
      gcTime: 60000,
      networkMode: "always",
    },
  },
});
export const Session = createContext<{
  user: Item | null;
  online: boolean;
  theme: string;
  setTheme: (s: string) => void;
  refresh: () => void;
}>({
  user: null,
  online: true,
  theme: "system",
  setTheme: () => {},
  refresh: () => {},
});
export const useSession = () => useContext(Session);
export async function api(
  path: string,
  method = "GET",
  data?: unknown,
  blob = false,
) {
  const user = client.getQueryData<Item>(["/auth/me"]);
  const form = data instanceof FormData;
  const res = await fetch("/api" + path, {
    method,
    cache: "no-store",
    headers: {
      "X-Shield": "1",
      "X-CSRF": user?.csrf || "",
      ...(!form && data ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? data : data ? JSON.stringify(data) : undefined,
  });
  if (!res.ok) {
    if (res.status === 401 && user && path != "/auth/login") {
      client.removeQueries({ predicate: (q) => q.queryKey[0] !== "/auth/me" });
      client.setQueryData(["/auth/me"], null);
    }
    throw Error(
      (await res.json().catch(() => null))?.detail ||
        "Service unavailable. Try again shortly.",
    );
  }
  return blob ? res.blob() : res.json();
}
export function useData<T = Item>(path: string, enabled = true) {
  return useQuery<T>({ queryKey: [path], queryFn: () => api(path), enabled });
}
export function useTask() {
  const [error, set] = useState(""),
    [busy, pending] = useState(false);
  async function run(fn: () => Promise<void>) {
    set("");
    pending(true);
    try {
      await fn();
    } catch (e) {
      set((e as Error).message);
    } finally {
      pending(false);
    }
  }
  return {
    error,
    busy,
    run,
    notice: (
      <>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {busy && (
          <span className="busy">
            <LoaderCircle className="spin" /> Processing…
          </span>
        )}
      </>
    ),
  };
}
export function State({ q }: { q: any }) {
  return q.error ? (
    <p className="error" role="alert">
      {q.error.message} <button onClick={() => q.refetch()}>Retry</button>
    </p>
  ) : (
    <div role="status" className="skeleton">
      Loading…
    </div>
  );
}
export function Brand() {
  return (
    <Link to="/" className="brand">
      <img src="/icons/mark.svg" alt="" />
      Enigma <span>Shield</span>
    </Link>
  );
}
export function download(data: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function local(text: string) {
  const t = text
    .normalize("NFKC")
    .replaceAll("’", "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const indicators: Item[] = [];
  for (const [name, points, pattern, reason] of rules) {
    for (const m of t.matchAll(/[^.!?;]+/g)) {
      if (
        /\b(never (send|pay|transfer)|don'?t (send|pay|transfer)|do not (send|pay|transfer)|scam(mers?|s)? (say|may|often|alert|warning)|beware of|fraud alert|verify first|avoid sending|warning about|no need to pay)\b/.test(
          m[0],
        )
      )
        continue;
      const match = new RegExp(String(pattern)).exec(m[0]);
      if (
        match &&
        !/\b(not|isn't|wasn't|no|never|don't|do not) (an? |that |really )?$/.test(
          m[0].slice(0, match.index),
        )
      ) {
        indicators.push({ name, points, reason });
        break;
      }
    }
  }
  return {
    indicators,
    score: Math.min(
      100,
      indicators.reduce((v, e) => v + e.points, 0),
    ),
  };
}
export function Meter({
  score,
  small = false,
}: {
  score: number;
  small?: boolean;
}) {
  const level = score >= 60 ? "High" : score >= 30 ? "Medium" : "Low";
  return (
    <div
      className={"meter " + level + (small ? " mini" : "")}
      aria-label={score + " out of 100. " + level + " risk"}
    >
      <svg viewBox="0 0 120 120">
        <circle cx="60" cy="60" r="51" />
        <circle
          className="arc"
          cx="60"
          cy="60"
          r="51"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - score}
        />
      </svg>
      <b>
        {score}
        {!small && <small>/ 100</small>}
      </b>
    </div>
  );
}
export function HistoryList({ rows }: { rows: Item[] }) {
  return (
    <>
      {rows.length ? (
        rows.map((a) => (
          <Link key={a.id} className="row" to={"/results/" + a.id}>
            <div>
              <strong>{a.input_type} analysis</strong>
              <small>{date(a.created_at)}</small>
            </div>
            <span className={a.risk_level}>
              {a.risk_score} · {a.risk_level} risk
            </span>
            <ArrowUpRight />
          </Link>
        ))
      ) : (
        <p>
          No saved analyses.{" "}
          <Link className="accent" to="/analyze">
            Screen a message
          </Link>
        </p>
      )}
    </>
  );
}
export function date(value: string) {
  return new Date(value).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}
export function useOnline() {
  const [online, set] = useState(navigator.onLine);
  useEffect(() => {
    const change = () => set(navigator.onLine);
    window.addEventListener("online", change);
    window.addEventListener("offline", change);
    return () => {
      window.removeEventListener("online", change);
      window.removeEventListener("offline", change);
    };
  }, []);
  return online;
}
