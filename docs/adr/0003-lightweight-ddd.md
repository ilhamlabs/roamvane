# ADR-0003: Lightweight Domain-Driven Design

- **Status:** Accepted
- **Context:** Over-engineered DDD (event sourcing, CQRS buses, excessive factories) adds boilerplate contrary to KISS/YAGNI.
- **Decision:** Use plain Python `@dataclass` entities, frozen value objects, explicit invariants, and focused domain services (`ScoringService`, `DistanceCalculator`, `MatchStateMachine`, `RankingService`, `DuelDamageCalculator`).
- **Consequences:** Clear domain vocabulary and strong invariants without unnecessary indirection.
