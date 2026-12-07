---
title: Code Review
description: The read-only workflow that assesses a worker's changes and raises flaws with a severity level.
sidebar:
  order: 2
---

A Code Review is a read-only workflow. It assesses the changes a [worker](/docs/built-in-agents/worker/)
made and raises any flaws it finds, each with a severity level.

## Happens when

- A [coding](/docs/workflows/coding/) workflow concludes with the initial work, and the card is
  configured for automatic code reviews.
- The worker hands over fixes for items of an earlier code review. A review then checks those fixes
  by itself, whatever the project's "Code reviews" setting says, even with reviews off.
- You click "Start Code Review" on a card whose work is complete.

A review at work when Seismic restarts pauses for the restart and goes on after it. Turning "Code
reviews" off in the project settings stops a review at work; if the card's worker is answering your
words at that moment, the review stops once the worker has answered. The same holds for reviews
turned off just before Seismic restarts, or while it is not running: the review stops after the
start. The card keeps the review's items either way; items the stopped review was checking stay
"Under review" until you click "Start Code Review". A fix the worker hands over after that is
still checked by itself, and that check leaves the waiting items alone.

## Goal

<!-- TODO: add goal -->

## Disputed items

A worker asked to fix an item it holds wrong disputes it instead, with its reasons. The item comes
back to you marked "Disputed", with the worker's reasons in a box inside it; later reviews leave it
alone, since the decision is yours. "Confirm and close" agrees with the worker: the box closes and
the item offers the usual "Fix it", "As a follow-up task" and "Ignore", with "Ignore" chosen.
"Reject and explain" asks, in the same box, why the item holds; once you confirm, the box closes the
same way, with "Fix it" chosen and your words as its context. Until you send, the item's badge says "Dispute confirmed" or "Dispute rejected". Your
choice goes out with your next Send, like the others on the Review tab.
