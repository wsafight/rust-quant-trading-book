use std::f64::consts::PI;

/// 零利率、无分红的欧式期权输入。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OptionInput {
    /// 标的现价。
    pub spot: f64,
    /// 行权价格。
    pub strike: f64,
    /// 剩余到期年限。
    pub time_years: f64,
    /// 年化波动率，以小数表示。
    pub iv: f64,
}

/// 期权价格和零利率模型敏感度。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OptionGreeks {
    /// 期权理论价格。
    pub price: f64,
    /// 标的价格变化一单位时的价格一阶敏感度。
    pub delta: f64,
    /// 价格对标的价格的二阶导数。
    pub gamma: f64,
    /// 波动率上升一个百分点的价格敏感度。
    pub vega_per_pct: f64,
    /// 每经过一天的时间价值变化率。
    pub theta_per_day: f64,
}

/// 含连续复利利率的欧式期权输入。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OptionInputWithRate {
    /// 标的现价。
    pub spot: f64,
    /// 行权价格。
    pub strike: f64,
    /// 连续复利年化利率，以小数表示。
    pub rate: f64,
    /// 剩余到期年限。
    pub time_years: f64,
    /// 年化波动率，以小数表示。
    pub iv: f64,
}

/// 包含利率敏感度的期权估值。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OptionGreeksWithRho {
    /// 期权理论价格。
    pub price: f64,
    /// 标的价格变化一单位时的价格一阶敏感度。
    pub delta: f64,
    /// 价格对标的价格的二阶导数。
    pub gamma: f64,
    /// 波动率上升一个百分点的价格敏感度。
    pub vega_per_pct: f64,
    /// 每经过一天的时间价值变化率。
    pub theta_per_day: f64,
    /// 利率上升一个百分点的价格敏感度。
    pub rho_per_pct: f64,
}

/// 零利率看涨期权估值的兼容名称。
pub type CallGreeks = OptionGreeks;

impl OptionInput {
    /// 检查输入范围与数值有效性。
    #[must_use]
    pub fn validate(self) -> Option<Self> {
        let valid = self.spot > 0.0
            && self.strike > 0.0
            && self.time_years > 0.0
            && self.iv > 0.0
            && self.spot.is_finite()
            && self.strike.is_finite()
            && self.time_years.is_finite()
            && self.iv.is_finite();
        valid.then_some(self)
    }
}

impl OptionInputWithRate {
    /// 检查输入范围与数值有效性。
    #[must_use]
    pub fn validate(self) -> Option<Self> {
        let valid = self.spot > 0.0
            && self.strike > 0.0
            && self.time_years > 0.0
            && self.iv > 0.0
            && self.spot.is_finite()
            && self.strike.is_finite()
            && self.rate.is_finite()
            && self.time_years.is_finite()
            && self.iv.is_finite();
        valid.then_some(self)
    }
}

fn norm_pdf(x: f64) -> f64 {
    (-0.5 * x * x).exp() / (2.0 * PI).sqrt()
}

/// Abramowitz & Stegun approximation for standard normal CDF (max error < 1.5e-7),
/// computing the negative tail directly to reduce cancellation. The bound is
/// absolute, not relative; extreme tails can underflow or lose significance.
fn norm_cdf(x: f64) -> f64 {
    if x == 0.0 {
        return 0.5;
    }
    let ax = x.abs() / std::f64::consts::SQRT_2;
    let t = 1.0 / (1.0 + 0.3275911 * ax);
    let poly = (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t)
        + 0.254829592)
        * t;
    let tail = (0.5 * poly * (-ax * ax).exp()).clamp(0.0, 0.5);
    if x < 0.0 { tail } else { 1.0 - tail }
}

