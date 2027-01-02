//! 验证异步网关的背压、超时与关闭边界。

use std::sync::Arc;
use std::time::Duration;

use tokio::sync::{Notify, mpsc, oneshot};

#[derive(Debug, PartialEq, Eq)]
struct MarketEvent {
    sequence: u64,
}

#[tokio::test]
async fn bounded_channel_delivers_before_close() {
    let (tx, mut rx) = mpsc::channel::<MarketEvent>(1);
    let first_sent = Arc::new(Notify::new());
    let first_sent_bg = Arc::clone(&first_sent);
    let (second_sent_tx, mut second_sent_rx) = oneshot::channel();
    let producer = tokio::spawn(async move {
        // First send fills the capacity-1 buffer immediately.
        tx.send(MarketEvent { sequence: 1 }).await?;
        first_sent_bg.notify_one();
        // Second send must suspend under async backpressure until the consumer reads item 1.
        tx.send(MarketEvent { sequence: 2 }).await?;
        let _ = second_sent_tx.send(());
        Ok::<_, mpsc::error::SendError<MarketEvent>>(())
    });

    // Wait deterministically for the first item to occupy the sole slot, then verify the second send stays parked.
    first_sent.notified().await;
    assert!(
        tokio::time::timeout(Duration::from_millis(20), &mut second_sent_rx)
            .await
            .is_err(),
        "producer must suspend under backpressure while channel is full"
    );

    let mut sequences = Vec::new();
    while let Some(event) = rx.recv().await {
        sequences.push(event.sequence);
    }
    producer.await.unwrap().unwrap();
    assert!(second_sent_rx.await.is_ok());
    assert_eq!(sequences, vec![1, 2]);
}

#[tokio::test]
async fn try_send_sheds_load_and_reserve_is_cancel_safe() {
    let (tx, mut rx) = mpsc::channel::<MarketEvent>(1);
    tx.try_send(MarketEvent { sequence: 1 }).unwrap();
    let full = tx.try_send(MarketEvent { sequence: 2 });
    assert!(matches!(
        full,
        Err(mpsc::error::TrySendError::Full(MarketEvent { sequence: 2 }))
    ));

    // Reserving a permit under timeout keeps ownership of the payload if cancelled.
    let pending_payload = MarketEvent { sequence: 3 };
    let timed_out = tokio::time::timeout(Duration::from_millis(1), tx.reserve()).await;
    assert!(timed_out.is_err());

    // After draining one slot, the untouched payload can still be sent with a permit.
    assert_eq!(rx.recv().await, Some(MarketEvent { sequence: 1 }));
    let permit = tx.reserve().await.unwrap();
    permit.send(pending_payload);
    assert_eq!(rx.recv().await, Some(MarketEvent { sequence: 3 }));
}

#[tokio::test]
async fn spawned_tasks_return_owned_results() {
    let left = tokio::spawn(async { 20_u64 });
    let right = tokio::spawn(async { 22_u64 });
    assert_eq!(left.await.unwrap() + right.await.unwrap(), 42);
}

#[tokio::test(start_paused = true)]
async fn timeout_is_a_local_waiting_boundary() {
    let response = tokio::time::timeout(Duration::from_secs(2), async {
        tokio::time::sleep(Duration::from_secs(3)).await;
        "remote response"
    })
    .await;

    assert!(response.is_err());
}
