// How big the parts of the content editor may be. Field sizes, not product rules.
export const EDITOR_LIMITS = Object.freeze({
  outcomes: 10,
  outcomeLength: 200,
  questionLength: 300,
  taskTextLength: 500,
});

// The challenge type is a code such as "honest_action". There is no list yet, so only its shape is checked.
export const CHALLENGE_TYPE = /^[a-z][a-z0-9_]{0,39}$/;
