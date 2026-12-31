#[test]
fn submit_with_boundary_distinguishes_full_acked_and_timeout() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_time()
        .build()
        .unwrap();
    rt.block_on(async {
        // 1) Normal worker round-trip.
        let (tx, rx) = mpsc::channel(2);
        let worker = spawn_gateway_worker(rx);
        let ok = submit_with_boundary(&tx, 7, Duration::from_secs(1)).await;
        assert_eq!(ok, GatewayOutcome::Acked(10_007));
        drop(tx);
        assert_eq!(worker.await.unwrap(), 1);

        // 2) Full channel triggers load-shedding BackpressureFull without blocking.
        let (tx_full, _rx_idle) = mpsc::channel(1);
        let (dummy_tx, _dummy_rx) = oneshot::channel();
        tx_full
            .try_send(OrderReq {
                cl_ord_id: 1,
                reply_tx: dummy_tx,
            })
            .unwrap();
        let full = submit_with_boundary(&tx_full, 2, Duration::from_millis(5)).await;
        assert_eq!(full, GatewayOutcome::BackpressureFull);

        // 3) Unanswered queued request triggers LocalWaitTimedOut.
        let (tx_slow, _rx_stuck) = mpsc::channel(2);
        let timed_out = submit_with_boundary(&tx_slow, 3, Duration::from_millis(5)).await;
        assert_eq!(timed_out, GatewayOutcome::LocalWaitTimedOut);
    });
}
