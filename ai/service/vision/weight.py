"""
weight.py - a rough weight estimate from one photo.

A photo cannot measure weight: the same banana looks bigger close up and smaller far away. So the estimate is
    number of fruit seen  x  typical weight of one fruit
with a low/high range. The worker always confirms (or corrects) the number before anything is saved.

Typical weights are averages for fruit sold at Malaysian stalls. A shop can send its own average
(unit_grams) for a product, which is better than these defaults.
"""

# grams per piece: (typical, low, high)
UNIT_GRAMS = {
    "banana": (120, 90, 160),
    "apple": (180, 140, 230),
    "orange": (150, 120, 200),
}
DEFAULT_UNIT = (150, 100, 220)   # a fruit we have no table entry for


def unit_range(fruit, unit_grams=None):
    """(typical, low, high) grams for one piece. A shop's own average gets a +-20% range."""
    if unit_grams and unit_grams > 0:
        g = float(unit_grams)
        return g, g * 0.8, g * 1.2
    return UNIT_GRAMS.get(fruit, DEFAULT_UNIT)


def estimate(items, unit_grams=None):
    """Sum over the detected items. Each item counts as `boxes_merged` pieces (a merged group of boxes).
    Items without a box (nothing detected) are skipped. Returns None when nothing can be counted."""
    counted = [it for it in items if it.get("bbox")]
    if not counted:
        return None
    by_fruit = {}
    for it in counted:
        by_fruit[it["fruit"]] = by_fruit.get(it["fruit"], 0) + max(1, int(it.get("boxes_merged") or 1))
    grams = low = high = 0.0
    for fruit, n in by_fruit.items():
        g, lo, hi = unit_range(fruit, unit_grams)
        grams += n * g; low += n * lo; high += n * hi
    # a bunch of bananas is often one box: the count is a floor, so say so
    bunch = any(it["fruit"] == "banana" and (it.get("boxes_merged") or 1) == 1
                and (it.get("bbox_norm") or {}).get("area", 0) > 0.25 for it in counted)
    return dict(
        count=sum(by_fruit.values()), by_fruit=by_fruit,
        grams=round(grams), low_g=round(low), high_g=round(high),
        method="count_x_unit_weight" + ("_shop" if unit_grams else "_typical"),
        note="a big box may be a whole bunch - count the pieces" if bunch else None,
    )
