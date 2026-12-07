# Scoring & Distance Mathematics

## 1. Haversine Distance (`DistanceCalculator`)

Given two validated WGS-84 coordinate pairs $(\phi_1, \lambda_1)$ and $(\phi_2, \lambda_2)$ in radians on Earth radius $R = 6,371,000\text{ m}$:

$$a = \sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)$$
$$d = 2 R \cdot \operatorname{atan2}(\sqrt{a}, \sqrt{1 - a})$$

Edge cases covered by unit tests:
- Identical coordinates -> $0\text{ m}$.
- Antipodal / polar coordinates -> $\approx 20,015\text{ km}$.
- International Date Line wraparound (`+179.9°` to `-179.9°`) -> short great-circle path.
- `NaN`, `Inf`, or out-of-range coordinates -> domain `InvalidCoordinatesError`.

## 2. Classic Exponential Scoring (`ScoringService`)

$$\text{score} = \operatorname{clamp}\left(\operatorname{round}\left(5000 \cdot \exp\left(-\frac{\text{distance\_km}}{\text{scale\_km}}\right)\right), 0, 5000\right)$$

- `scale_km` defaults per map size (e.g., `2000.0` km for World, `500.0` km for Europe/US, `150.0–300.0` km for single countries, `50.0` km for city/small custom maps).
- An exact guess ($\text{distance\_km} = 0$, or within a tiny 25m grace radius if desired—implemented cleanly so $d = 0 \implies 5000$ and configurable grace `0.025 km` optional, defaulting to strict formula `round(5000 * exp(-d/scale))` where $d \le 0.025\text{ km}$ also evaluates to 5000).
- Roamvane does **not** claim this independently designed formula replicates any proprietary game's scoring curve.

## 3. Duels & Team Duels Damage (`DuelDamageCalculator`)

- Default starting health: `6000`.
- Round multiplier schedule:
  - Rounds 1–4: `1.0x`
  - Rounds 5–6: `1.5x`
  - Rounds 7–8: `2.0x`
  - Rounds 9+: `2.5x` (capped at `3.0x` from round 11+)
- Damage dealt to lower-scoring player/team: `round(abs(score_a - score_b) * multiplier)`.
- Team Duels supports `MAX_MEMBER_SCORE` (best guess per team) or `AVERAGE_MEMBER_SCORE`.
