/** Wording that needs code before its message: a list joined, a case changed, a number worked out or rounded, a
 * choice between messages. The words are all in en.json; this only picks the message and works out its arguments.
 * Each keeps the place and the arguments it had in `t`, so `say.x.y(n, what)`. Empty until a message needs it. */
export const say = {} as const;
