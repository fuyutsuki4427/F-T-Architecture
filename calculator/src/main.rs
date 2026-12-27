//! Stateless offline TracBase engine. No database, paths or desktop dialogs.
mod engine;
mod excel;
mod model;
use model::{Record, Result, Row};
use serde::Deserialize;
use std::io::{Read, Write};
fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
#[derive(Deserialize)]
struct Query {
    rows: Vec<Record>,
    query: String,
    rules: Vec<engine::Rule>,
    rank: bool,
}
#[derive(Deserialize)]
struct Export {
    rows: Vec<Row>,
    keys: Vec<String>,
    mode: String,
}
fn json<T: serde::Serialize>(v: T) -> Result<Vec<u8>> {
    serde_json::to_vec(&v).map_err(error)
}
fn run() -> Result<Vec<u8>> {
    let mut input = Vec::new();
    std::io::stdin().read_to_end(&mut input).map_err(error)?;
    match std::env::args().nth(1).as_deref() {
        Some("search") => {
            let q: Query = serde_json::from_slice(&input).map_err(error)?;
            if q.rules.len() > 128 {
                return Err("条件最多 128 项".into());
            }
            json(engine::search(&q.rows, &q.query, &q.rules, q.rank)?)
        }
        Some("clean") => {
            let data: Vec<Row> = serde_json::from_slice(&input).map_err(error)?;
            json(data.iter().map(model::clean).collect::<Vec<_>>())
        }
        Some("read") => json(excel::read(input)?),
        Some("write") => {
            let q: Export = serde_json::from_slice(&input).map_err(error)?;
            excel::write(&q.rows, &q.keys, &q.mode)
        }
        _ => Err("未知参数操作".into()),
    }
}
fn main() {
    match run() {
        Ok(data) => std::io::stdout().write_all(&data).unwrap(),
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1)
        }
    }
}
