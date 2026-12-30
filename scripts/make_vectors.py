#!/usr/bin/env python3
"""Independent oracle for the Drops engine.

Written against the published rules, in another language, with exact fractions
and a different method: withdrawals are first resolved into closed intervals per
tranche, then each day is evaluated from interval overlaps. It shares no code
with src/lib/drops. Output: test/vectors.json
"""
import json, random, datetime as dt
from fractions import Fraction as F
DAY = 86400
d0 = lambda s: int(dt.datetime.fromisoformat(s + "T00:00:00+00:00").timestamp())
name = lambda t: dt.datetime.fromtimestamp(t, dt.timezone.utc).strftime("%Y-%m-%d")
V11 = d0("2027-01-12")
MULT = {"savings": 1, "yearn-usds1": 1, "flex-susds": 3, "flex-borrow": 2}
def starts(place, v):
    if place == "savings": return d0("2026-06-29")
    if place == "gousdc": return d0("2026-12-22" if v == "1.0" else "2026-08-20")
    if place == "gousdt": return None if v == "1.0" else d0("2026-08-20")
    return d0("2026-12-22")
YP = ("gousdc", "gousdt")

def intervals(evs, end):
    """tranches -> list of (from, to, units) and the tag windows of one position."""
    tr, wins, tagged = [], [], None
    for e in evs:
        t = e["t"]
        if e["kind"] == "in": tr.append({"open": t, "u": F(str(e["units"])), "last": t, "iv": []})
        elif e["kind"] == "out":
            left = F(str(e["units"]))
            for x in reversed(tr):
                if left <= 0: break
                if x["u"] <= 0: continue
                take = min(x["u"], left); x["iv"].append((x["last"], t, x["u"])); x["last"] = t
                x["u"] -= take; left -= take
        elif e["kind"] == "tag" and tagged is None: tagged = t
        elif e["kind"] == "untag" and tagged is not None: wins.append((tagged, t)); tagged = None
    for x in tr:
        if x["u"] > 0: x["iv"].append((x["last"], end, x["u"]))
    if tagged is not None: wins.append((tagged, end))
    return tr, wins

def evaluate(events, until, lev, version):
    keys = sorted({e["key"] for e in events})
    pos = {}
    for k in keys:
        evs = [e for e in events if e["key"] == k and e["t"] < until]
        tr, wins = intervals(evs, until)
        if k.split(":")[0] != "savings": wins = [(0, until)]
        for x in tr: x["ed"] = F(0)
        pos[k] = (tr, wins)
    out = {}; first = min(e["t"] for e in events) // DAY * DAY
    s = first
    while s + DAY <= until:
        v = version(s); rows = []; total = F(0)
        for k, (tr, wins) in pos.items():
            place = k.split(":")[0]; st = starts(place, v)
            # decay for windows that reopen during this day
            for i in range(1, len(wins)):
                a = wins[i][0]
                if s <= a < s + DAY:
                    keep = max(F(0), 1 - F(a - wins[i-1][1], DAY * 10))
                    for x in tr:
                        if x["open"] <= wins[i-1][1]: pass
                        x["ed"] = min(x["ed"], F(300)) * keep if x["open"] < a else x["ed"]
            if st is None: continue
            for x in tr:
                area = F(0)
                for a, b, u in x["iv"]:
                    for wa, wb in wins:
                        lo, hi = max(a, wa, s, st), min(b, wb, s + DAY)
                        if hi > lo: area += u * (hi - lo)
                if area > 0: rows.append((k, x, area / DAY)); total += area / DAY
        if total >= 100:
            day = {}
            for k, x, usd in rows:
                place = k.split(":")[0]
                m = min(F(str(lev)), F(5)) if place in YP else F(MULT[place])
                day[k] = day.get(k, F(0)) + usd * min(1 + x["ed"] / 300, F(2)) * m
                x["ed"] += 1
            out[s] = day
        s += DAY
    return out

def solve(events, until, lev):
    live = evaluate(events, until, lev, lambda s: "1.1" if s >= V11 else "1.0")
    tot = {}
    add = lambda k, v: tot.__setitem__(k, tot.get(k, F(0)) + v)
    if until < V11 or not any(e["key"].split(":")[0] in YP for e in events):
        for d in live.values():
            for k, v in d.items(): add(k, v)
        return tot
    re = evaluate(events, until, lev, lambda s: "1.1")
    for s, d in live.items():
        for k, v in d.items():
            if k.split(":")[0] not in YP: add(k, v)
    for s, d in re.items():
        for k, v in d.items():
            if k.split(":")[0] in YP: add(k, v)
    return tot

