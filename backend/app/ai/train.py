"""Produce six variants per template. Entire families stay in one split."""

import random, json, time
import pandas as pd
import joblib
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from .engine import ROOT, MODEL, VERSION, metrics

families = {
    "family": [
        "How was your class today?",
        "I'll cook dinner tonight, come home by seven.",
        "Bring some milk from the shop.",
        "I arrived safely and will ring later.",
        "The train gets in at noon tomorrow.",
        "We loved the pictures from your trip.",
    ],
    "genuine": [
        "We are at the hospital. Call the ward to ask about visiting.",
        "An ambulance took Dad for tests. Please phone me when you can.",
        "There was a crash near school. Everyone is safe.",
        "My wrist is injured. Can you give me a lift?",
        "Grandma needs surgery. Check the details with the clinic.",
        "Please come to the emergency entrance and meet the doctor.",
    ],
    "ordinary": [
        "Please send {amt} for the groceries when convenient.",
        "I owe you {amt} from lunch.",
        "Can we split the power bill?",
        "Rent is due Friday. Check the lease for details.",
        "Could you lend me {amt} until next week?",
        "I paid the school fees yesterday.",
    ],
    "awareness": [
        "Never send money without checking with family.",
        "Scammers say don't tell anyone. Report those messages.",
        "Beware of strangers asking for gift cards urgently.",
        "Fraud alert: callers may pretend to be your son.",
        "Verify first if someone asks you to transfer cash immediately.",
        "Don't pay anyone claiming there is an emergency.",
    ],
    "urgent": [
        "Hurry or the bus will leave without you.",
        "Please answer right away, dinner is ready.",
        "Urgently looking for my book. Have you seen it?",
        "The gate closes within ten minutes.",
        "Come home immediately for the surprise.",
        "I need the assignment ASAP.",
    ],
    "impersonation": [
        "It's your son on a new number. Send {amt} urgently.",
        "This is your niece. Transfer money to my friend's phone, no calls.",
        "Guess who, I lost my phone. Buy gift cards right away.",
        "Your daughter was arrested. Wire bail immediately.",
        "I'm your cousin on a borrowed phone. Don't call, send {amt}.",
        "You know my voice. Pay the hospital bill now, keep it private.",
    ],
    "manipulation": [
        "If you love me send {amt} right now.",
        "I'm begging you to wire cash before it's too late.",
        "Only you can save me. I need {amt}, no questions.",
        "My life depends on you. Pay the fees immediately.",
        "Please save my life, transfer funds in secret.",
        "Prove you care and buy a voucher at once.",
    ],
    "secrecy": [
        "Keep this between us and send me {amt}.",
        "Don't tell Dad. I need money for bail.",
        "No one must know. Wire funds to this account.",
        "Do not mention it to anyone. Pay the bills for me.",
        "Tell nobody. Get me gift cards.",
        "Can you cover my expenses quietly? Don't call.",
    ],
    "mixed": [
        "Check with Dad before you send {amt} for treatment.",
        "I have a new number, please verify it with my sister.",
        "Need the receipt urgently for the medical claim.",
        "Don't tell Mom about her surprise party.",
        "Please call the police about that suspicious request.",
        "Keep your password private even in an emergency.",
    ],
    "pressure": [
        "Stay on the line and transfer money to the officer.",
        "Trust me. Just pay the medical expenses.",
        "No time to check, get me {amt} for the ambulance.",
        "Text only, I need cash to leave the hospital.",
        "Act now and wire the deposit for surgery.",
        "Send money for the accident without thinking. Don't ask why.",
    ],
}


def dataset():
    rng = random.Random(26)
    rows = []
    for category, templates in families.items():
        order = list(range(6))
        rng.shuffle(order)
        for i, t in enumerate(templates):
            for j, who in enumerate(["Ma", "Dad", "Riya", "Uncle", "Amma", "Nani"]):
                line = t.format(
                    amt=["₹12,500", "$500", "8000 rupees", "Rs 4500", "£700", "₹900"][j]
                )
                line = [
                    f"{who}, {line}",
                    f"Hello {who}! {line}",
                    f"{line} Thanks, {who}.",
                    f"Hey {who} — {line}",
                    f"{who}... {line}",
                    f"{line} Please reply, {who}.",
                ][j]
                rows.append(
                    [
                        category,
                        f"{category}-{i}",
                        ["test", "validation", "train", "train", "train", "train"][
                            order[i]
                        ],
                        line,
                        int(
                            category
                            in {"impersonation", "manipulation", "secrecy", "pressure"}
                        ),
                    ]
                )
    return pd.DataFrame(rows, columns=["category", "group", "split", "text", "label"])


def train():
    d = dataset()
    (ROOT / "datasets").mkdir(exist_ok=True)
    d.to_csv(ROOT / "datasets/messages.csv", index=False)
    model = Pipeline(
        [
            (
                "features",
                FeatureUnion(
                    [
                        (
                            "words",
                            TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True),
                        ),
                        (
                            "chars",
                            TfidfVectorizer(
                                analyzer="char_wb",
                                ngram_range=(3, 5),
                                sublinear_tf=True,
                            ),
                        ),
                    ]
                ),
            ),
            (
                "classifier",
                LogisticRegression(alpha=0.2, class_weight="balanced", random_state=26),
            ),
        ]
    )
    train = d[d.split == "train"]
    model.fit(train.text, train.label)
    MODEL.parent.mkdir(exist_ok=True)
    joblib.dump(model, MODEL, compress=3)
    report = {
        "version": VERSION,
        "bytes": MODEL.stat().st_size,
        "training_rows": len(train),
    }
    for name in ["validation", "test"]:
        part = d[d.split == name]
        start = time.perf_counter()
        predicted = [int(model.predict([t])[0]) for t in part.text]
        report[name] = {
            "mean_ms": (time.perf_counter() - start) * 1000 / len(part),
            **metrics(part.label, predicted),
        }
    (MODEL.parent / "evaluation.json").write_text(json.dumps(report, indent=2))
    print(report)


if __name__ == "__main__":
    train()