/// Computes European Black-Scholes call price and Greeks with an explicit risk-free rate `rate`
/// (zero dividends; vega and rho are per 1 percentage point; theta is per calendar day / 365).
pub fn black_scholes_call_with_rate(input: OptionInputWithRate) -> Option<OptionGreeksWithRho> {
    let inp = input.validate()?;
    let sqrt_t = inp.time_years.sqrt();
    let vol_sqrt_t = inp.iv * sqrt_t;
    if !vol_sqrt_t.is_finite() || vol_sqrt_t <= 0.0 {
        return None;
    }
    let d1 = ((inp.spot / inp.strike).ln() + (inp.rate + 0.5 * inp.iv * inp.iv) * inp.time_years)
        / vol_sqrt_t;
    let d2 = d1 - vol_sqrt_t;
    if !d1.is_finite() || !d2.is_finite() {
        return None;
    }

    let disc = (-inp.rate * inp.time_years).exp();
    let pdf_d1 = norm_pdf(d1);
    let nd1 = norm_cdf(d1);
    let nd2 = norm_cdf(d2);
    let price = (inp.spot * nd1 - inp.strike * disc * nd2).max(0.0);
    let delta = nd1;
    let gamma = pdf_d1 / (inp.spot * vol_sqrt_t);
    let vega_per_pct = (inp.spot * pdf_d1 * sqrt_t) / 100.0;
    let theta_per_year =
        -(inp.spot * pdf_d1 * inp.iv) / (2.0 * sqrt_t) - inp.rate * inp.strike * disc * nd2;
    let theta_per_day = theta_per_year / 365.0;
    let rho_per_pct = (inp.strike * inp.time_years * disc * nd2) / 100.0;

    if ![
        price,
        delta,
        gamma,
        vega_per_pct,
        theta_per_day,
        rho_per_pct,
    ]
    .into_iter()
    .all(f64::is_finite)
    {
        return None;
    }

    Some(OptionGreeksWithRho {
        price,
        delta,
        gamma,
        vega_per_pct,
        theta_per_day,
        rho_per_pct,
    })
}

/// Computes European Black-Scholes put price and Greeks directly from `K e^{-rT} N(-d2) - S N(-d1)`
/// to reduce cancellation from parity. Deep OTM prices still inherit CDF approximation error.
pub fn black_scholes_put_with_rate(input: OptionInputWithRate) -> Option<OptionGreeksWithRho> {
    let inp = input.validate()?;
    let sqrt_t = inp.time_years.sqrt();
    let vol_sqrt_t = inp.iv * sqrt_t;
    if !vol_sqrt_t.is_finite() || vol_sqrt_t <= 0.0 {
        return None;
    }
    let d1 = ((inp.spot / inp.strike).ln() + (inp.rate + 0.5 * inp.iv * inp.iv) * inp.time_years)
        / vol_sqrt_t;
    let d2 = d1 - vol_sqrt_t;
    if !d1.is_finite() || !d2.is_finite() {
        return None;
    }

    let disc = (-inp.rate * inp.time_years).exp();
    let pdf_d1 = norm_pdf(d1);
    let n_neg_d1 = norm_cdf(-d1);
    let n_neg_d2 = norm_cdf(-d2);
    let price = (inp.strike * disc * n_neg_d2 - inp.spot * n_neg_d1).max(0.0);
    let delta = -n_neg_d1;
    let gamma = pdf_d1 / (inp.spot * vol_sqrt_t);
    let vega_per_pct = (inp.spot * pdf_d1 * sqrt_t) / 100.0;
    let theta_per_year =
        -(inp.spot * pdf_d1 * inp.iv) / (2.0 * sqrt_t) + inp.rate * inp.strike * disc * n_neg_d2;
    let theta_per_day = theta_per_year / 365.0;
    let rho_per_pct = -(inp.strike * inp.time_years * disc * n_neg_d2) / 100.0;

    if ![
        price,
        delta,
        gamma,
        vega_per_pct,
        theta_per_day,
        rho_per_pct,
    ]
    .into_iter()
    .all(f64::is_finite)
    {
        return None;
    }

    Some(OptionGreeksWithRho {
        price,
        delta,
        gamma,
        vega_per_pct,
        theta_per_day,
        rho_per_pct,
    })
}

/// Computes European Black-Scholes call price and Greeks under zero risk-free rate and zero dividends.
#[must_use]
pub fn black_scholes_call(input: OptionInput) -> Option<CallGreeks> {
    let g = black_scholes_call_with_rate(OptionInputWithRate {
        spot: input.spot,
        strike: input.strike,
        rate: 0.0,
        time_years: input.time_years,
        iv: input.iv,
    })?;
    Some(CallGreeks {
        price: g.price,
        delta: g.delta,
        gamma: g.gamma,
        vega_per_pct: g.vega_per_pct,
        theta_per_day: g.theta_per_day,
    })
}

