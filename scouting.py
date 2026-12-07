"""Position-restricted retrieval and labels shared by the Streamlit views."""
from sklearn.metrics.pairwise import cosine_similarity


def replacements(players, reference, *, under_age=100, min_minutes=900, max_value=float("inf"),
                 expiry=None, cheaper=True, same_style=False, strict_budget=False):
    candidates = []
    for p in players:
        if p["id"] == reference["id"] or p["pos"] != reference["pos"]:
            continue
        if p["age"] >= under_age or p["minutes"] < min_minutes or p["value"] > max_value:
            continue
        if strict_budget and p["value"] == max_value:
            continue
        if cheaper and p["value"] >= reference["value"]:
            continue
        if same_style and p["style"] != reference["style"]:
            continue
        if expiry and (not p["contract"] or p["contract"] > expiry):
            continue
        candidates.append(p)
    if not candidates:
        return []
    scores = cosine_similarity([reference["percentiles"]], [p["percentiles"] for p in candidates])[0]
    return sorted(zip(candidates, scores), key=lambda pair: (-pair[1], pair[0]["value"], pair[0]["name"]))


def valuation_flag(player):
    ratio = player["estimate"] / player["value"]
    if ratio >= 1.2:
        return "Undervalued"
    if ratio <= 0.8:
        return "Overvalued"
    return "Within range"
