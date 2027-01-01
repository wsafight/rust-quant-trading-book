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
    let mut args = std::env::args().skip(1);
    let (mut verify, mut baseline) = (false, false);
    let (mut csv_path, mut manifest) = (None, None);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--verify" if !verify => verify = true,
            "--baseline" if !baseline => baseline = true,
            "--file" if csv_path.is_none() => {
                csv_path = Some(args.next().ok_or("missing CSV path")?)
            }
            "--manifest" if manifest.is_none() => {
                manifest = Some(args.next().ok_or("missing manifest path")?)
            }
            _ => {
                return Err(
                    "usage: trend_report [--file PATH] [--baseline] [--verify] [--manifest PATH]"
                        .into(),
                );
            }
        }
    }
    let raw_csv = match &csv_path {
        Some(path) => std::fs::read_to_string(path)?,
        None => SAMPLE.to_string(),
    };
    let series = prices(&raw_csv)?;
    let is_v1 = series.len() == 24 && series == prices(SAMPLE)?;
    if baseline && !is_v1 {
        return Err("expected complete trend.csv v1 (24 matching closes)".into());
    }
    let (fast, slow, bps) = (2, 5, 10);
    let log = replay(&series, &Crossover::new(fast, slow)?, bps)?;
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
    if let Some(path) = manifest {
        let revision = std::process::Command::new("git")
            .current_dir(env!("CARGO_MANIFEST_DIR"))
            .args(["rev-parse", "HEAD"])
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned());
        let info = serde_json::json!({
            "schema": 1, "checkout_revision": revision,
            "source": csv_path.as_deref().unwrap_or("embedded:trend.csv"),
            "dataset": if is_v1 { "trend.csv v1" } else { "custom" },
            "rows": log.len(), "split_day": if is_v1 { Some(12) } else { None },
            "fast": fast, "slow": slow, "cost_bps": bps, "lag_days": 1,
            "money_scale": SCALE, "initial_cash": quant_engine::trend::INITIAL,
        });
        let mut file = std::fs::File::create_new(path)?;
        serde_json::to_writer_pretty(&mut file, &info)?;
        writeln!(file)?;
    }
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
