//! Shared by staff mark entry and the judge app: src/server/services/{scoring,roundResults}.ts.
use std::collections::HashMap;

use chrono::Utc;
use sqlx::{PgConnection, Row};

use crate::{
    domain::{
        ranking::{RankInput, RankingMode, rank},
        scoring::{average_score, judge_total},
    },
    http::new_id,
};

pub struct Criterion {
    pub id: String,
    pub name: String,
    pub name_ta: Option<String>,
    pub description: Option<String>,
    pub max: f64,
    pub step: f64,
}

/// Criteria of a round: the scheme override if set, else the competition's scheme.
pub async fn round_criteria(c: &mut PgConnection, round_id: &str) -> Result<Vec<Criterion>, sqlx::Error> {
    let rows = sqlx::query(
        r#"SELECT k.id, k.name, k."nameTa", k.description, k."maxMarks"::float8 AS max, k.step::float8 AS step
           FROM "Round" r JOIN "Competition" c ON c.id = r."competitionId"
           JOIN "Criterion" k ON k."schemeId" = COALESCE(r."schemeOverrideId", c."markingSchemeId")
           WHERE r.id = $1 ORDER BY k."sortOrder", k.name"#,
    )
    .bind(round_id)
    .fetch_all(c)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| Criterion { id: r.get("id"), name: r.get("name"), name_ta: r.get("nameTa"), description: r.get("description"), max: r.get("max"), step: r.get("step") })
        .collect())
}

/// (seatId, attendance) of a round.
pub async fn seats_of(c: &mut PgConnection, round_id: &str) -> Result<Vec<(String, String)>, sqlx::Error> {
    sqlx::query_as(r#"SELECT id, attendance::text FROM "RoundSeat" WHERE "roundId" = $1 ORDER BY "seatNumber""#).bind(round_id).fetch_all(c).await
}

/// seatId -> criterionId -> value for one sheet.
pub async fn sheet_grid(c: &mut PgConnection, sheet_id: &str) -> Result<HashMap<String, HashMap<String, Option<f64>>>, sqlx::Error> {
    let rows: Vec<(String, String, f64)> =
        sqlx::query_as(r#"SELECT "seatId", COALESCE("criterionId", 'TOTAL'), value::float8 FROM "Mark" WHERE "sheetId" = $1"#).bind(sheet_id).fetch_all(c).await?;
    let mut grid: HashMap<String, HashMap<String, Option<f64>>> = HashMap::new();
    for (seat, criterion, value) in rows {
        grid.entry(seat).or_default().insert(criterion, Some(value));
    }
    Ok(grid)
}

/// Recompute RoundResult from SUBMITTED sheets. Call inside the transaction of any change to sheets or attendance.
pub async fn recompute_round(c: &mut PgConnection, round_id: &str) -> Result<(), sqlx::Error> {
    let mode: String = sqlx::query_scalar(
        r#"SELECT e."rankingMode"::text FROM "Round" r JOIN "Competition" k ON k.id = r."competitionId"
           JOIN "AgeCategory" a ON a.id = k."ageCategoryId" JOIN "Edition" e ON e.id = a."editionId" WHERE r.id = $1"#,
    )
    .bind(round_id)
    .fetch_one(&mut *c)
    .await?;
    let mode = if mode == "DENSE" { RankingMode::Dense } else { RankingMode::Standard };
    let seats = seats_of(c, round_id).await?;
    let marks: Vec<(String, String, f64)> = sqlx::query_as(
        r#"SELECT s.id, m."seatId", m.value::float8 FROM "MarkSheet" s JOIN "Mark" m ON m."sheetId" = s.id
           WHERE s."roundId" = $1 AND s.status::text = 'SUBMITTED' ORDER BY s.id"#,
    )
    .bind(round_id)
    .fetch_all(&mut *c)
    .await?;

    let mut per_sheet: std::collections::BTreeMap<(String, String), Vec<f64>> = Default::default();
    for (sheet, seat, value) in marks {
        per_sheet.entry((seat, sheet)).or_default().push(value);
    }
    let mut totals: HashMap<String, Vec<f64>> = HashMap::new();
    for ((seat, _), values) in per_sheet {
        totals.entry(seat).or_default().push(judge_total(&values));
    }

    let finals: HashMap<String, f64> = sqlx::query_as(r#"SELECT id, "finalMark"::float8 FROM "RoundSeat" WHERE "roundId" = $1 AND "finalMark" IS NOT NULL"#)
        .bind(round_id)
        .fetch_all(&mut *c)
        .await?
        .into_iter()
        .collect();

    let scored: Vec<(String, usize, Option<f64>, bool)> = seats
        .into_iter()
        .map(|(id, attendance)| {
            let present = attendance == "PRESENT";
            let t = totals.get(&id).filter(|_| present).map(Vec::as_slice).unwrap_or(&[]);
            let score = finals.get(&id).copied().filter(|_| present).or_else(|| average_score(t));
            (id, t.len(), score, present)
        })
        .collect();
    let input: Vec<RankInput> = scored.iter().map(|s| RankInput { id: s.0.clone(), score: s.2, present: s.3 }).collect();
    let places: HashMap<String, _> = rank(&input, mode).into_iter().map(|r| (r.id, r.place)).collect();

    let keep: Vec<String> = scored.iter().filter(|s| s.2.is_some()).map(|s| s.0.clone()).collect();
    sqlx::query(r#"DELETE FROM "RoundResult" WHERE "seatId" IN (SELECT id FROM "RoundSeat" WHERE "roundId" = $1) AND NOT ("seatId" = ANY($2))"#)
        .bind(round_id)
        .bind(&keep)
        .execute(&mut *c)
        .await?;
    let now = Utc::now().naive_utc();
    for (seat, judges, average, _) in scored {
        let Some(average) = average else { continue };
        sqlx::query(
            r#"INSERT INTO "RoundResult" (id, "seatId", "judgeCount", average, rank, "computedAt") VALUES ($1, $2, $3, $4::float8::numeric, $5, $6)
               ON CONFLICT ("seatId") DO UPDATE SET "judgeCount" = $3, average = $4::float8::numeric, rank = $5, "computedAt" = $6"#,
        )
        .bind(new_id())
        .bind(&seat)
        .bind(judges as i32)
        .bind(average)
        .bind(places.get(&seat).copied().flatten().map(|p| p as i32))
        .bind(now)
        .execute(&mut *c)
        .await?;
    }
    Ok(())
}