/// Computes European Black-Scholes put price and Greeks under zero risk-free rate and zero dividends,
/// using the direct formula instead of parity subtraction to preserve tail monotonicity.
#[must_use]
pub fn black_scholes_put(input: OptionInput) -> Option<OptionGreeks> {
    let g = black_scholes_put_with_rate(OptionInputWithRate {
        spot: input.spot,
        strike: input.strike,
        rate: 0.0,
        time_years: input.time_years,
        iv: input.iv,
    })?;
    Some(OptionGreeks {
        price: g.price,
        delta: g.delta,
        gamma: g.gamma,
        vega_per_pct: g.vega_per_pct,
        theta_per_day: g.theta_per_day,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_non_positive_time_or_iv() {
        let bad = OptionInput {
            spot: 100.0,
            strike: 100.0,
            time_years: 0.0,
            iv: 0.45,
        };
        assert_eq!(black_scholes_call(bad), None);
        assert_eq!(black_scholes_put(bad), None);
    }

    #[test]
    fn atm_call_has_delta_near_half_and_positive_gamma_negative_theta() {
        let g = black_scholes_call(OptionInput {
            spot: 100.0,
            strike: 100.0,
            time_years: 14.0 / 365.0,
            iv: 0.45,
        })
        .expect("valid atm call");
        assert!(g.delta > 0.5 && g.delta < 0.55);
        assert!(g.gamma > 0.0);
        assert!(g.vega_per_pct > 0.0);
        assert!(g.theta_per_day < 0.0);
    }

    #[test]
    fn put_satisfies_put_call_parity_and_greeks_relations() {
        let inp = OptionInput {
            spot: 105.0,
            strike: 100.0,
            time_years: 30.0 / 365.0,
            iv: 0.55,
        };
        let call = black_scholes_call(inp).expect("valid call");
        let put = black_scholes_put(inp).expect("valid put");

        assert!(((call.price - put.price) - (inp.spot - inp.strike)).abs() < 1e-10);
        assert!(((call.delta - put.delta) - 1.0).abs() < 1e-12);
        assert!(put.delta < 0.0 && put.delta > -1.0);
        assert_eq!(put.gamma, call.gamma);
        assert_eq!(put.vega_per_pct, call.vega_per_pct);
        assert_eq!(put.theta_per_day, call.theta_per_day);
    }

    #[test]
    fn norm_cdf_matches_reference_quantiles() {
        assert!((norm_cdf(0.0) - 0.5).abs() < 1e-7);
        assert!((norm_cdf(1.959_963_984_5) - 0.975).abs() < 1e-6);
        assert!((norm_cdf(-1.959_963_984_5) - 0.025).abs() < 1e-6);
    }

    #[test]
    fn rejects_underflowing_vol_sqrt_time() {
        let extreme = OptionInput {
            spot: 100.0,
            strike: 100.0,
            time_years: f64::MIN_POSITIVE,
            iv: f64::MIN_POSITIVE,
        };
        assert_eq!(black_scholes_call(extreme), None);
    }

    #[test]
    fn deep_otm_put_remains_monotone_in_spot_and_norm_cdf_exact_at_zero() {
        assert_eq!(norm_cdf(0.0), 0.5);
        let p_175 = black_scholes_put(OptionInput {
            spot: 175.0,
            strike: 100.0,
            time_years: 30.0 / 365.0,
            iv: 0.25,
        })
        .unwrap();
        let p_178 = black_scholes_put(OptionInput {
            spot: 178.0,
            strike: 100.0,
            time_years: 30.0 / 365.0,
            iv: 0.25,
        })
        .unwrap();
        assert!(p_175.price >= p_178.price);
    }

    #[test]
    fn nonzero_rate_satisfies_put_call_parity_and_positive_deep_itm_put_theta() {
        let inp = OptionInputWithRate {
            spot: 60.0,
            strike: 100.0,
            rate: 0.05,
            time_years: 1.0,
            iv: 0.20,
        };
        let call = black_scholes_call_with_rate(inp).unwrap();
        let put = black_scholes_put_with_rate(inp).unwrap();
        let parity_rhs = inp.spot - inp.strike * (-inp.rate * inp.time_years).exp();
        assert!(((call.price - put.price) - parity_rhs).abs() < 1e-6);
        assert!(call.rho_per_pct > 0.0 && put.rho_per_pct < 0.0);
        // Deep ITM European put under positive interest rate can have positive theta.
        assert!(put.theta_per_day > 0.0);
    }
}
