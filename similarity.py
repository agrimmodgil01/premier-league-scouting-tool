"""Playing-style profiles and the distance between them. Pure calculations, shared by the yearly calibration and the feed.

A profile blends this season with last season, weights recent matches more, and pulls small samples towards the average.
The distance is learned from players seen twice: actions that stay the same for one player count more, and actions that
always move together are not counted twice.
"""
from collections import defaultdict

import numpy as np

HALF_LIFE = 180    # Days until a match counts half. Chosen by predicting each player's next seven weeks.
PRIOR = 300        # Minutes of average play added to every profile.
LEVEL_PRIOR = 900
MIN_MINUTES = 300  # Weighted minutes needed for a profile.
CLIP = 3
PLACE = ("depth", "width", "side")
# Column: (label, group). Rates are per 90 minutes and compared as square roots, so that one busy match counts less.
OUTFIELD = {
    "accurate_passes": ("Accurate passes", "Passing"), "passes": ("Passes attempted", "Passing"),
    "accurate_long_balls": ("Accurate long balls", "Passing"), "final_third_passes": ("Passes into final third", "Passing"),
    "line_breaking_passes": ("Line-breaking passes", "Passing"), "touches": ("Touches", "Passing"),
    "accurate_crosses": ("Accurate crosses", "Creating"), "crosses": ("Crosses attempted", "Creating"),
    "chances_created": ("Chances created", "Creating"), "expected_assists": ("Expected assists", "Creating"),
    "successful_dribbles": ("Dribbles won", "Carrying"), "dribbles": ("Dribbles attempted", "Carrying"),
    "dispossessed": ("Times dispossessed", "Carrying"), "fouled": ("Fouls won", "Carrying"),
    "npxg": ("Non-penalty xG", "Finishing"), "shots": ("Shots", "Finishing"), "shots_on_target": ("Shots on target", "Finishing"),
    "box_touches": ("Touches in the box", "Finishing"), "offsides": ("Offsides", "Finishing"),
    "tackles": ("Tackles", "Defending"), "interceptions": ("Interceptions", "Defending"),
    "recoveries": ("Ball recoveries", "Defending"), "clearances": ("Clearances", "Defending"), "blocks": ("Blocks", "Defending"),
    "dribbled_past": ("Times dribbled past", "Defending"), "fouls": ("Fouls committed", "Defending"),
    "aerials_won": ("Aerial duels won", "Duels"), "aerials": ("Aerial duels", "Duels"),
    "ground_duels_won": ("Ground duels won", "Duels"), "ground_duels": ("Ground duels", "Duels"),
}
# Shares: (label, group, part, whole).
SHARES = {
    "pass_share": ("Pass accuracy", "Passing", "accurate_passes", "passes"),
    "long_share": ("Long share of passes", "Passing", "accurate_long_balls", "accurate_passes"),
    "shot_quality": ("xG per shot", "Finishing", "npxg", "shots"),
    "dribble_share": ("Dribble success", "Carrying", "successful_dribbles", "dribbles"),
    "aerial_share": ("Aerial duel success", "Duels", "aerials_won", "aerials"),
    "ground_share": ("Ground duel success", "Duels", "ground_duels_won", "ground_duels"),
    "box_share": ("Share of touches in the box", "Finishing", "box_touches", "touches"),
}
KEEPER = {
    "saves": ("Saves", "Shot stopping"), "goals_prevented": ("Goals prevented", "Shot stopping"),
    "xgot_faced": ("xG on target faced", "Shot stopping"), "goals_conceded": ("Goals conceded", "Shot stopping"),
    "accurate_passes": ("Accurate passes", "Short passing"), "passes": ("Passes attempted", "Short passing"),
    "touches": ("Touches", "Short passing"), "accurate_long_balls": ("Accurate long balls", "Long passing"),
    "long_balls": ("Long balls attempted", "Long passing"), "final_third_passes": ("Passes into final third", "Long passing"),
    "throws": ("Throws", "Short passing"), "sweeper": ("Sweeper actions", "Sweeping"), "recoveries": ("Ball recoveries", "Sweeping"),
    "clearances": ("Clearances", "Sweeping"), "claims": ("High claims", "Crosses"), "punches": ("Punches", "Crosses"),
}
SIGNED = {"goals_prevented"}  # Can be negative, so it has no square root.
COUNTS = sorted({*OUTFIELD, *KEEPER})
NUMBERS = ("minutes", "weight", "rated", "rating", "placed", *PLACE, *COUNTS)
TEXT = ("date", "pos", "team", "opta")
# Left out of the explanations because another action tells the same story.
HIDDEN = {"passes", "crosses", "dribbles", "aerials", "ground_duels", "touches", "offsides", "box_share", "long_share",
          "xgot_faced", "goals_conceded", "long_balls"}
