from io import BytesIO
from xml.sax.saxutils import escape
from pathlib import Path
import reportlab
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

pdfmetrics.registerFont(
    TTFont("Vera", str(Path(reportlab.__file__).parent / "fonts/Vera.ttf"))
)


def pdf(a, status, transcript=None):
    stream = BytesIO()
    doc = SimpleDocTemplate(
        stream, title="Enigma Shield analysis", author="Team Enigma"
    )
    blocks = []

    def add(value, size=11, color="#173328", gap=9):
        blocks.append(
            Paragraph(
                escape(str(value).replace("₹", "INR ")),
                ParagraphStyle(
                    "body",
                    fontName="Vera",
                    fontSize=size,
                    leading=size * 1.45,
                    textColor=color,
                ),
            )
        )
        blocks.append(Spacer(1, gap))

    add("ENIGMA SHIELD    /    COMMUNICATION REVIEW", 12, "#047857")
    add(f"{a.risk_score}/100   ·   {a.risk_level} risk", 24)
    add(
        f"Reference {a.id}   |   {a.input_type}   |   {a.created_at:%Y-%m-%d %H:%M UTC}",
        9,
    )
    add(
        f"Independent verification: {status}",
        14,
        "#047857" if status == "Confirmed" else "#913b19",
    )
    add("Evidence", 16)
    for item in a.detected_indicators:
        add(f"{item['name']} (+{item['points']})  {item['reason']}")
    if not a.detected_indicators:
        add("No matching indicators. This does not establish safety.")
    if a.acoustic:
        info = a.acoustic
        add("Experimental acoustic review", 16)
        add(f"{info['model']} / {info['version']}    {info['state']}")
        raw = info.get("raw_score")
        add(
            f"Quality: {info['quality']}    Median bona fide logit: {round(raw, 4) if raw is not None else 'unavailable'}"
        )
        add(info["explanation"])
        add(
            "Logits are uncalibrated. Compression, unfamiliar languages and new generators can cause errors. Voice analysis cannot establish identity. Language risk is scored separately.",
            10,
        )
    add("Recommended action", 16)
    add(
        "Pause. Call a known number and check independently with "
        + ("two trusted people" if a.risk_score >= 60 else "a trusted person")
        + ". Do not act on conflicting information."
    )
    add(
        f"Text model: {a.model_version or 'unavailable'} / {a.classifier_result}. Trained on synthetic English. This score is not a fraud probability or proof of identity. Voice evidence, if available, is separate.",
        10,
    )
    add(
        "Private report. Share carefully. Original media is never embedded. "
        + ("Transcript included by owner." if transcript else "Raw content excluded."),
        10,
    )
    if transcript:
        add("Owner-supplied transcript", 15)
        add(transcript)
    doc.build(blocks)
    return stream.getvalue()
