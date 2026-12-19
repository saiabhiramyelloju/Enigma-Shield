import { Item, date, download } from "./lib";

export function FamilyReport({ report, preview = false }: {
  report: Item;
  preview?: boolean;
}) {
  const title = preview ? "Report preview" : "Shared analysis report";
  const risk = `${report.risk_level} risk · ${report.risk_score}/100`;
  const when = `${report.input_type} · ${date(report.created_at)}`;
  const voice = report.input_type === "Audio"
    ? "Voice check (experimental) · " + (report.voice_state || "Unavailable")
    : "";
  const reasons = report.indicators.map(
    (i: Item) => `${i.name} (${i.points} points) — ${i.reason}`,
  );
  if (!reasons.length) reasons.push("No warning signs flagged.");
  const advice = "This assessment cannot confirm identity. Call a saved number before responding.";
  function save() {
    const lines = ["Enigma Shield", title, when, risk, ...reasons, voice, advice];
    download(
      new Blob([lines.filter(Boolean).join("\n\n")], { type: "text/plain;charset=utf-8" }),
      "enigma-family-report.txt",
    );
  }
  return (
    <section className="acoustic stack">
      <h3>{title}</h3>
      <small>{when}</small>
      <strong className={report.risk_level}>{risk}</strong>
      {reasons.map((line: string, index: number) => <p key={index}>{line}</p>)}
      {voice && <strong>{voice}</strong>}
      <small>{advice}</small>
      {!preview && (
        <button type="button" className="btn" onClick={save}>
          Download report (.txt)
        </button>
      )}
    </section>
  );
}