# Shown, but left out of an area's strength: losing the ball is not a part of carrying it well.
NEUTRAL = {"dispossessed", "dribbled_past", "fouls", "goals_conceded", "xgot_faced"}
# Midfielders and forwards share one pool, because sources disagree about wingers. Where they play separates them.
POOLS = {"GK": "GK", "DF": "DF", "MF": "AT", "FW": "AT"}


def features(pool):
    return list(KEEPER) if pool == "GK" else [*OUTFIELD, *SHARES, *PLACE]


def totals(rows, until, half_life=HALF_LIFE):
    """Add up one season of one league per player. Recent matches weigh more, and every action is relative to the league."""
    playing = [r for r in rows if float(r["minutes"] or 0) > 0]
    minutes = sum(float(r["minutes"]) for r in playing)
    average = {c: sum(float(r[c] or 0) for r in playing) / minutes * 90 for c in COUNTS}
    if any(not average[c] for c in COUNTS if c not in SIGNED):
        raise ValueError("The match reports lack " + ", ".join(c for c in COUNTS if c not in SIGNED and not average[c]))
    rated = [r for r in playing if float(r["rating"] or 0)]
    usual = sum(float(r["rating"]) * float(r["minutes"]) for r in rated) / sum(float(r["minutes"]) for r in rated)
    people = defaultdict(lambda: dict.fromkeys(NUMBERS, 0.0))
    for r in playing:
        p, played = people[r["player"]], float(r["minutes"])
        weight = played * .5 ** (max(0, (until - np.datetime64(r["date"])).astype(int)) / half_life)
        p["minutes"] += played
        p["weight"] += weight
        for c in COUNTS:
            value = float(r[c] or 0)
            p[c] += value / (1 if c in SIGNED else average[c]) * weight / played
        if float(r["rating"] or 0):
            p["rated"] += weight
            p["rating"] += weight * (float(r["rating"]) - usual)
        if r["x"] != "":
            x, y = float(r["x"]), float(r["y"])
            for key, value in (("placed", 1), ("depth", y), ("width", abs(x - .5)), ("side", x)):
                p[key] += weight * value
        if r["date"] >= p.get("date", ""):
            p.update(date=r["date"], pos=r["pos"], team=r["team"], opta=r["opta"])
    return dict(people), average


def combine(*seasons):
    """Blend totals of several seasons or leagues. Each is (totals, weight); the newest match gives the position."""
    people = {}
    for season, scale in seasons:
        for pid, p in season.items():
            total = people.setdefault(pid, {})
            newer = p["date"] >= total.get("date", "")
            for key, value in p.items():
                if isinstance(value, str):
                    total[key] = value if newer else total.get(key, value)
                else:
                    total[key] = total.get(key, 0) + value * (1 if key == "minutes" else scale)
    return people


def profiles(people, minimum=MIN_MINUTES, prior=PRIOR):
    """Each pool's players and a row of comparable features for each."""
    result = {}
    for pool in ("GK", "DF", "AT"):
        group = {k: p for k, p in people.items() if POOLS[p["pos"]] == pool and p["weight"] > 0}
        if not group:
            continue
        columns = list(KEEPER if pool == "GK" else OUTFIELD)
        weight = np.array([p["weight"] for p in group.values()])
        total = np.array([[p[c] for c in columns] for p in group.values()]) * 90
        mean = total.sum(0) / weight.sum()
        rate = (total + prior * mean) / (weight + prior)[:, None]
        by = dict(zip(columns, rate.T))
        parts = [rate[:, i] if c in SIGNED else np.sqrt(np.maximum(rate[:, i], 0)) for i, c in enumerate(columns)]
        if pool != "GK":
            parts += [by[a] / by[b] for _, _, a, b in SHARES.values()]
            placed = np.array([p["placed"] for p in group.values()])
            for key in PLACE:
                # Substitutes have no place on the drawing until their first start.
                value = np.array([p[key] for p in group.values()])
                usual = value.sum() / placed.sum()
                parts.append(np.where(placed > 0, value / np.where(placed > 0, placed, 1), usual))
        table = np.array(parts).T
        keep = weight >= minimum
        result[pool] = ([k for k, good in zip(group, keep) if good], table[keep])
    return result


