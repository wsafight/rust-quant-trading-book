#[test]
fn bh_rejects_nan_and_accepts_step_up_prefix() {
    assert_eq!(benjamini_hochberg(&[], 0.05), Ok(vec![]));
    assert_eq!(benjamini_hochberg(&[1.0], 1.0), Ok(vec![true]));
    assert_eq!(benjamini_hochberg(&[], 1.1), Err(FdrError::InvalidAlpha));
    assert_eq!(
        benjamini_hochberg(&[0.01], f64::NAN),
        Err(FdrError::InvalidAlpha)
    );
    assert_eq!(
        benjamini_hochberg(&[0.01, f64::NAN], 0.05),
        Err(FdrError::InvalidPValue { index: 1 })
    );
    // First p=0.015 alone > 0.05/4=0.0125, but rank 3 passes 0.030 <= 0.0375 -> first 3 accepted.
    assert_eq!(
        benjamini_hochberg(&[0.015, 0.020, 0.030, 0.200], 0.05),
        Ok(vec![true, true, true, false])
    );
}