cases = []
def case(title, events, until, lev=1):
    events = sorted(events, key=lambda e: e["t"])
    r = solve(events, until, lev)
    cases.append({"title": title, "events": events, "until": until, "leverage": lev,
                  "total": float(sum(r.values(), F(0))), "byKey": {k: float(v) for k, v in r.items()}})
S = "savings:ethereum"; A = d0("2026-06-29")
sav = lambda t, u, k="in": {"t": t, "key": S, "kind": k, "units": u}
tag = lambda t, k=S: {"t": t, "key": k, "kind": "tag"}
unt = lambda t, k=S: {"t": t, "key": k, "kind": "untag"}
case("500 USD for 180 days", [tag(A), sav(A, 500)], A + 180*DAY)
case("10,000 USD for 10 days", [tag(A), sav(A, 10000)], A + 10*DAY)
case("tenure stops at 2x", [tag(A), sav(A, 1000)], A + 400*DAY)
case("99.99 USD counts nothing", [tag(A), sav(A, 99.99)], A + DAY)
case("100 USD counts", [tag(A), sav(A, 100)], A + DAY)
case("newest funds leave first", [tag(A), sav(A, 1000), sav(A+100*DAY, 500), sav(A+150*DAY, 700, "out")], A + 200*DAY)
case("tenure pauses under 100 USD", [tag(A), sav(A, 1000), sav(A+30*DAY, 950, "out"), sav(A+40*DAY, 950)], A + 60*DAY)
case("half-day deposit counts for half", [tag(A), sav(A+DAY//2, 2400)], A + DAY)
case("nothing before the season", [tag(A-60*DAY), sav(A-60*DAY, 1000)], A + 5*DAY)
case("untagged funds count nothing", [sav(A, 5000)], A + 20*DAY)
case("funds start when the wallet is tagged", [sav(A, 5000), tag(A+7*DAY+3600)], A + 20*DAY)
case("retagged for 5 days, then back", [tag(A), sav(A, 1000), unt(A+100*DAY), tag(A+105*DAY)], A + 130*DAY)
case("retagged for 12 days, then back", [tag(A), sav(A, 1000), unt(A+100*DAY), tag(A+112*DAY)], A + 130*DAY)
G = lambda p, t, u, k="in": {"t": t, "key": p + ":ethereum", "kind": k, "units": u}
Y = d0("2026-08-20")
case("goUSDC, last day under 1.0", [G("gousdc", Y, 1000)], V11 - DAY, 3)
case("goUSDC, credit booked on 12 January", [G("gousdc", Y, 1000)], V11, 3)
case("goUSDT before 1.1", [G("gousdt", Y, 1000)], V11 - DAY, 3)
case("goUSDT after 1.1", [G("gousdt", Y, 1000)], V11 + 5*DAY, 3)
case("leverage above the cap", [G("gousdc", Y, 1000)], V11 + 10*DAY, 6.2)
case("threshold ignores leverage", [G("gousdc", Y, 50)], V11 + 10*DAY, 5)
case("places add up for the threshold", [tag(A), sav(A, 60), G("yearn-usds1", A, 60)], d0("2026-12-25"))
case("Flex vault at 3x", [G("flex-susds", d0("2026-12-22"), 1000)], d0("2026-12-30"))
rnd = random.Random(20261230)
nets = ["ethereum", "base", "arbitrum", "optimism", "unichain"]
for n in range(120):
    ev = []; horizon = rnd.randint(20, 330)
    for k in rnd.sample([f"savings:{x}" for x in nets] + [f"{p}:ethereum" for p in ("gousdc", "gousdt", "yearn-usds1", "flex-susds")], rnd.randint(1, 4)):
        t = A + rnd.randint(-20*DAY, 60*DAY); bal = 0.0; tagged = False
        for _ in range(rnd.randint(1, 9)):
            if k.startswith("savings") and (not tagged or rnd.random() < .15):
                ev.append({"t": t, "key": k, "kind": "untag" if tagged else "tag"}); tagged = not tagged
                t += rnd.randint(1, 6*DAY)
            if bal > 1 and rnd.random() < .4:
                u = round(bal * rnd.random(), 2)
                if u > 0: ev.append({"t": t, "key": k, "kind": "out", "units": u}); bal = round(bal - u, 2)
            else:
                u = round(rnd.choice([40, 90, 300, 5000]) * (0.5 + rnd.random()), 2)
                ev.append({"t": t, "key": k, "kind": "in", "units": u}); bal = round(bal + u, 2)
            t += rnd.randint(60, 25*DAY)
    case(f"random {n}", ev, A + horizon*DAY + rnd.randint(0, DAY-1), rnd.choice([1, 2.37, 4.4, 5.9]))
json.dump(cases, open("test/vectors.json", "w"))
print(len(cases), "cases")