def standardise(table, scale=None):
    mean, deviation = scale if scale else (table.mean(0), table.std(0) + 1e-9)
    return (table - mean) / deviation


def learn(pairs, shrink=.5):
    """Mahalanobis matrix from two profiles of the same players. What changes least within a player counts most."""
    change = np.vstack([np.clip(a, -CLIP, CLIP) - np.clip(b, -CLIP, CLIP) for a, b in pairs])
    within = change.T @ change / len(change) / 2
    within = (1 - shrink) * within + shrink * np.diag(np.diag(within)) + .02 * np.eye(len(within))
    return np.linalg.inv(within)


def distances(a, b, matrix):
    a, b = np.clip(a, -CLIP, CLIP), np.clip(b, -CLIP, CLIP)
    root = np.linalg.cholesky(matrix)
    a, b = a @ root, b @ root
    return np.sqrt(np.maximum((a * a).sum(1)[:, None] + (b * b).sum(1)[None] - 2 * a @ b.T, 0))


def score_curve(same, different):
    """Turn distances into a percentage: 90% is typical for one player seen twice, 25% for two random players."""
    near, far = np.median(same), np.median(different)
    power = np.log(np.log(.25) / np.log(.9)) / np.log(far / near)
    return float(near / (-np.log(.9)) ** (1 / power)), float(power)


def level(p, strength):
    """Average rating against the league's average, pulled towards it for small samples, plus the league's strength."""
    return p["rating"] / (p["rated"] + LEVEL_PRIOR) + strength


def league_strength(before, after, leagues, prior=3):
    """Rating points between leagues, from players who changed league and the change in their ratings."""
    moves, change, weight, stayed = [], [], [], []
    for pid in before.keys() & after.keys():
        a, b = before[pid], after[pid]
        if a["rated"] < 600 or b["rated"] < 300:
            continue
        difference = b["rating"] / b["rated"] - a["rating"] / a["rated"]
        if a["league"] == b["league"]:
            stayed.append(difference)
            continue
        row = np.zeros(len(leagues))
        row[leagues.index(a["league"])], row[leagues.index(b["league"])] = 1, -1
        moves.append(row)
        change.append(difference)
        weight.append(1 / (1 / a["rated"] + 1 / b["rated"]))
    x, y, w = np.array(moves), np.array(change) - np.mean(stayed), np.array(weight) / np.mean(weight)
    found = np.linalg.solve((x * w[:, None]).T @ x + prior * np.eye(len(leagues)), (x * w[:, None]).T @ y)
    return {league: round(float(v), 3) for league, v in zip(leagues, found - found.mean())}, len(moves)


def role(pool, place):
    """A plain name for where someone usually starts. The drawing's left edge is the right flank."""
    if pool == "GK":
        return "Goalkeeper"
    depth, width, side = place
    wide = width >= (.24 if pool == "DF" else .22)
    flank = "" if abs(side - .5) < width / 2 else "Right " if side < .5 else "Left "
    if pool == "DF":
        name = ("wing-back" if depth >= .38 else "back") if wide else "Centre-back"
    elif wide:
        name = "winger" if depth >= .6 else "midfielder"
    else:
        name = "Striker" if depth >= .78 else "Attacking midfielder" if depth >= .62 else "Central midfielder" if depth >= .5 else "Defensive midfielder"
    if not wide:
        return name
    return flank + name if flank else {"back": "Full-back", "wing-back": "Wing-back", "winger": "Winger", "midfielder": "Wide midfielder"}[name]
