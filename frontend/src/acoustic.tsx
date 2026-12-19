import { AudioLines } from "lucide-react";
import { Item } from "./lib";

export function AcousticCard({ info }: { info?: Item }) {
  return (
    <section className="acoustic stack">
      <div className="spread">
        <span className="voice-label">
          <AudioLines /> Voice authenticity
        </span>
        <small>Experimental</small>
      </div>
      <strong
        className={
          info?.state === "Synthetic speech suspected"
            ? "High"
            : info?.state === "Inconclusive"
              ? "Medium"
              : ""
        }
      >
        {info?.state || "Awaiting speech"}
      </strong>
      <p>
        {info?.explanation || "A clear voice cannot confirm who is speaking."}
      </p>
      {info && (
        <>
          <div className="spread">
            <small>Quality · {info.quality}</small>
            <small>
              {info.model} · {info.version}
            </small>
          </div>
          <details>
            <summary>Acoustic analysis details</summary>
            <p>
              Median bona fide logit ·{" "}
              {info.raw_score == null
                ? "Unavailable"
                : info.raw_score.toFixed(3)}
              <br />
              Spoof minus bona fide · {info.margin?.toFixed(3) ?? "Unavailable"}
              <br />
              Processing · {info.processing_ms?.toFixed(0) ?? "—"} ms
            </p>
            <small>
              Raw scores are uncalibrated. Compression, unfamiliar languages and
              new voice generators can cause mistakes. Verify through a separate
              trusted channel.
            </small>
          </details>
        </>
      )}
    </section>
  );
}
