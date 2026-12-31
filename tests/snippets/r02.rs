#[test]
fn order_book_snapshot_invalid_levels_and_empty_side() {
    let mut book = OrderBook::new();
    assert_eq!(book.top_of_book(), Err(BookError::Invalidated));

    book.apply_snapshot(10, &[(100, 5)], &[(102, 4)]).unwrap();
    assert_eq!(book.top_of_book(), Ok(Some((100, 102))));

    // Removing the only ask leaves a valid but one-sided book: Ok(None), not Invalidated
    book.apply_delta(11, false, 102, 0).unwrap();
    assert_eq!(book.top_of_book(), Ok(None));

    // Negative quantity invalidates the book
    assert_eq!(
        book.apply_delta(12, true, 100, -1),
        Err(BookError::InvalidLevel { price: 100, qty: -1 })
    );
    assert_eq!(book.top_of_book(), Err(BookError::Invalidated));
}
