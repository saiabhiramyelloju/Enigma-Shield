import {
  BarChart,
  Bar,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Leaf, Play } from "lucide-react";
import { api, State, useData, useTask, date } from "./lib";
const rows = [
  ["samples", "Samples"],
  ["screenings", "Rule screenings"],
  ["calls", "ML calls"],
  ["cpu_ms", "CPU time · ms"],
  ["wall_ms", "Wall time · ms"],
  ["mean_ms", "Mean latency · ms"],
  ["p95_ms", "P95 latency · ms"],
  ["peak_mb", "Peak RSS · MiB"],
  ["recall", "Recall"],
  ["f1", "F1"],
  ["fpr", "False positive rate"],
  ["fnr", "False negative rate"],
];
function fmt(n: number | null) {
  return n == null ? "N/A" : Number(n.toFixed(3));
}
function percent(n: number | null) {
  return n == null ? "N/A" : n.toFixed(1) + "%";
}
export default function Benchmark() {
  const audio = useData("/benchmarks/audio/reference").data;
  const q = useData("/sustainability"),
    { run, busy, notice } = useTask();
  if (!q.data) return <State q={q} />;
  const d = q.data,
    r = d.last;
  return (
    <div className="stack">
      <div className="spread">
        <div>
          <div className="kicker">Adaptive inference</div>
          <h2>Compute & detection</h2>
        </div>
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await api("/benchmarks", "POST");
              await q.refetch();
            })
          }
        >
          <Play />
          Run Live Benchmark
        </button>
      </div>
      <p>
        Your saved assessments used {d.inferences} classifier calls for{" "}
        {d.screened} screenings. Compare always-on classification with selective
        inference on 60 held-out synthetic messages.
      </p>
      {notice}
      {r ? (
        <>
          <div className="tri">
            {[
              ["ML calls avoided", r.avoided],
              ["Call reduction", percent(r.call_reduction)],
              ["CPU time reduction", percent(r.cpu_reduction)],
            ].map(([label, n]) => (
              <article key={label}>
                <small>{label}</small>
                <h2>{n}</h2>
              </article>
            ))}
          </div>
          <div className="actions">
            <small>{date(r.created_at)}</small>
            <span className="muted">● Baseline</span>
            <span className="accent">● Adaptive</span>
          </div>
          <div className="tri">
            {[3, 2, 4, 7, 8, 9].map((i) => {
              const [key, title] = rows[i];
              return (
                <article key={key}>
                  <strong>{title}</strong>
                  <ResponsiveContainer width="100%" height={125}>
                    <BarChart
                      layout="vertical"
                      data={["baseline", "adaptive"].map((s, j) => ({
                        name: j ? "Adaptive" : "Baseline",
                        value: r[s][key],
                        fill: j ? "#10b981" : "#89a39a",
                      }))}
                    >
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11, fill: "var(--muted)" }}
                      />
                      <YAxis
                        dataKey="name"
                        type="category"
                        width={65}
                        tick={{ fontSize: 11, fill: "var(--muted)" }}
                      />
                      <Tooltip
                        formatter={(v) => fmt(Number(v))}
                        contentStyle={{
                          background: "var(--panel)",
                          border: "none",
                        }}
                        cursor={false}
                      />
                      <Bar dataKey="value" radius={[0, 5, 5, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </article>
              );
            })}
          </div>
          <article>
            <table aria-label="Text benchmark">
              <thead>
                <tr>
                  <th>Per run</th>
                  <th>Baseline</th>
                  <th>Adaptive</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([k, label]) => (
                  <tr key={k}>
                    <td>{label}</td>
                    <td>{fmt(r.baseline[k])}</td>
                    <td>{fmt(r.adaptive[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              {r.environment} · {r.version} · {r.model_bytes} bytes · Threshold{" "}
              {r.threshold}
            </p>
            <small>
              Median of five alternating runs after warm-up. Process CPU, wall
              clock and peak sampled process memory include server activity.
              Detection means a score of at least 30. Synthetic results cannot
              establish real-world accuracy.
            </small>
          </article>
        </>
      ) : (
        <article>
          <Leaf className="accent" />
          <h3>No measurements yet</h3>
          <p>
            Run both pipelines on this server. Results can vary with system
            load.
          </p>
        </article>
      )}
      {audio && (
        <article className="stack">
          <div className="kicker">Recorded CPU benchmark · AASIST-L</div>
          <h3>Skipping quiet windows</h3>
          <p>
            Four public ASVspoof clips with added quiet intervals ·{" "}
            {audio.duration_s.toFixed(1)} seconds ·{" "}
            {audio.model_bytes.toLocaleString()} bytes. Medians of three paired
            runs on the development laptop.
          </p>
          <table aria-label="Audio benchmark">
            <thead>
              <tr>
                <th>Measure</th>
                <th>Continuous</th>
                <th>Adaptive</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["windows", "Received"],
                ["processed", "Processed"],
                ["skipped", "Quiet / short"],
                ["silent_skipped", "Silent subset"],
                ["cpu_ms", "CPU · ms"],
                ["memory_mb", "RSS · MiB"],
                ["ms_per_call", "ms per call"],
                ["real_time_factor", "Real-time factor"],
              ].map(([k, title]) => (
                <tr key={k}>
                  <td>{title}</td>
                  <td>{fmt(audio.continuous[k])}</td>
                  <td>{fmt(audio.adaptive[k])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <small>
            Acoustic pipeline only. Memory is process RSS sampled at the end of
            each pass.
          </small>
        </article>
      )}
      <article>
        <h3>Energy measurement unavailable on this device.</h3>
        <p>
          Fewer calls alone cannot establish lower electricity use or carbon
          emissions. Measuring compute may support efficient energy use (SDG 7),
          responsible infrastructure (9), resource stewardship (12) and future
          climate measurement (13).
        </p>
      </article>
    </div>
  );
}
