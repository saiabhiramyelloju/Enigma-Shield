# Explainable scoring

Weights live in backend/app/rules.json. Rebuild the frontend and restart the API after editing. Inputs use Unicode NFKC, whitespace and apostrophe cleanup, lowercasing during matching, punctuation-based clauses, simple negation windows and awareness exclusions. Numeric currency mentions are returned with the immediate result. Repeated matches in one category count once.

| Signal | Points |
|---|---:|
| Urgent pressure | 20 |
| Secrecy | 20 |
| Emotional manipulation | 15 |
| Financial demand | 15 |
| Impersonation indicators | 10 |
| Discouraging verification | 15 |
| Suspicious contact change | 5 |
| Emergency context alone | 0 |

The preliminary ring uses rules only. On submission a positive classifier flag sets a minimum review score of 30. It contributes exactly the difference when the rule total is below 30. A negative, unavailable or skipped classifier never subtracts evidence. Scores cap at 100. The score is an ordinal risk indicator. A false alarm or missed scam is possible at any level.

0–29 is low with optional checks. 30–59 is medium with one trusted confirmation. 60–100 is high with two distinct confirmations. Any denial during the five-minute window overrides a confirmation. Unable does not add a vote toward quorum. Expiry closes outstanding checks. Confirmation concerns the reported event only.

The supplied impersonation case yields 75 from urgency, secrecy, financial pressure, discouraged checking and a changed phone. The medical case yields 35. Normal arrival and the warning about never sending money without verification both yield zero. The same processing applies to all submissions.
