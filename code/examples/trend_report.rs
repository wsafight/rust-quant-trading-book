//! Write JSON Lines to stdout; the report goes to stderr so it cannot pollute the log.
use quant_engine::trend::{Crossover, Mark, SAMPLE, SCALE, performance, prices, replay};
use std::error::Error;
use std::io::{self, BufRead, Write};

fn format_scaled_money(scaled: i128) -> String {
    let sign = if scaled < 0 { "-" } else { "" };
    let abs = scaled.unsigned_abs();
    let scale = SCALE as u128;
    let whole = abs / scale;
    let frac = abs % scale;
    if frac % 10 == 0 {
        format!("{sign}{whole}.{:03}", frac / 10)
    } else {
        format!("{sign}{whole}.{frac:04}")
    }
}

fn main() -> Result<(), Box<dyn Error>> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    let (verify, csv_path) = match args.as_slice() {
        [] => (false, None),
        [flag] if flag == "--verify" => (true, None),
        [flag, path] if flag == "--file" => (false, Some(path.as_str())),
        [flag1, path, flag2] if flag1 == "--file" && flag2 == "--verify" => {
            (true, Some(path.as_str()))
        }
        [flag1, flag2, path] if flag1 == "--verify" && flag2 == "--file" => {
            (true, Some(path.as_str()))
        }
        _ => return Err("usage: trend_report [--file <csv-path>] [--verify]".into()),
    };
    let raw_csv = match csv_path {
        Some(path) => std::fs::read_to_string(path)?,
        None => SAMPLE.to_string(),
    };
    let series = prices(&raw_csv)?;
    let log = replay(&series, &Crossover::new(2, 5)?, 10)?;
    if verify {
        let mut lines = io::stdin().lock().lines();
        for row in &log {
            let line = lines.next().ok_or("incomplete replay log")??;
            if serde_json::from_str::<Mark>(&line)? != *row {
                return Err(format!("replay mismatch on day {}", row.day).into());
            }
        }
        if lines.next().transpose()?.is_some() {
            return Err("trailing log records".into());
        }
    } else {
        let mut out = io::stdout().lock();
        for row in &log {
            serde_json::to_writer(&mut out, row)?;
            writeln!(&mut out)?;
        }
    }
    let stats = performance(&log).ok_or("invalid study")?;
    eprintln!(
        "days={} fills={} fees={} pnl={} max_dd={:.4}%",
        log.len(),
        stats.fills,
        format_scaled_money(stats.fees),
        format_scaled_money(stats.net_pnl),
        stats.max_drawdown * 100.0
    );
    Ok(())
}
