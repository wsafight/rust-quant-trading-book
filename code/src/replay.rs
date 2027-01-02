use std::cmp::{Ordering, Reverse};
use std::collections::{BTreeSet, BinaryHeap};
use std::fmt;

/// 从零开始的单调虚拟时钟。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReplayClock {
    now_ns: u64,
}

impl ReplayClock {
    /// 将回放时间初始化为零。
    #[must_use]
    pub const fn new() -> Self {
        Self { now_ns: 0 }
    }

    /// 读取当前虚拟时间，纳秒。
    #[must_use]
    pub const fn now_ns(self) -> u64 {
        self.now_ns
    }
}

impl Default for ReplayClock {
    fn default() -> Self {
        Self::new()
    }
}

/// 带全序调度键的事件。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ScheduledEvent<T> {
    /// 事件发生或交付时间，纳秒。
    pub at_ns: u64,
    /// 同一时刻数值较小者优先。
    pub priority: u8,
    /// Stable sequence assigned by the source event log, not by insertion order.
    pub local_sequence: u64,
    /// 交给事件处理器的业务数据。
    pub payload: T,
}

#[derive(Debug)]
struct QueuedEvent<T>(ScheduledEvent<T>);

impl<T> PartialEq for QueuedEvent<T> {
    fn eq(&self, other: &Self) -> bool {
        (self.0.at_ns, self.0.priority, self.0.local_sequence)
            == (other.0.at_ns, other.0.priority, other.0.local_sequence)
    }
}

impl<T> Eq for QueuedEvent<T> {}

impl<T> Ord for QueuedEvent<T> {
    fn cmp(&self, other: &Self) -> Ordering {
        (self.0.at_ns, self.0.priority, self.0.local_sequence).cmp(&(
            other.0.at_ns,
            other.0.priority,
            other.0.local_sequence,
        ))
    }
}

impl<T> PartialOrd for QueuedEvent<T> {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

/// 事件键违反调度顺序或唯一性。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReplayError {
    /// 调度键落在已派发事件之前。
    EventInPast {
        /// 事件发生或交付时间，纳秒。
        at_ns: u64,
        /// 当前回放时间，纳秒。
        now_ns: u64,
    },
    /// 时间、优先级和本地序号组合重复。
    DuplicateKey {
        /// 事件发生或交付时间，纳秒。
        at_ns: u64,
        /// 同一时刻数值较小者优先。
        priority: u8,
        /// 来自原始日志的稳定序号。
        local_sequence: u64,
    },
}

impl fmt::Display for ReplayError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::EventInPast { at_ns, now_ns } => {
                if at_ns < now_ns {
                    write!(
                        f,
                        "cannot schedule event at {at_ns} behind replay clock {now_ns}"
                    )
                } else {
                    write!(
                        f,
                        "cannot schedule event at {at_ns} behind an already-dispatched key at the same timestamp {now_ns}"
                    )
                }
            }
            Self::DuplicateKey {
                at_ns,
                priority,
                local_sequence,
            } => write!(
                f,
                "duplicate replay key: time={at_ns}, priority={priority}, local_sequence={local_sequence}"
            ),
        }
    }
}

impl std::error::Error for ReplayError {}

/// 以时间、优先级、来源序号升序派发的回放队列。
#[derive(Debug)]
pub struct Replay<T> {
    clock: ReplayClock,
    last_dispatched_key: Option<(u64, u8, u64)>,
    events: BinaryHeap<Reverse<QueuedEvent<T>>>,
    seen_keys: BTreeSet<(u64, u8, u64)>,
}

impl<T> Default for Replay<T> {
    fn default() -> Self {
        Self {
            clock: ReplayClock::new(),
            last_dispatched_key: None,
            events: BinaryHeap::new(),
            seen_keys: BTreeSet::new(),
        }
    }
}

