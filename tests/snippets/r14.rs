#[test]
fn late_success_cannot_cancel_a_halt() {
    let mut k = TradingKernel::new((), (), (), (), ());
    assert!(k.guard_live_entry().is_err());
    k.complete_reconciliation(false, true);
    k.complete_reconciliation(true, true);
    assert!(k.guard_live_entry().is_err());
    let mut k = TradingKernel::new((), (), (), (), ());
    k.complete_reconciliation(true, true);
    assert!(k.guard_live_entry().is_ok());
    k.halt();
    k.complete_reconciliation(true, true);
    assert!(k.guard_live_entry().is_err());
}
