"""Position-restricted retrieval and labels shared by the Streamlit views."""
from sklearn.metrics.pairwise import cosine_similarity


def replacements(players, reference, *, under_age=100, min_minutes=900, max_value=float("inf"),
                 expiry=None, cheaper=True, same_style=False, strict_budget=False):
    if not reference.get("percentiles"):
        return []
    candidates = []
    for p in players:
        if not p.get("percentiles") or p.get("status") == "u" or p["id"] == reference["id"] or p["pos"] != reference["pos"]:
            continue
        if p.get("weightedMinutes", p["minutes"]) < min_minutes or (under_age < 100 and (p["age"] is None or p["age"] >= under_age)):
            continue
        if max_value != float("inf") and (p["value"] is None or p["value"] > max_value):
            continue
        if strict_budget and p["value"] == max_value:
            continue
        if cheaper and (p["value"] is None or reference["value"] is None or p["value"] >= reference["value"]):
            continue
        if same_style and p["style"] != reference["style"]:
            continue
        if expiry and (not p["contract"] or p["contract"] > expiry):
            continue
        candidates.append(p)
    if not candidates:
        return []
    scores = cosine_similarity([reference["percentiles"]], [p["percentiles"] for p in candidates])[0]
    return sorted(zip(candidates, scores), key=lambda pair: (-pair[1], pair[0]["value"] or float("inf"), pair[0]["name"]))


def valuation_flag(player):
    if not player["value"] or player["estimate"] is None:
        return "Unrated"
    ratio = player["estimate"] / player["value"]
    if ratio >= 1.2:
        return "Undervalued"
    if ratio <= 0.8:
        return "Overvalued"
    return "Within range"