impl<T> Replay<T> {
    /// 创建空事件队列。
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }
    /// 按来源序号登记事件，插入顺序不参与比较。
    ///
    /// # Errors
    /// 调度键重复或早于已派发的键。
    pub fn schedule(
        &mut self,
        at_ns: u64,
        priority: u8,
        local_sequence: u64,
        payload: T,
    ) -> Result<(), ReplayError> {
        let key = (at_ns, priority, local_sequence);
        if at_ns < self.clock.now_ns || self.last_dispatched_key.is_some_and(|last| key < last) {
            return Err(ReplayError::EventInPast {
                at_ns,
                now_ns: self.clock.now_ns,
            });
        }
        if !self.seen_keys.insert(key) {
            return Err(ReplayError::DuplicateKey {
                at_ns,
                priority,
                local_sequence,
            });
        }
        let event = ScheduledEvent {
            at_ns,
            priority,
            local_sequence,
            payload,
        };
        self.events.push(Reverse(QueuedEvent(event)));
        Ok(())
    }

    /// 取出全序最小的事件并推进虚拟时钟。
    pub fn next_event(&mut self) -> Option<ScheduledEvent<T>> {
        let Reverse(QueuedEvent(event)) = self.events.pop()?;
        assert!(
            event.at_ns >= self.clock.now_ns,
            "event time moved backwards"
        );
        self.clock.now_ns = event.at_ns;
        let dispatched = (event.at_ns, event.priority, event.local_sequence);
        self.last_dispatched_key = Some(dispatched);
        // Prune keys strictly behind `dispatched`: any future schedule with key < dispatched
        // is already rejected by the monotonic check, keeping seen_keys bounded over long runs.
        while self.seen_keys.first().is_some_and(|k| *k < dispatched) {
            self.seen_keys.pop_first();
        }
        Some(event)
    }

    /// 读取当前回放时钟。
    #[must_use]
    pub const fn clock(&self) -> ReplayClock {
        self.clock
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orders_by_time_priority_then_local_sequence() {
        let mut replay = Replay::default();
        replay.schedule(20, 1, 0, "late").unwrap();
        replay.schedule(10, 2, 0, "normal").unwrap();
        replay.schedule(10, 1, 0, "risk").unwrap();

        assert_eq!(replay.next_event().unwrap().payload, "risk");
        assert_eq!(replay.next_event().unwrap().payload, "normal");
        assert_eq!(replay.next_event().unwrap().payload, "late");
        assert_eq!(replay.clock().now_ns(), 20);
    }

    #[test]
    fn shuffled_insertion_has_the_same_order() {
        fn run(events: &[(u64, u8, u64, &'static str)]) -> Vec<&'static str> {
            let mut replay = Replay::default();
            for &(at_ns, priority, local_sequence, payload) in events {
                replay
                    .schedule(at_ns, priority, local_sequence, payload)
                    .unwrap();
            }
            std::iter::from_fn(|| replay.next_event())
                .map(|event| event.payload)
                .collect()
        }

        let events = [
            (10, 1, 2, "market-b"),
            (10, 1, 1, "market-a"),
            (10, 2, 0, "timer"),
        ];
        let shuffled = [events[2], events[0], events[1]];
        assert_eq!(run(&events), run(&shuffled));
        assert_eq!(run(&events), ["market-a", "market-b", "timer"]);
    }

    #[test]
    fn rejects_duplicate_keys() {
        let mut replay = Replay::default();
        replay.schedule(10, 1, 7, "first").unwrap();
        assert_eq!(replay.next_event().unwrap().payload, "first");
        assert_eq!(
            replay.schedule(10, 1, 7, "duplicate"),
            Err(ReplayError::DuplicateKey {
                at_ns: 10,
                priority: 1,
                local_sequence: 7,
            })
        );
    }

    #[test]
    fn rejects_events_behind_the_replay_clock() {
        let mut replay = Replay::default();
        replay.schedule(10, 1, 1, "first").unwrap();
        replay.next_event().unwrap();

        assert_eq!(
            replay.schedule(9, 1, 2, "past"),
            Err(ReplayError::EventInPast {
                at_ns: 9,
                now_ns: 10,
            })
        );
    }

    #[test]
    fn rejects_same_timestamp_higher_priority_behind_last_dispatched_key() {
        let mut replay = Replay::default();
        replay.schedule(10, 2, 0, "lower-priority").unwrap();
        replay.next_event().unwrap();

        assert_eq!(
            replay.schedule(10, 1, 0, "late-higher-priority"),
            Err(ReplayError::EventInPast {
                at_ns: 10,
                now_ns: 10,
            })
        );
    }

    #[test]
    fn scheduled_event_equality_includes_payload() {
        let a = ScheduledEvent {
            at_ns: 10,
            priority: 1,
            local_sequence: 0,
            payload: "fill-a",
        };
        let b = ScheduledEvent {
            at_ns: 10,
            priority: 1,
            local_sequence: 0,
            payload: "fill-b",
        };
        assert_ne!(a, b);
    }

    #[test]
    fn prunes_dispatched_keys_to_stay_bounded() {
        let mut replay = Replay::new();
        for ts in 1..=100 {
            replay.schedule(ts, 0, 0, ts).unwrap();
            assert_eq!(replay.next_event().unwrap().payload, ts);
        }
        assert_eq!(replay.seen_keys.len(), 1);
        assert_eq!(
            replay.schedule(100, 0, 0, 999),
            Err(ReplayError::DuplicateKey {
                at_ns: 100,
                priority: 0,
                local_sequence: 0,
            })
        );
        assert_eq!(
            replay.schedule(50, 0, 0, 999),
            Err(ReplayError::EventInPast {
                at_ns: 50,
                now_ns: 100,
            })
        );
    }
}
