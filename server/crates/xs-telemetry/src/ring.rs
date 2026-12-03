/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! Fixed-capacity ring buffer: allocated once, the oldest item is overwritten.

#[derive(Debug, Clone)]
pub struct Ring<T> {
    items: Vec<Option<T>>,
    /// Index the next push writes to.
    head: usize,
    len: usize,
    /// Items overwritten since creation.
    overwritten: u64,
}

impl<T> Ring<T> {
    /// A ring holding at most `capacity` items (at least 1).
    pub fn new(capacity: usize) -> Self {
        let capacity = capacity.max(1);
        let mut items = Vec::with_capacity(capacity);
        items.resize_with(capacity, || None);
        Ring {
            items,
            head: 0,
            len: 0,
            overwritten: 0,
        }
    }

    pub fn capacity(&self) -> usize {
        self.items.len()
    }

    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub fn overwritten(&self) -> u64 {
        self.overwritten
    }

    /// Adds an item, dropping the oldest one when full.
    pub fn push(&mut self, item: T) {
        if self.items[self.head].replace(item).is_some() {
            self.overwritten += 1;
        }
        self.head = (self.head + 1) % self.items.len();
        self.len = (self.len + 1).min(self.items.len());
    }

    /// Oldest to newest.
    pub fn iter(&self) -> impl DoubleEndedIterator<Item = &T> + '_ {
        let cap = self.items.len();
        let start = (self.head + cap - self.len) % cap;
        (0..self.len).filter_map(move |i| self.items[(start + i) % cap].as_ref())
    }

    /// The newest item.
    pub fn last(&self) -> Option<&T> {
        self.iter().next_back()
    }

    /// The newest `n` items, oldest first.
    pub fn newest(&self, n: usize) -> impl Iterator<Item = &T> + '_ {
        self.iter().skip(self.len.saturating_sub(n))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fills_then_wraps() {
        let mut r = Ring::new(3);
        assert!(r.is_empty());
        assert_eq!(r.last(), None);
        r.push(1);
        r.push(2);
        assert_eq!(r.iter().copied().collect::<Vec<_>>(), [1, 2]);
        r.push(3);
        r.push(4);
        r.push(5);
        assert_eq!(r.len(), 3);
        assert_eq!(r.capacity(), 3);
        assert_eq!(r.overwritten(), 2);
        assert_eq!(r.iter().copied().collect::<Vec<_>>(), [3, 4, 5]);
        assert_eq!(r.last(), Some(&5));
        assert_eq!(r.newest(2).copied().collect::<Vec<_>>(), [4, 5]);
        assert_eq!(r.newest(10).copied().collect::<Vec<_>>(), [3, 4, 5]);
    }

    #[test]
    fn zero_capacity_is_one() {
        let mut r = Ring::new(0);
        r.push("a");
        r.push("b");
        assert_eq!(r.iter().copied().collect::<Vec<_>>(), ["b"]);
    }

    #[test]
    fn bounded_under_many_pushes() {
        let mut r = Ring::new(360);
        for i in 0..100_000u32 {
            r.push(i);
        }
        assert_eq!(r.len(), 360);
        assert_eq!(*r.iter().next().unwrap(), 100_000 - 360);
        assert_eq!(r.overwritten(), 100_000 - 360);
    }
}
