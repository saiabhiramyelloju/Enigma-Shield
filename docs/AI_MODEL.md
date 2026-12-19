# Synthetic language model

Run `python -m app.ai.train` inside backend with the venv active. This writes datasets/messages.csv and model_artifacts/evaluation.json, plus an ignored Joblib model. The generator contains 60 short English templates across ten categories and six variations per template. The four positive categories are impersonation, manipulation, secrecy and pressure. Family, genuine emergencies, ordinary expenses, fraud awareness, innocent urgency and mixed contexts are negative. These labels represent intended review scenarios.

Seed 26 assigns four template families per category to training and one each to validation and held-out testing. Every derived variant stays with its source. The TF-IDF transformers fit only on the 240 training rows. Word unigrams and bigrams combine with within-word character n-grams of lengths 3 to 5. Logistic regression uses balanced class weights and alpha 0.2.

```mermaid
flowchart TD
 A[User submits] --> B{Input}
 B -->|image| C[Tesseract]
 B -->|voice| D[Whisper Tiny CPU]
 C --> E[Human review and correction]
 D --> E
 B -->|text| F[Normalize and segment]
 E --> F
 F --> G[Rules and spans]
 G --> H{Classifier warranted?}
 H -->|yes| I[TF-IDF and logistic regression]
 I --> J[Review floor]
 H -->|no| K[Rule total]
 J --> L[Evidence and guidance]
 K --> L
```

| Split | Rows | Accuracy | Precision | Recall | F1 | FPR | FNR |
|---|---:|---:|---:|---:|---:|---:|---:|
| Validation | 60 | 61.67% | 52.17% | 50.00% | 0.511 | 30.56% | 50.00% |
| Held out | 60 | 58.33% | 48.57% | 70.83% | 0.576 | 50.00% | 29.17% |

Confusion matrices in [[TN, FP], [FN, TP]] order were [[25, 11], [12, 12]] and [[18, 18], [7, 17]]. The last Windows setup produced a 28,847-byte artifact with mean held-out inference time of 1.727 ms. Latency changes between runs. These figures describe the classifier alone. The separate benchmark measures the entire review decision.

Synthetic variants have correlated language and a small number of independent scenarios. Results do not establish real-world fraud accuracy, multilingual robustness or probability calibration. Voice and image extraction introduce additional errors. [AASIST-L](VOICE_PROTECTION.md) independently checks for synthetic speech. Neither result authenticates the speaker.
