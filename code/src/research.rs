use std::fmt;

/// 检验参数不在合法概率区间内。
#[derive(Debug, Clone, PartialEq)]
pub enum ResearchError {
    /// 目标水平不是 (0, 1] 内的有限值。
    InvalidFalseDiscoveryRate(f64),
    /// 指定下标的 p 值不在 [0, 1] 内或非有限。
    InvalidPValue {
        /// 原输入中从零开始的下标。
        index: usize,
        /// 未通过检查的原值。
        value: f64,
    },
}

impl fmt::Display for ResearchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidFalseDiscoveryRate(value) => {
                write!(f, "false discovery rate must be in (0, 1]: {value}")
            }
            Self::InvalidPValue { index, value } => {
                write!(f, "p-value at index {index} is outside [0, 1]: {value}")
            }
        }
    }
}

impl std::error::Error for ResearchError {}

/// BH 逐步上升检验结果，保留原输入顺序。
#[derive(Debug, Clone, PartialEq)]
pub struct BhResult {
    /// 拒绝原假设的零基下标，按输入顺序排列。
    pub rejected_indices: Vec<usize>,
    /// 通过检验的最大观测 p 值，没有拒绝项时为空。
    pub cutoff: Option<f64>,
}

/// Applies the Benjamini-Hochberg step-up procedure to one declared family.
///
/// # Errors
/// 目标水平不在 `(0, 1]`、p 值不在 `[0, 1]` 或输入非有限。
pub fn benjamini_hochberg(
    p_values: &[f64],
    false_discovery_rate: f64,
) -> Result<BhResult, ResearchError> {
    if !false_discovery_rate.is_finite()
        || false_discovery_rate <= 0.0
        || false_discovery_rate > 1.0
    {
        return Err(ResearchError::InvalidFalseDiscoveryRate(
            false_discovery_rate,
        ));
    }
    for (index, &value) in p_values.iter().enumerate() {
        if !value.is_finite() || !(0.0..=1.0).contains(&value) {
            return Err(ResearchError::InvalidPValue { index, value });
        }
    }
    if p_values.is_empty() {
        return Ok(BhResult {
            rejected_indices: Vec::new(),
            cutoff: None,
        });
    }

    let mut ranked: Vec<_> = p_values.iter().copied().enumerate().collect();
    ranked.sort_by(|left, right| left.1.total_cmp(&right.1));
    let count = ranked.len() as f64;
    let cutoff = ranked
        .iter()
        .enumerate()
        .filter_map(|(rank, &(_, p_value))| {
            let threshold = (rank + 1) as f64 * false_discovery_rate / count;
            (p_value <= threshold).then_some(p_value)
        })
        .next_back();
    let rejected_indices = cutoff.map_or_else(Vec::new, |cutoff| {
        p_values
            .iter()
            .enumerate()
            .filter_map(|(index, &p_value)| (p_value <= cutoff).then_some(index))
            .collect()
    });
    Ok(BhResult {
        rejected_indices,
        cutoff,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bh_rejects_only_the_step_up_prefix() {
        let result = benjamini_hochberg(&[0.001, 0.010, 0.030, 0.200], 0.05).unwrap();
        assert_eq!(result.rejected_indices, [0, 1, 2]);
        assert_eq!(result.cutoff, Some(0.030));
    }

    #[test]
    fn bh_accepts_empty_families_and_the_inclusive_upper_bound() {
        let result = benjamini_hochberg(&[], 1.0).unwrap();
        assert_eq!(result.cutoff, None);
        assert!(result.rejected_indices.is_empty());
        assert_eq!(
            benjamini_hochberg(&[1.0], 1.0).unwrap().rejected_indices,
            [0]
        );
        assert!(benjamini_hochberg(&[], 1.1).is_err());
    }

    #[test]
    fn bh_rejects_invalid_inputs() {
        assert!(matches!(
            benjamini_hochberg(&[0.01, f64::NAN], 0.05),
            Err(ResearchError::InvalidPValue { index: 1, .. })
        ));
        assert!(matches!(
            benjamini_hochberg(&[0.01], 0.0),
            Err(ResearchError::InvalidFalseDiscoveryRate(_))
        ));
    }
}
